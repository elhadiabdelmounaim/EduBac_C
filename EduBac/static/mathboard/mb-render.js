/* Tableau mathématique — couche d'intégration entre les moteurs.
 *
 * Répartition des rôles (aucune fonction n'est implémentée deux fois) :
 *   Fabric.js : dessin libre, formes, texte, images, sélection, calques, zoom.
 *   MathJax   : rendu des formules LaTeX (objets « math », tableaux de variations).
 *   JSXGraph  : toute construction géométrique et toute courbe (objets « geometry »).
 *   SymPy     : calcul exact côté serveur (asymptotes, variations, résolutions).
 *
 * Un objet mathématique est stocké sous sa forme source (LaTeX ou script de
 * construction) ; Fabric n'en reçoit qu'un rendu SVG. L'objet reste donc
 * modifiable (double-clic) et identique chez tous les participants.
 */
(function (root) {
  'use strict';
  var MB = root.MB = root.MB || {};

  var TYPE_MAP = { IText: 'i-text', Textbox: 'textbox', FabricImage: 'image', Image: 'image', Rect: 'rect',
    Circle: 'circle', Ellipse: 'ellipse', Triangle: 'triangle', Line: 'line', Polyline: 'polyline',
    Polygon: 'polygon', Path: 'path', Group: 'group', Text: 'text' };
  var SPECIAL = { math: true, geometry: true, zone: true, mark: true };
  var GEOMETRY_PROPS = ['left', 'top', 'scaleX', 'scaleY', 'angle', 'flipX', 'flipY', 'opacity'];

  function svgDataUrl(svg) {
    return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
  }

  /* ---------------- MathJax ---------------- */
  var mathReady = null;
  function mathjax() {
    if (!mathReady) {
      mathReady = new Promise(function (resolve, reject) {
        var start = Date.now();
        (function wait() {
          if (root.MathJax && root.MathJax.tex2svgPromise && root.MathJax.startup && root.MathJax.startup.promise) {
            root.MathJax.startup.promise.then(resolve, reject);
          } else if (Date.now() - start > 20000) {
            reject(new Error('MathJax indisponible'));
          } else {
            setTimeout(wait, 50);
          }
        })();
      });
    }
    return mathReady;
  }

  function latexToSvg(latex, color, fontSize) {
    fontSize = fontSize || 28;
    return mathjax().then(function () {
      return root.MathJax.tex2svgPromise(latex, { display: true });
    }).then(function (node) {
      var svg = node.querySelector('svg');
      if (!svg) throw new Error('Formule illisible.');
      var error = node.querySelector('[data-mjx-error]');
      if (error) throw new Error(error.getAttribute('data-mjx-error') || 'Formule LaTeX invalide.');
      var exToPx = fontSize * 0.5;
      var width = parseFloat(svg.getAttribute('width')) * exToPx;
      var height = parseFloat(svg.getAttribute('height')) * exToPx;
      svg.setAttribute('width', width.toFixed(2));
      svg.setAttribute('height', height.toFixed(2));
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.removeAttribute('style');
      // Traits des tableaux (\\hline, |) : stylés par la feuille CSS de MathJax, absente
      // d'une image SVG autonome. On les écrit en attributs.
      Array.prototype.forEach.call(svg.querySelectorAll('line'), function (line) {
        line.setAttribute('stroke', 'currentColor');
        line.setAttribute('stroke-width', line.getAttribute('stroke-width') || '60');
        if (line.hasAttribute('stroke-dasharray') === false && line.getAttribute('data-line') === 'dashed') line.setAttribute('stroke-dasharray', '140');
      });
      var text = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, color || '#1f2937');
      return { svg: text, width: width, height: height };
    });
  }

  /* ---------------- Tableau de variations (données SymPy → LaTeX) ---------------- */
  function vartableLatex(table) {
    var points = table.points, n = points.length;
    var fx = table['function'] + '(x)', fpx = table['function'] + "'(x)";
    var cols = [];   // 2n-1 colonnes : points et intervalles alternés
    for (var i = 0; i < n; i++) {
      cols.push({ point: i });
      if (i < n - 1) cols.push({ interval: i });
    }
    function level(i) {   // position d'une valeur : haut / bas
      var before = i > 0 ? table.arrows[i - 1] : null, after = i < n - 1 ? table.arrows[i] : null;
      if (before === 'up' && after !== 'up') return 'top';
      if (before === 'down' && after !== 'down') return 'bottom';
      if (!before) return after === 'down' ? 'top' : 'bottom';
      return before === 'up' ? 'top' : 'bottom';
    }
    var forbidden = table.forbidden || [];
    var rowX = [table.variable], rowS = [fpx], rowTop = [fx], rowMid = [''], rowBottom = [''];
    cols.forEach(function (col) {
      if (col.point !== undefined) {
        var i = col.point, p = points[i], v = table.values[i];
        var isForbidden = forbidden.indexOf(p) >= 0 || (v && v.forbidden);
        rowX.push(p === '\\infty' ? '+\\infty' : p);
        rowS.push(isForbidden ? '\\Vert' : (i === 0 || i === n - 1 ? '' : (table.signs[i - 1] !== table.signs[i] ? '0' : '')));
        if (isForbidden) {
          var leftTop = table.arrows[i - 1] === 'up', rightTop = table.arrows[i] === 'down';
          var cellTop = (leftTop ? fix(v.left) : '') + '\\,\\Vert\\,' + (rightTop ? fix(v.right) : '');
          var cellBottom = (!leftTop ? fix(v.left) : '') + '\\,\\Vert\\,' + (!rightTop ? fix(v.right) : '');
          rowTop.push(cellTop); rowMid.push('\\Vert'); rowBottom.push(cellBottom);
        } else {
          var where = level(i), value = fix(v.value);
          rowTop.push(where === 'top' ? value : ''); rowMid.push(''); rowBottom.push(where === 'bottom' ? value : '');
        }
      } else {
        var k = col.interval, sign = table.signs[k], arrow = table.arrows[k];
        rowX.push(''); rowS.push(sign === '||' ? '' : sign);
        rowTop.push(''); rowBottom.push('');
        rowMid.push(arrow === 'up' ? '\\nearrow' : arrow === 'down' ? '\\searrow' : arrow === 'flat' ? '\\rightarrow' : '');
      }
    });
    function fix(v) { return v === '\\infty' ? '+\\infty' : (v || ''); }
    var spec = 'c|' + cols.map(function () { return 'c'; }).join('');
    return '\\begin{array}{' + spec + '}' + rowX.join(' & ') + ' \\\\ \\hline ' + rowS.join(' & ') +
      ' \\\\ \\hline ' + rowTop.join(' & ') + ' \\\\ ' + rowMid.join(' & ') + ' \\\\ ' + rowBottom.join(' & ') +
      ' \\end{array}';
  }

  /* ---------------- JSXGraph : langage de construction (outils à la GeoGebra) ----------------
   * Une commande par ligne : « nom = Commande(arguments) [style] ». Les objets dépendants
   * suivent leurs parents (déplacer A déplace tout ce qui est construit sur A).
   * Les nombres peuvent utiliser les curseurs et les longueurs des segments (« Cercle(O, a) »).
   */
  var COLORS = { rouge: '#e03131', bleu: '#1971c2', vert: '#2f9e44', orange: '#f08c00', noir: '#212529',
    violet: '#9c36b5', gris: '#868e96', marron: '#8d5524', rose: '#d6336c', cyan: '#1098ad',
    red: '#e03131', blue: '#1971c2', green: '#2f9e44', black: '#212529', purple: '#9c36b5', grey: '#868e96',
    brown: '#8d5524', pink: '#d6336c' };
  var COMMANDS = {
    point: 'point', pointsur: 'glider', pointon: 'glider', glider: 'glider',
    intersection: 'intersection', intersect: 'intersection', milieu: 'midpoint', midpoint: 'midpoint',
    centre: 'center', center: 'center',
    segment: 'segment', segmentlongueur: 'segmentlength', droite: 'line', line: 'line',
    demidroite: 'ray', ray: 'ray', vecteur: 'vector', vector: 'vector',
    lignebrisee: 'polyline', 'lignebrisée': 'polyline', polyline: 'polyline',
    perpendiculaire: 'perpendicular', perpendicular: 'perpendicular', parallele: 'parallel', 'parallèle': 'parallel',
    parallel: 'parallel', mediatrice: 'perpbisector', 'médiatrice': 'perpbisector', perpendicularbisector: 'perpbisector',
    bissectrice: 'anglebisector', anglebisector: 'anglebisector',
    tangente: 'tangent', tangentes: 'tangent', tangent: 'tangent', verticale: 'vertical', vertical: 'vertical',
    polygone: 'polygon', polygon: 'polygon', triangle: 'polygon',
    polygoneregulier: 'regular', 'polygonerégulier': 'regular', regularpolygon: 'regular',
    cercle: 'circle', circle: 'circle', compas: 'compass', compass: 'compass',
    demicercle: 'semicircle', semicircle: 'semicircle', arc: 'arc', arcpar3points: 'arc3', circumcirclearc: 'arc3',
    secteur: 'sector', sector: 'sector', secteurpar3points: 'sector3', circumcirclesector: 'sector3',
    ellipse: 'ellipse', hyperbole: 'hyperbola', hyperbola: 'hyperbola', parabole: 'parabola', parabola: 'parabola',
    conique: 'conic', conic: 'conic',
    angle: 'angle', anglemesure: 'anglesize', anglewithsize: 'anglesize',
    distance: 'distance', longueur: 'length', length: 'length', perimetre: 'perimeter', 'périmètre': 'perimeter',
    perimeter: 'perimeter', aire: 'area', area: 'area', pente: 'slope', slope: 'slope',
    symetrie: 'reflect', 'symétrie': 'reflect', reflect: 'reflect', rotation: 'rotate', rotate: 'rotate',
    translation: 'translate', translate: 'translate', homothetie: 'dilate', 'homothétie': 'dilate', dilate: 'dilate',
    texte: 'text', text: 'text', curseur: 'slider', slider: 'slider',
  };
  var NOUNS = { point: 'un point', line: 'une droite', segment: 'un segment', circle: 'un cercle', curve: 'une fonction',
    polygon: 'un polygone', vector: 'un vecteur', slider: 'un curseur', path: 'une ligne ou une courbe' };
  var POINT_STYLE = { size: 3, strokeColor: '#d9480f', fillColor: '#d9480f' };
  var DEPENDENT_STYLE = { size: 3, strokeColor: '#495057', fillColor: '#495057' };

  function splitArgs(text) {
    var out = [], depth = 0, cur = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '"') quoted = !quoted;
      if (!quoted && (ch === '(' || ch === '[')) depth++;
      if (!quoted && (ch === ')' || ch === ']')) depth--;
      if (!quoted && (ch === ',' || ch === ';') && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function number(src) {
    var value = root.EduBacMath.evaluate(root.EduBacMath.parse(String(src)), { vars: {} });
    if (typeof value !== 'number' || !isFinite(value)) throw new Error('Nombre attendu : « ' + src + ' ».');
    return value;
  }
  function roundTo(v, digits) { var k = Math.pow(10, digits || 1); return String(Math.round(v * k) / k); }
  function shown(v) { return isFinite(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : '—'; }

  /* Lignes d'un script : nom défini, texte des arguments (pour supprimer un objet et ce qui en dépend). */
  function scriptEntries(script) {
    return String(script || '').split('\n').map(function (raw, index) {
      var line = raw.replace(/#.*$/, '').replace(/\[[^\]]*\]\s*$/, '').trim();
      var fn = /^([A-Za-z][\w']*)\s*\(\s*x\s*\)\s*=\s*(.+)$/.exec(line);
      var assign = fn ? null : /^([A-Za-z][\w']*)\s*=\s*(.+)$/.exec(line);
      return { index: index, raw: raw, name: fn ? fn[1] : assign ? assign[1] : '', body: fn ? fn[2] : assign ? assign[2] : line };
    });
  }
  function mentions(body, name) {
    var safe = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^\\w\'])' + safe + '(?![\\w\'])').test(body.replace(/"[^"]*"/g, ''));
  }

  /* Construit le script sur un tableau JSXGraph. Renvoie {errors, objects, rewrites}.
   * options.interactive : points libres déplaçables ; options.showHidden : objets cachés en transparence. */
  function buildGeometry(board, script, options) {
    options = options || {};
    var M = root.EduBacMath;
    var env = {}, errors = [], rewrites = [], lines = String(script || '').split('\n'), sliders = 0;

    function is(obj, kind) {
      var k = obj.mbKind;
      if (kind === 'line') return k === 'line' || k === 'segment' || k === 'vector';
      if (kind === 'path') return ['line', 'segment', 'vector', 'circle', 'arc', 'conic', 'curve', 'polygon', 'polyline'].indexOf(k) >= 0;
      return k === kind;
    }
    function get(name, kinds) {
      var key = String(name).trim(), obj = env[key];
      if (!obj) throw new Error('« ' + key + ' » n’est pas défini.');
      if (kinds && !kinds.split('|').some(function (k) { return is(obj, k); })) {
        throw new Error('« ' + key + ' » n’est pas ' + kinds.split('|').map(function (k) { return NOUNS[k]; }).join(' ni ') + '.');
      }
      return obj;
    }
    function hiddenPoint(coords) { return board.create('point', coords, { visible: false, name: '', withLabel: false, fixed: true }); }
    function pointArg(text) {
      text = String(text).trim();
      var m = /^\((.*)\)$/.exec(text);
      if (m) {
        var xy = splitArgs(m[1]);
        if (xy.length !== 2) throw new Error('Un point s’écrit (x, y).');
        return hiddenPoint([number(xy[0]), number(xy[1])]);
      }
      return get(text, 'point');
    }
    // Nombres « vivants » : curseurs et longueurs de segments, relus à chaque mise à jour.
    function liveNames() {
      return Object.keys(env).filter(function (k) { return env[k].mbKind === 'slider' || env[k].mbKind === 'segment'; });
    }
    function liveVars(names) {
      var vars = {};
      names.forEach(function (k) { vars[k] = env[k].mbKind === 'slider' ? env[k].Value() : env[k].L(); });
      return vars;
    }
    function live(src, variable) {
      var ast = M.parse(String(src)), names = liveNames(), check = liveVars(names);
      if (variable) check[variable] = 1.2345;
      M.evaluate(ast, { vars: check });                     // nom inconnu : erreur tout de suite
      return function (x) {
        var vars = liveVars(names);
        if (variable) vars[variable] = x;
        try { var r = M.evaluate(ast, { vars: vars }); return typeof r === 'number' ? r : NaN; } catch (e) { return NaN; }
      };
    }
    function value(src) {
      var f = live(src);
      if (!isFinite(f())) throw new Error('Nombre attendu : « ' + String(src).trim() + ' ».');
      return f;
    }
    function measure(at, content, style) {
      return board.create('text', [function () { return at()[0]; }, function () { return at()[1]; }, content],
        Object.assign({ fontSize: 14, strokeColor: '#495057', anchorX: 'left', anchorY: 'bottom', fixed: true }, style));
    }
    function center(points) {
      return function () {
        var x = 0, y = 0;
        points.forEach(function (p) { x += p.X(); y += p.Y(); });
        return [x / points.length, y / points.length];
      };
    }
    function vertices(poly) { return poly.vertices.slice(0, -1); }

    /* Transformations : image d'un point, d'un segment, d'une droite, d'un cercle, d'un polygone. */
    function mapPoint(P, map, attrs) {
      var at = function () { return map(P.X(), P.Y()); };
      return board.create('point', [function () { return at()[0]; }, function () { return at()[1]; }],
        attrs || { visible: false, name: '', withLabel: false, fixed: true });
    }
    function image(source, map, scale, attrs, pointAttrs) {
      if (source.mbKind === 'point') {
        var p = mapPoint(source, map, Object.assign({}, DEPENDENT_STYLE, pointAttrs, { fixed: true }));
        p.mbKind = 'point';
        return p;
      }
      var obj;
      if (source.mbKind === 'line' || source.mbKind === 'segment' || source.mbKind === 'vector') {
        var a = mapPoint(source.point1, map), b = mapPoint(source.point2, map);
        var type = source.elType === 'arrow' ? 'arrow' : source.elType === 'segment' ? 'segment' : 'line';
        obj = board.create(type, [a, b], Object.assign({ straightFirst: source.visProp.straightfirst,
          straightLast: source.visProp.straightlast }, attrs));
        obj.mbKind = source.mbKind;
      } else if (source.mbKind === 'circle' && source.elType === 'circle') {
        obj = board.create('circle', [mapPoint(source.center, map), function () { return source.Radius() * Math.abs(scale ? scale() : 1); }], attrs);
        obj.mbKind = 'circle';
      } else if (source.mbKind === 'polygon') {
        obj = board.create('polygon', vertices(source).map(function (v) { return mapPoint(v, map); }),
          Object.assign({}, attrs, { fillOpacity: 0.12, fillColor: attrs.fillColor || '#4dabf7', vertices: { visible: false },
            borders: { strokeColor: attrs.strokeColor, strokeWidth: 2, dash: attrs.dash || 0 } }));
        obj.mbKind = 'polygon';
      } else {
        throw new Error('Image : un point, un segment, une droite, un cercle ou un polygone.');
      }
      return obj;
    }
    function reflectOver(line) {
      return function (x, y) {
        var x1 = line.point1.X(), y1 = line.point1.Y(), dx = line.point2.X() - x1, dy = line.point2.Y() - y1;
        var t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1);
        return [2 * (x1 + t * dx) - x, 2 * (y1 + t * dy) - y];
      };
    }
    function primed(base) {
      var name = (base || 'P') + "'";
      while (env[name]) name += "'";
      return name;
    }

    lines.forEach(function (raw, index) {
      var line = raw.replace(/#.*$/, '').trim();
      if (!line) return;
      try {
        var style = {}, sm = /\[([^\]]*)\]\s*$/.exec(line), labelled = null;
        if (sm) {
          line = line.slice(0, sm.index).trim();
          sm[1].split(/[,\s]+/).forEach(function (word) {
            word = word.toLowerCase();
            if (COLORS[word]) style.strokeColor = style.fillColor = COLORS[word];
            if (word === 'pointillé' || word === 'pointille' || word === 'dashed') style.dash = 2;
            if (word === 'épais' || word === 'epais' || word === 'thick') style.strokeWidth = 3;
            if (word === 'caché' || word === 'cache' || word === 'hidden') {
              if (options.showHidden) { style.strokeOpacity = 0.3; style.fillOpacity = 0.06; } else style.visible = false;
            }
            if (word === 'sansnom' || word === 'nolabel') labelled = false;
            if (word === 'nom' || word === 'label') labelled = true;
          });
        }
        var fn = /^([A-Za-z][\w']*)\s*\(\s*x\s*\)\s*=\s*(.+)$/.exec(line);
        if (fn) {
          var compiled = live(fn[2], 'x');
          var curve = board.create('functiongraph', [function (x) { var y = compiled(x); return isFinite(y) ? y : NaN; }],
            Object.assign({ name: fn[1], withLabel: labelled === true, strokeWidth: 2, strokeColor: '#1971c2' }, style));
          curve.mbKind = 'curve'; curve.mbFn = compiled; curve.mbName = fn[1]; env[fn[1]] = curve;
          return;
        }
        var assign = /^([A-Za-z][\w']*)\s*=\s*(.+)$/.exec(line);
        var name = assign ? assign[1] : '', expr = assign ? assign[2].trim() : line;
        // Les points portent leur nom ; les autres objets seulement avec [nom].
        var pointAttrs = function (base) {
          return Object.assign({ name: name, withLabel: labelled !== false && !!name, label: { offset: [6, 6] } }, base, style);
        };
        var attrs = Object.assign({ name: name, withLabel: labelled === true && !!name, strokeWidth: 2,
          strokeColor: '#343a40', label: { offset: [6, 6] } }, style);
        var coords = /^\(([^()]*)\)$/.exec(expr), call = coords ? null : /^([A-Za-zéèÉ][A-Za-zéèÉ0-9]*)\s*\((.*)\)$/.exec(expr);
        var kind = coords ? 'point' : call && COMMANDS[call[1].toLowerCase()];
        if (!coords && !call) throw new Error('Commande non reconnue.');
        if (!kind) throw new Error('Commande inconnue : ' + call[1] + '.');
        var args = coords ? splitArgs(coords[1]) : splitArgs(call[2]);
        var need = function (n, usage) { if (args.length < n) throw new Error('Écrire ' + usage + '.'); };
        var obj, extra = [];

        if (kind === 'point') {
          need(2, 'A = (x, y)');
          var fixedXY = null;
          try { fixedXY = [number(args[0]), number(args[1])]; } catch (e) { fixedXY = null; }
          if (fixedXY) {
            obj = board.create('point', fixedXY, pointAttrs(Object.assign({ fixed: !options.interactive }, POINT_STYLE)));
            if (name) rewrites.push({ el: obj, line: index, text: function (p) { return name + ' = (' + roundTo(p.X()) + ', ' + roundTo(p.Y()) + ')'; } });
          } else {
            var fx = value(args[0]), fy = value(args[1]);     // point qui suit un curseur
            obj = board.create('point', [fx, fy], pointAttrs(Object.assign({ fixed: true }, DEPENDENT_STYLE)));
          }
          obj.mbKind = 'point';
        } else if (kind === 'glider') {
          need(1, 'P = PointSur(objet, x, y)');
          var path = get(args[0], 'path');
          var gx = args[1] !== undefined ? number(args[1]) : 0, gy = args[2] !== undefined ? number(args[2]) : 0;
          if (args[1] === undefined && path.point1) { gx = (path.point1.X() + path.point2.X()) / 2; gy = (path.point1.Y() + path.point2.Y()) / 2; }
          if (args[1] === undefined && path.center) { gx = path.center.X() + path.Radius(); gy = path.center.Y(); }
          obj = board.create('glider', [gx, gy, path], pointAttrs(Object.assign({ fixed: !options.interactive },
            POINT_STYLE, { strokeColor: '#1971c2', fillColor: '#1971c2' })));
          obj.mbKind = 'point';
          if (name) rewrites.push({ el: obj, line: index, text: function (p) {
            return name + ' = PointSur(' + args[0].trim() + ', ' + roundTo(p.X(), 2) + ', ' + roundTo(p.Y(), 2) + ')'; } });
        } else if (kind === 'intersection') {
          need(2, 'I = Intersection(objet1, objet2)');
          obj = board.create('intersection', [get(args[0], 'path'), get(args[1], 'path'), args[2] ? number(args[2]) : 0],
            pointAttrs(Object.assign({}, DEPENDENT_STYLE, { strokeColor: '#9c36b5', fillColor: '#9c36b5' })));
          obj.mbKind = 'point';
        } else if (kind === 'midpoint') {
          need(1, 'M = Milieu(A, B) ou Milieu(s)');
          obj = board.create('midpoint', args.length === 1 ? [get(args[0], 'segment')] : [pointArg(args[0]), pointArg(args[1])],
            pointAttrs(Object.assign({}, DEPENDENT_STYLE, { strokeColor: '#2f9e44', fillColor: '#2f9e44' })));
          obj.mbKind = 'point';
        } else if (kind === 'center') {
          need(1, 'O = Centre(c)');
          var circ = get(args[0], 'circle');
          obj = board.create('point', [function () { return circ.center.X(); }, function () { return circ.center.Y(); }],
            pointAttrs(Object.assign({ fixed: true }, DEPENDENT_STYLE)));
          obj.mbKind = 'point';
        } else if (kind === 'segment' || kind === 'line' || kind === 'ray' || kind === 'vector') {
          need(2, 'Segment(A, B)');
          var A = pointArg(args[0]), B = pointArg(args[1]);
          if (kind === 'ray') attrs.straightFirst = false;
          if (kind === 'vector') attrs.lastArrow = true;
          obj = board.create(kind === 'line' || kind === 'ray' ? 'line' : kind === 'vector' ? 'arrow' : 'segment', [A, B], attrs);
          obj.mbKind = kind === 'line' || kind === 'ray' ? 'line' : kind;
        } else if (kind === 'segmentlength') {
          need(2, 's = SegmentLongueur(A, longueur)');
          var start = pointArg(args[0]), len = value(args[1]), turn = args[2] !== undefined ? number(args[2]) : 0;
          var guide = board.create('circle', [start, len], { visible: false });
          var end = board.create('glider', [start.X() + len() * Math.cos(turn * Math.PI / 180), start.Y() + len() * Math.sin(turn * Math.PI / 180), guide],
            Object.assign({ name: '', withLabel: false, fixed: !options.interactive }, POINT_STYLE, { size: 2 }));
          obj = board.create('segment', [start, end], attrs);
          obj.mbKind = 'segment';
          if (name) rewrites.push({ el: end, line: index, text: function (p) {
            var deg = Math.atan2(p.Y() - start.Y(), p.X() - start.X()) * 180 / Math.PI;
            return name + ' = SegmentLongueur(' + args[0].trim() + ', ' + args[1].trim() + ', ' + roundTo(deg) + ')'; } });
        } else if (kind === 'polyline') {
          need(2, 'LigneBrisee(A, B, C)');
          obj = board.create('polygonalchain', args.map(pointArg), Object.assign({}, attrs, { borders: { strokeColor: attrs.strokeColor,
            strokeWidth: attrs.strokeWidth, dash: attrs.dash || 0 } }));
          obj.mbKind = 'polyline';
        } else if (kind === 'perpendicular' || kind === 'parallel') {
          need(2, kind === 'parallel' ? 'Parallele(C, d)' : 'Perpendiculaire(C, d)');
          obj = board.create(kind, [get(args[1], 'line'), pointArg(args[0])], Object.assign(attrs, { dash: style.dash || 0 }));
          obj.mbKind = 'line';
        } else if (kind === 'perpbisector') {
          need(1, 'Mediatrice(A, B) ou Mediatrice(s)');
          var s1 = args.length === 1 ? get(args[0], 'segment') : null;
          var P1 = s1 ? s1.point1 : pointArg(args[0]), P2 = s1 ? s1.point2 : pointArg(args[1]);
          var base = board.create('line', [P1, P2], { visible: false });
          obj = board.create('perpendicular', [base, board.create('midpoint', [P1, P2], { visible: false, name: '' })], attrs);
          obj.mbKind = 'line';
        } else if (kind === 'anglebisector') {
          need(3, 'Bissectrice(A, B, C) — angle de sommet B');
          obj = board.create('bisector', [pointArg(args[0]), pointArg(args[1]), pointArg(args[2])], attrs);
          obj.mbKind = 'line';
        } else if (kind === 'tangent') {
          need(2, 'Tangente(f, a) ou Tangentes(P, c)');
          var first = /^\(/.test(args[0].trim()) ? null : get(args[0]);
          if (first && first.mbKind === 'curve') {
            var f = first, at = value(args[1]), slope = M.derivative(f.mbFn, 1);
            if (!isFinite(f.mbFn(at())) || !isFinite(slope(at()))) throw new Error('Pas de tangente en ce point.');
            obj = board.create('line', [[function () { return at(); }, function () { return f.mbFn(at()); }],
              [function () { return at() + 1; }, function () { return f.mbFn(at()) + slope(at()); }]],
              Object.assign(attrs, { strokeColor: style.strokeColor || '#e03131' }));
            obj.mbKind = 'line';
          } else {
            var from = pointArg(args[0]), round1 = get(args[1], 'circle');
            obj = board.create('tangentto', [round1, from, 0], attrs);
            obj.mbKind = 'line';
            var other = board.create('tangentto', [round1, from, 1], Object.assign({}, attrs, { name: name ? name + "'" : '' }));
            other.mbKind = 'line';
            if (name) extra.push([name + "'", other]);
          }
        } else if (kind === 'vertical') {
          need(1, 'Verticale(a)');
          var x0 = value(args[0]);
          obj = board.create('line', [[function () { return x0(); }, 0], [function () { return x0(); }, 1]],
            Object.assign(attrs, { dash: style.dash === undefined ? 2 : style.dash, strokeColor: style.strokeColor || '#e03131' }));
          obj.mbKind = 'line';
        } else if (kind === 'polygon' || kind === 'regular') {
          var fill = { fillOpacity: style.fillOpacity !== undefined ? style.fillOpacity : 0.12, fillColor: style.fillColor || '#4dabf7',
            borders: { strokeColor: style.strokeColor || '#343a40', strokeWidth: style.strokeWidth || 2, dash: style.dash || 0,
              strokeOpacity: style.strokeOpacity !== undefined ? style.strokeOpacity : 1, visible: style.visible !== false } };
          if (kind === 'polygon') {
            var pts = args.map(pointArg);
            if (pts.length < 3) throw new Error('Il faut au moins trois points.');
            obj = board.create('polygon', pts, Object.assign(attrs, fill));
          } else {
            need(3, 'PolygoneRegulier(A, B, n)');
            var sides = number(args[2]);
            if (!(sides >= 3 && sides <= 30 && Math.round(sides) === sides)) throw new Error('Nombre de sommets : un entier de 3 à 30.');
            obj = board.create('regularpolygon', [pointArg(args[0]), pointArg(args[1]), sides],
              Object.assign(attrs, fill, { vertices: { withLabel: false, size: 2, fixed: true, strokeColor: '#495057', fillColor: '#495057' } }));
          }
          obj.mbKind = 'polygon';
        } else if (kind === 'circle') {
          need(2, 'Cercle(O, A), Cercle(O, r) ou Cercle(A, B, C)');
          var noFill = Object.assign(attrs, { fillOpacity: 0 });
          if (args.length >= 3) {
            obj = board.create('circumcircle', [pointArg(args[0]), pointArg(args[1]), pointArg(args[2])],
              Object.assign(noFill, { center: { visible: false } }));
          } else {
            var through = /^[A-Za-z][\w']*$/.test(args[1].trim()) && env[args[1].trim()] && env[args[1].trim()].mbKind === 'point';
            obj = board.create('circle', [pointArg(args[0]), through ? pointArg(args[1]) : value(args[1])], noFill);
          }
          obj.mbKind = 'circle';
        } else if (kind === 'compass') {
          need(2, 'Compas(A, B, C) ou Compas(s, C)');
          var r1 = args.length >= 3 ? pointArg(args[0]) : null, r2 = args.length >= 3 ? pointArg(args[1]) : null;
          var seg = args.length >= 3 ? null : get(args[0], 'segment');
          var radius = seg ? function () { return seg.L(); } : function () { return r1.Dist(r2); };
          obj = board.create('circle', [pointArg(args[args.length - 1]), radius], Object.assign(attrs, { fillOpacity: 0 }));
          obj.mbKind = 'circle';
        } else if (['semicircle', 'arc', 'arc3', 'sector', 'sector3'].indexOf(kind) >= 0) {
          var count = kind === 'semicircle' ? 2 : 3;
          need(count, kind === 'semicircle' ? 'DemiCercle(A, B)' : kind === 'arc' ? 'Arc(O, A, B)' : kind === 'sector' ? 'Secteur(O, A, B)' : 'ArcPar3Points(A, B, C)');
          var element = { semicircle: 'semicircle', arc: 'arc', arc3: 'circumcirclearc', sector: 'sector', sector3: 'circumcirclesector' }[kind];
          var isSector = kind === 'sector' || kind === 'sector3';
          obj = board.create(element, args.slice(0, count).map(pointArg), Object.assign(attrs, isSector
            ? { fillColor: style.fillColor || '#ffd43b', fillOpacity: 0.3 } : { fillOpacity: 0 }, { center: { visible: false } }));
          obj.mbKind = 'arc';
        } else if (kind === 'ellipse' || kind === 'hyperbola') {
          need(3, (kind === 'ellipse' ? 'Ellipse' : 'Hyperbole') + '(F1, F2, P)');
          obj = board.create(kind, [pointArg(args[0]), pointArg(args[1]), pointArg(args[2])], attrs);
          obj.mbKind = 'conic';
        } else if (kind === 'parabola') {
          need(2, 'Parabole(F, d) — foyer et directrice');
          obj = board.create('parabola', [pointArg(args[0]), get(args[1], 'line')], attrs);
          obj.mbKind = 'conic';
        } else if (kind === 'conic') {
          need(5, 'Conique(A, B, C, D, E)');
          obj = board.create('conic', args.slice(0, 5).map(pointArg), attrs);
          obj.mbKind = 'conic';
        } else if (kind === 'angle' || kind === 'anglesize') {
          need(3, kind === 'angle' ? 'Angle(A, B, C) — sommet B' : 'AngleMesure(A, B, 45) — sommet B');
          var a0 = pointArg(args[0]), vertex = pointArg(args[1]), a2;
          if (kind === 'anglesize') {
            var deg = value(args[2]), rot = function (x, y) {
              var t = deg() * Math.PI / 180, cx = vertex.X(), cy = vertex.Y();
              return [cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)];
            };
            var pname = primed(args[0].trim().replace(/[^\w']/g, '') || 'P');
            a2 = mapPoint(a0, rot, Object.assign({ name: pname, withLabel: true, fixed: true, label: { offset: [6, 6] } }, DEPENDENT_STYLE));
            a2.mbKind = 'point';
            extra.push([pname, a2]);
          } else {
            a2 = pointArg(args[2]);
          }
          var ang = obj = board.create('angle', [a0, vertex, a2], Object.assign(attrs, { radius: 0.8, fillColor: style.fillColor || '#ffd43b',
            fillOpacity: 0.4, withLabel: labelled !== false,
            name: function () { return ang ? shown(ang.Value() * 180 / Math.PI) + '°' : ''; } }));
          obj.mbKind = 'angle';
        } else if (['distance', 'length', 'perimeter', 'area', 'slope'].indexOf(kind) >= 0) {
          need(1, { distance: 'Distance(A, B)', length: 'Longueur(s)', perimeter: 'Perimetre(p)', area: 'Aire(p)', slope: 'Pente(d)' }[kind]);
          var label = function (o) { return o.mbName || ''; }, content, place;
          if (kind === 'distance') {
            need(2, 'Distance(A, B) ou Distance(A, d)');
            var D1 = pointArg(args[0]), D2 = get(args[1], 'point|line');
            if (D2.mbKind === 'point') {
              place = center([D1, D2]);
              content = function () { return label(D1) + label(D2) + ' = ' + shown(D1.Dist(D2)); };
            } else {
              place = function () { return [D1.X() + 0.15, D1.Y() + 0.15]; };
              content = function () {
                var x1 = D2.point1.X(), y1 = D2.point1.Y(), dx = D2.point2.X() - x1, dy = D2.point2.Y() - y1;
                return 'd(' + label(D1) + ', ' + label(D2) + ') = ' + shown(Math.abs(dx * (D1.Y() - y1) - dy * (D1.X() - x1)) / Math.sqrt(dx * dx + dy * dy)); };
            }
          } else if (kind === 'length') {
            var L1 = get(args[0], 'segment|vector|polyline');
            place = L1.point1 ? center([L1.point1, L1.point2]) : center(L1.vertices);
            content = function () {
              var total = L1.point1 ? L1.L() : L1.borders.reduce(function (s, b) { return s + b.L(); }, 0);
              return (label(L1) ? label(L1) + ' = ' : '') + shown(total); };
          } else if (kind === 'slope') {
            var d1 = get(args[0], 'line');
            try { board.create('slopetriangle', [d1, d1.point1], { strokeColor: '#868e96', fillOpacity: 0.08, withLabel: false,
              toppoint: { visible: false }, basepoint: { visible: false }, baseline: { visible: false } }); } catch (e) { /* triangle facultatif */ }
            place = function () { return [d1.point1.X() + 1.1, d1.point1.Y() + 0.1]; };
            content = function () {
              var dx = d1.point2.X() - d1.point1.X();
              return 'pente = ' + (Math.abs(dx) < 1e-12 ? '∞' : shown((d1.point2.Y() - d1.point1.Y()) / dx)); };
          } else {
            var shape = get(args[0], 'polygon|circle');
            place = shape.mbKind === 'circle' ? function () { return [shape.center.X(), shape.center.Y()]; } : center(vertices(shape));
            content = function () {
              var v = kind === 'area' ? (shape.mbKind === 'circle' ? Math.PI * Math.pow(shape.Radius(), 2) : Math.abs(shape.Area()))
                : (shape.mbKind === 'circle' ? 2 * Math.PI * shape.Radius() : shape.Perimeter());
              return (kind === 'area' ? 'Aire = ' : 'Périmètre = ') + shown(v); };
          }
          obj = measure(place, content, style);
          obj.mbKind = 'text';
        } else if (['reflect', 'rotate', 'translate', 'dilate'].indexOf(kind) >= 0) {
          need(2, { reflect: 'Symetrie(objet, d) ou Symetrie(objet, O)', rotate: 'Rotation(objet, O, angle)',
            translate: 'Translation(objet, u)', dilate: 'Homothetie(objet, O, k)' }[kind]);
          var src = get(args[0]), map, scale = null;
          if (kind === 'reflect') {
            var mirror = get(args[1], 'point|line');
            map = mirror.mbKind === 'point'
              ? function (x, y) { return [2 * mirror.X() - x, 2 * mirror.Y() - y]; } : reflectOver(mirror);
          } else if (kind === 'rotate') {
            need(3, 'Rotation(objet, O, angle)');
            var O = pointArg(args[1]), turnBy = value(args[2]);
            map = function (x, y) {
              var t = turnBy() * Math.PI / 180, cx = O.X(), cy = O.Y();
              return [cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)];
            };
          } else if (kind === 'translate') {
            var V1, V2;
            if (args.length >= 3) { V1 = pointArg(args[1]); V2 = pointArg(args[2]); } else {
              var u = get(args[1], 'vector'); V1 = u.point1; V2 = u.point2;
            }
            map = function (x, y) { return [x + V2.X() - V1.X(), y + V2.Y() - V1.Y()]; };
          } else {
            need(3, 'Homothetie(objet, O, k)');
            var H = pointArg(args[1]), ratio = value(args[2]);
            scale = ratio;
            map = function (x, y) { return [H.X() + ratio() * (x - H.X()), H.Y() + ratio() * (y - H.Y())]; };
          }
          obj = image(src, map, scale, attrs, pointAttrs({}));
        } else if (kind === 'text') {
          need(2, 'Texte((x, y), "légende")');
          var anchor = pointArg(args[0]);
          var caption = args.slice(1).join(', ').replace(/^["«\s]+|["»\s]+$/g, '');
          obj = board.create('text', [function () { return anchor.X() + 0.1; }, function () { return anchor.Y() + 0.1; }, caption],
            { fontSize: 16, strokeColor: style.strokeColor || '#212529', fixed: true, visible: style.visible !== false });
          obj.mbKind = 'text';
        } else if (kind === 'slider') {
          need(2, 'a = Curseur(min, max, pas, valeur)');
          if (!name) throw new Error('Un curseur a besoin d’un nom : a = Curseur(0, 5).');
          var lo = number(args[0]), hi = number(args[1]), step = args[2] !== undefined ? number(args[2]) : 0;
          var start0 = args[3] !== undefined ? number(args[3]) : lo;
          if (!(hi > lo)) throw new Error('Curseur : le maximum doit dépasser le minimum.');
          if (!(step >= 0)) throw new Error('Curseur : le pas doit être positif.');
          var box = board.getBoundingBox(), w = box[2] - box[0], h = box[1] - box[3], row = box[1] - h * (0.07 + 0.08 * sliders++);
          obj = board.create('slider', [[box[0] + w * 0.04, row], [box[0] + w * 0.3, row], [lo, Math.min(hi, Math.max(lo, start0)), hi]],
            Object.assign({ name: name, snapWidth: step || -1, withTicks: false, fixed: true, precision: 2,
              label: { fontSize: 13, strokeColor: '#212529' }, point1: { frozen: true }, point2: { frozen: true },
              baseline: { strokeColor: '#adb5bd' }, highline: { strokeColor: style.strokeColor || '#1971c2' },
              strokeColor: style.strokeColor || '#1971c2', fillColor: style.fillColor || '#1971c2' }, style.visible === false ? { visible: false } : {}));
          obj.mbKind = 'slider';
          rewrites.push({ el: obj, line: index, text: function (s) {
            return name + ' = Curseur(' + args[0].trim() + ', ' + args[1].trim() + ', ' + (args[2] !== undefined ? args[2].trim() : '0') + ', ' + roundTo(s.Value(), 2) + ')'; } });
        }
        if (obj) {
          obj.mbName = name; obj.mbLine = index;
          if (name) env[name] = obj;
        }
        extra.forEach(function (pair) { pair[1].mbName = pair[0]; pair[1].mbLine = index; env[pair[0]] = pair[1]; });
      } catch (error) {
        errors.push({ line: index + 1, message: error.message || String(error) });
      }
    });
    return { errors: errors, objects: env, rewrites: rewrites };
  }

  function boardAttributes(view, interactive) {
    return { boundingbox: [view.xmin, view.ymax, view.xmax, view.ymin], axis: view.axes !== false,
      grid: view.grid !== false, showNavigation: false, showCopyright: false, keepAspectRatio: false,
      pan: { enabled: !!interactive }, zoom: { enabled: !!interactive, wheel: !!interactive, needShift: false },
      defaultAxes: { x: { ticks: { label: { fontSize: 12 } } }, y: { ticks: { label: { fontSize: 12 } } } } };
  }

  function geometryToSvg(model) {
    var JXG = root.JXG;
    if (!JXG) return Promise.reject(new Error('JSXGraph indisponible.'));
    JXG.Options.text.display = 'internal';
    var width = model.width || 480, height = model.height || 360;
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + width + 'px;height:' + height + 'px;';
    host.id = 'mbOffscreen' + Math.random().toString(36).slice(2);
    document.body.appendChild(host);
    try {
      var board = JXG.JSXGraph.initBoard(host.id, boardAttributes(model.view || { xmin: -5, xmax: 5, ymin: -4, ymax: 4 }, false));
      var result = buildGeometry(board, model.script || '', { interactive: false });
      board.update();
      var svg = board.renderer.svgRoot.cloneNode(true);
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.setAttribute('width', width);
      svg.setAttribute('height', height);
      svg.style.background = '#ffffff';
      var bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      bg.setAttribute('width', '100%'); bg.setAttribute('height', '100%'); bg.setAttribute('fill', '#ffffff');
      bg.setAttribute('stroke', '#ced4da');
      svg.insertBefore(bg, svg.firstChild);
      var text = new XMLSerializer().serializeToString(svg);
      JXG.JSXGraph.freeBoard(board);
      return Promise.resolve({ svg: text, width: width, height: height, errors: result.errors });
    } catch (error) {
      return Promise.reject(error);
    } finally {
      host.remove();
    }
  }

  /* ---------------- Travail à rendre : zone de réponse, marque de correction ---------------- */
  function xml(text) {
    return String(text == null ? '' : text).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function decimal(value) { return String(Math.round((Number(value) || 0) * 100) / 100).replace('.', ','); }
  function zoneTitle(model) {
    var points = Number(model.points) || 0;
    return [model.label || '', points ? decimal(points) + (points > 1 ? ' pts' : ' pt') : ''].filter(Boolean).join(' · ');
  }
  function zoneSvg(model) {
    var w = Math.max(10, Math.round(model.width || 200)), h = Math.max(10, Math.round(model.height || 80));
    var title = zoneTitle(model), tagW = title ? Math.round(title.length * 7.4 + 16) : 0;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
      '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="6" fill="rgba(36,86,179,0.04)" stroke="#2456b3" stroke-width="1.5" stroke-dasharray="7 5"/>' +
      (title ? '<rect x="1" y="1" width="' + Math.min(tagW, w - 2) + '" height="22" rx="6" fill="#2456b3"/>' +
        '<text x="8" y="16" font-family="system-ui, sans-serif" font-size="13" font-weight="600" fill="#ffffff">' + xml(title) + '</text>' : '') +
      '</svg>';
    return Promise.resolve({ svg: svg, width: w, height: h });
  }
  var MARK_STYLE = {
    ok: { color: '#2b8a3e', text: '✓' }, ko: { color: '#e03131', text: '✗' },
    half: { color: '#e8590c', text: '½' }, ask: { color: '#e8590c', text: '?' },
  };
  function markSvg(model) {
    var svg, w, h;
    if (model.mark === 'score') {
      var text = decimal(model.value) + (model.max ? ' / ' + decimal(model.max) : ' pt');
      w = Math.round(text.length * 10.5 + 22); h = 30;
      svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) +
        '" rx="14" fill="#fff5f5" stroke="#e03131" stroke-width="2"/><text x="' + (w / 2) + '" y="21" text-anchor="middle" font-family="system-ui, sans-serif" font-size="17" font-weight="700" fill="#c92a2a">' +
        xml(text) + '</text></svg>';
    } else {
      var style = MARK_STYLE[model.mark] || MARK_STYLE.ask;
      w = h = 40;
      svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><text x="20" y="31" text-anchor="middle" font-family="system-ui, sans-serif" font-size="32" font-weight="700" fill="' +
        style.color + '">' + style.text + '</text></svg>';
    }
    return Promise.resolve({ svg: svg, width: w, height: h });
  }

  /* ---------------- Modèle ↔ Fabric ---------------- */
  function renderSpecial(model) {
    if (model.type === 'math') return latexToSvg(model.latex || '', model.color, model.fontSize);
    if (model.type === 'zone') return zoneSvg(model);
    if (model.type === 'mark') return markSvg(model);
    return geometryToSvg(model);
  }

  function toFabric(model) {
    var fabric = root.fabric;
    var base = { id: model.id, z: model.z || 0 };
    if (SPECIAL[model.type]) {
      return renderSpecial(model).catch(function (error) {
        var fallback = '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="40"><rect width="220" height="40" fill="#fff5f5" stroke="#e03131"/>' +
          '<text x="8" y="25" font-family="sans-serif" font-size="13" fill="#c92a2a">Formule à corriger</text></svg>';
        return { svg: fallback, width: 220, height: 40, error: error.message };
      }).then(function (rendered) {
        return fabric.FabricImage.fromURL(svgDataUrl(rendered.svg)).then(function (img) {
          var mb = {};
          Object.keys(model).forEach(function (k) { if (GEOMETRY_PROPS.indexOf(k) < 0 && k !== 'id' && k !== 'z' && k.charAt(0) !== '_') mb[k] = model[k]; });
          img.set(Object.assign({ left: model.left || 0, top: model.top || 0, scaleX: model.scaleX || 1, scaleY: model.scaleY || 1,
            angle: model.angle || 0, flipX: !!model.flipX, flipY: !!model.flipY, opacity: model.opacity === undefined ? 1 : model.opacity }, base));
          img.mb = mb;
          img.mbError = rendered.error || '';
          return img;
        });
      });
    }
    var data = Object.assign({}, model);
    Object.keys(data).forEach(function (k) { if (k.charAt(0) === '_') delete data[k]; });
    return fabric.util.enlivenObjects([data]).then(function (objects) {
      var obj = objects[0];
      obj.set(base);
      return obj;
    });
  }

  function fromFabric(obj) {
    if (obj.mb && SPECIAL[obj.mb.type]) {
      var model = Object.assign({ id: obj.id, z: obj.z || 0 }, obj.mb);
      GEOMETRY_PROPS.forEach(function (k) { model[k] = obj[k]; });
      if (model.type === 'zone') {
        model.width = Math.max(10, Math.round((obj.mb.width || obj.width) * (obj.scaleX || 1)));
        model.height = Math.max(10, Math.round((obj.mb.height || obj.height) * (obj.scaleY || 1)));
        model.scaleX = 1; model.scaleY = 1;
      }
      return round(model);
    }
    var data = obj.toObject(['id', 'z']);
    data.type = TYPE_MAP[data.type] || String(data.type).toLowerCase();
    delete data.version;
    return round(data);
  }

  function round(model) {
    Object.keys(model).forEach(function (k) {
      if (typeof model[k] === 'number') model[k] = Math.round(model[k] * 1000) / 1000;
    });
    return model;
  }

  MB.Render = {
    mathjax: mathjax, latexToSvg: latexToSvg, vartableLatex: vartableLatex, buildGeometry: buildGeometry,
    boardAttributes: boardAttributes, geometryToSvg: geometryToSvg, toFabric: toFabric, fromFabric: fromFabric,
    svgDataUrl: svgDataUrl, SPECIAL: SPECIAL, TYPE_MAP: TYPE_MAP, decimal: decimal,
    scriptEntries: scriptEntries, mentions: mentions, COMMANDS: COMMANDS,
  };
})(window);

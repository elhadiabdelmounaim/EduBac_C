/* Tableau mathématique — outils de construction à la GeoGebra dans la fenêtre « Figure et courbe ».
 *
 * On choisit un outil, puis on clique sur la figure : chaque construction devient une ligne
 * du script (« M = Milieu(A, B) »), si bien que la figure reste dynamique (déplacer A déplace
 * tout ce qui en dépend) et que le script reste lisible et modifiable à la main.
 * Clic dans le vide = nouveau point ; clic sur une droite ou un cercle = point sur l'objet.
 * Échap annule la sélection en cours, puis revient à l'outil Déplacer.
 */
(function (root) {
  'use strict';
  var MB = root.MB = root.MB || {};
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Icônes (24 × 24) ---------- */
  function pt(x, y) { return '<circle cx="' + x + '" cy="' + y + '" r="2.3" class="p"/>'; }
  function ln(x1, y1, x2, y2, extra) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"' + (extra || '') + '/>'; }
  function ci(x, y, r, extra) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"' + (extra || '') + '/>'; }
  function pa(d, extra) { return '<path d="' + d + '"' + (extra || '') + '/>'; }
  function tx(x, y, s) { return '<text x="' + x + '" y="' + y + '">' + s + '</text>'; }
  var DASH = ' stroke-dasharray="2 2"', FILL = ' class="f"';
  var ICONS = {
    move: pa('M6 3l12 9-5.2 1 3 6.5-2.3 1-3-6.5L6 18z', ' class="solid"'),
    pan: pa('M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3'),
    zoomin: ci(10, 10, 6) + ln(14.5, 14.5, 20, 20) + ln(7, 10, 13, 10) + ln(10, 7, 10, 13),
    zoomout: ci(10, 10, 6) + ln(14.5, 14.5, 20, 20) + ln(7, 10, 13, 10),
    point: pt(11, 13) + tx(14, 10, 'A'),
    pointon: ci(12, 12, 8) + pt(12, 4),
    intersect: ln(3, 5, 21, 19) + ln(3, 19, 21, 5) + pt(12, 12),
    midpoint: ln(3, 12, 21, 12) + pt(3, 12) + pt(21, 12) + ci(12, 12, 2.3, ' class="q"'),
    line: ln(2, 18, 22, 6) + pt(7, 15) + pt(17, 9),
    segment: ln(5, 17, 19, 7) + pt(5, 17) + pt(19, 7),
    segmentlength: ln(4, 16, 20, 16) + pt(4, 16) + pt(20, 16) + tx(9, 12, '3'),
    ray: ln(5, 17, 22, 5) + pt(5, 17) + pt(13, 11.3),
    vector: ln(5, 18, 18, 7) + pa('M18 7l-5 1M18 7l-1.5 4.8') + pt(5, 18),
    polyline: pa('M3 18 8 7l6 8 7-10') + pt(3, 18) + pt(8, 7) + pt(14, 15) + pt(21, 5),
    perpendicular: ln(3, 17, 21, 17) + ln(12, 3, 12, 21) + pa('M12 13h4v4') + pt(12, 6),
    parallel: ln(3, 17, 21, 9) + ln(3, 11, 21, 3) + pt(12, 7),
    perpbisector: ln(4, 15, 20, 15) + pt(4, 15) + pt(20, 15) + ln(12, 3, 12, 21, DASH),
    anglebisector: ln(4, 19, 21, 19) + ln(4, 19, 14, 3) + ln(4, 19, 21, 9, DASH),
    tangents: ci(15, 13, 5) + ln(2, 6, 21, 9) + ln(2, 6, 14, 21) + pt(2, 6),
    polygon: pa('M4 18 7 6l12 3 2 9z', FILL) + pt(4, 18) + pt(7, 6) + pt(19, 9) + pt(21, 18),
    regular: pa('M8 4h8l4 8-4 8H8l-4-8z', FILL) + pt(8, 20) + pt(16, 20),
    circle2: ci(12, 12, 8) + pt(12, 12) + pt(20, 12),
    circleR: ci(12, 12, 8) + pt(12, 12) + ln(12, 12, 20, 12) + tx(13, 10, 'r'),
    compass: ci(14, 14, 7, DASH) + ln(3, 4, 11, 4) + pt(3, 4) + pt(11, 4) + pt(14, 14),
    circle3: ci(12, 12, 8) + pt(4, 12) + pt(17, 6) + pt(16, 19),
    semicircle: pa('M4 15a8 8 0 0 1 16 0') + ln(4, 15, 20, 15, DASH) + pt(4, 15) + pt(20, 15),
    arc: pa('M20 14a8 8 0 0 0-12-7') + pt(12, 14) + pt(20, 14) + pt(8, 7),
    arc3: pa('M3 15a9 9 0 0 1 18 0') + pt(3, 15) + pt(12, 6) + pt(21, 15),
    sector: pa('M12 14h8a8 8 0 0 0-12-7z', FILL) + pt(12, 14),
    sector3: pa('M12 15 3 15a9 9 0 0 1 18 0z', FILL) + pt(3, 15) + pt(12, 6) + pt(21, 15),
    ellipse: '<ellipse cx="12" cy="12" rx="9" ry="5.5"/>' + pt(7, 12) + pt(17, 12),
    hyperbola: pa('M3 4q6 8 0 16M21 4q-6 8 0 16') + pt(8, 12) + pt(16, 12),
    parabola: pa('M4 4q8 22 16 0') + ln(2, 21, 22, 21, DASH) + pt(12, 9),
    conic: '<ellipse cx="12" cy="12" rx="9" ry="6"/>' + pt(3, 12) + pt(12, 6) + pt(21, 12) + pt(12, 18) + pt(18.4, 7.8),
    angle: ln(4, 19, 21, 19) + ln(4, 19, 15, 5) + pa('M11 19a7 7 0 0 0-2.7-5.5') + tx(12, 16, 'α'),
    anglesize: ln(4, 19, 21, 19) + ln(4, 19, 15, 5) + pa('M11 19a7 7 0 0 0-2.7-5.5') + tx(13, 15, '°'),
    distance: ln(4, 14, 20, 14) + ln(4, 11, 4, 17) + ln(20, 11, 20, 17) + tx(7, 10, 'cm'),
    length: ln(4, 16, 20, 16) + pt(4, 16) + pt(20, 16) + tx(10, 12, 'ℓ'),
    area: pa('M4 18 7 6l12 3 2 9z', ' class="f2"') + tx(9, 15, 'A'),
    perimeter: pa('M4 18 7 6l12 3 2 9z') + tx(9, 15, 'P'),
    slope: ln(3, 20, 21, 4) + pa('M8 15.5h7v-6.2', DASH) + tx(16, 15, 'm'),
    reflectline: pa('M3 6l6 3-6 7z', FILL) + ln(12, 2, 12, 22, DASH) + pa('M21 6l-6 3 6 7z'),
    reflectpoint: pa('M3 4l6 2-3 6z', FILL) + pt(12, 12) + pa('M21 20l-6-2 3-6z'),
    rotate: pa('M3 14l5-8 4 7z', FILL) + pa('M14 20a7 7 0 0 0 6-8') + pa('M20 12l-2.5 2M20 12l1.6 2.6') + pt(12, 15),
    translate: pa('M3 16l4-6 4 6z', FILL) + pa('M13 10l4-6 4 6z') + ln(7, 12, 16, 7) + pa('M16 7l-3.5.4M16 7l-1.5 3'),
    dilate: pt(3, 20) + pa('M8 15l3-5 3 5z', FILL) + pa('M13 10l5-8 5 8z'),
    slider: ln(3, 12, 21, 12) + ci(10, 12, 3, ' class="solid"') + tx(3, 8, 'a'),
    text: tx(3, 16, 'ABC'),
    relation: tx(2, 15, 'a?b'),
  };
  function iconSvg(id) {
    return '<svg viewBox="0 0 24 24" class="mb-geo-icon" aria-hidden="true">' + (ICONS[id] || '') + '</svg>';
  }

  /* ---------- Outils ----------
   * steps : objets à choisir dans l'ordre (point, line, segment, vector, circle, path, shape, obj, any, curve).
   * make(names, values, picks) → corps de la commande ; ask : nombres ou texte demandés à la fin. */
  function cmd(name) { return function (n) { return name + '(' + n.join(', ') + ')'; }; }
  var GROUPS = [
    { label: 'Déplacer', tools: [
      { id: 'move', label: 'Déplacer', help: 'Glissez un point libre, un point sur objet ou un curseur.' },
      { id: 'pan', label: 'Déplacer la vue', help: 'Glissez le fond pour déplacer la vue ; molette pour zoomer.' },
      { id: 'zoomin', label: 'Agrandir', help: 'Cliquez à l’endroit à agrandir.' },
      { id: 'zoomout', label: 'Réduire', help: 'Cliquez à l’endroit à réduire.' },
    ] },
    { label: 'Points', tools: [
      { id: 'point', label: 'Point', steps: ['point'], help: 'Cliquez dans le vide (point libre) ou sur une ligne (point sur l’objet).' },
      { id: 'pointon', label: 'Point sur objet', steps: ['path'], prefix: 'POINT', help: 'Cliquez sur une droite, un cercle ou une courbe.',
        make: function (n, v, picks) { return 'PointSur(' + n[0] + ', ' + coord(picks[0].at[0]) + ', ' + coord(picks[0].at[1]) + ')'; } },
      { id: 'intersect', label: 'Intersection', steps: ['path', 'path'], prefix: 'POINT', help: 'Cliquez sur deux objets (ou directement sur leur croisement).' },
      { id: 'midpoint', label: 'Milieu ou centre', steps: ['point|segment|circle'], prefix: 'POINT',
        help: 'Cliquez sur deux points, un segment (milieu) ou un cercle (centre).' },
    ] },
    { label: 'Droites', tools: [
      { id: 'line', label: 'Droite', steps: ['point', 'point'], prefix: 'd', make: cmd('Droite'), help: 'Droite passant par deux points.' },
      { id: 'segment', label: 'Segment', steps: ['point', 'point'], prefix: 's', make: cmd('Segment'), help: 'Segment entre deux points.' },
      { id: 'segmentlength', label: 'Segment de longueur donnée', steps: ['point'], prefix: 's',
        ask: [{ label: 'Longueur', value: '3' }], make: function (n, v) { return 'SegmentLongueur(' + n[0] + ', ' + v[0] + ')'; },
        help: 'Cliquez l’origine, puis donnez la longueur.' },
      { id: 'ray', label: 'Demi-droite', steps: ['point', 'point'], prefix: 'r', make: cmd('DemiDroite'), help: 'Origine, puis un point de la demi-droite.' },
      { id: 'vector', label: 'Vecteur', steps: ['point', 'point'], prefix: 'u', make: cmd('Vecteur'), help: 'Origine, puis extrémité.' },
      { id: 'polyline', label: 'Ligne brisée', multi: 2, prefix: 'l', make: cmd('LigneBrisee'),
        help: 'Cliquez les sommets ; recliquez le dernier (ou Entrée) pour finir.' },
    ] },
    { label: 'Constructions', tools: [
      { id: 'perpendicular', label: 'Perpendiculaire', steps: ['point', 'line'], prefix: 'd', make: cmd('Perpendiculaire'),
        help: 'Un point et une droite (dans n’importe quel ordre).' },
      { id: 'parallel', label: 'Parallèle', steps: ['point', 'line'], prefix: 'd', make: cmd('Parallele'),
        help: 'Un point et une droite (dans n’importe quel ordre).' },
      { id: 'perpbisector', label: 'Médiatrice', steps: ['point|segment'], prefix: 'd', help: 'Deux points ou un segment.' },
      { id: 'anglebisector', label: 'Bissectrice', steps: ['point', 'point', 'point'], prefix: 'd', make: cmd('Bissectrice'),
        help: 'Trois points : le sommet de l’angle en deuxième.' },
      { id: 'tangents', label: 'Tangentes', steps: ['point|curve', 'circle|curve'], prefix: 't',
        help: 'Un point puis un cercle ; ou une fonction (on donne l’abscisse).' },
    ] },
    { label: 'Polygones', tools: [
      { id: 'polygon', label: 'Polygone', multi: 3, close: true, prefix: 'p', make: cmd('Polygone'),
        help: 'Cliquez les sommets, puis de nouveau le premier pour fermer.' },
      { id: 'regular', label: 'Polygone régulier', steps: ['point', 'point'], prefix: 'p', ask: [{ label: 'Nombre de sommets', value: '4' }],
        make: function (n, v) { return 'PolygoneRegulier(' + n[0] + ', ' + n[1] + ', ' + v[0] + ')'; }, help: 'Deux sommets consécutifs, puis le nombre de sommets.' },
    ] },
    { label: 'Cercles', tools: [
      { id: 'circle2', label: 'Cercle (centre, point)', steps: ['point', 'point'], prefix: 'c', make: cmd('Cercle'), help: 'Le centre, puis un point du cercle.' },
      { id: 'circleR', label: 'Cercle (centre, rayon)', steps: ['point'], prefix: 'c', ask: [{ label: 'Rayon', value: '2' }],
        make: function (n, v) { return 'Cercle(' + n[0] + ', ' + v[0] + ')'; }, help: 'Le centre, puis le rayon (nombre, curseur ou segment).' },
      { id: 'compass', label: 'Compas', steps: ['point|segment', 'point'], prefix: 'c',
        help: 'Le rayon (segment, ou deux points), puis le centre.' },
      { id: 'circle3', label: 'Cercle par trois points', steps: ['point', 'point', 'point'], prefix: 'c', make: cmd('Cercle'), help: 'Trois points du cercle.' },
      { id: 'semicircle', label: 'Demi-cercle', steps: ['point', 'point'], prefix: 'arc', make: cmd('DemiCercle'), help: 'Les deux extrémités du diamètre.' },
      { id: 'arc', label: 'Arc (centre, deux points)', steps: ['point', 'point', 'point'], prefix: 'arc', make: cmd('Arc'), help: 'Le centre, le début, puis la fin (sens direct).' },
      { id: 'arc3', label: 'Arc par trois points', steps: ['point', 'point', 'point'], prefix: 'arc', make: cmd('ArcPar3Points'), help: 'Début, un point de l’arc, fin.' },
      { id: 'sector', label: 'Secteur (centre, deux points)', steps: ['point', 'point', 'point'], prefix: 'sec', make: cmd('Secteur'), help: 'Le centre, le début, puis la fin.' },
      { id: 'sector3', label: 'Secteur par trois points', steps: ['point', 'point', 'point'], prefix: 'sec', make: cmd('SecteurPar3Points'), help: 'Début, un point de l’arc, fin.' },
    ] },
    { label: 'Coniques', tools: [
      { id: 'ellipse', label: 'Ellipse', steps: ['point', 'point', 'point'], prefix: 'co', make: cmd('Ellipse'), help: 'Les deux foyers, puis un point de l’ellipse.' },
      { id: 'hyperbola', label: 'Hyperbole', steps: ['point', 'point', 'point'], prefix: 'co', make: cmd('Hyperbole'), help: 'Les deux foyers, puis un point.' },
      { id: 'parabola', label: 'Parabole', steps: ['point', 'line'], prefix: 'co', make: cmd('Parabole'), help: 'Le foyer et la directrice.' },
      { id: 'conic', label: 'Conique par cinq points', steps: ['point', 'point', 'point', 'point', 'point'], prefix: 'co', make: cmd('Conique'), help: 'Cinq points.' },
    ] },
    { label: 'Mesures', tools: [
      { id: 'angle', label: 'Angle', steps: ['point', 'point', 'point'], prefix: 'ang', make: cmd('Angle'), help: 'Trois points, le sommet en deuxième (sens direct).' },
      { id: 'anglesize', label: 'Angle de mesure donnée', steps: ['point', 'point'], prefix: 'ang', ask: [{ label: 'Angle (°)', value: '45' }],
        make: function (n, v) { return 'AngleMesure(' + n[0] + ', ' + n[1] + ', ' + v[0] + ')'; }, help: 'Un point d’un côté, le sommet, puis la mesure.' },
      { id: 'distance', label: 'Distance ou longueur', steps: ['point|segment|vector|polyline', 'point|line'], prefix: 'm',
        help: 'Deux points, un point et une droite, ou un segment.' },
      { id: 'area', label: 'Aire', steps: ['shape'], prefix: 'm', make: cmd('Aire'), help: 'Cliquez un polygone ou un cercle.' },
      { id: 'perimeter', label: 'Périmètre', steps: ['shape'], prefix: 'm', make: cmd('Perimetre'), help: 'Cliquez un polygone ou un cercle.' },
      { id: 'slope', label: 'Pente', steps: ['line'], prefix: 'm', make: cmd('Pente'), help: 'Cliquez une droite.' },
    ] },
    { label: 'Transformations', tools: [
      { id: 'reflectline', label: 'Symétrie axiale', steps: ['obj', 'line'], prefix: 'IMAGE', make: cmd('Symetrie'), help: 'L’objet, puis l’axe.' },
      { id: 'reflectpoint', label: 'Symétrie centrale', steps: ['obj', 'point'], prefix: 'IMAGE', make: cmd('Symetrie'), help: 'L’objet, puis le centre.' },
      { id: 'rotate', label: 'Rotation', steps: ['obj', 'point'], prefix: 'IMAGE', ask: [{ label: 'Angle (°, sens direct)', value: '90' }],
        make: function (n, v) { return 'Rotation(' + n[0] + ', ' + n[1] + ', ' + v[0] + ')'; }, help: 'L’objet, le centre, puis l’angle.' },
      { id: 'translate', label: 'Translation', steps: ['obj', 'vector'], prefix: 'IMAGE', make: cmd('Translation'), help: 'L’objet, puis le vecteur.' },
      { id: 'dilate', label: 'Homothétie', steps: ['obj', 'point'], prefix: 'IMAGE', ask: [{ label: 'Rapport k', value: '2' }],
        make: function (n, v) { return 'Homothetie(' + n[0] + ', ' + n[1] + ', ' + v[0] + ')'; }, help: 'L’objet, le centre, puis le rapport.' },
    ] },
    { label: 'Objets', tools: [
      { id: 'slider', label: 'Curseur', place: true, prefix: 'SLIDER',
        ask: [{ label: 'Min', value: '-5' }, { label: 'Max', value: '5' }, { label: 'Pas', value: '0.1' }],
        make: function (n, v) { return 'Curseur(' + v[0] + ', ' + v[1] + ', ' + v[2] + ', 1)'; },
        help: 'Cliquez la figure, puis réglez le curseur. Utilisez son nom ensuite : f(x) = a*x^2, Cercle(A, a)…' },
      { id: 'text', label: 'Texte', place: true, prefix: 'txt', ask: [{ label: 'Texte', value: '', text: true }],
        make: function (n, v, picks) { return 'Texte((' + coord(picks[0].at[0]) + ', ' + coord(picks[0].at[1]) + '), "' + v[0].replace(/"/g, '“') + '")'; },
        help: 'Cliquez où écrire, puis tapez le texte.' },
      { id: 'relation', label: 'Relation', steps: ['any', 'any'], help: 'Deux objets : parallèles, perpendiculaires, égaux, appartenance…' },
    ] },
    { label: 'Édition', tools: [
      { id: 'showhide', label: 'Afficher / cacher l’objet', steps: ['any'], icon: 'bi-eye-slash', help: 'Les objets cachés apparaissent en transparence avec cet outil.' },
      { id: 'showlabel', label: 'Afficher / cacher le nom', steps: ['any'], icon: 'bi-tag', help: 'Cliquez un objet.' },
      { id: 'color', label: 'Couleur', steps: ['any'], icon: 'bi-palette', help: 'Choisissez la couleur à droite, puis cliquez les objets.' },
      { id: 'delete', label: 'Supprimer', steps: ['any'], icon: 'bi-trash', help: 'Supprime l’objet et tout ce qui en dépend.' },
    ] },
  ];
  var TOOLS = {};
  GROUPS.forEach(function (g) { g.tools.forEach(function (t) { t.group = g; TOOLS[t.id] = t; }); g.current = g.tools[0]; });

  var state = { tool: 'move', picks: [], env: {}, result: null, board: null, history: [], open: null };

  function coord(v) {
    var near = Math.round(v);
    return String(Math.abs(v - near) < 0.15 ? near : Math.round(v * 10) / 10);
  }
  function script() { return $('mbGeoScript').value; }
  function setScript(text) { $('mbGeoScript').value = text; }
  function rebuild() { if (MB.Panels && MB.Panels.geoRebuild) MB.Panels.geoRebuild(); }
  function hint(text, isError) {
    var el = $('mbGeoHint');
    el.textContent = text;
    el.classList.toggle('is-error', !!isError);
  }
  function toolHint() {
    var tool = TOOLS[state.tool], need = tool.multi ? '' : tool.steps ? ' (' + state.picks.length + ' / ' + tool.steps.length + ')' : '';
    hint(tool.label + need + ' — ' + tool.help);
  }

  /* ---------- Noms automatiques ---------- */
  function usedNames() {
    var used = {};
    MB.Render.scriptEntries(script()).forEach(function (e) { if (e.name) used[e.name] = true; });
    Object.keys(state.env).forEach(function (k) { used[k] = true; });
    return used;
  }
  function nextName(prefix, source) {
    var used = usedNames(), i, name;
    if (prefix === 'POINT') {
      for (i = 0; ; i++) {
        for (var c = 0; c < 26; c++) {
          name = String.fromCharCode(65 + c) + (i ? i : '');
          if (!used[name]) return name;
        }
      }
    }
    if (prefix === 'SLIDER') {
      var letters = 'abkmnqtvwz';
      for (i = 0; i < letters.length; i++) if (!used[letters[i]]) return letters[i];
      prefix = 'a';
    }
    if (prefix === 'IMAGE') {
      if (source && source.mbKind === 'point') { name = source.mbName + "'"; while (used[name]) name += "'"; return name; }
      prefix = source ? { line: 'd', segment: 's', vector: 'u', circle: 'c', polygon: 'p' }[source.mbKind] || 'o' : 'o';
    }
    for (i = 1; ; i++) if (!used[prefix + i]) return prefix + i;
  }

  /* ---------- Modifications du script ---------- */
  function remember() {
    state.history.push(script());
    if (state.history.length > 100) state.history.shift();
    $('mbGeoUndo').disabled = false;
  }
  function addLine(text) {
    remember();
    var before = script().replace(/\s*$/, '');
    setScript((before ? before + '\n' : '') + text);
    var index = script().split('\n').length;            // numéro (1…) de la nouvelle ligne
    rebuild();
    var error = state.result && state.result.errors.filter(function (e) { return e.line === index; })[0];
    if (error) {                                         // valeur refusée : on revient en arrière
      setScript(state.history.pop());
      $('mbGeoUndo').disabled = !state.history.length;
      rebuild();
      hint(error.message, true);
      return false;
    }
    return true;
  }
  function styleWords(line) {
    var m = /\[([^\]]*)\]\s*$/.exec(line);
    return { base: m ? line.slice(0, m.index).replace(/\s*$/, '') : line.replace(/\s*$/, ''), words: m ? m[1].split(/[,\s]+/).filter(Boolean) : [] };
  }
  function editStyle(obj, change) {
    var lines = script().split('\n'), index = obj.mbLine;
    if (lines[index] === undefined) return;
    var parts = styleWords(lines[index]), words = change(parts.words.map(function (w) { return w.toLowerCase(); }));
    remember();
    lines[index] = parts.base + (words.length ? ' [' + words.join(' ') + ']' : '');
    setScript(lines.join('\n'));
    rebuild();
  }
  function without(words, list) { return words.filter(function (w) { return list.indexOf(w) < 0; }); }
  function removeObject(obj) {
    var gone = {}, lines = script().split('\n'), dropped = {};
    gone[obj.mbName] = true;
    dropped[obj.mbLine] = true;
    var changed = true;
    while (changed) {
      changed = false;
      // Tout ce qui est défini sur une ligne supprimée disparaît aussi (A' d'un angle donné…).
      Object.keys(state.env).forEach(function (k) { if (dropped[state.env[k].mbLine] && !gone[k]) { gone[k] = true; changed = true; } });
      MB.Render.scriptEntries(lines.join('\n')).forEach(function (e) {
        if (dropped[e.index] || !e.body) return;
        if (Object.keys(gone).some(function (n) { return MB.Render.mentions(e.body, n); })) {
          dropped[e.index] = true; changed = true;
          if (e.name) gone[e.name] = true;
        }
      });
    }
    remember();
    setScript(lines.filter(function (l, i) { return !dropped[i]; }).join('\n'));
    rebuild();
    var count = Object.keys(dropped).length;
    hint(count > 1 ? count + ' lignes supprimées (l’objet et ce qui en dépend).' : 'Objet supprimé.');
  }

  /* ---------- Sélection sur la figure ---------- */
  function kindMatches(obj, wanted) {
    var k = obj.mbKind;
    return wanted.split('|').some(function (w) {
      if (w === 'any') return true;
      if (w === 'line') return k === 'line' || k === 'segment' || k === 'vector';
      if (w === 'path') return ['line', 'segment', 'vector', 'circle', 'arc', 'conic', 'curve', 'polygon', 'polyline'].indexOf(k) >= 0;
      if (w === 'shape') return k === 'polygon' || (k === 'circle' && obj.elType !== 'arc');
      if (w === 'obj') return ['point', 'line', 'segment', 'vector', 'circle', 'polygon'].indexOf(k) >= 0;
      return k === w;
    });
  }
  var PRIORITY = { point: 0, slider: 1, text: 1, line: 2, segment: 2, vector: 2, polyline: 2, curve: 3, circle: 3, arc: 3, conic: 3, angle: 4, polygon: 5 };
  function hits(evt) {
    var found = [], seen = {};
    function add(obj) { if (obj && obj.mbName && state.env[obj.mbName] === obj && !seen[obj.mbName]) { seen[obj.mbName] = true; found.push(obj); } }
    state.board.getAllObjectsUnderMouse(evt).forEach(function (el) {
      if (el.mbName) return add(el);
      if (el.elType === 'text' && el.element) return add(el.element);              // étiquette d'un objet
      // Côté d'un polygone : on l'utilise comme segment (créé à la demande).
      Object.keys(state.env).forEach(function (k) {
        var poly = state.env[k];
        if (poly.mbKind === 'polygon' && poly.borders && poly.borders.indexOf(el) >= 0) found.push({ border: el, polygon: poly });
      });
    });
    var rank = function (o) { return o.mbKind in PRIORITY ? PRIORITY[o.mbKind] : 3; };
    found.sort(function (a, b) { return rank(a) - rank(b); });
    return found;
  }
  function nameOf(point) {
    var keys = Object.keys(state.env);
    for (var i = 0; i < keys.length; i++) if (state.env[keys[i]] === point) return keys[i];
    return '';
  }
  // Côté de polygone cliqué : devient « s = Segment(A, B) » si ses sommets ont un nom.
  function sideAsSegment(hit) {
    var a = nameOf(hit.border.point1), b = nameOf(hit.border.point2);
    if (!a || !b) return null;
    var existing = Object.keys(state.env).filter(function (k) {
      var o = state.env[k];
      return o.mbKind === 'segment' && ((o.point1 === hit.border.point1 && o.point2 === hit.border.point2) || (o.point1 === hit.border.point2 && o.point2 === hit.border.point1));
    })[0];
    if (existing) return existing;
    var name = nextName('s');
    return addLine(name + ' = Segment(' + a + ', ' + b + ')') ? name : null;
  }

  function stepsOf(tool) {
    if (tool.multi) return null;
    if (tool.id === 'midpoint') return state.picks.length && state.picks[0].kind === 'point' ? ['point', 'point'] : ['point|segment|circle'];
    if (tool.id === 'perpbisector') return state.picks.length && state.picks[0].kind === 'point' ? ['point', 'point'] : ['point|segment'];
    if (tool.id === 'compass') return state.picks.length && state.picks[0].kind === 'point' ? ['point', 'point', 'point'] : ['point|segment', 'point'];
    if (tool.id === 'tangents') return state.picks.length && state.picks[0].kind === 'curve' ? ['curve'] : ['point|curve', 'circle'];
    if (tool.id === 'distance') {
      var first = state.picks[0];
      return first && first.kind !== 'point' ? [first.kind] : ['point|segment|vector|polyline', 'point|line'];
    }
    return tool.steps;
  }

  function onDown(evt) {
    var tool = TOOLS[state.tool], board = state.board;
    if (!tool || state.tool === 'move' || state.tool === 'pan' || !$('mbGeoAsk').hidden) return;
    var at = board.getUsrCoordsOfMouse(evt);
    var found = hits(evt);
    setTimeout(function () { handle(tool, at, found); }, 0);   // jamais pendant l'événement JSXGraph
  }

  function handle(tool, at, found) {
    if (state.tool === 'zoomin' || state.tool === 'zoomout') {
      state.board[state.tool === 'zoomin' ? 'zoomIn' : 'zoomOut'](at[0], at[1]);
      return;
    }
    if (tool.place) { state.picks = [{ at: at }]; return finish(tool); }

    var steps = stepsOf(tool) || [], picked = null;
    // Sélection d'un objet existant : la première étape libre qui l'accepte.
    var open = steps.map(function (s, i) { return i; }).filter(function (i) { return !state.picks[i]; });
    if (tool.multi) open = [state.picks.length];
    var wantedAt = function (i) { return tool.multi ? 'point' : steps[i]; };
    for (var h = 0; h < found.length && !picked; h++) {
      var hit = found[h];
      for (var j = 0; j < open.length; j++) {
        var wanted = wantedAt(open[j]);
        if (hit.border) {
          if (/segment|line|path|obj|any/.test(wanted) && !/^point$/.test(wanted)) {
            var seg = sideAsSegment(hit);
            if (seg) { picked = { slot: open[j], name: seg, kind: 'segment' }; break; }
          }
          continue;
        }
        if (kindMatches(hit, wanted)) { picked = { slot: open[j], name: hit.mbName, kind: hit.mbKind, obj: hit }; break; }
      }
    }
    if (tool.multi && picked) {
      var names = state.picks.map(function (p) { return p.name; });
      if (tool.close && names.length >= tool.multi && picked.name === names[0]) return finish(tool);
      if (!tool.close && names.length >= tool.multi && picked.name === names[names.length - 1]) return finish(tool);
      if (names.indexOf(picked.name) >= 0) return;
    }
    if (!picked) {
      // Rien d'adapté sous la souris : nouveau point si une étape « point » est libre.
      var slot = open.filter(function (i) { return /(^|\|)point(\||$)/.test(wantedAt(i)); })[0];
      if (slot === undefined) { hint('Choisissez ' + describe(wantedAt(open[0])) + '.', true); return; }
      var name = nextName('POINT');
      var on = found.filter(function (f) { return !f.border && ['line', 'segment', 'vector', 'circle', 'arc', 'conic', 'curve', 'polyline'].indexOf(f.mbKind) >= 0; })[0];
      var line = on ? name + ' = PointSur(' + on.mbName + ', ' + coord(at[0]) + ', ' + coord(at[1]) + ')'
        : name + ' = (' + coord(at[0]) + ', ' + coord(at[1]) + ')';
      if (tool.id === 'pointon' && !on) { hint('Cliquez sur une droite, un cercle ou une courbe.', true); return; }
      if (!addLine(line)) return;
      if (tool.id === 'point') { hint('Point ' + name + ' créé. ' + tool.help); return; }
      picked = { slot: slot, name: name, kind: 'point' };
    }
    picked.at = at;
    state.picks[picked.slot] = picked;
    // Intersection : un clic sur le croisement choisit les deux objets d'un coup.
    if (tool.id === 'intersect' && !state.picks[1]) {
      var second = found.filter(function (f) { return !f.border && f.mbName !== picked.name && kindMatches(f, 'path'); })[0];
      if (second) state.picks[1] = { slot: 1, name: second.mbName, kind: second.mbKind, obj: second, at: at };
    }
    highlight();
    var now = stepsOf(tool);
    if (!tool.multi && now && now.every(function (s, i) { return state.picks[i]; }) && state.picks.length >= now.length) finish(tool);
    else toolHint();
  }
  function describe(wanted) {
    return wanted.split('|').map(function (w) {
      return { point: 'un point', line: 'une droite', segment: 'un segment', vector: 'un vecteur', circle: 'un cercle', path: 'une ligne ou un cercle',
        shape: 'un polygone ou un cercle', obj: 'un point, une droite, un cercle ou un polygone', any: 'un objet', curve: 'une fonction', polyline: 'une ligne brisée' }[w] || w;
    }).join(' ou ');
  }

  /* ---------- Fin d'une construction ---------- */
  function finish(tool) {
    var picks = state.picks.filter(Boolean), names = picks.map(function (p) { return p.name; });
    var obj = picks[0] && state.env[picks[0].name];
    if (tool.id === 'point') { hint('Le point ' + names[0] + ' existe déjà. ' + tool.help); return reset(true); }
    if (tool.id === 'showhide') { editStyle(obj, function (w) { return w.some(isHiddenWord) ? w.filter(function (x) { return !isHiddenWord(x); }) : w.concat('caché'); }); return reset(); }
    if (tool.id === 'showlabel') {
      var visible = obj.label && obj.label.visProp && obj.label.visProp.visible;
      editStyle(obj, function (w) { return without(w, ['nom', 'label', 'sansnom', 'nolabel']).concat(visible ? 'sansnom' : 'nom'); });
      return reset();
    }
    if (tool.id === 'color') {
      var color = $('mbGeoColor').value;
      editStyle(obj, function (w) { return w.filter(function (x) { return !MB.GeoTools.COLOR_WORDS[x]; }).concat(color === 'défaut' ? [] : [color]); });
      return reset();
    }
    if (tool.id === 'delete') { removeObject(obj); return reset(true); }
    if (tool.id === 'relation') { hint(relation(state.env[names[0]], state.env[names[1]])); return reset(true); }

    var body = null, prefix = tool.prefix;
    if (tool.id === 'intersect') body = 'Intersection(' + names[0] + ', ' + names[1] + intersectionIndex(names, picks[1].at) + ')';
    else if (tool.id === 'midpoint') body = picks[0].kind === 'circle' ? 'Centre(' + names[0] + ')' : 'Milieu(' + names.join(', ') + ')';
    else if (tool.id === 'perpbisector') body = 'Mediatrice(' + names.join(', ') + ')';
    else if (tool.id === 'compass') body = 'Compas(' + names.join(', ') + ')';
    else if (tool.id === 'distance') {
      body = picks.length === 1 ? 'Longueur(' + names[0] + ')' : 'Distance(' + (picks[0].kind === 'point' ? names.join(', ') : names.reverse().join(', ')) + ')';
    } else if (tool.id === 'tangents') {
      if (picks[0].kind === 'curve') return ask(tool, [{ label: 'Abscisse du point de contact', value: '1' }], function (v) {
        return 'Tangente(' + names[0] + ', ' + v[0] + ')'; });
      var p = picks[0].kind === 'point' ? picks[0] : picks[1], c = picks[0].kind === 'point' ? picks[1] : picks[0];
      body = 'Tangentes(' + p.name + ', ' + c.name + ')';
    } else if (tool.id === 'perpendicular' || tool.id === 'parallel' || tool.id === 'parabola') {
      var point = picks.filter(function (q) { return q.kind === 'point'; })[0], other = picks.filter(function (q) { return q !== point; })[0];
      body = (tool.id === 'parabola' ? 'Parabole(' : tool.id === 'parallel' ? 'Parallele(' : 'Perpendiculaire(') + point.name + ', ' + other.name + ')';
    }
    if (body === null && tool.ask) return ask(tool, tool.ask, function (v) { return tool.make(names, v, picks); });
    if (body === null) body = tool.make(names, [], picks);
    commit(prefix, body, obj);
  }
  function commit(prefix, body, source) {
    var name = nextName(prefix, source);
    if (addLine(name + ' = ' + body)) hint(name + ' = ' + body);
    reset(true);
  }
  function isHiddenWord(w) { return w === 'caché' || w === 'cache' || w === 'hidden'; }
  function intersectionIndex(names, at) {
    var a = state.env[names[0]], b = state.env[names[1]];
    var curved = function (o) { return ['circle', 'arc', 'conic'].indexOf(o.mbKind) >= 0; };
    if (!curved(a) && !curved(b)) return '';
    var best = 0, bestDist = Infinity;
    [0, 1].forEach(function (i) {
      try {
        var p = state.board.create('intersection', [a, b, i], { visible: false });
        var d = Math.hypot(p.X() - at[0], p.Y() - at[1]);
        if (isFinite(d) && d < bestDist) { bestDist = d; best = i; }
        state.board.removeObject(p);
      } catch (e) { /* intersection impossible pour cet indice */ }
    });
    return best ? ', 1' : '';
  }

  /* ---------- Valeurs demandées (longueur, angle, rapport, texte…) ---------- */
  function ask(tool, fields, make) {
    var box = $('mbGeoAsk');
    box.innerHTML = '';
    var inputs = fields.map(function (f, i) {
      var label = document.createElement('label');
      label.className = 'small';
      label.textContent = f.label + ' ';
      var input = document.createElement('input');
      input.className = 'form-control form-control-sm' + (f.text ? '' : ' mb-short');
      input.value = f.value; input.maxLength = f.text ? 120 : 40;
      input.setAttribute('aria-label', f.label);
      input.id = 'mbGeoAsk' + i;
      label.appendChild(input);
      box.appendChild(label);
      return input;
    });
    var ok = document.createElement('button');
    ok.type = 'button'; ok.className = 'mb-btn mb-btn-primary'; ok.textContent = 'OK'; ok.id = 'mbGeoAskOk';
    var cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'mb-btn'; cancel.textContent = 'Annuler';
    box.appendChild(ok); box.appendChild(cancel);
    box.hidden = false;
    hint(tool.label + ' — ' + fields.map(function (f) { return f.label.toLowerCase(); }).join(', ') + ' ?');
    var done = function () {
      var values = inputs.map(function (i) { return i.value.trim(); });
      if (values.some(function (v, i) { return !v && !fields[i].text; }) || (fields[0].text && !values[0])) { inputs[0].focus(); return; }
      box.hidden = true;
      var source = state.picks[0] && state.env[state.picks[0].name];
      commit(tool.prefix, make(values), source);
    };
    ok.addEventListener('click', done);
    cancel.addEventListener('click', function () { box.hidden = true; reset(true); });
    inputs.forEach(function (i) {
      i.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); done(); }
      });
    });
    inputs[0].focus(); inputs[0].select();
  }

  /* ---------- Relation entre deux objets ---------- */
  function relation(a, b) {
    var eps = 1e-6, n = function (o) { return o.mbName; };
    var dir = function (l) { return [l.point2.X() - l.point1.X(), l.point2.Y() - l.point1.Y()]; };
    var isLine = function (o) { return o.mbKind === 'line' || o.mbKind === 'segment' || o.mbKind === 'vector'; };
    if (a === b) return 'Choisissez deux objets différents.';
    if (a.mbKind === 'point' && b.mbKind === 'point') {
      var d = a.Dist(b);
      return d < eps ? n(a) + ' et ' + n(b) + ' sont confondus.' : n(a) + ' et ' + n(b) + ' sont distincts (distance ' + MB.Render.decimal(d) + ').';
    }
    if (isLine(a) && isLine(b)) {
      var u = dir(a), v = dir(b), cross = u[0] * v[1] - u[1] * v[0], dot = u[0] * v[0] + u[1] * v[1];
      var nu = Math.hypot(u[0], u[1]), nv = Math.hypot(v[0], v[1]), out = [];
      if (Math.abs(cross) < eps * nu * nv) out.push(n(a) + ' et ' + n(b) + ' sont parallèles');
      else if (Math.abs(dot) < eps * nu * nv) out.push(n(a) + ' et ' + n(b) + ' sont perpendiculaires');
      else out.push(n(a) + ' et ' + n(b) + ' sont sécantes (ni parallèles ni perpendiculaires)');
      if (a.mbKind !== 'line' && b.mbKind !== 'line') out.push(Math.abs(a.L() - b.L()) < eps ? 'de même longueur' : 'de longueurs différentes');
      return out.join(', ') + '.';
    }
    var point = a.mbKind === 'point' ? a : b.mbKind === 'point' ? b : null, other = point === a ? b : a;
    if (point && isLine(other)) {
      var w = dir(other), c2 = w[0] * (point.Y() - other.point1.Y()) - w[1] * (point.X() - other.point1.X());
      return n(point) + (Math.abs(c2) < eps * Math.hypot(w[0], w[1]) ? ' appartient à ' : ' n’appartient pas à ') + n(other) + '.';
    }
    if (point && other.mbKind === 'circle' && other.center) {
      return n(point) + (Math.abs(point.Dist(other.center) - other.Radius()) < eps ? ' appartient au cercle ' : ' n’appartient pas au cercle ') + n(other) + '.';
    }
    if (a.mbKind === 'circle' && b.mbKind === 'circle' && a.center && b.center) {
      var same = Math.abs(a.Radius() - b.Radius()) < eps, concentric = a.center.Dist(b.center) < eps;
      return n(a) + ' et ' + n(b) + (concentric ? ' sont concentriques' : ' n’ont pas le même centre') + (same ? ', de même rayon.' : ', de rayons différents.');
    }
    if (a.mbKind === 'polygon' && b.mbKind === 'polygon') {
      return Math.abs(Math.abs(a.Area()) - Math.abs(b.Area())) < eps ? n(a) + ' et ' + n(b) + ' ont la même aire.' : n(a) + ' et ' + n(b) + ' n’ont pas la même aire.';
    }
    return 'Pas de relation simple entre ' + n(a) + ' et ' + n(b) + '.';
  }

  /* ---------- État de l'outil ---------- */
  function highlight() {
    state.picks.forEach(function (p) {
      var o = p && state.env[p.name];
      if (!o || !o.setAttribute) return;
      o.setAttribute(o.mbKind === 'point' ? { size: 5, strokeColor: '#f08c00' } : { strokeColor: '#f08c00', strokeWidth: 4 });
    });
  }
  function reset(keepTool) {
    var had = state.picks.length;
    state.picks = [];
    $('mbGeoAsk').hidden = true;
    if (had) rebuild();
    if (keepTool !== true) toolHint();
  }
  function select(id) {
    var tool = TOOLS[id];
    if (!tool) return;
    state.tool = id; state.picks = [];
    tool.group.current = tool;
    $('mbGeoAsk').hidden = true;
    renderToolbar();
    rebuild();                                           // déplaçable ou non, objets cachés visibles ou non
    toolHint();
  }

  function closeMenus() {
    state.open = null;
    document.querySelectorAll('.mb-geo-menu').forEach(function (m) { m.hidden = true; });
    document.querySelectorAll('.mb-geo-group > button').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }
  function renderToolbar() {
    var bar = $('mbGeoTools');
    if (!bar.dataset.built) {
      bar.dataset.built = '1';
      GROUPS.forEach(function (g, gi) {
        var wrap = document.createElement('div');
        wrap.className = 'mb-geo-group';
        var btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'mb-geo-tool'; btn.dataset.group = gi;
        btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
        var menu = document.createElement('div');
        menu.className = 'mb-geo-menu'; menu.hidden = true; menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', g.label);
        g.tools.forEach(function (t) {
          var item = document.createElement('button');
          item.type = 'button'; item.className = 'mb-geo-item'; item.dataset.tool = t.id; item.setAttribute('role', 'menuitemradio');
          item.innerHTML = (t.icon ? '<i class="bi ' + t.icon + ' mb-geo-icon" aria-hidden="true"></i>' : iconSvg(t.id)) + '<span></span>';
          item.lastChild.textContent = t.label;
          item.title = t.help;
          item.addEventListener('click', function () { closeMenus(); select(t.id); });
          menu.appendChild(item);
        });
        // Un clic choisit l'outil affiché ; la flèche (ou un second clic) ouvre la liste du groupe.
        btn.addEventListener('click', function () {
          if (state.tool !== g.current.id) { closeMenus(); select(g.current.id); return; }
          var open = menu.hidden;
          closeMenus();
          menu.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          if (open) { state.open = gi; var first = menu.querySelector('[aria-checked="true"]') || menu.firstChild; first.focus(); }
        });
        var more = document.createElement('button');
        more.type = 'button'; more.className = 'mb-geo-more'; more.setAttribute('aria-label', 'Autres outils : ' + g.label);
        more.innerHTML = '<i class="bi bi-caret-down-fill" aria-hidden="true"></i>';
        more.addEventListener('click', function () {
          var open = menu.hidden;
          closeMenus();
          menu.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          if (open) { state.open = gi; (menu.querySelector('[aria-checked="true"]') || menu.firstChild).focus(); }
        });
        menu.addEventListener('keydown', function (e) {
          var items = Array.prototype.slice.call(menu.children), i = items.indexOf(document.activeElement);
          if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
          if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenus(); btn.focus(); }
        });
        wrap.appendChild(btn); wrap.appendChild(more); wrap.appendChild(menu);
        bar.appendChild(wrap);
      });
    }
    GROUPS.forEach(function (g, gi) {
      var btn = bar.querySelector('[data-group="' + gi + '"]'), t = g.current;
      btn.innerHTML = t.icon ? '<i class="bi ' + t.icon + ' mb-geo-icon" aria-hidden="true"></i>' : iconSvg(t.id);
      btn.title = g.label + ' : ' + t.label + ' — ' + t.help;
      btn.setAttribute('aria-label', t.label);
      btn.setAttribute('aria-pressed', state.tool === t.id ? 'true' : 'false');
      btn.parentNode.classList.toggle('is-active', g.tools.indexOf(TOOLS[state.tool]) >= 0);
    });
    bar.querySelectorAll('.mb-geo-item').forEach(function (item) {
      item.setAttribute('aria-checked', item.dataset.tool === state.tool ? 'true' : 'false');
    });
  }

  MB.GeoTools = {
    TOOLS: TOOLS, GROUPS: GROUPS,
    COLOR_WORDS: { rouge: 1, bleu: 1, vert: 1, orange: 1, noir: 1, violet: 1, gris: 1, marron: 1, rose: 1, cyan: 1,
      red: 1, blue: 1, green: 1, black: 1, purple: 1, grey: 1, brown: 1, pink: 1 },
    tool: function () { return state.tool; },
    board: function () { return state.board; },
    objects: function () { return state.env; },
    select: select,
    buildOptions: function () { return { interactive: state.tool === 'move', showHidden: state.tool === 'showhide' }; },
    // Appelé après chaque reconstruction de la figure.
    attach: function (board, result) {
      state.board = board; state.result = result; state.env = result.objects;
      Object.keys(state.env).forEach(function (k) {
        var o = state.env[k];
        if (o.mbKind === 'polygon' && o.setAttribute) o.setAttribute({ hasInnerPoints: true });
      });
      if (state.tool === 'pan') { board.attr.pan.needshift = false; board.attr.pan.needShift = false; }
      board.on('down', onDown);
      // Fenêtre (x min…y max) mise à jour seulement quand l'utilisateur déplace ou zoome la vue.
      var byUser = false, mark = function () { byUser = true; };
      board.on('down', mark);
      board.containerObj.addEventListener('wheel', mark, { passive: true });
      board.on('boundingbox', function () {
        if (!byUser) return;
        var box = board.getBoundingBox(), fmt = function (v) { return String(Math.round(v * 100) / 100); };
        $('mbGeoXmin').value = fmt(box[0]); $('mbGeoYmax').value = fmt(box[1]);
        $('mbGeoXmax').value = fmt(box[2]); $('mbGeoYmin').value = fmt(box[3]);
      });
      // Les choix en cours restent mis en évidence après reconstruction.
      state.picks = state.picks.filter(function (p) { return p && state.env[p.name]; });
      highlight();
    },
    reset: function () {
      state.tool = 'move'; state.picks = []; state.history = [];
      GROUPS.forEach(function (g) { g.current = g.tools[0]; });
      $('mbGeoUndo').disabled = true;
      $('mbGeoAsk').hidden = true;
      renderToolbar();
      toolHint();
    },
    undo: function () {
      if (!state.history.length) return;
      setScript(state.history.pop());
      $('mbGeoUndo').disabled = !state.history.length;
      state.picks = [];
      rebuild();
      hint('Dernière construction annulée.');
    },
    relation: relation,
  };

  document.addEventListener('DOMContentLoaded', function () {
    if (!$('mbGeoTools')) return;
    renderToolbar();
    toolHint();
    $('mbGeoUndo').addEventListener('click', function () { MB.GeoTools.undo(); });
    // Échap : d'abord la sélection en cours, puis l'outil Déplacer ; la fenêtre ne se ferme pas.
    $('mbGeoDialog').addEventListener('cancel', function (e) {
      if (state.open !== null || !$('mbGeoAsk').hidden || state.picks.length || state.tool !== 'move') {
        e.preventDefault();
        if (state.open !== null) closeMenus();
        else if (!$('mbGeoAsk').hidden || state.picks.length) reset();
        else select('move');
      }
    });
    document.addEventListener('click', function (e) {
      if (state.open !== null && !e.target.closest('.mb-geo-group')) closeMenus();
    });
    $('mbGeoDialog').addEventListener('keydown', function (e) {
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (typing) return;
      var tool = TOOLS[state.tool];
      if (e.key === 'Enter' && tool && tool.multi && state.picks.length >= tool.multi) { e.preventDefault(); finish(tool); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); MB.GeoTools.undo(); }
    });
  });
})(window);

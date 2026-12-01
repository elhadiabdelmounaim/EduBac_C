/* Tableau mathématique — travail à rendre sur un sujet (PDF ou tableau) :
 *  - zones de réponse posées par le professeur sur le sujet (étiquette + barème) ;
 *  - correction d'une copie rendue : marques ✓ ✗ ½ ?, note par zone, total
 *    converti sur 20, passage d'une copie à l'autre.
 * Le serveur verrouille le sujet dans la copie et cache la correction à l'élève
 * jusqu'au retour (mathboard/operations.py, access.hides_correction).
 */
(function (root) {
  'use strict';
  var MB = root.MB = root.MB || {};
  var $ = function (id) { return document.getElementById(id); };
  var board, config, fabric, R;
  var RED = '#e03131';

  function uid() { return root.MBSync.uid('m'); }
  function decimal(v) { return MB.Render.decimal(v); }
  function readNumber(input) {
    var value = Number(String(input.value).replace(',', '.').trim());
    return isFinite(value) ? value : NaN;
  }

  /* Le professeur prépare le sujet ; il corrige une copie rendue. */
  function editingSubject() { return !config.isCopy && board.canManage(); }
  function correcting() {
    var doc = board.documentInfo || {};
    return config.isCopy && config.isCorrector && !config.isOwner && board.canEdit() && doc.submission_status !== 'draft';
  }

  function allObjects() {
    var list = [];
    board.pages.forEach(function (page) {
      Object.keys(page.objects).forEach(function (id) { list.push({ page: page, model: page.objects[id] }); });
    });
    return list;
  }

  /* ======================= Barème et total ======================= */
  var Score = {
    summary: function () {
      var max = 0, got = 0, zones = 0, graded = {}, free = 0;
      allObjects().forEach(function (item) {
        var m = item.model;
        if (m.type === 'zone') { zones += 1; max += Number(m.points) || 0; }
        if (m.type === 'mark' && m.mark === 'score') {
          got += Number(m.value) || 0;
          if (m.zone) graded[m.zone] = true; else free += 1;
        }
      });
      var count = Object.keys(graded).length;
      var on20 = max > 0 ? Math.round(got / max * 20 * 4) / 4 : null;    // au quart de point
      return { max: max, got: got, zones: zones, graded: count, missing: Math.max(0, zones - count), free: free, on20: on20 };
    },
    grade: function (s) { return s.on20 === null ? '' : decimal(s.on20) + '/20'; },
    text: function (s) {
      if (!s.zones && !s.free) return '';
      var parts = [decimal(s.got) + (s.max ? ' / ' + decimal(s.max) : ' pt')];
      if (s.on20 !== null) parts.push('soit ' + decimal(s.on20) + '/20');
      var text = 'Total : ' + parts.join(', ');
      if (s.missing) text += ' — ' + s.missing + ' zone' + (s.missing > 1 ? 's' : '') + ' sans note';
      return text;
    },
  };

  /* ======================= Zone de réponse (sujet) ======================= */
  function nextLabel() {
    var n = allObjects().filter(function (i) { return i.model.type === 'zone'; }).length;
    return 'Q' + (n + 1);
  }

  // Sous l'écriture : la zone ne cache rien et ne gêne pas les clics.
  function lowestZ() {
    var page = board.page(), low = 1;
    Object.keys(page.objects).forEach(function (id) { low = Math.min(low, page.objects[id].z || 0); });
    return low - 1 || -1;
  }

  var zoneDialog = {
    open: function (values, done) {
      $('mbZoneLabel').value = values.label || '';
      $('mbZonePoints').value = values.points === undefined ? '1' : decimal(values.points);
      $('mbZoneError').textContent = '';
      this.done = done;
      $('mbZoneDialog').showModal();
      $('mbZonePoints').select();
    },
    save: function () {
      var points = readNumber($('mbZonePoints'));
      if (isNaN(points) || points < 0 || points > 100) { $('mbZoneError').textContent = 'Barème : un nombre entre 0 et 100.'; return; }
      $('mbZoneDialog').close();
      if (this.done) this.done({ label: $('mbZoneLabel').value.trim().slice(0, 30), points: Math.round(points * 100) / 100 });
      this.done = null;
    },
  };

  var zoneTool = {
    down: function (point) {
      this.start = point;
      this.rect = new fabric.Rect({ left: point.x, top: point.y, width: 1, height: 1, fill: 'rgba(36,86,179,0.06)',
        stroke: '#2456b3', strokeWidth: 1.5, strokeDashArray: [7, 5], selectable: false, evented: false });
      board.canvas.add(this.rect);
    },
    move: function (point) {
      if (!this.rect) return;
      var s = this.start;
      this.rect.set({ left: Math.min(s.x, point.x), top: Math.min(s.y, point.y), width: Math.abs(point.x - s.x), height: Math.abs(point.y - s.y) });
      board.canvas.requestRenderAll();
    },
    up: function () {
      var rect = this.rect;
      this.rect = null;
      if (!rect) return;
      board.canvas.remove(rect);
      if (rect.width < 20 || rect.height < 20) {
        board.ui.toast('Tracez le cadre de la réponse : cliquez puis faites glisser.');
        return;
      }
      var box = { left: Math.round(rect.left), top: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) };
      zoneDialog.open({ label: nextLabel(), points: 1 }, function (values) {
        board.addModel(Object.assign({ type: 'zone', z: lowestZ() }, box, values), false);
      });
    },
  };

  /* ======================= Marques de correction (copie) ======================= */
  function markTool(kind) {
    return {
      down: function (point) {
        board.addModel({ type: 'mark', mark: kind, left: Math.round(point.x - 20), top: Math.round(point.y - 20) }, false);
      },
      move: function () {}, up: function () {},
    };
  }

  function zoneAt(point) {
    var page = board.page(), found = null;
    Object.keys(page.objects).forEach(function (id) {
      var m = page.objects[id];
      if (m.type !== 'zone') return;
      if (point.x >= m.left && point.x <= m.left + m.width && point.y >= m.top && point.y <= m.top + m.height) {
        if (!found || m.width * m.height < found.width * found.height) found = m;   // la plus petite (zones imbriquées)
      }
    });
    return found;
  }
  function scoreOf(zoneId) {
    var page = board.page(), found = null;
    Object.keys(page.objects).forEach(function (id) {
      var m = page.objects[id];
      if (m.type === 'mark' && m.mark === 'score' && m.zone === zoneId) found = m;
    });
    return found;
  }

  var scoreDialog = {
    open: function (zone, current, done) {
      $('mbScoreTitle').textContent = zone ? 'Note de ' + (zone.label || 'la zone') : 'Points';
      $('mbScoreMax').textContent = zone && zone.points ? '/ ' + decimal(zone.points) : 'pt';
      $('mbScoreValue').value = current ? decimal(current.value) : '';
      $('mbScoreValue').max = zone && zone.points ? zone.points : 100;
      $('mbScoreError').textContent = '';
      $('mbScoreFull').hidden = !(zone && zone.points);
      this.zone = zone; this.done = done;
      $('mbScoreDialog').showModal();
      $('mbScoreValue').focus();
    },
    save: function (value) {
      var max = this.zone && this.zone.points ? Number(this.zone.points) : 100;
      if (value === undefined) value = readNumber($('mbScoreValue'));
      if (isNaN(value) || value < 0 || value > max) {
        $('mbScoreError').textContent = 'Entrez un nombre entre 0 et ' + decimal(max) + '.';
        return;
      }
      $('mbScoreDialog').close();
      if (this.done) this.done(Math.round(value * 100) / 100);
      this.done = null;
    },
  };

  var scoreTool = {
    down: function (point) {
      var zone = zoneAt(point), current = zone ? scoreOf(zone.id) : null;
      scoreDialog.open(zone, current, function (value) {
        if (current && board.owns(current)) { board.updateModel(current.id, { value: value }); return; }
        var model = { type: 'mark', mark: 'score', value: value, left: Math.round(point.x - 30), top: Math.round(point.y - 15) };
        if (zone) {
          model.zone = zone.id;
          model.max = Number(zone.points) || 0;
          model.left = Math.round(zone.left + zone.width - 110);
          model.top = Math.round(zone.top + 4);
        }
        board.addModel(model, false);
      });
    },
    move: function () {}, up: function () {},
  };

  /* ======================= Copie suivante / précédente ======================= */
  var Copies = {
    rows: null,
    load: function () {
      if (this.rows || !config.urls.subjectCopies) return Promise.resolve(this.rows || []);
      var self = this;
      return MB.Panels.api('GET', config.urls.subjectCopies).then(function (data) {
        self.rows = data.rows.filter(function (r) { return r.copy; });
        return self.rows;
      });
    },
    go: function (step) {
      this.load().then(function (rows) {
        var index = -1;
        rows.forEach(function (r, i) { if (r.copy === config.id) index = i; });
        // De préférence la prochaine copie encore à corriger, sinon la voisine.
        var order = [];
        for (var k = 1; k < rows.length; k++) order.push(rows[(index + step * k + rows.length * k) % rows.length]);
        var target = order.filter(function (r) { return r.status === 'submitted'; })[0] || order[0];
        if (!target || target.copy === config.id) { board.ui.toast('Pas d’autre copie rendue pour ce sujet.'); return; }
        location.href = config.urls.editor.replace('/0/', '/' + target.copy + '/');
      }).catch(function (e) { board.ui.toast(e.message, 'error'); });
    },
  };

  /* ======================= Affichage ======================= */
  function refreshControls() {
    var subject = editingSubject(), correct = correcting();
    document.querySelectorAll('.mb-only-subject').forEach(function (el) { el.hidden = !subject; });
    document.querySelectorAll('.mb-only-correct').forEach(function (el) { el.hidden = !correct; });
    if (!subject && board.tool === 'zone') board.setTool('select');
    if (!correct && (board.tool === 'score' || board.tool.indexOf('mark-') === 0)) board.setTool('select');
    refreshTotal();
  }

  function refreshTotal() {
    var line = $('mbWorkTotalLine'), s = Score.summary(), text = Score.text(s);
    var doc = board.documentInfo || {};
    if (line) {
      // Professeur qui corrige : total en direct ; élève : seulement une fois la copie corrigée.
      var show = !!text && config.isCopy && (correcting() || doc.submission_status === 'returned');
      line.hidden = !show;
      line.textContent = text;
    }
    var box = $('mbWorkTotal');
    if (box) {
      box.hidden = !(correcting() && text);
      $('mbWorkTotalText').textContent = text;
      $('mbWorkUseTotal').hidden = s.on20 === null;
    }
  }

  function decorateBanner() {
    var banner = $('mbWorkBanner');
    if (!banner || banner.hidden || !config.isCopy) return;
    if (!$('mbWorkTotalLine')) {
      var line = document.createElement('strong');
      line.id = 'mbWorkTotalLine'; line.className = 'mb-work-total'; line.hidden = true;
      banner.appendChild(document.createTextNode(' '));
      banner.appendChild(line);
    }
    if (config.isCorrector && !config.isOwner && config.urls.subjectCopies && !$('mbCopyNav')) {
      var nav = document.createElement('span');
      nav.id = 'mbCopyNav'; nav.className = 'mb-copy-nav';
      nav.innerHTML = '<button type="button" class="mb-btn" data-step="-1"><i class="bi bi-chevron-left" aria-hidden="true"></i> Copie précédente</button>' +
        '<button type="button" class="mb-btn" data-step="1">Copie suivante <i class="bi bi-chevron-right" aria-hidden="true"></i></button>';
      nav.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-step]');
        if (btn) Copies.go(Number(btn.dataset.step));
      });
      banner.appendChild(nav);
    }
  }

  function chooseRed() {
    var swatch = document.querySelector('.mb-colors .mb-swatch[title="' + RED + '"]');
    if (swatch) swatch.click(); else board.setColor(RED);
  }

  /* ======================= Branchements ======================= */
  document.addEventListener('DOMContentLoaded', function () {
    board = MB.board; config = board.config; fabric = root.fabric; R = MB.Render;
    MB.Correction = { Score: Score, Copies: Copies, zoneAt: zoneAt };
    board.toolHandlers = board.toolHandlers || {};
    board.toolHandlers.zone = zoneTool;
    board.toolHandlers.score = scoreTool;
    ['ok', 'ko', 'half', 'ask'].forEach(function (kind) { board.toolHandlers['mark-' + kind] = markTool(kind); });

    var ui = board.ui, original = ui.document, redChosen = false;
    ui.document = function (doc, access) {
      original.call(ui, doc, access);      // mb-class.js a déjà redessiné le bandeau
      decorateBanner();
      refreshControls();
      if (correcting() && !redChosen) { redChosen = true; chooseRed(); }
    };

    // Total à jour à chaque changement (local ou reçu).
    var mirror = board._applyToMirror, timer = null;
    board._applyToMirror = function (op) {
      mirror.call(board, op);
      clearTimeout(timer);
      timer = setTimeout(refreshTotal, 50);
    };

    // Zone redimensionnée : on redessine le cadre à sa nouvelle taille (sans déformer l'étiquette).
    board.canvas.on('object:modified', function (e) {
      var objects = e.target && e.target.getObjects && (e.target.type === 'activeselection' || e.target.type === 'ActiveSelection')
        ? e.target.getObjects() : [e.target];
      objects.forEach(function (obj) {
        var model = obj && board.page().objects[obj.id];
        if (model && model.type === 'zone' && (obj.scaleX !== 1 || obj.scaleY !== 1)) {
          board._applyToCanvas({ kind: 'object.update', page: board.pageUid, id: obj.id, props: { width: model.width, height: model.height } });
        }
      });
    });
    // Double-clic sur une zone : modifier l'étiquette et le barème.
    board.canvas.on('mouse:dblclick', function (opt) {
      var target = opt.target, model = target && board.page().objects[target.id];
      if (!model || model.type !== 'zone' || !board.owns(model) || !board.canEdit()) return;
      zoneDialog.open(model, function (values) { board.updateModel(model.id, values); });
    });

    $('mbZoneSave').addEventListener('click', function () { zoneDialog.save(); });
    $('mbZoneCancel').addEventListener('click', function () { $('mbZoneDialog').close(); });
    $('mbZoneDialog').addEventListener('submit', function (e) { e.preventDefault(); zoneDialog.save(); });
    $('mbScoreSave').addEventListener('click', function () { scoreDialog.save(); });
    $('mbScoreFull').addEventListener('click', function () { scoreDialog.save(Number(scoreDialog.zone.points)); });
    $('mbScoreZero').addEventListener('click', function () { scoreDialog.save(0); });
    $('mbScoreCancel').addEventListener('click', function () { $('mbScoreDialog').close(); });
    $('mbScoreDialog').addEventListener('submit', function (e) { e.preventDefault(); scoreDialog.save(); });

    // Fenêtre « Corriger » : total proposé comme note.
    $('mbWorkUseTotal').addEventListener('click', function () { $('mbWorkGrade').value = Score.grade(Score.summary()); });
    $('mbWorkBtn').addEventListener('click', function () {
      refreshTotal();
      var s = Score.summary();
      if (correcting() && !$('mbWorkGrade').value && s.on20 !== null) $('mbWorkGrade').value = Score.grade(s);
    });
  });
})(window);

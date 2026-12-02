/* Tableau mathématique — panneau « Diapositives » : les pages du document en vignettes
 * (pages d'un PDF ou d'un PowerPoint importé, pages blanches). Un clic affiche la page au
 * centre du tableau, prête pour l'écriture ; Page précédente / Page suivante au clavier.
 */
(function (root) {
  'use strict';
  var MB = root.MB = root.MB || {};
  var $ = function (id) { return document.getElementById(id); };
  var STORE = 'mathboard:slides';
  var board;

  function remember(open) {
    try { localStorage.setItem(STORE, open ? '1' : '0'); } catch (e) { /* stockage indisponible */ }
  }
  function remembered() {
    try { return localStorage.getItem(STORE); } catch (e) { return null; }
  }

  function show(pageUid) {
    var go = pageUid === board.pageUid ? Promise.resolve() : board.showPage(pageUid);
    return go.then(function () { board.fitPageWidth(); });
  }

  function step(delta) {
    var index = board.pages.indexOf(board.page()) + delta;
    if (index >= 0 && index < board.pages.length) show(board.pages[index].uid);
  }

  var Slides = {
    isOpen: function () { return !$('mbSlidesPanel').hidden; },
    open: function () { this.set(true); },
    close: function () { this.set(false); },
    set: function (open) {
      $('mbSlidesPanel').hidden = !open;
      $('mbSlidesBtn').setAttribute('aria-pressed', open ? 'true' : 'false');
      remember(open);
      if (open) this.render();
    },
    render: function () {
      if (!this.isOpen()) return;
      var list = $('mbSlidesList'), active = null;
      list.innerHTML = '';
      board.pages.forEach(function (page, index) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'mb-slide' + (page.uid === board.pageUid ? ' is-active' : '');
        item.setAttribute('aria-current', page.uid === board.pageUid ? 'true' : 'false');
        item.dataset.page = page.uid;
        var image = page.background_image || {};
        var frame = document.createElement('span');
        frame.className = 'mb-slide-frame';
        if (image.src) {
          var img = document.createElement('img');
          img.src = image.src; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
          frame.style.aspectRatio = image.width + ' / ' + image.height;
          frame.appendChild(img);
        } else {
          frame.classList.add('is-blank');
          frame.innerHTML = '<i class="bi bi-file-earmark" aria-hidden="true"></i>';
        }
        var written = Object.keys(page.objects || {}).length;
        if (written) {
          var badge = document.createElement('span');
          badge.className = 'mb-slide-ink';
          badge.title = 'Contient de l’écriture';
          badge.innerHTML = '<i class="bi bi-pencil-fill" aria-hidden="true"></i>';
          frame.appendChild(badge);
        }
        var caption = document.createElement('span');
        caption.className = 'mb-slide-caption';
        caption.textContent = (index + 1) + (page.title ? ' · ' + page.title : '');
        item.appendChild(frame);
        item.appendChild(caption);
        item.addEventListener('click', function () { show(page.uid); });
        list.appendChild(item);
        if (page.uid === board.pageUid) active = item;
      });
      if (active) active.scrollIntoView({ block: 'nearest' });
    },
  };

  function typing(target) {
    return target && (/^(INPUT|TEXTAREA|SELECT|MATH-FIELD)$/.test(target.tagName) || target.isContentEditable)
      || (board.canvas.getActiveObject() && board.canvas.getActiveObject().isEditing);
  }

  document.addEventListener('DOMContentLoaded', function () {
    board = MB.board;
    MB.Slides = Slides;
    var ui = board.ui, original = ui.pages, timer = null;
    // Liste des pages redessinée : vignettes aussi (page affichée, ajout, déplacement, écriture).
    ui.pages = function (pages, current, b) {
      original.call(ui, pages, current, b);
      Slides.render();
    };
    var mirror = board._applyToMirror;
    board._applyToMirror = function (op) {
      mirror.call(board, op);
      if (op.kind === 'object.add' || op.kind === 'object.delete') {
        clearTimeout(timer);
        timer = setTimeout(function () { Slides.render(); }, 300);
      }
    };

    $('mbSlidesBtn').addEventListener('click', function () { Slides.set(!Slides.isOpen()); });
    $('mbSlidesClose').addEventListener('click', function () { Slides.close(); });
    $('mbSlidesPrev').addEventListener('click', function () { step(-1); });
    $('mbSlidesNext').addEventListener('click', function () { step(1); });
    document.addEventListener('keydown', function (e) {
      if (!Slides.isOpen() || typing(e.target) || document.querySelector('dialog[open]')) return;
      if (e.key === 'PageDown') { e.preventDefault(); step(1); }
      else if (e.key === 'PageUp') { e.preventDefault(); step(-1); }
    });

    // Ouvert d'office pour un document fait de pages importées (sauf si on l'a fermé).
    var choice = remembered();
    var paged = function () { return board.pages.filter(function (p) { return p.background_image && p.background_image.src; }).length > 1; };
    var wait = setInterval(function () {
      if (!board.pages.length) return;
      clearInterval(wait);
      if (choice === '1' || (choice === null && paged())) Slides.set(true);
    }, 200);
  });
})(window);

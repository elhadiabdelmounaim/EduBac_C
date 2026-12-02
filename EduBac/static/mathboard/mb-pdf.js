/* Tableau mathématique — PDF :
 *  - importer un PDF : chaque page choisie devient une page du tableau, posée
 *    sous l'écriture (fond fixe, ni déplaçable ni effaçable). La lecture du PDF
 *    se fait dans le navigateur (pdf.js, chargé seulement à ce moment) ; seules
 *    les images des pages sont envoyées au serveur ;
 *  - télécharger le tableau en vrai fichier PDF (pages + écriture) ;
 *  - l'envoyer aux élèves : nouveau devoir avec ce PDF en pièce jointe.
 */
(function (root) {
  'use strict';
  var MB = root.MB = root.MB || {};
  var $ = function (id) { return document.getElementById(id); };
  var config = JSON.parse($('mbConfig').textContent);
  var MAX_PAGES = 40, MAX_BYTES = 30 * 1024 * 1024;
  var PRESENTATION = /\.(pptx?|ppsx?|odp)$/i;
  var PAGE_SIDE = 2400;            // pixels, côté le plus long d'une page importée
  var SCENE_A4 = 1000 / 595.28;    // une page A4 portrait mesure 1000 unités de large
  var board, pdfjs = null, current = null;

  function toast(message, kind) { board.ui.toast(message, kind); }
  function csrf() { var m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/); return m ? decodeURIComponent(m[1]) : ''; }
  function fileTitle() { return ($('mbTitle').value || 'tableau').trim() || 'tableau'; }

  /* ======================= Lecture du PDF ======================= */
  function loadPdfjs() {
    if (pdfjs) return Promise.resolve(pdfjs);
    return import(config.urls.pdfjs).then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = config.urls.pdfjsWorker;
      pdfjs = lib;
      return lib;
    });
  }

  /* PowerPoint : converti en PDF par le serveur (LibreOffice), puis ouvert comme un PDF. */
  function openFile(file) {
    if (!file) return;
    if (!PRESENTATION.test(file.name)) { openPdf(file); return; }
    showDialog(file.name);
    if (!config.presentations) {
      $('mbPdfStatus').innerHTML = '<strong>Les présentations ne peuvent pas être converties sur ce serveur.</strong> ' +
        'Dans PowerPoint : <em>Fichier → Enregistrer sous → PDF</em> (ou <em>Exporter → PDF</em>), puis ouvrez ce PDF ici.';
      return;
    }
    if (file.size > MAX_BYTES) { $('mbPdfStatus').textContent = 'Présentation trop lourde (30 Mo au maximum).'; return; }
    $('mbPdfStatus').textContent = 'Conversion de la présentation… (jusqu’à une minute)';
    var form = new FormData();
    form.append('fichier', file, file.name);
    fetch(config.urls.convert, { method: 'POST', credentials: 'same-origin', body: form,
      headers: { 'X-CSRFToken': csrf(), Accept: 'application/pdf, application/json' } })
      .then(function (r) {
        if (r.ok) return r.blob();
        return r.json().catch(function () { return {}; }).then(function (data) {
          throw new Error(data.detail || (r.status === 429 ? 'Trop de conversions : réessayez dans un moment.' : 'Conversion impossible.'));
        });
      })
      .then(function (blob) {
        if (!$('mbPdfDialog').open) return;
        openPdf(new File([blob], file.name.replace(PRESENTATION, '.pdf'), { type: 'application/pdf' }), file.name);
      })
      .catch(function (error) { $('mbPdfStatus').textContent = error.message; });
  }

  function showDialog(name) {
    var dialog = $('mbPdfDialog');
    $('mbPdfName').textContent = name;
    $('mbPdfPages').innerHTML = '';
    $('mbPdfImport').disabled = true;
    $('mbPdfImport').textContent = 'Importer';
    if (!dialog.open) dialog.showModal();
    if (current) { current.destroy(); current = null; }
  }

  function openPdf(file, shownName) {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      toast('Choisissez un PDF ou une présentation PowerPoint.', 'error');
      return;
    }
    if (file.size > MAX_BYTES) { toast('PDF trop lourd (30 Mo au maximum).', 'error'); return; }
    showDialog(shownName || file.name);
    $('mbPdfStatus').textContent = 'Lecture du PDF…';
    Promise.all([loadPdfjs(), file.arrayBuffer()]).then(function (res) {
      // isEvalSupported : jamais de code construit à partir du fichier (PDF piégés).
      return res[0].getDocument({ data: new Uint8Array(res[1]), isEvalSupported: false }).promise;
    }).then(function (doc) {
      current = doc;
      var n = doc.numPages;
      $('mbPdfStatus').textContent = n + ' page' + (n > 1 ? 's' : '') +
        (n > MAX_PAGES ? ' — ' + MAX_PAGES + ' pages au plus par import : décochez celles dont vous n’avez pas besoin.' : '');
      var chain = Promise.resolve();
      for (var i = 1; i <= n; i++) chain = chain.then(thumbnail.bind(null, doc, i, i <= MAX_PAGES));
      return chain.then(updateCount);
    }).catch(function (error) {
      $('mbPdfStatus').textContent = error && error.name === 'PasswordException'
        ? 'Ce PDF est protégé par un mot de passe : il ne peut pas être importé.'
        : 'Ce fichier ne peut pas être lu comme un PDF.';
    });
  }

  function thumbnail(doc, number, checked) {
    if (doc !== current) return null;
    return doc.getPage(number).then(function (page) {
      var base = page.getViewport({ scale: 1 });
      var viewport = page.getViewport({ scale: 220 / Math.max(base.width, base.height) });
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      var label = document.createElement('label');
      label.className = 'mb-pdf-page';
      var box = document.createElement('input');
      box.type = 'checkbox'; box.checked = checked; box.value = number;
      box.addEventListener('change', updateCount);
      var caption = document.createElement('span');
      caption.appendChild(box);
      caption.appendChild(document.createTextNode((isSlides() ? 'Diapositive ' : 'Page ') + number));
      label.appendChild(canvas); label.appendChild(caption);
      $('mbPdfPages').appendChild(label);
      return page.render({ canvasContext: canvas.getContext('2d'), viewport: viewport }).promise;
    });
  }

  function isSlides() { return PRESENTATION.test($('mbPdfName').textContent); }

  function chosen() {
    return Array.prototype.map.call($('mbPdfPages').querySelectorAll('input:checked'), function (b) { return Number(b.value); });
  }
  function updateCount() {
    var n = chosen().length, button = $('mbPdfImport');
    button.disabled = !n || n > MAX_PAGES;
    button.textContent = n > MAX_PAGES ? MAX_PAGES + ' pages au plus' : 'Importer ' + n + ' page' + (n > 1 ? 's' : '');
  }

  /* Une page du PDF → image JPEG envoyée au serveur → {src, width, height} en unités de scène. */
  function importPage(doc, number) {
    return doc.getPage(number).then(function (page) {
      var base = page.getViewport({ scale: 1 });
      var viewport = page.getViewport({ scale: PAGE_SIDE / Math.max(base.width, base.height) });
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
        return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
      }).then(function (blob) {
        var form = new FormData();
        form.append('image', blob, 'page.jpg');
        form.append('usage', 'fond');
        return fetch(config.urls.images, { method: 'POST', credentials: 'same-origin', body: form,
          headers: { 'X-CSRFToken': csrf(), Accept: 'application/json' } });
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (!r.ok) throw new Error(data.detail || 'Envoi de la page ' + number + ' impossible.');
          return { src: data.src, width: Math.round(base.width * SCENE_A4 * 100) / 100,
                   height: Math.round(base.height * SCENE_A4 * 100) / 100, title: (isSlides() ? 'Diapo ' : 'Page ') + number };
        });
      });
    });
  }

  function importChosen() {
    var pages = chosen(), doc = current, done = [];
    if (!doc || !pages.length) return;
    if (!navigator.onLine) { $('mbPdfStatus').textContent = 'Connexion nécessaire pour importer un PDF.'; return; }
    $('mbPdfImport').disabled = true;
    var chain = Promise.resolve();
    pages.forEach(function (number, i) {
      chain = chain.then(function () {
        $('mbPdfStatus').textContent = 'Préparation de la page ' + (i + 1) + ' sur ' + pages.length + '…';
        return importPage(doc, number).then(function (item) { done.push(item); });
      });
    });
    chain.then(function () {
      $('mbPdfDialog').close();
      return board.addImagePages(done);
    }).then(function () {
      if (done.length > 1 && MB.Slides) MB.Slides.open();
      toast(done.length + ' page' + (done.length > 1 ? 's' : '') + ' ajoutée' + (done.length > 1 ? 's' : '') +
        ' : écrivez directement dessus.');
    }).catch(function (error) {
      $('mbPdfStatus').textContent = error.message || 'Import impossible.';
      $('mbPdfImport').disabled = false;
    });
  }

  /* ======================= Fabrication du fichier PDF ======================= */
  /* PDF minimal : une image JPEG par page (DCTDecode), sans bibliothèque. */
  function dataUrlBytes(url) {
    var raw = atob(url.slice(url.indexOf(',') + 1)), bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  function imageSize(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
      img.onerror = reject;
      img.src = url;
    });
  }
  function buildPdf(pages) {
    var chunks = [], length = 0, offsets = [];
    function add(part) {
      if (typeof part === 'string') {
        var bytes = new Uint8Array(part.length);
        for (var i = 0; i < part.length; i++) bytes[i] = part.charCodeAt(i) & 0xff;
        part = bytes;
      }
      chunks.push(part); length += part.length;
    }
    function object(number, body) { offsets[number] = length; add(number + ' 0 obj\n'); body(); add('\nendobj\n'); }
    var count = pages.length, kids = [];
    for (var k = 0; k < count; k++) kids.push((3 + k * 3) + ' 0 R');
    add('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    object(1, function () { add('<< /Type /Catalog /Pages 2 0 R >>'); });
    object(2, function () { add('<< /Type /Pages /Count ' + count + ' /Kids [' + kids.join(' ') + '] >>'); });
    pages.forEach(function (p, i) {
      var n = 3 + i * 3;
      // A4 (portrait ou paysage selon la page), proportions de l'image gardées.
      var w = p.width >= p.height ? 841.89 : 595.28, h = Math.round(w * p.height / p.width * 100) / 100;
      var draw = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Im0 Do Q';
      object(n, function () {
        add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] /Resources << /XObject << /Im0 ' +
            (n + 1) + ' 0 R >> >> /Contents ' + (n + 2) + ' 0 R >>');
      });
      object(n + 1, function () {
        add('<< /Type /XObject /Subtype /Image /Width ' + p.width + ' /Height ' + p.height +
            ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.bytes.length + ' >>\nstream\n');
        add(p.bytes); add('\nendstream');
      });
      object(n + 2, function () { add('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream'); });
    });
    var xref = length, total = 3 + count * 3;
    add('xref\n0 ' + total + '\n0000000000 65535 f \n');
    for (var o = 1; o < total; o++) add(String(offsets[o]).padStart(10, '0') + ' 00000 n \n');
    add('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(chunks, { type: 'application/pdf' });
  }

  /* Toutes les pages du tableau, telles qu'elles sont affichées, en un fichier PDF. */
  function boardPdf() {
    return board.pageImages('jpeg').then(function (urls) {
      return Promise.all(urls.map(function (url) {
        return imageSize(url).then(function (size) { return { width: size.width, height: size.height, bytes: dataUrlBytes(url) }; });
      }));
    }).then(buildPdf);
  }

  function download() {
    toast('Préparation du PDF…');
    boardPdf().then(function (blob) {
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = fileTitle().replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.pdf';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('PDF téléchargé.');
    }).catch(function () { toast('Le PDF n’a pas pu être préparé.', 'error'); });
  }

  /* ======================= Envoyer en devoir ======================= */
  function fillClasses() {
    var host = $('mbSendClasses'), groups = [], byLevel = {};
    if (host.childElementCount) return;
    config.devoirClasses.forEach(function (c) {
      if (!byLevel[c.level]) { byLevel[c.level] = []; groups.push(c.level); }
      byLevel[c.level].push(c);
    });
    groups.forEach(function (level) {
      var block = document.createElement('div');
      block.className = 'mb-send-niveau';
      var title = document.createElement('span');
      title.textContent = level;
      block.appendChild(title);
      byLevel[level].forEach(function (c) {
        var label = document.createElement('label'), box = document.createElement('input');
        box.type = 'checkbox'; box.name = 'classes'; box.value = c.id;
        label.appendChild(box); label.appendChild(document.createTextNode(c.name));
        block.appendChild(label);
      });
      host.appendChild(block);
    });
  }

  function openSend() {
    fillClasses();
    if (!$('mbSendTitre').value) $('mbSendTitre').value = fileTitle();
    $('mbSendStatus').textContent = '';
    $('mbSendGo').disabled = false;
    $('mbSendDialog').showModal();
  }

  function send() {
    var status = $('mbSendStatus'), go = $('mbSendGo');
    var classes = Array.prototype.map.call($('mbSendClasses').querySelectorAll('input:checked'), function (b) { return b.value; });
    var titre = $('mbSendTitre').value.trim();
    if (!titre) { status.textContent = 'Donnez un titre au devoir.'; $('mbSendTitre').focus(); return; }
    if (!classes.length) { status.textContent = 'Choisissez au moins une classe.'; return; }
    go.disabled = true;
    status.textContent = 'Préparation du PDF…';
    boardPdf().then(function (blob) {
      status.textContent = 'Envoi…';
      var form = new FormData();
      form.append('titre', titre);
      form.append('consigne', $('mbSendConsigne').value);
      classes.forEach(function (id) { form.append('classes', id); });
      form.append('date_limite', $('mbSendDate').value);
      form.append('rendu_en_ligne', $('mbSendRendu').checked ? '1' : '0');
      form.append('verrouille', $('mbSendVerrou').checked ? '1' : '0');
      form.append('ouverture_le', $('mbSendVerrou').checked ? $('mbSendOuverture').value : '');
      form.append('fichier', blob, 'tableau.pdf');
      return fetch(config.urls.sendDevoir, { method: 'POST', credentials: 'same-origin', body: form,
        headers: { 'X-CSRFToken': csrf(), Accept: 'application/json' } });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error(data.error || 'Envoi impossible (' + r.status + ').');
        return data;
      });
    }).then(function (data) {
      status.textContent = '';
      var ok = document.createElement('span');
      ok.textContent = '✓ ' + data.message + ' ';
      var link = document.createElement('a');
      link.href = data.url; link.textContent = 'Voir le devoir'; link.target = '_blank'; link.rel = 'noopener';
      status.appendChild(ok); status.appendChild(link);
    }).catch(function (error) {
      status.textContent = error.message || 'Envoi impossible.';
      go.disabled = false;
    });
  }

  /* ======================= Branchements ======================= */
  document.addEventListener('DOMContentLoaded', function () {
    board = MB.board;
    $('mbImportPdf').addEventListener('click', function () { $('mbPdfFile').click(); });
    $('mbPdfFile').addEventListener('change', function () { openFile(this.files[0]); this.value = ''; });
    $('mbPdfAll').addEventListener('click', function () {
      $('mbPdfPages').querySelectorAll('input').forEach(function (b) { b.checked = true; }); updateCount();
    });
    $('mbPdfNone').addEventListener('click', function () {
      $('mbPdfPages').querySelectorAll('input').forEach(function (b) { b.checked = false; }); updateCount();
    });
    $('mbPdfImport').addEventListener('click', importChosen);
    $('mbPdfDialog').addEventListener('close', function () { if (current) { current.destroy(); current = null; } });
    if ($('mbSendBtn')) {
      $('mbSendBtn').addEventListener('click', openSend);
      $('mbSendGo').addEventListener('click', send);
      $('mbSendVerrou').addEventListener('change', function () { $('mbSendOuvertureRow').hidden = !this.checked; });
      $('mbSendToShare').addEventListener('click', function () { $('mbSendDialog').close(); $('mbShareBtn').click(); });
      // Nouveau devoir à chaque ouverture : un second envoi ne doit pas partir par erreur.
      $('mbSendDialog').addEventListener('close', function () { $('mbSendGo').disabled = false; });
    }
  });

  MB.Pdf = { download: download, build: boardPdf };
})(window);

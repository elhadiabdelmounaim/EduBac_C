"""PowerPoint dans le tableau mathématique (Chrome) : ouvrir un .pptx (converti par LibreOffice),
voir les diapositives en vignettes dans le panneau latéral, en choisir une, écrire dessus."""
import os
import shutil
import tempfile
import unittest

from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.test import override_settings
from django.urls import reverse
from playwright.sync_api import expect, sync_playwright

from accounts.models import User
from mathboard import convert
from mathboard.models import WhiteboardDocument, WhiteboardPage
from mathboard.test_presentation import make_pptx

from .test_chat_moderation import SingleThreadLiveServer
from .test_direct_carnet import session_pour

MEDIA = tempfile.mkdtemp(prefix='edubac-slides-')
CAPTURE = os.environ.get('EDUBAC_CAPTURE', '')


@unittest.skipUnless(convert.enabled(), 'LibreOffice absent')
@override_settings(MEDIA_ROOT=MEDIA)
class MathboardSlidesBrowserTests(StaticLiveServerTestCase):
    server_thread_class = SingleThreadLiveServer

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.prof = User.objects.create_user(username='prof-slides', email='ps@example.test', role='teacher')
        self.document = WhiteboardDocument.objects.create(title='Cours : limites', owner=self.prof)
        WhiteboardPage.objects.create(document=self.document, uid='page-1', position=0, background='grid')
        self.session = session_pour(self.prof)
        self.dossier = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dossier, True)
        self.pptx = str(make_pptx(self.dossier, pages=3))

    def test_ouvrir_un_powerpoint_choisir_une_diapositive_et_ecrire(self):
        erreurs = []
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or shutil.which('chromium'),
                                     headless=True, args=['--no-sandbox'])
            contexte = nav.new_context(viewport={'width': 1366, 'height': 860})
            contexte.add_cookies([{'name': 'sessionid', 'value': self.session, 'url': self.live_server_url}])
            page = contexte.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
            page.goto(self.live_server_url + reverse('mathboard:editor', args=[self.document.pk]))
            page.wait_for_function('window.MB && MB.board && MB.board.pages.length > 0')
            expect(page.locator('#mbSlidesPanel')).to_be_hidden()       # tableau blanc : panneau fermé

            page.locator('#mbExportBtn').click()
            with page.expect_file_chooser() as choix:
                page.locator('#mbImportPdf').click()
            choix.value.set_files(self.pptx)
            vignettes = page.locator('.mb-pdf-page')
            expect(vignettes).to_have_count(3, timeout=90000)             # conversion LibreOffice
            expect(vignettes.nth(1)).to_contain_text('Diapositive 2')
            page.locator('#mbPdfImport').click()
            expect(page.locator('#mbPdfDialog')).not_to_be_visible(timeout=30000)

            # Panneau ouvert : la page blanche d'origine + 3 diapositives.
            expect(page.locator('#mbSlidesPanel')).to_be_visible()
            diapos = page.locator('.mb-slide')
            expect(diapos).to_have_count(4)
            expect(diapos.nth(2)).to_contain_text('Diapo 2')
            diapos.nth(2).click()
            expect(diapos.nth(2)).to_have_class('mb-slide is-active')
            page.wait_for_function("MB.board.page().title === 'Diapo 2'")
            # Diapositive paysage : entière et centrée dans le tableau.
            cadre = page.evaluate("""(() => { const b = MB.board, t = b.canvas.viewportTransform, i = b.page().background_image;
                return {left: t[4], top: t[5], right: b.canvas.width - (t[4] + i.width * t[0]),
                        bottom: b.canvas.height - (t[5] + i.height * t[3]), large: i.width > i.height}; })()""")
            self.assertTrue(cadre['large'])
            self.assertGreaterEqual(min(cadre.values()), 0)
            self.assertLess(abs(cadre['left'] - cadre['right']), 2)

            # Écrire au crayon sur la diapositive.
            page.locator('[data-tool="pen"]').click()
            boite = page.locator('#mbCanvasHost').bounding_box()
            x, y = boite['x'] + boite['width'] / 2, boite['y'] + boite['height'] / 2
            page.mouse.move(x - 120, y)
            page.mouse.down()
            page.mouse.move(x, y + 40, steps=6)
            page.mouse.move(x + 120, y, steps=6)
            page.mouse.up()
            page.wait_for_function("document.getElementById('mbStatus').dataset.state === 'saved'")
            expect(diapos.nth(2).locator('.mb-slide-ink')).to_be_visible()
            if CAPTURE:
                page.screenshot(path=CAPTURE)

            # Clavier : page suivante.
            page.keyboard.press('PageDown')
            page.wait_for_function("MB.board.page().title === 'Diapo 3'")
            page.locator('#mbSlidesClose').click()
            expect(page.locator('#mbSlidesPanel')).to_be_hidden()
            nav.close()
        self.assertEqual(erreurs, [])

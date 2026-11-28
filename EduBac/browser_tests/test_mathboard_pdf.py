"""Tableau mathématique et PDF dans Chrome : importer un PDF (choix des pages), écrire dessus sans
pouvoir effacer la page, télécharger le tableau en fichier PDF, l'envoyer en devoir à une classe."""
import io
import os
import shutil
import tempfile

from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.test import override_settings
from django.urls import reverse
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

from accounts.models import User
from classrooms.models import Classroom
from devoirs.models import Devoir
from mathboard.models import WhiteboardDocument, WhiteboardPage

from .test_chat_moderation import SingleThreadLiveServer
from .test_direct_carnet import session_pour

MEDIA = tempfile.mkdtemp(prefix='edubac-pdf-nav-')
ENONCE = '''<html><body style="font: 16pt serif; padding: 30px">
<h1>Exercice 1</h1><p>lim (x→0) sin(3x)/x = ....................</p>
<div style="page-break-after: always"></div>
<h1>Exercice 2</h1><p>f'(x) = ....................</p></body></html>'''


@override_settings(MEDIA_ROOT=MEDIA)
class MathboardPdfBrowserTests(StaticLiveServerTestCase):
    server_thread_class = SingleThreadLiveServer

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.prof = User.objects.create_user(username='prof-pdf', email='pp@example.test', role='teacher')
        self.eleve = User.objects.create_user(username='eleve-pdf', email='ep@example.test', role='student')
        self.classe = Classroom.objects.create(name='2bac1', niveau='tronc_commun', teacher=self.prof)
        self.classe.add_member(self.eleve)
        self.document = WhiteboardDocument.objects.create(title='Limites : exercices', owner=self.prof)
        WhiteboardPage.objects.create(document=self.document, uid='page-1', position=0, background='grid')
        self.session = session_pour(self.prof)
        self.dossier = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dossier, True)

    def test_importer_ecrire_telecharger_envoyer(self):
        enonce = os.path.join(self.dossier, 'enonce.pdf')
        erreurs = []
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or shutil.which('chromium'),
                                     headless=True, args=['--no-sandbox'])
            fabrique = nav.new_page()
            fabrique.set_content(ENONCE)
            fabrique.pdf(path=enonce, format='A4')
            fabrique.close()

            contexte = nav.new_context(viewport={'width': 1366, 'height': 860}, accept_downloads=True)
            contexte.add_cookies([{'name': 'sessionid', 'value': self.session, 'url': self.live_server_url}])
            page = contexte.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
            page.goto(self.live_server_url + reverse('mathboard:editor', args=[self.document.pk]))
            page.wait_for_function('window.MB && MB.board && MB.board.pages.length > 0')

            # Import : 2 pages lues, on ne garde que la seconde.
            page.locator('#mbExportBtn').click()
            with page.expect_file_chooser() as choix:
                page.locator('#mbImportPdf').click()
            choix.value.set_files(enonce)
            vignettes = page.locator('.mb-pdf-page')
            expect(vignettes).to_have_count(2)
            expect(page.locator('#mbPdfImport')).to_have_text('Importer 2 pages')
            vignettes.nth(0).locator('input').uncheck()
            page.locator('#mbPdfImport').click()
            expect(page.locator('#mbPdfDialog')).not_to_be_visible(timeout=30000)
            page.wait_for_function('MB.board.pages.length === 2 && MB.board.page().background_image.src')
            page.wait_for_function("document.getElementById('mbStatus').dataset.state === 'saved'")

            # Écriture au stylo, puis gomme « objet entier » au milieu de la page : la page reste.
            page.keyboard.press('p')
            boite = page.locator('#mbCanvasHost').bounding_box()
            page.mouse.move(boite['x'] + 500, boite['y'] + 300)
            page.mouse.down()
            for i in range(12):
                page.mouse.move(boite['x'] + 500 + i * 15, boite['y'] + 300 + (i % 3) * 6)
            page.mouse.up()
            page.keyboard.press('e')
            page.mouse.move(boite['x'] + 400, boite['y'] + 500)
            page.mouse.down()
            page.mouse.move(boite['x'] + 460, boite['y'] + 520, steps=5)
            page.mouse.up()
            page.wait_for_function("document.getElementById('mbStatus').dataset.state === 'saved'")
            self.assertEqual(page.evaluate('Object.keys(MB.board.page().objects).length'), 1)
            self.assertTrue(page.evaluate('!!MB.board.page().background_image.src'))

            # Téléchargement : un vrai fichier PDF, une page par page du tableau.
            page.locator('#mbExportBtn').click()
            with page.expect_download() as telechargement:
                page.locator('[data-export="pdf"]').click()
            self.assertEqual(telechargement.value.suggested_filename, 'Limites exercices.pdf')
            chemin = os.path.join(self.dossier, 'tableau.pdf')
            telechargement.value.save_as(chemin)

            # Envoi en devoir à la classe.
            page.locator('#mbSendBtn').click()
            expect(page.locator('#mbSendTitre')).to_have_value('Limites : exercices')
            page.locator('#mbSendClasses input').check()
            page.locator('#mbSendGo').click()
            expect(page.locator('#mbSendStatus a')).to_have_text('Voir le devoir', timeout=30000)
            expect(page.locator('#mbSendGo')).to_be_disabled()      # pas de second envoi par erreur
            self.assertEqual(erreurs, [])
            nav.close()

        with open(chemin, 'rb') as f:
            lecteur = PdfReader(io.BytesIO(f.read()))
        self.assertEqual(len(lecteur.pages), 2)
        self.assertAlmostEqual(float(lecteur.pages[1].mediabox.width), 595.28, places=1)   # A4 portrait
        fond = self.document.pages.get(position=1).background_image
        self.assertRegex(fond['src'], rf'^/tableau-maths/{self.document.pk}/images/[0-9a-f]{{32}}\.jpg$')
        self.assertAlmostEqual(fond['width'], 1000, delta=2)
        devoir = Devoir.objects.get()
        self.assertEqual(list(devoir.classes.all()), [self.classe])
        fichier = devoir.fichiers.get()
        self.assertEqual(fichier.nom, 'Limites exercices.pdf')
        self.assertEqual(len(PdfReader(fichier.fichier.open('rb')).pages), 2)

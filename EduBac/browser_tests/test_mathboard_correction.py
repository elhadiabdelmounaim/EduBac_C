"""Travail à rendre dans Chrome : le professeur trace une zone de réponse sur le sujet, l'élève
répond sur sa copie (sans pouvoir toucher au sujet) et la rend, le professeur note la zone et
rend la correction, que l'élève ne voit qu'à ce moment-là."""
import os
import shutil

from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.urls import reverse
from playwright.sync_api import expect, sync_playwright

from accounts.models import User
from classrooms.models import Classroom
from mathboard.models import WhiteboardDocument, WhiteboardPage

from .test_chat_moderation import SingleThreadLiveServer
from .test_direct_carnet import session_pour


class MathboardCorrectionBrowserTests(StaticLiveServerTestCase):
    server_thread_class = SingleThreadLiveServer

    def setUp(self):
        self.prof = User.objects.create_user(username='prof-zone', email='pz@example.test', role='teacher')
        self.eleve = User.objects.create_user(username='eleve-zone', email='ez@example.test', role='student',
                                              first_name='Salma', last_name='Zone')
        self.classe = Classroom.objects.create(name='1bac2', niveau='tronc_commun', teacher=self.prof)
        self.classe.add_member(self.eleve)
        self.sujet = WhiteboardDocument.objects.create(title='Limites', owner=self.prof, classroom=self.classe,
                                                       accepts_submissions=True)
        WhiteboardPage.objects.create(document=self.sujet, uid='page-1', position=0, content={
            'enonce': {'id': 'enonce', 'type': 'i-text', 'text': 'Calculer lim sin(3x)/x', 'left': 40, 'top': 30,
                       'fontSize': 24, 'fill': '#212529', 'z': 1, '_by': self.prof.pk, '_rev': 1}})

    def ouvrir(self, nav, user, document_id, erreurs):
        contexte = nav.new_context(viewport={'width': 1366, 'height': 860})
        contexte.add_cookies([{'name': 'sessionid', 'value': self.sessions[user.pk], 'url': self.live_server_url}])
        page = contexte.new_page()
        page.on('pageerror', lambda e: erreurs.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.goto(self.live_server_url + reverse('mathboard:editor', args=[document_id]))
        page.wait_for_function('window.MB && MB.board && MB.board.pages.length > 0 && MB.board.documentInfo')
        return page

    def scene(self, page, x, y):
        """Point de la scène (vue initiale, sans zoom) → position à l'écran."""
        box = page.evaluate("(() => { const r = MB.board.canvas.upperCanvasEl.getBoundingClientRect();"
                            " const t = MB.board.canvas.viewportTransform; return [r.left, r.top, t[0], t[4], t[5]]; })()")
        return box[0] + box[3] + x * box[2], box[1] + box[4] + y * box[2]

    def glisser(self, page, de, a):
        page.mouse.move(*self.scene(page, *de))
        page.mouse.down()
        page.mouse.move(*self.scene(page, (de[0] + a[0]) / 2, (de[1] + a[1]) / 2), steps=4)
        page.mouse.move(*self.scene(page, *a), steps=4)
        page.mouse.up()

    def etat_serveur(self, page):
        """Objets de la première page tels que le serveur les renvoie à cet utilisateur."""
        return page.evaluate("fetch(MB.board.config.urls.state, {credentials: 'same-origin'})"
                             ".then(r => r.json()).then(s => s.pages[0].objects)")

    def enregistre(self, page):
        page.wait_for_function("document.getElementById('mbStatus').dataset.state === 'saved' && !MB.board.sync.pending().length")

    def test_zone_copie_correction(self):
        erreurs = []
        self.sessions = {u.pk: session_pour(u) for u in (self.prof, self.eleve)}
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or shutil.which('chromium'),
                                     headless=True, args=['--no-sandbox'])
            # 1. Le professeur trace la zone de réponse et fixe son barème.
            prof = self.ouvrir(nav, self.prof, self.sujet.pk, erreurs)
            expect(prof.locator('[data-tool="zone"]')).to_be_visible()
            expect(prof.locator('[data-tool="score"]')).to_be_hidden()
            prof.locator('[data-tool="zone"]').click()
            self.glisser(prof, (40, 90), (440, 260))
            expect(prof.locator('#mbZoneDialog')).to_be_visible()
            expect(prof.locator('#mbZoneLabel')).to_have_value('Q1')
            prof.locator('#mbZonePoints').fill('2')
            prof.locator('#mbZoneSave').click()
            self.enregistre(prof)
            zone = self.etat_serveur(prof)
            zone = next(o for o in zone.values() if o['type'] == 'zone')
            self.assertEqual((zone['label'], zone['points'], round(zone['width'])), ('Q1', 2, 400))

            # 2. L'élève fait sa copie : le sujet et la zone sont verrouillés, il écrit et rend.
            eleve = self.ouvrir(nav, self.eleve, self.sujet.pk, erreurs)
            eleve.locator('#mbWorkBtn').click()
            eleve.wait_for_function('window.MB && MB.board && MB.board.config.isCopy && MB.board.canEdit()'
                                    ' && MB.board.pages.length > 0')
            copie_id = eleve.evaluate('MB.board.config.id')
            self.assertFalse(eleve.evaluate("Object.values(MB.board.page().objects).some(m => MB.board.owns(m))"))
            expect(eleve.locator('[data-tool="zone"]')).to_be_hidden()
            expect(eleve.locator('[data-tool="score"]')).to_be_hidden()
            eleve.locator('[data-tool="pen"]').click()
            self.glisser(eleve, (80, 150), (300, 170))
            self.enregistre(eleve)
            eleve.locator('[data-tool="eraser"]').click()            # la gomme ne prend pas l'énoncé
            eleve.mouse.click(*self.scene(eleve, 60, 42))
            self.enregistre(eleve)
            self.assertIn('enonce', self.etat_serveur(eleve))
            eleve.locator('#mbWorkBtn').click()
            eleve.locator('#mbWorkSubmit').click()
            eleve.wait_for_function("MB.board.documentInfo.submission_status === 'submitted'")

            # 3. Le professeur corrige : note de la zone, marque ✓, total proposé comme note.
            prof.goto(self.live_server_url + reverse('mathboard:editor', args=[copie_id]))
            prof.wait_for_function('window.MB && MB.board && MB.board.documentInfo && MB.board.canEdit()')
            expect(prof.locator('[data-tool="score"]')).to_be_visible()
            expect(prof.locator('#mbCopyNav')).to_be_visible()
            self.assertEqual(prof.evaluate('MB.board.color'), '#e03131')
            prof.locator('[data-tool="score"]').click()
            prof.mouse.click(*self.scene(prof, 200, 200))
            expect(prof.locator('#mbScoreDialog')).to_be_visible()
            expect(prof.locator('#mbScoreMax')).to_have_text('/ 2')
            prof.locator('#mbScoreValue').fill('1,5')
            prof.locator('#mbScoreSave').click()
            prof.locator('[data-tool="mark-ok"]').click()
            prof.mouse.click(*self.scene(prof, 320, 160))
            self.enregistre(prof)
            expect(prof.locator('#mbWorkTotalLine')).to_contain_text('1,5 / 2')
            expect(prof.locator('#mbWorkTotalLine')).to_contain_text('15/20')

            # Pendant la correction, l'élève ne voit rien de nouveau.
            eleve.reload()
            eleve.wait_for_function('window.MB && MB.board && MB.board.documentInfo')
            self.assertFalse(eleve.evaluate("Object.values(MB.board.page().objects).some(m => m.type === 'mark')"))

            prof.locator('#mbWorkBtn').click()
            expect(prof.locator('#mbWorkGrade')).to_have_value('15/20')
            expect(prof.locator('#mbWorkTotal')).to_contain_text('1,5 / 2')
            prof.locator('#mbWorkComment').fill('Bonne idée, justifier la limite.')
            prof.locator('#mbWorkReturn').click()
            prof.wait_for_function("MB.board.documentInfo.submission_status === 'returned'")

            # 4. Correction rendue : l'élève voit les marques et le total.
            eleve.wait_for_function("MB.board.documentInfo.submission_status === 'returned'", timeout=30000)
            eleve.wait_for_function("Object.values(MB.board.page().objects).filter(m => m.type === 'mark').length === 2",
                                    timeout=30000)
            expect(eleve.locator('#mbWorkTotalLine')).to_contain_text('15/20')
            expect(eleve.locator('#mbWorkBanner')).to_contain_text('15/20')
            nav.close()
        copie = WhiteboardDocument.objects.get(pk=copie_id, source=self.sujet, owner=self.eleve)
        self.assertEqual(copie.grade, '15/20')
        self.assertEqual(erreurs, [])

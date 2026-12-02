"""Thème de couleurs dans Chrome : choix dans le menu 🎨, effet immédiat, conservé au rechargement,
combiné au mode sombre, barre d'état du téléphone assortie."""
import os
import shutil

from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.urls import reverse
from playwright.sync_api import expect, sync_playwright

from accounts.models import User

from .test_chat_moderation import SingleThreadLiveServer
from .test_direct_carnet import session_pour


class PaletteBrowserTests(StaticLiveServerTestCase):
    server_thread_class = SingleThreadLiveServer

    def setUp(self):
        self.eleve = User.objects.create_user(username='eleve-theme', email='et@example.test', role='student')
        self.session = session_pour(self.eleve)

    def test_choisir_un_theme(self):
        erreurs = []
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or shutil.which('chromium'),
                                     headless=True, args=['--no-sandbox'])
            contexte = nav.new_context(viewport={'width': 1280, 'height': 800})
            contexte.add_cookies([{'name': 'sessionid', 'value': self.session, 'url': self.live_server_url}])
            page = contexte.new_page()
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.goto(self.live_server_url + reverse('accounts:profile'))
            fond = "getComputedStyle(document.querySelector('.edubac-sidebar')).backgroundColor"
            self.assertEqual(page.evaluate(fond), 'rgb(77, 102, 86)')       # thème EduBac : barre sauge
            expect(page.locator('.edubac-sidebar .sidebar-profil')).to_contain_text('Élève')

            page.locator('#paletteToggle').click()
            page.locator('.palette-menu [data-palette-choix="tableau"]').click()
            self.assertEqual(page.evaluate("document.documentElement.dataset.palette"), 'tableau')
            self.assertEqual(page.evaluate(fond), 'rgb(255, 255, 255)')   # cadre clair dans tous les thèmes
            accent = "getComputedStyle(document.documentElement).getPropertyValue('--accent-solid').trim()"
            self.assertEqual(page.evaluate(accent), '#2f7356')
            expect(page.locator('.palette-grille [data-palette-choix="tableau"]')).to_have_attribute('aria-checked', 'true')
            page.wait_for_load_state('networkidle')

            page.reload()                                   # enregistré dans le compte
            self.assertEqual(page.evaluate("document.documentElement.dataset.palette"), 'tableau')
            self.assertEqual(page.locator('meta[name="theme-color"]').get_attribute('content'), '#ffffff')
            page.locator('#themeToggle').click()            # + mode sombre
            self.assertEqual(page.evaluate(fond), 'rgb(19, 27, 23)')
            self.assertEqual(page.locator('meta[name="theme-color"]').get_attribute('content'), '#131b17')

            page.locator('.palette-grille [data-palette-choix="classique"]').click()
            self.assertIsNone(page.evaluate("document.documentElement.getAttribute('data-palette')"))
            page.wait_for_load_state('networkidle')
            self.assertEqual(erreurs, [])
            nav.close()
        self.eleve.refresh_from_db()
        self.assertEqual(self.eleve.palette, '')

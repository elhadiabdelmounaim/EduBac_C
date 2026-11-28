"""Thème de couleurs : enregistré dans le compte, appliqué avant l'affichage, menu et page Profil."""
from django.test import TestCase
from django.urls import reverse

from .models import User
from .palettes import PALETTES


class PaletteTests(TestCase):
    def setUp(self):
        self.eleve = User.objects.create_user(username='salma', email='s@example.test', role='student')

    def connecter(self, user):
        session = self.client.session
        session['user_id'] = user.pk
        session['password_session_version'] = user.password_session_version
        session.save()

    def test_le_choix_suit_le_compte(self):
        self.connecter(self.eleve)
        url = reverse('accounts:palette')
        reponse = self.client.post(url, {'palette': 'tableau'}, HTTP_ACCEPT='application/json')
        self.assertEqual(reponse.json(), {'palette': 'tableau'})
        self.eleve.refresh_from_db()
        self.assertEqual(self.eleve.palette, 'tableau')
        page = self.client.get(reverse('accounts:profile'))
        self.assertContains(page, 'p="tableau"')                    # appliqué avant l'affichage
        self.assertEqual(self.client.post(url, {'palette': 'classique'}).json(), {'palette': 'classique'})
        self.eleve.refresh_from_db()
        self.assertEqual(self.eleve.palette, '')

    def test_refus(self):
        url = reverse('accounts:palette')
        self.assertNotEqual(self.client.post(url, {'palette': 'tableau'}).status_code, 200)   # sans compte
        self.connecter(self.eleve)
        self.assertEqual(self.client.post(url, {'palette': '"><script>'}).status_code, 400)
        self.assertEqual(self.client.get(url).status_code, 405)
        self.eleve.refresh_from_db()
        self.assertEqual(self.eleve.palette, '')

    def test_menu_et_page_profil(self):
        self.connecter(self.eleve)
        page = self.client.get(reverse('accounts:profile'))
        for p in PALETTES:
            self.assertContains(page, f'data-palette-choix="{p["code"] or "classique"}"', count=3)   # menu 🎨, menu ⋮ du téléphone, Profil
        self.assertContains(page, 'id="paletteToggle"')
        self.assertContains(page, 'role="radio"')
        # Visiteur : le thème vient de l'appareil (aucune valeur du serveur).
        self.client.logout()
        accueil = self.client.get('/')
        self.assertContains(accueil, 'p=null')
        self.assertContains(accueil, 'id="paletteToggle"')

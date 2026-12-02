"""Outils de construction à la GeoGebra dans la fenêtre « Figure et courbe » (Chrome) :
choisir un outil, cliquer sur la figure, la commande s'écrit ; toutes les commandes du langage."""
import os
import re
import shutil

from django.contrib.staticfiles.testing import StaticLiveServerTestCase
from django.urls import reverse
from playwright.sync_api import expect, sync_playwright

from accounts.models import User
from mathboard.models import WhiteboardDocument, WhiteboardPage

from .test_chat_moderation import SingleThreadLiveServer
from .test_direct_carnet import session_pour

CAPTURE = os.environ.get('EDUBAC_CAPTURE', '')

TOUTES_LES_COMMANDES = '''A = (0, 0)
B = (4, 0)
C = (1, 3)
D = (-2, 2)
E = (-3, -1)
a = Curseur(0, 5, 0.5, 2)
f(x) = a*x^2 - 1
P = PointSur(f, 1, 1)
s = Segment(A, B)
d = Droite(A, C)
r = DemiDroite(B, C)
u = Vecteur(D, E)
l = LigneBrisee(A, D, E)
M = Milieu(A, B)
N = Milieu(s)
pe = Perpendiculaire(C, s)
pa = Parallele(D, s)
me = Mediatrice(A, C)
bi = Bissectrice(B, A, C)
c = Cercle(A, 2)
c2 = Cercle(A, B, C)
c3 = Compas(A, C, B)
c4 = Compas(s, D)
O = Centre(c2)
t = Tangentes(D, c)
T = Tangente(f, 1)
I = Intersection(c, s)
J = Intersection(c, d, 1)
G = PointSur(c)
k = SegmentLongueur(D, 2, 30)
poly = Polygone(A, B, C)
reg = PolygoneRegulier(D, E, 5)
dc = DemiCercle(A, B)
ar = Arc(A, B, C)
ar3 = ArcPar3Points(A, C, D)
se = Secteur(A, B, C)
se3 = SecteurPar3Points(B, C, D)
el = Ellipse(A, B, C)
hy = Hyperbole(A, B, D)
pb = Parabole(C, s)
co = Conique(A, B, C, D, E)
an = Angle(B, A, C)
am = AngleMesure(B, A, 60)
m1 = Distance(A, B)
m2 = Distance(C, s)
m3 = Longueur(s)
m4 = Aire(poly)
m5 = Perimetre(poly)
m6 = Pente(d)
m7 = Aire(c)
C1 = Symetrie(C, s)
p2 = Symetrie(poly, M)
p3 = Rotation(poly, A, 90)
p4 = Translation(poly, u)
p5 = Homothetie(poly, A, -0.5)
c5 = Homothetie(c, B, 2)
d2 = Rotation(d, B, a*10)
V = Verticale(a)
Texte((1, -2), "Figure, test")
Q = (a, 1) [rouge]
cache = Segment(B, C) [caché]'''


class GeogebraToolsBrowserTests(StaticLiveServerTestCase):
    server_thread_class = SingleThreadLiveServer

    def setUp(self):
        self.prof = User.objects.create_user(username='prof-geo', email='pg@example.test', role='teacher')
        self.document = WhiteboardDocument.objects.create(title='Géométrie', owner=self.prof)
        WhiteboardPage.objects.create(document=self.document, uid='page-1', position=0, background='grid')
        self.session = session_pour(self.prof)

    def ouvrir(self, pw, erreurs):
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE') or shutil.which('chromium'),
                                 headless=True, args=['--no-sandbox'])
        contexte = nav.new_context(viewport={'width': 1366, 'height': 900})
        contexte.add_cookies([{'name': 'sessionid', 'value': self.session, 'url': self.live_server_url}])
        page = contexte.new_page()
        page.on('pageerror', lambda e: erreurs.append(str(e)))
        page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
        page.goto(self.live_server_url + reverse('mathboard:editor', args=[self.document.pk]))
        page.wait_for_function('window.MB && MB.board && MB.board.pages.length > 0')
        page.click('#mbGeoBtn')
        page.wait_for_function('MB.GeoTools.board()')
        page.fill('#mbGeoScript', '')
        page.dispatch_event('#mbGeoScript', 'input')
        page.wait_for_timeout(600)
        return nav, page

    def outil(self, page, ident):
        page.locator(f'.mb-geo-group:has([data-tool="{ident}"]) .mb-geo-more').click()
        page.locator(f'.mb-geo-item[data-tool="{ident}"]').click()
        expect(page.locator('#mbGeoHint')).to_contain_text(page.locator(f'.mb-geo-item[data-tool="{ident}"] span').inner_text())

    def clic(self, page, x, y):
        sx, sy = page.evaluate("""([x, y]) => { const b = MB.GeoTools.board();
            const c = new JXG.Coords(JXG.COORDS_BY_USER, [x, y], b), r = b.containerObj.getBoundingClientRect();
            return [r.left + c.scrCoords[1], r.top + c.scrCoords[2]]; }""", [x, y])
        page.mouse.click(sx, sy)
        page.wait_for_timeout(150)

    def script(self, page):
        return page.input_value('#mbGeoScript')

    def coords(self, page, nom):
        return page.evaluate("(n) => { const o = MB.GeoTools.objects()[n]; return [o.X(), o.Y()]; }", nom)

    def test_construire_au_clic_comme_geogebra(self):
        erreurs = []
        with sync_playwright() as pw:
            nav, page = self.ouvrir(pw, erreurs)
            self.assertEqual(page.locator('.mb-geo-group').count(), 11)

            # Points : clic dans le vide → A, B, C (arrondis aux entiers proches).
            self.outil(page, 'point')
            for x, y in ((0, 0), (3.97, 0.04), (1, 2.7)):
                self.clic(page, x, y)
            self.assertIn('A = (0, 0)\nB = (4, 0)\nC = (1, 2.7)', self.script(page))

            self.outil(page, 'segment')
            self.clic(page, 0, 0); self.clic(page, 4, 0)
            self.assertIn('s1 = Segment(A, B)', self.script(page))

            self.outil(page, 'polygon')
            for x, y in ((0, 0), (4, 0), (1, 2.7), (0, 0)):
                self.clic(page, x, y)
            self.assertIn('p1 = Polygone(A, B, C)', self.script(page))

            self.outil(page, 'midpoint')
            self.clic(page, 0, 0); self.clic(page, 4, 0)
            self.assertIn('D = Milieu(A, B)', self.script(page))

            # Perpendiculaire : le point puis le segment (ordre libre).
            self.outil(page, 'perpendicular')
            self.clic(page, 3, 0); self.clic(page, 1, 2.7)
            self.assertIn('d1 = Perpendiculaire(C, s1)', self.script(page))

            # Cercle (centre, rayon) : la valeur est demandée.
            self.outil(page, 'circleR')
            self.clic(page, 0, 0)
            expect(page.locator('#mbGeoAsk')).to_be_visible()
            page.fill('#mbGeoAsk0', '2')
            page.click('#mbGeoAskOk')
            self.assertIn('c1 = Cercle(A, 2)', self.script(page))

            # Intersection : un clic sur le croisement du cercle et de la perpendiculaire.
            self.outil(page, 'intersect')
            self.clic(page, 1, 1.732)
            self.assertRegex(self.script(page), r'E = Intersection\((c1, d1|d1, c1)(, 1)?\)')
            x, y = self.coords(page, 'E')
            self.assertAlmostEqual(x, 1, places=3)
            self.assertAlmostEqual(y, 3 ** 0.5, places=3)

            # Symétrie axiale de C par rapport à (AB).
            self.outil(page, 'reflectline')
            self.clic(page, 1, 2.7); self.clic(page, 3, 0)
            self.assertIn("C' = Symetrie(C, s1)", self.script(page))
            x, y = self.coords(page, "C'")
            self.assertAlmostEqual(x, 1, places=6)
            self.assertAlmostEqual(y, -2.7, places=6)

            # Rotation du triangle autour de A (clic à l'intérieur du triangle).
            self.outil(page, 'rotate')
            self.clic(page, 1.6, 0.8); self.clic(page, 0, 0)
            page.fill('#mbGeoAsk0', '90')
            page.keyboard.press('Enter')
            self.assertIn('p2 = Rotation(p1, A, 90)', self.script(page))

            self.outil(page, 'angle')
            self.clic(page, 4, 0); self.clic(page, 0, 0); self.clic(page, 1, 2.7)
            self.assertIn('ang1 = Angle(B, A, C)', self.script(page))

            self.outil(page, 'distance')
            self.clic(page, 0, 0); self.clic(page, 4, 0)
            self.assertIn('m1 = Distance(A, B)', self.script(page))

            # Curseur, puis une fonction qui l'utilise.
            self.outil(page, 'slider')
            self.clic(page, -3, 3)
            page.click('#mbGeoAskOk')
            self.assertIn('a = Curseur(-5, 5, 0.1, 1)', self.script(page))

            # Relation : (AB) et la perpendiculaire.
            self.outil(page, 'relation')
            self.clic(page, 3, 0); self.clic(page, 1, -1)
            expect(page.locator('#mbGeoHint')).to_contain_text('perpendiculaires')

            # Valeur refusée : rien n'est ajouté, le message s'affiche.
            avant = self.script(page)
            self.outil(page, 'regular')
            self.clic(page, 4, 0); self.clic(page, 1, 2.7)
            page.fill('#mbGeoAsk0', '2')
            page.click('#mbGeoAskOk')
            expect(page.locator('#mbGeoHint')).to_contain_text('entier de 3 à 30')
            self.assertEqual(self.script(page), avant)

            # Supprimer (AB) supprime aussi ce qui en dépend ; Annuler le rétablit.
            self.outil(page, 'delete')
            self.clic(page, 3, 0)
            apres = self.script(page)
            for disparu in ('s1 = Segment', 'Perpendiculaire', 'Intersection', "C' ="):
                self.assertNotIn(disparu, apres)
            self.assertIn('p1 = Polygone(A, B, C)', apres)
            page.click('#mbGeoUndo')
            self.assertEqual(self.script(page), avant)

            # Cacher puis montrer un objet.
            self.outil(page, 'showhide')
            self.clic(page, 1, 2.7)
            self.assertIn('C = (1, 2.7) [caché]', self.script(page))
            self.clic(page, 1, 2.7)
            self.assertIn('C = (1, 2.7)\n', self.script(page))

            # Échap : retour à l'outil Déplacer, la fenêtre reste ouverte.
            page.locator('#mbGeoBoard').hover()
            page.keyboard.press('Escape')
            page.wait_for_function("MB.GeoTools.tool() === 'move'")
            expect(page.locator('#mbGeoDialog')).to_be_visible()
            self.assertEqual(page.locator('#mbGeoErrors li').count(), 0)

            if CAPTURE:
                page.locator('.mb-geo-group:has([data-tool="circle2"]) .mb-geo-more').click()
                page.screenshot(path=CAPTURE)
                page.keyboard.press('Escape')
            page.click('#mbGeoSave')
            page.wait_for_function("document.getElementById('mbStatus').dataset.state === 'saved'", timeout=15000)
            enregistre = page.evaluate("""async (url) => (await fetch(url, {credentials: 'same-origin'})).json()""",
                                       reverse('mathboard:api_state', args=[self.document.pk]))
            figures = [o for p in enregistre['pages'] for o in p['objects'].values() if o.get('type') == 'geometry']
            self.assertEqual(len(figures), 1)
            self.assertIn('a = Curseur(-5, 5, 0.1, 1)', figures[0]['script'])
            nav.close()
        self.assertEqual(erreurs, [])

    def test_toutes_les_commandes(self):
        erreurs = []
        with sync_playwright() as pw:
            nav, page = self.ouvrir(pw, erreurs)
            page.fill('#mbGeoScript', TOUTES_LES_COMMANDES)
            page.dispatch_event('#mbGeoScript', 'input')
            page.wait_for_timeout(900)
            self.assertEqual(page.locator('#mbGeoErrors li').all_inner_texts(), [])
            # Valeurs : symétrique, angle de mesure donnée, longueur, tangentes.
            x, y = self.coords(page, 'C1')
            self.assertAlmostEqual(x, 1); self.assertAlmostEqual(y, -3)
            x, y = self.coords(page, "B'")
            self.assertAlmostEqual(x, 2, places=6); self.assertAlmostEqual(y, 2 * 3 ** 0.5, places=6)
            textes = page.evaluate("Object.values(MB.GeoTools.objects()).filter(o => o.mbKind === 'text').map(o => o.plaintext)")
            self.assertIn('AB = 4', textes)
            self.assertIn('Aire = 6', textes)
            self.assertTrue(any(re.match(r'pente = 3$', t) for t in textes), textes)
            # Le curseur pilote la fonction : a = 2 → f(1) = 1.
            self.assertAlmostEqual(page.evaluate("MB.GeoTools.objects().f.mbFn(1)"), 1)
            nav.close()
        self.assertEqual(erreurs, [])

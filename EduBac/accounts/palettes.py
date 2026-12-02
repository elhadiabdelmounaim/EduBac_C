"""Thèmes de couleurs au choix de l'utilisateur (les couleurs elles-mêmes : static/css/tokens.css).

Le thème se combine avec le mode clair / sombre. Code vide = Classique.
"""

PALETTES = [
    # Les codes « tableau », « ardoise », « cahier » sont gardés pour les choix déjà enregistrés.
    {'code': '', 'nom': 'EduBac', 'description': 'Barre latérale sauge, touche or',
     'apercu': ['#e9edea', '#4d6656', '#d6a92c', '#ffffff']},
    {'code': 'tableau', 'nom': 'Sauge', 'description': 'Vert-gris reposant, touche miel',
     'apercu': ['#ffffff', '#ffffff', '#2f7356', '#f4f7f5']},
    {'code': 'ardoise', 'nom': 'Océan', 'description': 'Bleu-vert profond, touche cuivre',
     'apercu': ['#ffffff', '#ffffff', '#0b6e80', '#f3f8f9']},
    {'code': 'cahier', 'nom': 'Sable', 'description': 'Papier chaud, encre bleue',
     'apercu': ['#fffdf9', '#fffdf9', '#2c5aa0', '#faf7f0']},
    {'code': 'contraste', 'nom': 'Contraste élevé', 'description': 'Lecture facile, projection en classe',
     'apercu': ['#ffffff', '#000000', '#0033cc', '#ffffff']},
]
# Libellés du champ User.palette, figés tels que dans la migration 0010 : les noms
# affichés (ci-dessus) peuvent changer sans nouvelle migration.
CHOIX = [('', 'Classique'), ('tableau', 'Tableau'), ('ardoise', 'Ardoise'),
         ('cahier', 'Cahier'), ('contraste', 'Contraste élevé')]
CODES = {p['code'] for p in PALETTES}
assert CODES == {c for c, _ in CHOIX}


def palettes(request):
    """Context processor : liste des thèmes (menu de la barre du haut, page Profil)."""
    return {'PALETTES': PALETTES}

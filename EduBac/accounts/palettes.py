"""Thèmes de couleurs au choix de l'utilisateur (les couleurs elles-mêmes : static/css/tokens.css).

Le thème se combine avec le mode clair / sombre. Code vide = Classique.
"""

PALETTES = [
    {'code': '', 'nom': 'Classique', 'description': 'Bleu EduBac, cadre clair',
     'apercu': ['#ffffff', '#ffffff', '#1d4fa3', '#f4f6fb']},
    {'code': 'tableau', 'nom': 'Tableau', 'description': 'Vert de la salle de classe',
     'apercu': ['#ffffff', '#1f4d3a', '#2a6b4c', '#f3f6f4']},
    {'code': 'ardoise', 'nom': 'Ardoise', 'description': 'Gris anthracite et turquoise',
     'apercu': ['#ffffff', '#1f2933', '#0f766e', '#f5f7f8']},
    {'code': 'cahier', 'nom': 'Cahier', 'description': 'Papier crème, encre brune',
     'apercu': ['#fffdf8', '#fffdf8', '#9a3412', '#fbf7ef']},
    {'code': 'contraste', 'nom': 'Contraste élevé', 'description': 'Lecture facile, projection en classe',
     'apercu': ['#ffffff', '#000000', '#0033cc', '#ffffff']},
]
CHOIX = [(p['code'], p['nom']) for p in PALETTES]
CODES = {p['code'] for p in PALETTES}


def palettes(request):
    """Context processor : liste des thèmes (menu de la barre du haut, page Profil)."""
    return {'PALETTES': PALETTES}

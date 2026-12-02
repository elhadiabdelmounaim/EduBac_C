"""Bloc profil en haut de la barre latérale : initiale, nom, rôle et une courte étiquette."""
from django import template

register = template.Library()

# Niveaux en abrégé pour l'étiquette (« 2ème Bac Sciences Mathématiques » → « 2BAC SM »).
NIVEAUX_COURTS = {
    'tronc_commun': 'Tronc commun',
    '1ere_bac_sc': '1BAC SC',
    '1ere_bac_sm': '1BAC SM',
    '1ere_bac_lettres': '1BAC Lettres',
    '2eme_bac_svt': '2BAC SVT',
    '2eme_bac_pc': '2BAC PC',
    '2eme_bac_lettres': '2BAC Lettres',
    '2eme_bac_sm': '2BAC SM',
}


def etiquette(user):
    """Élève : sa classe (sinon son niveau). Enseignant : le nombre de ses classes actives."""
    if user.is_teacher():
        total = user.managed_classrooms.filter(is_active=True).count()
        return f"{total} classe{'s' if total > 1 else ''}" if total else ''
    membre = (user.classroom_memberships.filter(classroom__is_active=True)
              .select_related('classroom').first())
    if membre:
        return membre.classroom.name
    profil = getattr(user, 'student_profile', None)
    return NIVEAUX_COURTS.get(profil.niveau, '') if profil else ''


@register.inclusion_tag('includes/sidebar_profil.html')
def sidebar_profil(user):
    nom = user.get_full_name() or user.username
    return {'nom': nom, 'initiale': nom[:1].upper(), 'role': user.get_role_display(), 'etiquette': etiquette(user)}

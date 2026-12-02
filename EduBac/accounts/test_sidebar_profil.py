"""Bloc profil de la barre latérale : nom, rôle et étiquette (classe de l'élève, classes du prof)."""
from django.test import TestCase
from django.urls import reverse

from classrooms.models import Classroom, ClassroomMember

from .models import StudentProfile, User


class SidebarProfilTests(TestCase):
    def connecter(self, user):
        session = self.client.session
        session['user_id'] = user.pk
        session['password_session_version'] = user.password_session_version
        session.save()

    def profil(self, user):
        self.connecter(user)
        page = self.client.get(reverse('accounts:profile'))
        self.assertEqual(page.status_code, 200)
        debut = page.content.decode().index('class="sidebar-profil"')
        return page.content.decode()[debut:debut + 600]

    def test_eleve_niveau_puis_classe(self):
        eleve = User.objects.create_user(username='nadia', email='n@example.test', role='student',
                                         first_name='Nadia', last_name='Alami')
        StudentProfile.objects.update_or_create(user=eleve, defaults={'niveau': '2eme_bac_sm'})
        bloc = self.profil(eleve)
        self.assertIn('Nadia Alami', bloc)
        self.assertIn('>N<', bloc)
        self.assertIn('2BAC SM', bloc)
        prof = User.objects.create_user(username='prof-x', email='px@example.test', role='teacher')
        classe = Classroom.objects.create(name='2BAC SM 3', niveau='2eme_bac_sm', teacher=prof)
        ClassroomMember.objects.create(classroom=classe, user=eleve)
        self.assertIn('2BAC SM 3', self.profil(eleve))

    def test_enseignant_nombre_de_classes(self):
        prof = User.objects.create_user(username='prof-y', email='py@example.test', role='teacher')
        bloc = self.profil(prof)
        self.assertIn('Enseignant', bloc)
        self.assertNotIn('sidebar-profil-badge', bloc)
        Classroom.objects.create(name='A', niveau='tronc_commun', teacher=prof)
        Classroom.objects.create(name='B', niveau='tronc_commun', teacher=prof)
        Classroom.objects.create(name='C', niveau='tronc_commun', teacher=prof, is_active=False)
        self.assertIn('2 classes', self.profil(prof))

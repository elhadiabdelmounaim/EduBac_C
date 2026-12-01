"""Copie d'élève : sujet verrouillé, correction séparée et cachée jusqu'au retour."""
from django.urls import reverse

from .models import WhiteboardPage
from .operations import document_state
from .test_class import Base, login, post


def statuses(response):
    return [r['status'] for r in response.json()['results']]


class CopyProtectionTests(Base):
    def setUp(self):
        super().setUp()
        self.copy = self.make_copy()
        self.student_client = login(self.student)
        self.teacher_client = login(self.teacher)

    def add(self, client, oid, **extra):
        return self.ops(client, self.copy, {'kind': 'object.add', 'object': {
            'id': oid, 'type': 'i-text', 'text': oid, 'left': 1, 'top': 1, **extra}})

    def submit(self):
        self.assertEqual(post(self.student_client, reverse('mathboard:api_submit', args=[self.copy.pk])).status_code, 200)

    def test_student_cannot_move_or_erase_the_subject(self):
        response = self.ops(self.student_client, self.copy,
                            {'kind': 'object.update', 'id': 'enonce', 'props': {'left': 300}},
                            {'kind': 'object.delete', 'id': 'enonce'})
        self.assertEqual(statuses(response), ['rejected', 'rejected'])
        self.assertIn('sujet', response.json()['results'][0]['message'])
        self.assertIn('enonce', self.copy.pages.get().content)
        # Son propre travail reste libre.
        self.assertEqual(statuses(self.add(self.student_client, 'rep')), ['accepted'])
        response = self.ops(self.student_client, self.copy, {'kind': 'object.update', 'id': 'rep', 'props': {'left': 9}},
                            {'kind': 'object.delete', 'id': 'rep'})
        self.assertEqual(statuses(response), ['accepted', 'accepted'])

    def test_subject_pages_are_protected_but_added_pages_are_free(self):
        self.copy.pages.update(background_image={'src': '/media/mathboard/pdf.png', 'width': 1000, 'height': 1414})
        self.ops(self.student_client, self.copy, {'kind': 'page.add', 'page': {'uid': 'brouillon'}})
        response = self.ops(self.student_client, self.copy,
                            {'kind': 'page.update', 'props': {'background_image': {}}},
                            {'kind': 'page.delete'},
                            {'kind': 'page.update', 'page': 'brouillon', 'props': {'title': 'Brouillon'}},
                            {'kind': 'page.delete', 'page': 'brouillon'})
        self.assertEqual(statuses(response), ['rejected', 'rejected', 'accepted', 'accepted'])
        self.assertEqual(self.copy.pages.get(uid='page-1').background_image['width'], 1000)

    def test_teacher_correction_is_marked_and_never_touches_the_student_work(self):
        self.add(self.student_client, 'rep')
        self.submit()
        response = self.ops(self.teacher_client, self.copy,
                            {'kind': 'object.delete', 'id': 'rep'},
                            {'kind': 'object.update', 'id': 'rep', 'props': {'fill': '#ff0000'}},
                            {'kind': 'page.delete'})
        self.assertEqual(statuses(response), ['rejected', 'rejected', 'rejected'])
        self.assertEqual(statuses(self.add(self.teacher_client, 'corr', fill='#e03131')), ['accepted'])
        content = self.copy.pages.get().content
        self.assertTrue(content['corr']['_corr'])
        self.assertNotIn('_corr', content['rep'])
        # Le professeur reprend sa propre correction.
        response = self.ops(self.teacher_client, self.copy, {'kind': 'object.update', 'id': 'corr', 'props': {'left': 50}})
        self.assertEqual(statuses(response), ['accepted'])
        # Une ancienne version ne remplace pas le travail de l'élève.
        snapshot = self.copy.snapshots.first()
        url = reverse('mathboard:api_snapshot_restore', args=[self.copy.pk, snapshot.pk])
        self.assertEqual(post(self.teacher_client, url).status_code, 403)

    def test_correction_hidden_from_the_student_until_returned(self):
        self.add(self.student_client, 'rep')
        self.submit()
        revision = self.copy.__class__.objects.get(pk=self.copy.pk).revision
        self.add(self.teacher_client, 'corr', fill='#e03131')
        state = self.student_client.get(reverse('mathboard:api_state', args=[self.copy.pk])).json()
        self.assertEqual(set(state['pages'][0]['objects']), {'enonce', 'rep'})
        caught_up = self.student_client.get(reverse('mathboard:api_operations', args=[self.copy.pk]),
                                            {'since': revision}).json()
        self.assertEqual(caught_up['ops'], [])
        exported = self.student_client.get(reverse('mathboard:api_export', args=[self.copy.pk])).json()
        self.assertNotIn('corr', exported['pages'][0]['objects'])
        # Le professeur, lui, voit sa correction.
        state = self.teacher_client.get(reverse('mathboard:api_state', args=[self.copy.pk])).json()
        self.assertIn('corr', state['pages'][0]['objects'])
        # Copie rendue : l'élève voit la correction, sans pouvoir l'effacer après une reprise.
        post(self.teacher_client, reverse('mathboard:api_correct', args=[self.copy.pk]), {'action': 'redo'})
        state = self.student_client.get(reverse('mathboard:api_state', args=[self.copy.pk])).json()
        self.assertIn('corr', state['pages'][0]['objects'])
        response = self.ops(self.student_client, self.copy, {'kind': 'object.delete', 'id': 'corr'})
        self.assertEqual(statuses(response), ['rejected'])
        self.assertIn('correction', response.json()['results'][0]['message'])

    def test_teacher_cannot_touch_a_draft_and_admin_keeps_full_rights(self):
        self.assertEqual(self.add(self.teacher_client, 'x').status_code, 404)
        admin = self.teacher.__class__.objects.create_user(username='adm', email='adm@ex.test', password='x',
                                                           role='teacher', is_staff=True)
        response = self.ops(login(admin), self.copy, {'kind': 'object.delete', 'id': 'enonce'})
        self.assertEqual(statuses(response), ['accepted'])
        self.assertNotIn('enonce', document_state(self.copy)['pages'][0]['objects'])
        self.assertEqual(WhiteboardPage.objects.filter(document=self.copy).count(), 1)


class ZoneAndMarkTests(Base):
    def zone(self, **extra):
        return {'kind': 'object.add', 'object': {'id': 'q1', 'type': 'zone', 'left': 10, 'top': 10, 'width': 300,
                                                 'height': 120, 'label': 'Q1', 'points': 2, **extra}}

    def mark(self, oid='m1', **extra):
        return {'kind': 'object.add', 'object': {'id': oid, 'type': 'mark', 'mark': 'score', 'value': 1.5,
                                                 'max': 2, 'zone': 'q1', 'left': 200, 'top': 14, **extra}}

    def test_zones_on_the_subject_are_copied_and_locked(self):
        teacher = login(self.teacher)
        self.assertEqual(statuses(self.ops(teacher, self.subject, self.zone())), ['accepted'])
        for bad in ({'points': -1}, {'points': 'deux'}, {'width': 2}, {'label': 'x' * 31}):
            response = self.ops(teacher, self.subject, self.zone(**bad, id='bad'))
            self.assertEqual(statuses(response), ['rejected'], bad)
        copy = self.make_copy()
        student = login(self.student)
        self.assertEqual(copy.pages.get().content['q1']['points'], 2)
        response = self.ops(student, copy, {'kind': 'object.update', 'id': 'q1', 'props': {'points': 20}},
                            self.zone(id='q2'), self.mark())
        self.assertEqual(statuses(response), ['rejected', 'rejected', 'rejected'])

    def test_teacher_grades_zones_on_a_handed_in_copy(self):
        teacher = login(self.teacher)
        self.ops(teacher, self.subject, self.zone())
        self.assertEqual(statuses(self.ops(teacher, self.subject, self.mark())), ['rejected'])   # pas sur le sujet
        copy = self.make_copy()
        post(login(self.student), reverse('mathboard:api_submit', args=[copy.pk]))
        response = self.ops(teacher, copy, self.mark(), self.mark('m2', mark='ok', value=0),
                            self.mark('m3', mark='bizarre'), self.mark('m4', value=101),
                            {'kind': 'object.update', 'id': 'q1', 'props': {'points': 5}})
        self.assertEqual(statuses(response), ['accepted', 'accepted', 'rejected', 'rejected', 'rejected'])
        content = copy.pages.get().content
        self.assertTrue(content['m1']['_corr'])
        self.assertEqual(content['q1']['points'], 2)
        # La note se corrige.
        response = self.ops(teacher, copy, {'kind': 'object.update', 'id': 'm1', 'props': {'value': 2}})
        self.assertEqual(statuses(response), ['accepted'])

    def test_editor_gives_the_corrector_the_other_copies(self):
        copy = self.make_copy()
        post(login(self.student), reverse('mathboard:api_submit', args=[copy.pk]))
        page = login(self.teacher).get(reverse('mathboard:editor', args=[copy.pk]))
        self.assertContains(page, reverse('mathboard:api_copies', args=[self.subject.pk]))
        self.assertContains(page, 'mb-correction.js')
        page = login(self.student).get(reverse('mathboard:editor', args=[copy.pk]))
        self.assertNotContains(page, reverse('mathboard:api_copies', args=[self.subject.pk]))

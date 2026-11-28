"""Pages de PDF sous l'écriture : validation du fond, droits, copie d'élève, export/import,
versions, images de fond plus grandes, nettoyage, réglages de l'éditeur."""
import io
import os
import shutil
import tempfile
import time

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from PIL import Image

from .models import WhiteboardDocument, WhiteboardSnapshot
from .operations import create_snapshot, restore_snapshot
from .test_class import Base, login


def fond(document, **extra):
    return {'src': f'/tableau-maths/{document.pk}/images/{"a" * 32}.jpg', 'width': 1000, 'height': 1414.4, **extra}


class PdfPageTests(Base):
    def add_page(self, client, image, uid='pdf-1'):
        return self.ops(client, self.subject, {'kind': 'page.add', 'index': 1,
                                               'page': {'uid': uid, 'background': 'blank', 'background_image': image}})

    def test_pdf_page_is_stored_and_returned_in_the_state(self):
        image = fond(self.subject)
        result = self.add_page(login(self.teacher), image).json()['results'][0]
        self.assertEqual(result['status'], 'accepted', result)
        self.assertEqual(self.subject.pages.get(uid='pdf-1').background_image, image)
        state = login(self.teacher).get(reverse('mathboard:api_state', args=[self.subject.pk])).json()
        self.assertEqual([p['background_image'] for p in state['pages']], [{}, image])

    def test_invalid_backgrounds_are_refused(self):
        client = login(self.teacher)
        bad = [
            {'src': 'javascript:alert(1)', 'width': 100, 'height': 100},
            {'src': 'https://exemple.test/x.png', 'width': 100, 'height': 100},
            {**fond(self.subject), 'onload': 'x'},                   # clé en trop
            fond(self.subject, width=0),
            fond(self.subject, height=10 ** 6),
            fond(self.subject, width='100'),
            fond(self.subject, width=True),
            'image.png',
        ]
        for index, image in enumerate(bad):
            with self.subTest(image=image):
                result = self.add_page(client, image, uid=f'p{index}').json()['results'][0]
                self.assertEqual(result['status'], 'rejected')
        self.assertEqual(self.subject.pages.count(), 1)

    def test_only_a_manager_changes_the_background_of_an_existing_page(self):
        self.subject.students_can_edit = True
        self.subject.save()
        change = {'kind': 'page.update', 'props': {'background_image': fond(self.subject)}}
        refused = self.ops(login(self.student), self.subject, change).json()['results'][0]
        self.assertEqual(refused['code'], 'forbidden')
        accepted = self.ops(login(self.teacher), self.subject, change).json()['results'][0]
        self.assertEqual(accepted['status'], 'accepted')
        cleared = self.ops(login(self.teacher), self.subject,
                           {'kind': 'page.update', 'props': {'background_image': {}}}).json()['results'][0]
        self.assertEqual(cleared['status'], 'accepted')
        self.assertEqual(self.subject.pages.get(uid='page-1').background_image, {})

    def test_student_copy_keeps_the_pdf_page(self):
        self.add_page(login(self.teacher), fond(self.subject))
        copy = self.make_copy()
        self.assertEqual(copy.pages.get(uid='pdf-1').background_image, fond(self.subject))

    def test_export_import_and_restore_keep_the_pdf_page(self):
        self.add_page(login(self.teacher), fond(self.subject))
        exported = login(self.teacher).get(reverse('mathboard:api_export', args=[self.subject.pk])).json()
        created = login(self.teacher).post(reverse('mathboard:api_import'), {'data': exported},
                                           content_type='application/json')
        self.assertEqual(created.status_code, 201, created.content)
        imported = WhiteboardDocument.objects.get(pk=created.json()['id'])
        self.assertEqual(imported.pages.get(position=1).background_image, fond(self.subject))
        # Fichier modifié à la main : le fond invalide est refusé.
        exported['pages'][1]['background_image'] = {'src': 'javascript:x', 'width': 1, 'height': 1}
        refused = login(self.teacher).post(reverse('mathboard:api_import'), {'data': exported},
                                           content_type='application/json')
        self.assertEqual(refused.status_code, 400)

        snapshot = create_snapshot(self.subject)
        self.subject.pages.filter(uid='pdf-1').delete()
        restore_snapshot(self.subject, WhiteboardSnapshot.objects.get(pk=snapshot.pk), self.teacher)
        self.assertEqual(self.subject.pages.get(uid='pdf-1').background_image, fond(self.subject))

    def test_editor_offers_classes_for_sending_only_to_teachers(self):
        page = login(self.teacher).get(reverse('mathboard:editor', args=[self.subject.pk]))
        config = page.context['config']
        self.assertEqual(config['devoirClasses'], [{'id': self.classroom.pk, 'name': '1bac1',
                                                    'level': self.classroom.get_niveau_display()}])
        self.assertEqual(config['urls']['sendDevoir'], reverse('devoirs:depuis_tableau'))
        self.assertContains(page, 'id="mbSendDialog"')
        self.assertContains(page, 'id="mbImportPdf"')
        student = login(self.student).get(reverse('mathboard:editor', args=[self.subject.pk]))
        self.assertEqual(student.context['config']['devoirClasses'], [])
        self.assertNotContains(student, 'id="mbSendDialog"')


class PdfImageTests(Base):
    def setUp(self):
        super().setUp()
        self.media = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.media)
        self.override.enable()

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media, ignore_errors=True)
        super().tearDown()

    def upload(self, usage=None):
        out = io.BytesIO()
        Image.new('RGB', (1700, 2400), (255, 255, 255)).save(out, 'JPEG')
        data = {'image': SimpleUploadedFile('page.jpg', out.getvalue(), content_type='image/jpeg')}
        if usage:
            data['usage'] = usage
        return login(self.teacher).post(reverse('mathboard:api_images', args=[self.subject.pk]), data)

    def test_pdf_pages_keep_a_readable_size(self):
        self.assertEqual(self.upload('fond').json()['height'], 2400)
        self.assertEqual(self.upload().json()['height'], 1600)     # image ordinaire : réduite

    def test_cleanup_keeps_images_used_as_page_background(self):
        src = self.upload('fond').json()['src']
        result = self.ops(login(self.teacher), self.subject, {'kind': 'page.add', 'page': {
            'uid': 'pdf-1', 'background_image': {'src': src, 'width': 1000, 'height': 1411}}}).json()
        self.assertEqual(result['results'][0]['status'], 'accepted')
        path = os.path.join(self.media, 'mathboard', str(self.subject.pk), src.rsplit('/', 1)[1])
        old = time.time() - 3 * 86400
        os.utime(path, (old, old))
        call_command('mathboard_cleanup', stdout=io.StringIO())
        self.assertTrue(os.path.exists(path))
        self.subject.pages.filter(uid='pdf-1').delete()
        WhiteboardSnapshot.objects.all().delete()
        call_command('mathboard_cleanup', stdout=io.StringIO())
        self.assertFalse(os.path.exists(path))

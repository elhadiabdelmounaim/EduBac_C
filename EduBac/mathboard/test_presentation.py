"""PowerPoint → PDF (LibreOffice sur le serveur) pour l'ouvrir dans le tableau mathématique."""
import io
import shutil
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse

from . import convert
from .test_class import Base, login

ODP_CONTENT = '''<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
 xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
 xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.2">
<office:body><office:presentation>{pages}</office:presentation></office:body></office:document-content>'''
ODP_PAGE = ('<draw:page draw:name="p{n}"><draw:frame svg:x="2cm" svg:y="2cm" svg:width="20cm" svg:height="4cm">'
            '<draw:text-box><text:p>Diapositive {n} : limites</text:p></draw:text-box></draw:frame></draw:page>')
MANIFEST = '''<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>'''


def make_odp(pages=3):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as archive:
        archive.writestr(zipfile.ZipInfo('mimetype'), 'application/vnd.oasis.opendocument.presentation')
        archive.writestr('content.xml', ODP_CONTENT.format(pages=''.join(ODP_PAGE.format(n=n) for n in range(1, pages + 1))))
        archive.writestr('META-INF/manifest.xml', MANIFEST)
    return out.getvalue()


def make_pptx(folder, pages=3):
    """Vraie présentation PowerPoint : un .odp minimal converti par LibreOffice."""
    folder = Path(folder)
    source = folder / 'cours.odp'
    source.write_bytes(make_odp(pages))
    subprocess.run([convert.converter(), '--headless', '--norestore',
                    f'-env:UserInstallation={(folder / "profil").as_uri()}',
                    '--convert-to', 'pptx', '--outdir', str(folder), str(source)],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120, check=True)
    return folder / 'cours.pptx'


class ConvertTests(Base):
    def url(self):
        return reverse('mathboard:api_convert', args=[self.subject.pk])

    def send(self, user, name, data):
        return login(user).post(self.url(), {'fichier': SimpleUploadedFile(name, data)})

    @unittest.skipUnless(convert.enabled(), 'LibreOffice absent')
    def test_powerpoint_becomes_a_pdf(self):
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder, True)
        pptx = make_pptx(folder)
        response = self.send(self.teacher, 'Cours limites.pptx', pptx.read_bytes())
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response['Content-Type'], 'application/pdf')
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(response.content))
        self.assertEqual(len(reader.pages), 3)
        self.assertIn('Diapositive 2', reader.pages[1].extract_text())

    def test_refusals(self):
        # Pas de droit d'écriture : la classe voit le sujet en lecture seule.
        self.assertEqual(self.send(self.student, 'a.pptx', b'PK\x03\x04x').status_code, 403)
        self.assertEqual(self.send(self.outsider, 'a.pptx', b'PK\x03\x04x').status_code, 404)
        with mock.patch.object(convert, 'converter', return_value='/usr/bin/soffice'):
            response = self.send(self.teacher, 'a.docx', b'PK\x03\x04x')
            self.assertIn('présentation PowerPoint', response.json()['detail'])
            response = self.send(self.teacher, 'a.pptx', b'<html>pas une presentation</html>')
            self.assertIn('pas une présentation', response.json()['detail'])
        with mock.patch.object(convert, 'converter', return_value=None):
            response = self.send(self.teacher, 'a.pptx', b'PK\x03\x04x')
            self.assertEqual(response.status_code, 400)
            self.assertIn('enregistrez-la en PDF', response.json()['detail'])
            page = login(self.teacher).get(reverse('mathboard:editor', args=[self.subject.pk]))
            self.assertContains(page, '"presentations": false')

    def test_broken_file_gives_a_clear_message(self):
        with mock.patch.object(convert, 'converter', return_value='/bin/true'):
            response = self.send(self.teacher, 'a.pptx', b'PK\x03\x04 casse')
        self.assertEqual(response.status_code, 400)
        self.assertIn('pas pu être convertie', response.json()['detail'])

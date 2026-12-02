"""PowerPoint (ou présentation LibreOffice) → PDF, pour l'ouvrir dans le tableau mathématique.

La conversion passe par LibreOffice en mode sans affichage, s'il est installé sur le serveur.
Sinon (enabled() faux), le navigateur demande d'enregistrer la présentation en PDF.
Le PDF obtenu est renvoyé tel quel : le navigateur en fait des pages (static/mathboard/mb-pdf.js).
"""
import shutil
import subprocess
import tempfile
from pathlib import Path

EXTENSIONS = {'.pptx', '.ppt', '.odp', '.pps', '.ppsx'}
MAX_BYTES = 30 * 1024 * 1024
TIMEOUT = 120                 # secondes
MAX_PDF_BYTES = 60 * 1024 * 1024
ZIP_MAGIC = b'PK\x03\x04'     # pptx, ppsx, odp
OLE_MAGIC = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'   # ppt, pps


class ConversionError(Exception):
    pass


def converter():
    return shutil.which('soffice') or shutil.which('libreoffice')


def enabled():
    return bool(converter())


def to_pdf(upload):
    """Fichier envoyé (UploadedFile) → octets du PDF. Lève ConversionError (message en français)."""
    program = converter()
    if not program:
        raise ConversionError('La conversion des présentations n’est pas disponible sur ce serveur : '
                              'enregistrez-la en PDF depuis PowerPoint, puis ouvrez le PDF.')
    extension = Path(upload.name or '').suffix.lower()
    if extension not in EXTENSIONS:
        raise ConversionError('Choisissez une présentation PowerPoint (.pptx, .ppt) ou LibreOffice (.odp).')
    if upload.size > MAX_BYTES:
        raise ConversionError(f'Présentation trop lourde ({MAX_BYTES // (1024 * 1024)} Mo au maximum).')
    head = upload.read(8)
    upload.seek(0)
    if not (head.startswith(ZIP_MAGIC) or head == OLE_MAGIC):
        raise ConversionError('Ce fichier n’est pas une présentation lisible.')
    with tempfile.TemporaryDirectory(prefix='edubac-pptx-') as folder:
        folder = Path(folder)
        source = folder / f'presentation{extension}'
        with source.open('wb') as out:
            for chunk in upload.chunks():
                out.write(chunk)
        # Profil LibreOffice jetable : pas de conflit entre deux conversions, rien de gardé.
        command = [program, '--headless', '--norestore', '--nolockcheck', '--nodefault',
                   f'-env:UserInstallation={(folder / "profil").as_uri()}',
                   '--convert-to', 'pdf', '--outdir', str(folder), str(source)]
        try:
            subprocess.run(command, cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=TIMEOUT, check=False)
        except subprocess.TimeoutExpired:
            raise ConversionError('La conversion a pris trop de temps : enregistrez la présentation en PDF.')
        except OSError:
            raise ConversionError('La conversion a échoué : enregistrez la présentation en PDF.')
        result = folder / 'presentation.pdf'
        if not result.exists() or not result.stat().st_size:
            raise ConversionError('Cette présentation n’a pas pu être convertie : enregistrez-la en PDF depuis PowerPoint.')
        if result.stat().st_size > MAX_PDF_BYTES:
            raise ConversionError('La présentation convertie est trop lourde : enregistrez-la en PDF en réduisant les images.')
        return result.read_bytes()

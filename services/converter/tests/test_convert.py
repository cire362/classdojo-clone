"""Проверка в контейнере: docker compose run --rm --no-deps converter python3 -m unittest -v tests.test_convert"""
import http.client
import io
import os
import subprocess
import tempfile
import threading
import time
import unittest
from unittest import mock
import zipfile
from http.server import ThreadingHTTPServer

from app import main
from app.main import Handler, convert

CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/word/document.xml" '
    'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    '</Types>'
)
RELS = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
    'Target="word/document.xml"/></Relationships>'
)
DOCUMENT = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    '<w:p><w:r><w:t>Методичка: дроби</w:t></w:r></w:p></w:body></w:document>'
)


def docx() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        z.writestr('[Content_Types].xml', CONTENT_TYPES)
        z.writestr('_rels/.rels', RELS)
        z.writestr('word/document.xml', DOCUMENT)
    return buf.getvalue()


class ConvertTest(unittest.TestCase):
    def test_docx_to_pdf(self):
        pdf = convert(docx(), 'docx')
        self.assertTrue(pdf.startswith(b'%PDF-'))

    def test_timeout_stops_the_whole_process_group(self):
        with tempfile.TemporaryDirectory() as folder:
            marker = os.path.join(folder, 'survivor')
            # Как soffice: обёртка ждёт дочерний процесс, который и делает работу
            with self.assertRaises(subprocess.TimeoutExpired):
                main.run(['sh', '-c', f'(sleep 1; touch {marker}) & wait'], timeout=0.3)
            time.sleep(1.2)
            self.assertFalse(os.path.exists(marker))

    def test_busy_service_answers_503_instead_of_waiting_forever(self):
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with main.LOCK, mock.patch.object(main, 'QUEUE_TIMEOUT', 0.1):
                conn = http.client.HTTPConnection('127.0.0.1', server.server_address[1])
                conn.request('POST', '/convert', body=docx(), headers={'X-Extension': 'docx'})
                self.assertEqual(conn.getresponse().status, 503)
        finally:
            server.shutdown()

    def test_rejects_unknown_format_and_empty_body(self):
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            for headers, body, status in [({'X-Extension': 'html'}, b'<script>', 415), ({'X-Extension': 'docx'}, b'', 413)]:
                conn = http.client.HTTPConnection('127.0.0.1', server.server_address[1])
                conn.request('POST', '/convert', body=body, headers=headers)
                self.assertEqual(conn.getresponse().status, status)
        finally:
            server.shutdown()


if __name__ == '__main__':
    unittest.main()

from pathlib import Path
import json
import unittest

ROOT = Path(__file__).resolve().parents[2]


class OpenSSLGraphTest(unittest.TestCase):
    def test_official_signed_libraries_replace_compilation_and_expiring_assessments(self):
        graphs = []
        for component in ['api', 'web']:
            text = (ROOT / f'apps/{component}/Dockerfile').read_text()
            graph = text.split('# BEGIN shared OpenSSL security\n')[1].split('# END shared OpenSSL security')[0]
            graphs.append(graph)
            self.assertIn("'libssl3=3.5.10-r0' 'libcrypto3=3.5.10-r0'", graph)
            self.assertIn('https://dl-cdn.alpinelinux.org/alpine/edge/main', graph)
            self.assertIn('OPENSSL_SECURITY_REFRESH=2026-12-05', graph)
            for removed in ['abuild', 'security-packages', '--allow-untrusted', '3.5.9', '--no-network']:
                self.assertNotIn(removed, text)
            self.assertEqual(json.loads((ROOT / f'apps/{component}/security/grype.json').read_text()), {})
        self.assertEqual(graphs[0], graphs[1])
        web = (ROOT / 'apps/web/Dockerfile').read_text().split(' AS runtime', 1)[1]
        self.assertIn("'libssl3=3.5.10-r0' 'libcrypto3=3.5.10-r0'", web)

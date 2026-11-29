import copy
import unittest

from import_proof import native_import_ready, wait_for_native_import

DIGEST = 'sha256:' + 'a' * 64
ALIASES = ['registry.example/registry:reviewed', 'registry.example/api:reviewed']
ARCHIVE = '/images/proof.tar'


def state(extra=False):
    names = ALIASES + (['registry.example/extra:reviewed'] if extra else [])
    labels = 'io.cattle.k3s.pinned=pinned,io.cri-containerd.pinned=pinned'
    return {'cache': {ARCHIVE: {'size': 100, 'images': names}},
            'images': '\n'.join(name + ' application/vnd.oci.image.index.v1+json ' + DIGEST
                                + ' 1 KiB linux/amd64 ' + labels for name in names)}


class NativeImportProof(unittest.TestCase):
    def test_native_completion_requires_aliases_digest_and_pins_for_both_and_extra_tags(self):
        self.assertTrue(native_import_ready(state(), ARCHIVE, ALIASES, 100, DIGEST))
        self.assertTrue(native_import_ready(state(True), ARCHIVE, ALIASES, 100, DIGEST))

    def test_existing_images_logs_or_another_archive_are_not_completion(self):
        for altered in [{}, {'cache': {}, 'images': state()['images']},
                        {'cache': state()['cache'], 'images': 'Imported 2 images from ' + ARCHIVE},
                        {'cache': {'/images/previous.tar': state()['cache'][ARCHIVE]}, 'images': state()['images']}]:
            self.assertFalse(native_import_ready(altered, ARCHIVE, ALIASES, 100, DIGEST))

    def test_wrong_size_missing_alias_wrong_digest_unpinned_or_duplicate_records_fail(self):
        mutations = [lambda d: d.update(readErrors=['runtime unavailable']),
                     lambda d: d['cache'][ARCHIVE].update(size=99),
                     lambda d: d['cache'][ARCHIVE].update(size=True),
                     lambda d: d['cache'][ARCHIVE].update(images=[ALIASES[0]]),
                     lambda d: d['cache'][ARCHIVE].update(images=ALIASES * 2),
                     lambda d: d.update(images=d['images'].replace(DIGEST, 'sha256:' + 'b' * 64)),
                     lambda d: d.update(images=d['images'].replace('io.cattle.k3s.pinned=pinned', 'other=label')),
                     lambda d: d.update(images=d['images'] + '\n' + d['images'])]
        for mutate in mutations:
            candidate = copy.deepcopy(state())
            mutate(candidate)
            self.assertFalse(native_import_ready(candidate, ARCHIVE, ALIASES, 100, DIGEST))

    def test_extra_alias_with_another_graph_is_rejected(self):
        candidate = state(True)
        candidate['images'] = candidate['images'].replace('registry.example/extra:reviewed application/vnd.oci.image.index.v1+json ' + DIGEST,
                                                        'registry.example/extra:reviewed application/vnd.oci.image.index.v1+json sha256:' + 'b' * 64)
        self.assertFalse(native_import_ready(candidate, ARCHIVE, ALIASES, 100, DIGEST))

    def test_delayed_native_completion_is_observed_and_timeout_never_accepts_stale_state(self):
        now = [0.0]
        def sleep(seconds): now[0] += seconds
        result = wait_for_native_import(lambda: state() if now[0] >= 35 else {}, ARCHIVE,
                                        ALIASES, 100, DIGEST, clock=lambda: now[0], sleep=sleep)
        self.assertEqual(result['images'], ALIASES)
        self.assertEqual(now[0], 35)
        now[0] = 0
        with self.assertRaisesRegex(AssertionError, 'Native K3s import evidence'):
            wait_for_native_import(lambda: {'cache': {}, 'images': state()['images']}, ARCHIVE,
                                   ALIASES, 100, DIGEST, timeout=2, clock=lambda: now[0], sleep=sleep)
        self.assertEqual(now[0], 2)

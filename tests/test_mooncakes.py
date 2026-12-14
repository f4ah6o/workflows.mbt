import unittest
from unittest.mock import patch
import subprocess
import zipfile
import io

from scripts.mooncakes import MODULE, prepare, verify, check_archive


class MooncakesTests(unittest.TestCase):
    manifest = f'name = "{MODULE}"\nversion = "1.2.3"\n'

    def test_bumps(self):
        for bump, expected in [("major", "2.0.0"), ("minor", "1.3.0"), ("patch", "1.2.4")]:
            text, version = prepare(self.manifest, bump, "1.2.3")
            self.assertEqual(version, expected)
            self.assertEqual(text, self.manifest.replace("1.2.3", expected))
        self.assertEqual(prepare(self.manifest, "patch", None)[1], "1.2.4")

    def test_rejects_invalid_or_unreconciled_releases(self):
        for manifest in [self.manifest * 2, self.manifest.replace("1.2.3", "1.2.3-rc"),
                         self.manifest.replace(MODULE, "someone/else")]:
            with self.assertRaises(ValueError):
                prepare(manifest, "patch", None)
        with self.assertRaises(ValueError):
            prepare(self.manifest, "patch", "1.2.4")

    def test_rejects_extra_files(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.writestr("host/cli.mjs", "")
        with self.assertRaises(ValueError):
            check_archive(buffer)

    @patch("scripts.mooncakes.time.sleep")
    @patch("scripts.mooncakes.registry")
    def test_reconcile_only_reads_exact_version(self, lookup, sleep):
        lookup.side_effect = [subprocess.CalledProcessError(1, "moon"),
                              {"module": MODULE, "version": "1.2.4", "yanked": False}]
        with patch("builtins.print"):
            verify("1.2.4")
        self.assertEqual(lookup.call_count, 2)
        lookup.assert_called_with(MODULE + "@1.2.4")

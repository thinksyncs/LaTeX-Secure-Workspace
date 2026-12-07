import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

from verifyWeeklyVsix import verify


class WeeklyVsixTest(unittest.TestCase):
    def test_receipt_matches_the_packaged_bytes(self):
        env = {"GITHUB_RUN_ID": "12", "GITHUB_RUN_ATTEMPT": "2", "GITHUB_SHA": "a" * 40,
               "RUNNER_OS": "Linux", "LATEXWORKSHOP_VSCODE_TEST_VERSION": "1.96.0"}
        pkg = {"name": "tex-workspace-secure", "version": "11.6.42", "publisher": "ToppyMicroServices",
               "texWorkspaceChannel": "weekly", "main": "./out/extension.js"}
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "example.vsix"
            for version, channel, platform, entry, valid in [
                ("11.6.42", "weekly", "", True, True),
                ("11.6.41", "weekly", "", True, False),
                ("11.6.42", "stable", "", True, False),
                ("11.6.42", "weekly", 'TargetPlatform="linux-x64"', True, False),
                ("11.6.42", "weekly", "", False, False)
            ]:
                with self.subTest(version=version, channel=channel, platform=platform, entry=entry):
                    manifest = (f'<PackageManifest xmlns="urn:vsix"><Metadata><Identity Id="tex-workspace-secure" '
                                f'Publisher="ToppyMicroServices" Version="{version}" {platform}/></Metadata></PackageManifest>')
                    with ZipFile(target, "w") as archive:
                        archive.writestr("extension.vsixmanifest", manifest)
                        archive.writestr("extension/package.json", json.dumps(dict(pkg, texWorkspaceChannel=channel)))
                        if entry:
                            archive.writestr("extension/out/extension.js", "module.exports = {}")
                    if valid:
                        result = verify(target, pkg["version"], env)
                        self.assertEqual(result["sha256"], hashlib.sha256(target.read_bytes()).hexdigest())
                        self.assertEqual(result["bytes"], target.stat().st_size)
                        self.assertEqual((result["runId"], result["attempt"]), (12, 2))
                    else:
                        with self.assertRaises(ValueError):
                            verify(target, pkg["version"], env)


if __name__ == "__main__":
    unittest.main()

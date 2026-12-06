"""Verify the package that will be uploaded and write a receipt for this Actions attempt."""
import hashlib
import json
import os
from pathlib import Path
import sys
from xml.etree import ElementTree
from zipfile import ZipFile


def verify(vsix, version, env):
    with ZipFile(vsix) as archive:
        pkg = json.loads(archive.read("extension/package.json"))
        manifest = ElementTree.fromstring(archive.read("extension.vsixmanifest"))
        identity = manifest.find("./{*}Metadata/{*}Identity")
        if identity is None or (identity.get("Id"), identity.get("Publisher"), identity.get("Version")) != (
            "tex-workspace-secure", "ToppyMicroServices", version
        ):
            raise ValueError("Unexpected VSIX identity")
        if identity.get("TargetPlatform", "universal") != "universal":
            raise ValueError("Expected a universal VSIX")
        if (pkg.get("name"), pkg.get("publisher"), pkg.get("version"), pkg.get("texWorkspaceChannel")) != (
            "tex-workspace-secure", "ToppyMicroServices", version, "weekly"
        ):
            raise ValueError("Packaged extension identity or channel does not match")
        if not pkg.get("main") or "extension/" + pkg["main"].removeprefix("./") not in archive.namelist():
            raise ValueError("The packaged extension entry point is missing")
    digest = hashlib.sha256()
    with vsix.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return {
        "runId": int(env["GITHUB_RUN_ID"]), "attempt": int(env["GITHUB_RUN_ATTEMPT"]),
        "commit": env["GITHUB_SHA"], "version": version, "asset": vsix.name,
        "sha256": digest.hexdigest(), "bytes": vsix.stat().st_size,
        "platform": "universal", "testedOS": env["RUNNER_OS"],
        "testedVSCode": env["LATEXWORKSHOP_VSCODE_TEST_VERSION"]
    }


if __name__ == "__main__":
    package, version, receipt = sys.argv[1:]
    Path(receipt).write_text(json.dumps(verify(Path(package), version, os.environ), indent=2) + "\n", encoding="utf-8")

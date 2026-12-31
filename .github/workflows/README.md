# Overview

## Release Flows

The release automation uses one public registry channel and one preview artifact flow.

- `stable-release.yml`: builds from a published GitHub release tag, waits for approval through the protected `marketplace` environment, publishes the package to the VS Code Marketplace, and fails closed in the canonical repository if the Marketplace credential is missing.
- `auto-stable-release.yml`: watches the required push CI workflows on `master`, creates the matching stable GitHub release when they have all passed for the current `package.json` version, and dispatches `stable-release.yml` for that tag.
- `daily-release.yml`: runs on Mondays at 00:00 UTC, builds, tests, and packages a weekly preview VSIX, refreshes the rolling GitHub `daily` prerelease, and attaches summaries of open pull requests, CodeQL alerts, and Dependabot alerts. It does not publish to extension registries.
- `docker-secure-builds.yml`: runs the production Docker wrapper with the fixed pdfLaTeX and LuaLaTeX profiles against a digest-pinned TeX Live image.
- `managed-tex-install.yml`: verifies lightweight and Japanese TinyTeX installations and first PDFs on Linux, macOS, and Windows. Checks Japanese text and embedded IPAex fonts, with no preinstalled TeX/third-party Perl on PATH, and saves PDF/JSON evidence. It gates automatic stable releases; no system TeX or OS PATH is changed.

The canonical repository expects:

- `VSCE_PAT` for VS Code Marketplace publishing.

Open VSX publishing remains available in the shared publish action for a future explicit opt-in, but stable releases keep it disabled.
Forks skip registry publication when the Marketplace secret is absent, but the canonical repository fails the stable release workflow instead so shipping gaps are visible immediately.
The stable job cannot access its credentials or begin publication until the `marketplace` environment approval is granted.
Stable packages contain bundled JavaScript and a curated PDF.js runtime instead of runtime `node_modules`. The workflow rejects unexpected `node_modules`, generates an SPDX 2.3 SBOM without development or optional dependencies, publishes GitHub build-provenance and SBOM attestations for the VSIX, and attaches both the VSIX and SBOM to the GitHub Release.
The release jobs run VS Code integration tests on Linux under `xvfb-run` so Electron can start in a headless GitHub Actions environment.
The Docker build workflow separately verifies real PDF output from both fixed secure profiles, a rejected write through the read-only source mount, an output-local LuaTeX cache, disabled shell escape, and disabled Lua sockets. It is one of the workflows required by `auto-stable-release.yml`.
All workflows that run VS Code integration tests set `LATEXWORKSHOP_ALLOW_VSCODE_TEST_DOWNLOAD=1` and `LATEXWORKSHOP_VSCODE_TEST_VERSION` explicitly. Local test runs should instead prefer `LATEXWORKSHOP_VSCODE_TEST_PATH` when a preinstalled VS Code build is being audited.
Stable Marketplace publication is prepared only after the required push CI, including Security Guardrails, is green on the current `master` commit and no GitHub release already exists for the `package.json` version. The protected environment approval remains a required manual gate before publishing.

## Download build artifacts

In **Actions**, open the workflow run for the commit you tested and scroll to **Artifacts**.

- The Linux, macOS, and Windows TeX Live runs upload `vsix-linux`, `vsix-macos`, and `vsix-windows`, respectively. Each run's `test-log` archive includes the test logs and `local-first-build.pdf` when the first-build test produces it.
- The Linux Docker workflow keeps the PDFs and logs from completed onboarding, pdfLaTeX, and LuaLaTeX tests in `docker-builds` for 14 days.
- The weekly and stable runs archive `daily-vsix` with its receipt and `stable-vsix` with its SBOM before publishing. These remain downloadable if publication fails. Check the release status separately.

## Dependency Audit

The `npm-audit.yml` workflow intentionally runs both `npm run audit:prod` and `npm run audit:full` on pushes and pull requests. The production gate keeps shipped dependencies clean, while the full gate mirrors Dependabot's dynamic npm audit behavior so dev-only advisories fail fast before they reappear as separate Dependabot update failures.

The weekly preview and stable release jobs rerun `npm run audit:prod` immediately before VSIX packaging. This final gate prevents a release from including a runtime vulnerability disclosed after the commit's earlier CI checks completed.

The security guardrails also run `npm run audit:native`, which scans `package-lock.json` for native addon and prebuild indicators, including N-API prebuild package families. Dev-only packaging dependencies may be reported for review. Runtime indicators fail unless they are explicitly reviewed and the audit confirms that `.vscodeignore` keeps them out of the VSIX payload.

We run tests on GitHub Actions on Windows, macOS, and Linux with the minimal installations of TeX Live.

We can see [preinstalled software](https://docs.github.com/en/actions/using-github-hosted-runners/about-github-hosted-runners#preinstalled-software) on each platform. Perl 5 is installed even on Windows. So, all we have to do is just installing TeX Live.

## Installing TeX Live

For the installer of TeX Live, `install-tl`, see the [official manual](https://tug.org/texlive/doc/install-tl.html). Giving a profile fie to the option, `-profile`, we can install TeX Live in batch mode with no user interaction.

The CI workflows download TeX Live installers from CTAN over HTTPS only, pin the archive and checksum downloads to the same resolved mirror, retry when mirror synchronization briefly returns mismatched checksums, carry that resolved repository through `install-tl` and `tlmgr`, and verify the archive with the published `.sha512` checksum and `.sha512.asc` signature before extraction or execution. The official TeX Live public key is pinned under `.github/keys/`, and every platform verifies its expected fingerprint before use so key-server availability cannot block a cached installation. The `tlmgr` package operations import the pinned TeX Live signing key into a dedicated `TL_GNUPGHOME`, run with `--verify-repo=all`, and assert that repository metadata was reported as `(verified)`. Windows uses a relative `TL_GNUPGHOME` so `tlmgr` does not hand a drive-letter path to Git for Windows' MSYS `gpg`. When changing these workflows, avoid plaintext HTTP downloads and prefer strict `curl` options that fail closed on transfer or TLS errors.

We no longer download standalone `latexindent` binaries in CI. Instead, the shared Linux TeX Live setup action installs `latexindent` from TeX Live, prefers the packaged executable when it is present, and only falls back to a small wrapper around `latexindent.pl` if the executable is unavailable. This avoids executing an extra unsigned binary fetched from a mirror.

The same shared TeX Live setup is used by the Linux validation workflow and both release workflows, so release packaging runs against the same LaTeX toolchain that the test suite expects.

We can see available installation schemes, `scheme-infraonly`, `scheme-small`, and so on in
```
/usr/local/texlive/2019/tlpkg/texlive.tlpdb
```

For the management command of TeX Live, `tlmgr`, see the [official document](https://www.tug.org/texlive/doc/tlmgr.html).

## Cache

To avoid install TeX Live each time, we use a caching feature, [actions/cache](https://github.com/actions/cache). The caches for the `master` branch are also used for feature branches.

Because these caches contain executable toolchains, any cache-key changes should be treated as a trust-boundary change and reviewed carefully.

The TeX Live workflows follow the current distribution. Their names use `TeX Live (current)`, and the toolchain cache uses a revision key:

```yaml
name: TeX Live (current) on Linux
env:
  cache-version: tl-current-v1
```

Review the installed TeX Live release when the upstream distribution changes and refresh the cache when an upgrade requires a new installation.

The caches are removed if they have not been accessed in over 7 days.
To force a cache refresh, increase the trailing revision in `cache-version` on the workflows that share the toolchain.

```yaml
env:
  cache-version: tl-current-v2
```

## References

For the details of GitHub Actions, read the following documents.

- https://docs.github.com/en/actions
- https://docs.github.com/en/actions/configuring-and-managing-workflows/caching-dependencies-to-speed-up-workflows
- https://github.com/actions/checkout
- https://github.com/actions/cache
- https://github.com/actions/setup-node

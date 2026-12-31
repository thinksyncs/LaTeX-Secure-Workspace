# LaTeX Workspace Security

Write a paper in VS Code, build it when you choose, and jump between a line of LaTeX and its typeset page with SyncTeX. The extension provides project completions, label navigation, diagnostics, and a PDF preview in an editor tab. You can build with local pdfLaTeX or choose Docker for container isolation.

[Install from VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=ToppyMicroServices.tex-workspace-secure) · [日本語](./README.ja.md) · [Manual](./docs/manual/README.md)

## Get started

Use VS Code desktop 1.96 or later. In Extensions, search for `@id:ToppyMicroServices.tex-workspace-secure` and install **LaTeX Workspace Security** by **ToppyMicroServices**. For a first build, open an empty local folder you trust.

1. Open the Command Palette (`F1`) and run **Create first-PDF sample (English / Japanese)**. Choose a language, then the open folder. VS Code opens a new `.tex` file for you to review.
2. For the Japanese sample, local pdfLaTeX also needs CJK and IPAex fonts. If you need these packages, click **Choose TeX Profile…** in the sample notification, select **Japanese TeX — 日本語**, and review the download prompt. If you are unsure what is installed, click **Show Build Status**. You can open the profile picker later with **Install or select TeX (Lightweight / Japanese)**.
3. Run **Build LaTeX project** with the sample active. Choose **Use Local TeX** if prompted. For an English sample, if `latexmk` or `pdflatex` is missing, choose **Install Lightweight TeX** and select the lightweight profile.
4. After a successful build, the PDF opens in a VS Code tab. For the English sample, look for `abcd` in `.lw-security/first-pdf-english.pdf`. The Japanese sample shows Mincho and Gothic text. Run **View PDF** to reopen the preview.

For an existing project, open its main `.tex` document and run the same build command. Saving a file leaves the build under your control.

## When a build stops

| What you see | What to do |
| --- | --- |
| The build or sample command is unavailable | Open the project folder locally in VS Code desktop. Check Workspace Trust and select the main `.tex` editor before building. |
| TeX tools are missing, or Japanese characters fail to render | Run **Show secure build status**. Check the selected tools and profile. For missing `CJKutf8.sty` or IPAex fonts, use **Install or select TeX (Lightweight / Japanese)** to choose the Japanese profile. For a system TeX installation, check the packages in that installation. |
| Managed TeX asks for a different location on Windows | It needs a private installation path with ASCII characters. Follow the [Windows setup instructions](./resources/local-setup.md#2-enable-local-builds). Your manuscript can stay in its original folder. |
| No PDF appears after a build | Run **View LaTeX Workspace Security messages** and inspect the first error. After correcting it, build again and open **View PDF**. |

## Choosing where TeX runs

**Local pdfLaTeX** works without Docker. Choosing **Use Local TeX** grants it the access of your OS account in all trusted workspaces. Revoke that permission in User Settings under `latex-workshop.security.allowLocalPdfLaTeX`. An approved managed installation provides the tools without editing the system PATH. The [setup guide](./resources/local-setup.md) includes offline preparation and import.

**Docker** is the supported route for LuaLaTeX and for container isolation. The fixed build recipe disables shell escape. Docker runs without network access, mounts the source read-only and writes build output to `.lw-security`. See the [Docker setup](./docs/manual/README.md#optional-docker-setup) and [security boundaries](./docs/security-hardening.md) before choosing a setup for your team.

### First Docker build

1. Start Docker and confirm that `docker version` reports both the client and the server. Pull the image before building.

   ```sh
   docker pull texlive/texlive@sha256:bd551dda2195c6830bb714f731d74c4f71cda812178abae15a206fd68b5dbb7c
   ```

2. Run **Preferences: Open User Settings (JSON)**. Merge these entries into the existing object, keeping your other settings.

   ```json
   {
     "latex-workshop.docker.enabled": true,
     "latex-workshop.docker.image.latex": "texlive/texlive@sha256:bd551dda2195c6830bb714f731d74c4f71cda812178abae15a206fd68b5dbb7c",
     "latex-workshop.docker.path": "docker"
   }
   ```

3. Save the [sample](./samples/sample/t.tex) as `t.tex` in a trusted empty folder. Open the folder, select the file and run **Build LaTeX project**. Look for `abcd` in the preview of `.lw-security/t.pdf`. The [manual](./docs/manual/README.md#optional-docker-setup) lists the platform tested and how to switch back.

## Updates and support

- **Stable:** install or update through [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=ToppyMicroServices.tex-workspace-secure). For deployment review, [stable GitHub releases](https://github.com/thinksyncs/LaTeX-Secure-Workspace/releases/latest) provide the VSIX and SPDX SBOM with build attestations.
- **Weekly preview:** use the [GitHub prerelease](https://github.com/thinksyncs/LaTeX-Secure-Workspace/releases/tag/daily). The rolling `daily` release is mutable and is not independently verified. In versions with **Check Weekly Preview on GitHub**, that command checks that release metadata matches the latest successful weekly run, labels the download as unverified, and links the workflow run for review before installation.
- **Help with a build:** check the [setup guide](./resources/local-setup.md), then [search or open an issue in this fork](https://github.com/thinksyncs/LaTeX-Secure-Workspace/issues). Include your OS, VS Code and extension versions, build route, sample language, and the first relevant error with private paths removed. Report suspected vulnerabilities privately using the [security policy](./SECURITY.md).

This is an independent fork of [LaTeX Workshop](https://github.com/James-Yu/LaTeX-Workshop), maintained by ToppyMicroServices. See the [MIT license](./LICENSE.txt), [upstream and third-party notices](./NOTICE), [contributor guide](./CONTRIBUTING.md), [tests](./test/README.md), and [release process](./RELEASING.md).

[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/14764/badge)](https://www.bestpractices.dev/projects/14764)

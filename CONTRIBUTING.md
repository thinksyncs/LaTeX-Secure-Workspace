# Contributing to LaTeX-Secure-Workspace

Typo fixes and other documentation improvements are welcome.
Please note that pull requests that change default setting values or add additional recipes to the default settings are generally not accepted.

## Review policy

All non-trivial changes should land through a pull request. Protected branches require the configured status checks before merge. Request human review when a change needs independent maintainer judgment.

## Quickstart

```bash
git clone https://github.com/thinksyncs/LaTeX-Secure-Workspace.git
cd ./LaTeX-Secure-Workspace
cp ./dev/githooks/pre-commit .git/hooks/
npm ci
code -n .
```

Press <kbd>F5</kbd> in VS Code to start the development version in debug mode.

## Prerequisites for building the extension

Make sure you have installed:

- [`Node.js`](https://nodejs.org/) v22 (matching CI and the packaging tool)
- `npm` v10
- the [`eslint`](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) extension for VS Code (recommended)

Then run

    npm ci

inside the extension workspace to download the node modules needed to build the extension.

## Development

To lint changes, run

    npm run lint

To compile, run

    npm run compile

To build a release image, run

    npm run release

To run the default Node-based tests without starting VS Code, run

    npm run test

To run the isolated VS Code integration tests, run

    npm run test:integration

CI runs both groups with

    npm run test:ci

CI also exercises the fixed Docker-isolated pdfLaTeX and LuaLaTeX profiles with

    npm run test:docker

To run the property-based fuzzing check directly, run

    npm run test:fuzz

To run a specific unit group or integration suite, run

    LATEXWORKSHOP_UNIT=08_compile_build npm run test:integration
    LATEXWORKSHOP_SUITE=01_build npm run test:integration

## Testing and debugging the extension

In VS Code, run `Debug: Select and Start Debugging` from the Command Palette, and select `Run Extension`. A new window will pop up where you can test the extension.

## Documents

You can refer to:

- ./README.md
- ./docs/manual/README.md
- ./docs/manual/repository-layout.md
- ./docs/security-hardening.md
- ./src/README.md
- ./data/README.md
- ./resources/snippetview/README.md
- ./test/README.md
- ./.github/workflows/README.md
- https://github.com/James-Yu/LaTeX-Workshop/wiki


## Following up on open discussions

Open issues and pull requests stay open for replies while a decision is pending. The maintainer records the reason for a hold, the responsible role, and a next review date in the thread. After that date, update the existing triage record with the result or a new date. Age alone does not resolve or lock a discussion. A maintainer may limit a conversation for spam, abuse, or a specific moderation need and records the reason and responsible moderator. Report vulnerabilities through the private channel in [SECURITY.md](SECURITY.md).

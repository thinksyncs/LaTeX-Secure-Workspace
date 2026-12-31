'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const root = path.resolve(__dirname, '../..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const manifest = JSON.parse(read('package.json'))
const properties = manifest.contributes.configuration.properties
const retained = [
    'latex.build.enableMagicComments', 'latex.outDir', 'latex.auxDir', 'latex.jobname',
    'latex.search.rootFiles.include', 'latex.search.rootFiles.exclude', 'latex.rootFile.indicator'
].map(key => `latex-workshop.${key}`)

test('Marketplace icon is a PNG of at least 128 pixels within the 1 MiB limit', () => {
    const icon = fs.readFileSync(path.join(root, manifest.icon))
    assert.ok(icon.length <= 1024 * 1024, `Marketplace icon is ${icon.length} bytes; limit is 1048576`)
    assert.deepEqual(icon.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    assert.equal(icon.toString('ascii', 12, 16), 'IHDR')
    assert.ok(icon.readUInt32BE(16) >= 128, 'Icon width must be at least 128 pixels')
    assert.ok(icon.readUInt32BE(20) >= 128, 'Icon height must be at least 128 pixels')
})

test('compatibility inventory covers every setting and preserves active editor settings', () => {
    const inventory = read('docs/compatibility-settings.md')
    const entries = Object.entries(properties).filter(([, value]) =>
        value.markdownDescription?.includes('Compatibility setting retained from upstream'))
    assert.equal(entries.length, 35)
    assert.equal(entries.filter(([, value]) => value.markdownDeprecationMessage).length, 28)
    for (const [key, value] of entries) {
        const decision = retained.includes(key) ? 'Retained' : 'Deprecated'
        assert.ok(inventory.includes(`| \`${key.slice('latex-workshop.'.length)}\` | ${decision} |`), key)
        if (retained.includes(key)) {
            assert.equal(value.markdownDeprecationMessage, undefined, key)
        } else {
            assert.match(value.markdownDeprecationMessage, /Retained for compatibility/, key)
        }
    }
    assert.equal(properties['latex-workshop.security.allowLocalPdfLaTeX'].default, false)
})

test('Docker manual matches the pinned CI image and README links to local setup', () => {
    const readme = read('README.md')
    const manual = read('docs/manual/README.md')
    const workflow = read('.github/workflows/docker-secure-builds.yml')
    const imageMatch = workflow.match(/LATEXWORKSHOP_DOCKER_TEST_IMAGE: (\S+)/)
    assert.ok(imageMatch, 'Docker CI must declare LATEXWORKSHOP_DOCKER_TEST_IMAGE')
    const image = imageMatch[1]
    const settingsMatch = manual.match(/```json\n([\s\S]*?)```/)
    assert.ok(settingsMatch, 'Docker manual must include a JSON User Settings example')
    const settings = JSON.parse(settingsMatch[1])
    assert.equal(settings['latex-workshop.docker.image.latex'], image)
    assert.equal(settings['latex-workshop.docker.enabled'], true)
    assert.equal(settings['latex-workshop.docker.path'], 'docker')
    for (const document of [manual, readme, read('README.ja.md')]) {
        assert.ok(document.includes(`docker pull ${image}`))
        assert.deepEqual(JSON.parse(document.match(/```json\n([\s\S]*?)```/)[1]), settings)
        for (const term of ['docker version', 'User Settings (JSON)', 'samples/sample/t.tex',
            'Build LaTeX project', '.lw-security/t.pdf', 'abcd']) {
            assert.ok(document.includes(term), term)
        }
    }
    assert.ok(readme.includes('./docs/manual/README.md#optional-docker-setup'))
    assert.ok(readme.includes('Use Local TeX'))
    assert.ok(readme.includes('./resources/local-setup.md'))
    assert.ok(read('docs/manual/README.md').includes('../../README.md#get-started'))
})

test('retained settings distinguish editor lookups from secure execution', () => {
    for (const key of retained) {
        const property = properties[key]
        assert.match(property.markdownDescription, /Editor|editor/, key)
        assert.match(property.markdownDescription, /[Ss]ecure build|secure recipes/, key)
        assert.equal(property.markdownDeprecationMessage, undefined, key)
    }
    for (const key of ['latex.outDir', 'latex.auxDir']) {
        assert.ok(properties['latex-workshop.' + key].markdownDescription.includes('`.lw-security`'))
    }
})

test('visible command branding retains the extension and command identifiers', () => {
    assert.equal(`${manifest.publisher}.${manifest.name}`, 'ToppyMicroServices.tex-workspace-secure')
    for (const command of manifest.contributes.commands) {
        assert.match(command.command, /^latex-workshop(?:-dev)?\./)
        assert.ok(['LaTeX Workspace Security', 'LaTeX Workspace Security DevTools'].includes(command.category))
    }
    for (const file of fs.readdirSync(root).filter(file => /^package\.nls(?:\..+)?\.json$/.test(file))) {
        assert.ok(JSON.parse(read(file))['command.log'].includes('LaTeX Workspace Security'), file)
    }
})

test('settings use the product name while retaining the compatibility namespace', () => {
    assert.equal(manifest.contributes.configuration.title, manifest.displayName)
    assert.equal(manifest.displayName, 'LaTeX Workspace Security')
    assert.ok(Object.keys(properties).length > 0)
    for (const key of Object.keys(properties)) {
        assert.match(key, /^latex-workshop\./, key)
    }
    for (const key of ['bibtex-entries.first', 'bibtex-fields.order', 'bibtex-fields.sort.enabled']) {
        assert.ok(properties[`latex-workshop.${key}`], key)
    }
})

test('settings and localized UI text do not use upstream product branding', () => {
    const checkText = (value, label) => {
        if (typeof value !== 'string') {
            return
        }
        // Upstream documentation links and compatibility IDs are intentional.
        const prose = value.replace(/https?:\/\/\S+/g, '')
            .replace(/\b(?:latex-workshop|latex-workshop-dev)\.[\w.-]+/g, '')
        assert.doesNotMatch(prose, /\blatex[ -]workshop\b/i, label)
    }
    for (const [key, property] of Object.entries(properties)) {
        for (const field of ['title', 'description', 'markdownDescription', 'deprecationMessage', 'markdownDeprecationMessage']) {
            checkText(property[field], `${key}.${field}`)
        }
    }
    for (const file of fs.readdirSync(root).filter(file => /^package\.nls(?:\..+)?\.json$/.test(file))) {
        for (const [key, value] of Object.entries(JSON.parse(read(file)))) {
            checkText(value, `${file}: ${key}`)
        }
    }
})

test('support and developer surfaces use the product name without renaming log identifiers', () => {
    const bugReport = read('.github/ISSUE_TEMPLATE/bug-report.md')
    assert.ok(bugReport.includes(`${manifest.displayName} Version:`))
    assert.ok(bugReport.includes(`### ${manifest.displayName} Output*`))
    const grammarContribution = manifest.contributes.grammars.find(item => item.language === 'latex_workshop_log')
    assert.ok(grammarContribution)
    assert.equal(grammarContribution.path, './syntax/LaTeX-Workshop-Log.tmLanguage.json')
    assert.equal(grammarContribution.scopeName, 'text.latex_workshop.log')
    const grammar = JSON.parse(read(grammarContribution.path))
    assert.equal(grammar.name, `${manifest.displayName} log`)
    assert.equal(grammar.scopeName, grammarContribution.scopeName)
    for (const file of ['.github/ISSUE_TEMPLATE/bug-report.md', 'dev/README.md', 'dev/createSymbolSvgs.ts',
        'dev/ctanpkglist.py', 'dev/pyintel/ctanpkg.py', 'dev/pyintel/uni.py']) {
        assert.doesNotMatch(read(file).replace(/https?:\/\/\S+/g, ''), /\blatex[ -]workshop\b/i, file)
    }
})

test('local setup is discoverable and its guide is included in the package inputs', () => {
    const command = manifest.contributes.commands.find(item => item.command === 'latex-workshop.setup-local')
    assert.ok(command)
    assert.equal(command.enablement, '!virtualWorkspace && isWorkspaceTrusted')
    assert.ok(read('src/app.ts').includes("registerCommand('latex-workshop.setup-local'"))
    const guide = read('resources/local-setup.md')
    const sample = guide.match(/```latex\n([\s\S]*?)```/)
    assert.ok(sample)
    assert.equal(sample[1].trim(), read('samples/sample/t.tex').trim())
    assert.ok(guide.includes('Use Local TeX'))
    assert.ok(guide.includes('Check Again'))
    assert.ok(guide.includes('Install Lightweight TeX'))
    assert.equal(properties['latex-workshop.security.useManagedTeX'].default, true)
    assert.ok(manifest.capabilities.untrustedWorkspaces.restrictedConfigurations.includes('latex-workshop.security.useManagedTeX'))
    assert.ok(manifest.capabilities.untrustedWorkspaces.restrictedConfigurations.includes('latex-workshop.security.managedTeXProfile'))
    assert.ok(manifest.contributes.commands.some(item => item.command === 'latex-workshop.install-tex'))
    assert.ok(read('resources/sample-japanese.tex').includes('CJKutf8'))
    assert.ok(read('resources/sample-japanese.tex').includes('ゴシック'))
    assert.ok(read('.vscodeignore').split(/\r?\n/).includes('artifacts/'), 'Local validation evidence must not ship in the VSIX')
    assert.equal(read('resources/sample-english.tex').trim(), read('samples/sample/t.tex').trim())
    for (const suffix of ['create-sample', 'prepare-tex-offline', 'import-tex-offline']) {
        assert.ok(manifest.contributes.commands.some(item => item.command === 'latex-workshop.' + suffix))
        assert.ok(read('src/app.ts').includes(`registerCommand('latex-workshop.${suffix}'`))
    }
})

test('citation checking requires trust and hardened Windows tool resolution', () => {
    const command = manifest.contributes.commands.find(item => item.command === 'latex-workshop.checkcitations')
    assert.ok(command)
    assert.equal(command.enablement, '!virtualWorkspace && isWorkspaceTrusted')

    const commands = read('src/core/commands.ts')
    assert.match(commands, /export async function checkCitations\(\) \{\s+if \(!requireTrustedWorkspace\('Check citations'\)\) \{\s+return\s+\}\s+const unused = lw\.extra\.checkCitations\(\)/)

    const activityBar = read('src/extras/activity-bar.ts')
    assert.match(activityBar, /onDidGrantWorkspaceTrust\(update\)/)
    assert.match(activityBar, /vscode\.workspace\.isTrusted \? \[\s+new LaTeXCommand\(await lw\.language\.getLocaleString\('command\.checkcitations'\)/)

    const checkcites = read('src/extras/checkcites.ts')
    assert.match(checkcites, /runBuildTool\('checkcites', \['-u', auxFile\], \{\s+cwd: lw\.root\.dir\.path/)
    assert.doesNotMatch(checkcites, /lw\.external\.sync\('checkcites'/)

    const toolRunner = read('src/compile/tool-runner.ts')
    assert.match(toolRunner, /const roots = windowsToolRoots\(options\.cwd\)/)
    assert.match(toolRunner, /if \(typeof cwd === 'string'\) \{\s+roots\.push\(cwd\)/)
})

test('English and Japanese READMEs expose matching first-PDF commands and links', () => {
    for (const [file, other] of [['README.md', 'README.ja.md'], ['README.ja.md', 'README.md']]) {
        const labels = JSON.parse(read(file === 'README.ja.md' ? 'package.nls.ja.json' : 'package.nls.json'))
        const text = read(file)
        assert.ok(text.includes('./' + other), file + ': language link')
        for (const key of ['command.create-sample', 'command.build', 'command.install-tex']) {
            assert.ok(text.includes(labels[key]), file + ': ' + key)
        }
        for (const term of ['Use Local TeX', 'Install Lightweight TeX', 'CJK', 'IPAex', 'ASCII', '.lw-security']) {
            assert.ok(text.includes(term), file + ': ' + term)
        }
        const badge = text.match(/!\[OpenSSF Best Practices\]\(([^)]+)\)/)
        assert.ok(badge, file + ': badge image')
        assert.equal(badge[1], 'https://www.bestpractices.dev/projects/14764/badge')
        assert.ok(text.includes('./docs/manual/README.md#optional-docker-setup'))
        for (const match of text.matchAll(/\]\((\.\/[^)]+)\)/g)) {
            const target = match[1].split('#')[0]
            assert.ok(fs.existsSync(path.join(root, target)), file + ': ' + target)
        }
    }
    assert.equal(read('resources/sample-english.tex').trim(), read('samples/sample/t.tex').trim())
})

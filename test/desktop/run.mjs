// Real workbench acceptance. A fresh, disposable GitHub-hosted machine only.
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'
import { downloadAndUnzipVSCode } from '@vscode/test-electron'

const root = fileURLToPath(new URL('../../', import.meta.url))
const mode = process.argv[2]
const version = process.platform === 'linux' ? '1.100.3' : '1.96.0'
const setting = 'latex-workshop.latex.autoBuild.run'
const sample = path.join(root, 'samples/sample/t.tex')
const modifier = process.platform === 'darwin' ? 'Meta' : 'Control'

async function until(check, what, timeout = 30000) {
    const start = Date.now()
    do {
        const value = await check()
        if (value) return value
        await delay(200)
    } while (Date.now() - start < timeout)
    throw new Error('Timed out while waiting for ' + what)
}

async function command(win, title) {
    await win.keyboard.press('F1')
    const palette = win.locator('.quick-input-widget:visible')
    await palette.waitFor()
    // F1 enters command mode and places the caret after the ">" prefix.
    await win.keyboard.insertText(title)
    const entry = palette.locator('.monaco-list-row').filter({ hasText: title }).first()
    await entry.waitFor({ timeout: 20000 })
    await entry.click()
}

async function contentFrame(win, selector) {
    return until(async () => {
        for (const frame of win.frames()) {
            if (frame === win.mainFrame()) continue
            if (await frame.locator(selector).first().isVisible().catch(() => false)) return frame
        }
    }, selector, 75000)
}

async function picture(win, file) {
    // The Playwright target is the single controlled workbench, never the desktop.
    await win.locator('.monaco-workbench').first().screenshot({
        path: file, timeout: 15000, animations: 'disabled'
    })
}

async function verifySetting(win, configured, screenshot) {
    await win.keyboard.press(modifier + '+,')
    const query = win.locator('.settings-editor .settings-header input, .settings-editor .settings-header textarea').first()
    await query.waitFor()
    // Prove the extension settings are indexed before interpreting an empty result.
    async function search(id) {
        // The search editor keeps its own model. Replacing a hidden textarea
        // value can append the second query to the previous one.
        await query.focus()
        await win.keyboard.press(modifier + '+a')
        await win.keyboard.insertText('@id:' + id)
    }
    await search('latex-workshop.docker.enabled')
    await win.getByText(/Use Docker or Podman for isolated builds/).first().waitFor()
    await search(setting)
    const warning = win.locator('.setting-item-deprecation-message').filter({
        hasText: 'Auto build is disabled in this secure build'
    }).first()
    if (configured) {
        await warning.waitFor()
    } else {
        await win.getByText(/No [sS]ettings [fF]ound|No [rR]esults|No [sS]ettings [mM]atch/i).first().waitFor()
        assert.equal(await warning.isVisible(), false)
        assert.equal(await win.locator('.setting-item-control:visible').count(), 0)
    }
    await screenshot(configured ? 'deprecated-configured' : 'deprecated-unset')
    await win.keyboard.press(modifier + '+w')
}

async function setup(win, screenshot, missing) {
    await command(win, 'Set up local LaTeX')
    await win.getByText('Set up your first LaTeX build').first().waitFor()
    const local = win.getByRole('button', { name: /Use Local TeX/ })
    await local.waitFor()
    await screenshot('first-run')
    await local.click()
    if (!missing) {
        await win.getByText(/Local pdfLaTeX is ready/).first().waitFor()
        await screenshot('local-ready')
        return
    }
    await win.getByText('Install Lightweight TeX', { exact: true }).first().waitFor()
    await screenshot('missing-tools')
    const guide = win.getByText('Installation Guide', { exact: true }).first()
    if (!await guide.isVisible()) {
        await win.locator('.notification-list-item:visible .monaco-dropdown :is(a,button)').first().click()
    }
    await guide.click()
    const frame = await contentFrame(win, 'h1')
    assert.match(await frame.locator('h1').first().innerText(), /Your first PDF/)
    await screenshot('guide')
}

async function build(win, workspace, screenshot) {
    await command(win, 'Build LaTeX project')
    const pdf = path.join(workspace, '.lw-security', 't.pdf')
    await until(async () => (await fs.readFile(pdf).catch(() => Buffer.alloc(0)))
        .subarray(0, 5).toString() === '%PDF-', 'sample PDF', 120000)
    const frame = await contentFrame(win, 'canvas.pageCanvas')
    await frame.locator('#zoomSelect').selectOption('2')
    await until(() => frame.locator('canvas.pageCanvas:not(.pageCanvasPlaceholder)').first()
        .evaluate(c => c.clientWidth >= 1100), 'zoomed page')
    const geometry = await frame.locator('canvas.pageCanvas').first().evaluate(canvas => {
        const viewer = canvas.ownerDocument.getElementById('viewerContainer')
        viewer.scrollLeft = 0
        return { pixels: canvas.width * canvas.height,
            left: canvas.getBoundingClientRect().left - viewer.getBoundingClientRect().left }
    })
    assert.ok(geometry.pixels <= 1500000 && geometry.left >= -1, JSON.stringify(geometry))
    await frame.locator('#searchInput').fill('abcd')
    await frame.locator('#statusText').filter({ hasText: '1/1 page 1' }).waitFor({ state: 'attached' })
    await until(() => frame.locator('canvas.pageCanvas').first().evaluate(canvas => {
        // Restrict the assertion to the upper half. The page number alone must not pass.
        const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height / 2).data
        let ink = 0, x = 0, y = 0
        for (let i = 0; i < rgba.length; i += 4) {
            if (rgba[i] >= 170) continue
            ink++
            x += (i / 4) % canvas.width
            y += Math.floor((i / 4) / canvas.width)
        }
        if (ink) {
            const viewer = canvas.ownerDocument.getElementById('viewerContainer')
            const page = canvas.getBoundingClientRect(), view = viewer.getBoundingClientRect()
            viewer.scrollLeft += page.left - view.left + x / ink * page.width / canvas.width - view.width / 2
            viewer.scrollTop += page.top - view.top + y / ink * page.height / canvas.height - view.height / 2
        }
        return ink > 20 && ink < rgba.length / 40
    }), 'painted sample text')
    await screenshot('sample')
    return pdf
}

async function main() {
    assert.equal(process.env.GITHUB_ACTIONS, 'true')
    assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
    assert.ok(['missing', 'local', 'docker', 'scroll'].includes(mode))
    const tmp = await fs.mkdtemp(path.join(process.env.RUNNER_TEMP, 'desktop-'))
    const workspace = path.join(tmp, 'sample')
    const profile = path.join(tmp, 'profile')
    const output = path.join(process.env.RUNNER_TEMP, 'evidence', mode)
    await fs.mkdir(output, { recursive: true })
    await fs.mkdir(path.join(profile, 'User'), { recursive: true })
    await fs.mkdir(workspace)
    await fs.copyFile(sample, path.join(workspace, 't.tex'))
    const prefs = {
        'workbench.startupEditor': 'none',
        'workbench.welcomePage.walkthroughs.openOnInstall': false,
        'workbench.tips.enabled': false,
        'window.dialogStyle': 'custom',
        'telemetry.telemetryLevel': 'off',
        'update.mode': 'none',
        'extensions.autoCheckUpdates': false,
        'extensions.autoUpdate': false
    }
    if (mode === 'docker') {
        assert.match(process.env.LATEXWORKSHOP_DOCKER_TEST_IMAGE, /^texlive\/texlive@sha256:[0-9a-f]{64}$/)
        prefs['latex-workshop.docker.enabled'] = true
        prefs['latex-workshop.docker.image.latex'] = process.env.LATEXWORKSHOP_DOCKER_TEST_IMAGE
        prefs['latex-workshop.docker.path'] = 'docker'
        prefs[setting] = 'onSave'
    }
    if (mode === 'scroll') {
        prefs['workbench.editorAssociations'] = { '*.pdf': 'tex-workspace-secure.pdf-preview' }
    }
    const report = { mode, os: os.type(), release: os.release(), arch: os.arch(), cpu: os.cpus()[0].model,
        node: process.version, vscode: version, revision: process.env.GITHUB_SHA, captures: [] }
    await fs.writeFile(path.join(profile, 'User/settings.json'), JSON.stringify(prefs))
    const executablePath = process.platform === 'linux' ? '/usr/share/code/code' : await downloadAndUnzipVSCode(version)
    const opened = mode === 'scroll' ? 'scroll.pdf' : 't.tex'
    if (mode === 'scroll') {
        const { document } = await import('./scroll.mjs')
        await fs.writeFile(path.join(workspace, opened), document())
    }
    const allowed = ['PATH', 'HOME', 'LANG', 'SHELL', 'TMPDIR', 'DISPLAY', 'XAUTHORITY',
        'DBUS_SESSION_BUS_ADDRESS', 'XDG_RUNTIME_DIR', 'USER', 'LOGNAME']
    const app = await electron.launch({
        executablePath, chromiumSandbox: true, timeout: 60000,
        env: Object.fromEntries(allowed.filter(k => process.env[k]).map(k => [k, process.env[k]])),
        args: ['--user-data-dir=' + profile, '--extensions-dir=' + path.join(tmp, 'extensions'),
            '--extensionDevelopmentPath=' + root, '--locale=en', '--skip-welcome', '--skip-release-notes',
            '--disable-telemetry', '--new-window', workspace]
    })
    const win = await app.firstWindow()
    win.setDefaultTimeout(15000)
    async function screenshot(name) {
        await picture(win, path.join(output, name + '.png'))
        report.captures.push(name)
        console.log(mode, name)
    }
    try {
        await win.locator('.monaco-workbench').first().waitFor()
        const trust = win.getByRole('button', { name: /Yes, I trust the authors/i }).first()
        if (await trust.isVisible() || await trust.waitFor({ timeout: 7000 }).then(() => true, () => false)) {
            await trust.click()
        }
        // Open via Explorer after editor contributions have loaded. Passing a file
        // on the CLI can force the default text editor even for a PDF.
        await win.locator('.explorer-viewlet .monaco-list-row').filter({ hasText: opened }).first().dblclick()
        console.log(mode, 'opened fixture in Explorer')
        if (mode === 'scroll') {
            const { check } = await import('./scroll.mjs')
            report.scroll = await check(await contentFrame(win, 'canvas.pageCanvas'), screenshot)
        } else {
            await win.locator('.monaco-editor .view-lines').filter({ hasText: 'abcd' }).first().waitFor()
            if (mode === 'missing') await verifySetting(win, false, screenshot)
            if (mode !== 'docker') await setup(win, screenshot, mode === 'missing')
            if (mode !== 'missing') {
                const pdf = await build(win, workspace, screenshot)
                await fs.copyFile(pdf, path.join(output, 't.pdf'))
                if (mode === 'docker') await verifySetting(win, true, screenshot)
            }
        }
        report.passed = true
    } catch (error) {
        await screenshot('failed').catch(() => {})
        throw error
    } finally {
        await fs.writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2))
        await app.close()
    }
}

await main()

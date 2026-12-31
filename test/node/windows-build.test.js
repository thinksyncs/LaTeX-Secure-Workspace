'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const { spawnSync } = require('node:child_process')
const test = require('node:test')
const ts = require('typescript')
const cs = require('cross-spawn')

const filename = path.resolve(__dirname, '../../src/utils/windows-build.ts')
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 }, fileName: filename
}).outputText
const mod = new Module(filename, module)
mod.filename = filename
mod.paths = Module._nodeModulePaths(path.dirname(filename))
mod._compile(compiled, filename)
const {
    windowsBuildEnvironment, resolveWindowsBuildTool, windowsToolInvocation, prepareWindowsBuild,
    prepareWindowsTool, prepareWindowsDockerWrapper, windowsRecipeArguments
} = mod.exports

function fixture(t) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lw-executable-boundary-')))
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const project = path.join(root, '日本語 project')
    const approved = path.join(root, 'approved tools')
    fs.mkdirSync(project)
    fs.mkdirSync(approved)
    return { root, project, approved }
}

test('Windows lookup excludes cwd, relative/empty PATH, project directories and aliases', t => {
    const { root, project, approved } = fixture(t)
    const alias = path.join(root, 'project alias')
    fs.symlinkSync(project, alias, process.platform === 'win32' ? 'junction' : 'dir')
    fs.writeFileSync(path.join(project, 'latexmk.exe'), '')
    fs.writeFileSync(path.join(approved, 'latexmk.exe'), '')
    const original = { PATH: `;.;relative;${project};${alias};"${approved}";`, Path: project, KEEP: 'value' }
    const env = windowsBuildEnvironment(original, [project])
    assert.equal(env.PATH, approved)
    assert.equal(env.Path, undefined)
    assert.equal(env.KEEP, 'value')
    assert.equal(env.NoDefaultCurrentDirectoryInExePath, '1')
    assert.equal(original.Path, project)
    assert.equal(resolveWindowsBuildTool('latexmk', env, [project]), path.join(approved, 'latexmk.exe'))
    assert.throws(() => resolveWindowsBuildTool(path.join(project, 'latexmk.exe'), env, [project]), /Cannot find/)
    assert.throws(() => resolveWindowsBuildTool('./latexmk', env, [project]), /absolute/)
    assert.throws(() => resolveWindowsBuildTool('latexmk', { PATH: '' }, [project]), /Cannot find/)
})

test('Windows helper launch pins every supported executable extension outside the project', { skip: process.platform !== 'win32' }, t => {
    const { project, approved } = fixture(t)
    for (const extension of ['.exe', '.com', '.cmd', '.bat']) {
        const name = `lw-helper-${extension.slice(1)}`
        fs.writeFileSync(path.join(project, name + extension), '')
        const trusted = path.join(approved, name + extension)
        fs.writeFileSync(trusted, '')

        const invocation = prepareWindowsTool(name, ['--check'], { PATH: `${project};${approved}` }, [project])

        assert.equal(invocation.env.PATH, approved)
        if (extension === '.exe' || extension === '.com') {
            assert.equal(invocation.command, trusted)
        } else {
            assert.equal(path.basename(invocation.command).toLowerCase(), 'cmd.exe')
            const commandLine = invocation.args.at(-1).replaceAll('^', '')
            assert.ok(commandLine.includes(trusted))
            assert.ok(!commandLine.includes(path.join(project, name + extension)))
        }
    }
})

test('Windows Docker helper pins its runtime before entering the project', { skip: process.platform !== 'win32' }, t => {
    const { project, approved } = fixture(t)
    fs.writeFileSync(path.join(project, 'docker.cmd'), '')
    const trusted = path.join(approved, 'docker.cmd')
    fs.writeFileSync(trusted, '')
    const wrapper = path.resolve(__dirname, '../../scripts/synctex.bat')

    const invocation = prepareWindowsDockerWrapper(wrapper, ['view'], { PATH: `${project};${approved}` }, [project], 'docker')

    assert.equal(invocation.env.PATH, approved)
    assert.equal(invocation.env.LATEXWORKSHOP_DOCKER_PATH, trusted)
    assert.equal(path.basename(invocation.command).toLowerCase(), 'cmd.exe')
    assert.ok(invocation.args.at(-1).includes('synctex.bat'))
    assert.match(fs.readFileSync(wrapper, 'utf8'), /^@"%LATEXWORKSHOP_DOCKER_PATH%"/)
    assert.throws(() => prepareWindowsDockerWrapper('synctex.bat', [], { PATH: approved }, [project], 'docker'), /fully qualified/)
})

test('Windows fixed recipe binds downstream tools and clears missing optional replacements', t => {
    const { project, approved } = fixture(t)
    for (const tool of ['latexmk', 'pdflatex', 'kpsewhich']) fs.writeFileSync(path.join(approved, tool + '.exe'), '')
    const invocation = prepareWindowsBuild('latexmk', ['-pdf', 'main.tex'], {
        PATH: approved, LW_SECURE_BIBER: path.join(project, 'biber.exe'), LATEXWORKSHOP_DOCKER_PATH: 'inherited-docker-default'
    }, [project], 'extension-owned-policy')
    assert.equal(invocation.command, path.join(approved, 'latexmk.exe'))
    assert.deepEqual(invocation.args, ['-norc', '-r', 'extension-owned-policy', '-pdf', 'main.tex'])
    assert.equal(invocation.env.LW_SECURE_PDFLATEX, path.join(approved, 'pdflatex.exe'))
    assert.equal(invocation.env.LW_SECURE_BIBER, undefined)
    assert.equal(invocation.env.LW_SECURE_MAKEINDEX, undefined)
})

test('a missing workspace folder does not disable tools for an existing folder', t => {
    const { root, project, approved } = fixture(t)
    fs.writeFileSync(path.join(approved, 'latexmk.exe'), '')
    const roots = [project, path.join(root, 'deleted workspace folder')]
    const env = windowsBuildEnvironment({ PATH: `${project};${approved}` }, roots)
    assert.equal(env.PATH, approved)
    assert.equal(resolveWindowsBuildTool('latexmk', env, roots), path.join(approved, 'latexmk.exe'))
})

test('batch invocation rejects line breaks without reinterpreting native arguments', t => {
    const { project, approved } = fixture(t)
    const env = { PATH: approved }
    for (const value of ['first\rsecond', 'first\nsecond']) {
        assert.throws(() => windowsToolInvocation(path.join(approved, 'tool.cmd'), [value], env, [project]), /Line breaks/)
        assert.throws(() => windowsToolInvocation(path.join(approved, value + '.bat'), [], env, [project]), /Line breaks/)
        assert.deepEqual(windowsToolInvocation(path.join(approved, 'tool.exe'), [value], env, [project]).args, [value])
    }
})

test('Windows rejects drive-root-relative paths before changing cwd', { skip: process.platform !== 'win32' }, t => {
    const { project, approved } = fixture(t)
    fs.writeFileSync(path.join(approved, 'latexmk.exe'), '')
    assert.match(approved, /^[a-z]:/i)
    const driveRelative = approved.slice(2)
    const env = windowsBuildEnvironment({ PATH: `${driveRelative};${approved}` }, [project])
    assert.equal(env.PATH, approved)
    for (const command of [path.join(driveRelative, 'latexmk.exe'), 'C:latexmk.exe']) {
        assert.throws(() => resolveWindowsBuildTool(command, env, [project]), /fully qualified/)
    }
    assert.throws(() => resolveWindowsBuildTool('latexmk', { PATH: driveRelative }, [project]), /Cannot find/)
})

test('Windows batch invocation preserves percent-containing paths and arguments', { skip: process.platform !== 'win32' }, t => {
    const { root, project, approved } = fixture(t)
    const capture = path.join(root, 'expanded.txt')
    const directory = path.join(approved, '100%LW_TEST_VALUE%')
    fs.mkdirSync(directory)
    const wrapper = path.join(directory, 'echo-argument.cmd')
    fs.writeFileSync(wrapper, '@echo off\r\n> "%LW_CAPTURE%" echo %~1\r\n')
    const env = { ...process.env, LW_CAPTURE: capture, LW_TEST_VALUE: 'expanded' }
    const argument = '100%LW_TEST_VALUE%'
    const legacy = cs.sync(wrapper, [argument], { cwd: project, env })
    assert.equal(legacy.status, 0, String(legacy.stderr))
    assert.equal(fs.readFileSync(capture, 'utf8').trim(), argument, 'Keep the existing literal-argument behavior')
    fs.unlinkSync(capture)
    const invocation = windowsToolInvocation(wrapper, [argument], env, [project])
    const result = spawnSync(invocation.command, invocation.args, {
        cwd: project, env: invocation.env, windowsVerbatimArguments: invocation.windowsVerbatimArguments
    })
    assert.equal(result.status, 0, String(result.stderr))
    assert.equal(fs.readFileSync(capture, 'utf8').trim(), argument)
})

test('Windows native execution pins the approved executable despite a project decoy', { skip: process.platform !== 'win32' }, t => {
    const { root, project, approved } = fixture(t)
    const trusted = path.join(approved, 'latexmk.exe')
    fs.copyFileSync(process.execPath, trusted)
    fs.copyFileSync(process.execPath, path.join(project, 'latexmk.exe'))
    const capture = path.join(root, 'executed.txt')
    const args = ['-e', `require('fs').writeFileSync(${JSON.stringify(capture)}, process.execPath)`]
    const base = { ...process.env, PATH: approved }
    for (const key of Object.keys(base)) if (key.toLowerCase() === 'node_options' || key.toLowerCase() === 'node_repl_external_module') delete base[key]
    const env = windowsBuildEnvironment(base, [project])
    const resolved = resolveWindowsBuildTool('latexmk', env, [project])
    const invocation = windowsToolInvocation(resolved, args, env, [project])
    const result = spawnSync(invocation.command, invocation.args, { cwd: project, env: invocation.env })
    assert.equal(result.status, 0, String(result.stderr))
    assert.equal(fs.realpathSync(fs.readFileSync(capture, 'utf8')), fs.realpathSync(trusted))
})

test('Windows batch lookup reproduces legacy shadowing and the approved wrapper still runs', { skip: process.platform !== 'win32' }, t => {
    const { root, project, approved } = fixture(t)
    const capture = path.join(root, 'executed.txt')
    const name = 'lw-shadow-test'
    fs.writeFileSync(path.join(project, name + '.cmd'), '@echo off\r\n> "%LW_CAPTURE%" echo project\r\n')
    fs.writeFileSync(path.join(approved, name + '.cmd'), '@echo off\r\n> "%LW_CAPTURE%" echo approved\r\n')
    const base = { ...process.env, PATH: approved, LW_CAPTURE: capture }
    for (const key of Object.keys(base)) if (key.toLowerCase() === 'nodefaultcurrentdirectoryinexepath') delete base[key]
    const legacy = cs.sync(name, [], { cwd: project, env: base })
    assert.equal(legacy.status, 0, String(legacy.stderr))
    assert.equal(fs.readFileSync(capture, 'utf8').trim(), 'project', 'The old lookup must reproduce the benign trigger')
    fs.unlinkSync(capture)
    const env = windowsBuildEnvironment(base, [project])
    const invocation = windowsToolInvocation(resolveWindowsBuildTool(name, env, [project]), [], env, [project])
    const result = spawnSync(invocation.command, invocation.args, {
        cwd: project, env: invocation.env, windowsVerbatimArguments: invocation.windowsVerbatimArguments
    })
    assert.equal(result.status, 0, String(result.stderr))
    assert.equal(fs.readFileSync(capture, 'utf8').trim(), 'approved')
})

test('Windows Docker launch selects an absolute runtime and preserves wrapper arguments', { skip: process.platform !== 'win32' }, t => {
    const { root, project, approved } = fixture(t)
    const trusted = path.join(approved, 'docker.exe')
    fs.copyFileSync(process.execPath, trusted)
    fs.copyFileSync(process.execPath, path.join(project, 'docker.exe'))
    const capture = path.join(root, 'executed.json')
    const canary = path.join(root, 'capture.cjs')
    fs.writeFileSync(canary, `require('fs').writeFileSync(${JSON.stringify(capture)}, JSON.stringify({executable:process.execPath,args:process.argv.slice(1)})); process.exit(0);`)
    const invocation = prepareWindowsBuild(path.resolve(__dirname, '../../scripts/latexmk.bat'), ['-pdf', 'main file.tex'], {
        ...process.env, PATH: approved, NODE_OPTIONS: `--require ${JSON.stringify(canary)}`,
        LATEXWORKSHOP_DOCKER_PATH: 'docker', LATEXWORKSHOP_DOCKER_LATEX: 'example/texlive@sha256:test',
        LATEXWORKSHOP_DOCKER_SOURCE_DIR_HOST: project, LATEXWORKSHOP_DOCKER_OUTPUT_DIR_HOST: path.join(project, '.lw-security')
    }, [project], 'unused', 'docker')
    const result = spawnSync(invocation.command, invocation.args, {
        cwd: project, env: invocation.env, windowsVerbatimArguments: invocation.windowsVerbatimArguments
    })
    assert.equal(result.status, 0, String(result.stderr))
    const actual = JSON.parse(fs.readFileSync(capture, 'utf8'))
    assert.equal(fs.realpathSync(actual.executable), fs.realpathSync(trusted))
    assert.ok(actual.args.includes('--network=none'))
    assert.ok(actual.args.includes(`${project}:/latex-workshop/src:ro`))
    assert.deepEqual(actual.args.slice(-4), ['example/texlive@sha256:test', 'latexmk', '-pdf', 'main file.tex'])
})

test('Windows recipe paths omit Unicode ancestors without changing tools or outside paths', () => {
    const cwd = 'C:/Users/TeX検証/project with spaces'
    const args = ['-norc', '-r', 'C:/extension/policy', '-pdf',
        '-outdir=' + cwd + '/.lw-security', '-auxdir=' + cwd + '/.lw-security', cwd + '/t.tex']
    assert.deepEqual(windowsRecipeArguments(args, cwd), ['-norc', '-r', 'C:/extension/policy', '-pdf',
        '-outdir=./.lw-security', '-auxdir=./.lw-security', './t.tex'])
    assert.equal(args.at(-1), cwd + '/t.tex', 'Do not mutate queued recipe arguments')
    for (const file of ['C:/other/t.tex', 'D:/project/t.tex', 'C:/Users/TeX検証/project with spaces-other/t.tex',
        '../t.tex', 't.tex', 'C:t.tex', '/t.tex']) {
        assert.deepEqual(windowsRecipeArguments(['-pdf', file], cwd), ['-pdf', file])
    }
    assert.deepEqual(windowsRecipeArguments(['-outdir=C:/outside', '-auxdir=D:/output', '-pdf'], cwd),
        ['-outdir=C:/outside', '-auxdir=D:/output', '-pdf'])
    assert.deepEqual(windowsRecipeArguments(['C:/Users/TeX検証/project with spaces/日本語.tex'], cwd), ['./日本語.tex'])
    assert.deepEqual(windowsRecipeArguments(['//server/share/日本語/main.tex'], '//server/share/日本語'), ['./main.tex'])
})

test('Windows local recipe resolves the same extension policy from its cwd', t => {
    const { root, project, approved } = fixture(t)
    for (const tool of ['latexmk', 'pdflatex', 'kpsewhich']) fs.writeFileSync(path.join(approved, tool + '.exe'), '')
    const policy = path.join(root, 'extension files', 'secure-latexmkrc')
    const invocation = prepareWindowsBuild('latexmk', ['-pdf', path.join(project, 't.tex')],
        { PATH: approved }, [project], policy, undefined, project)
    assert.equal(path.win32.resolve(project, invocation.args[2]), path.win32.resolve(policy))
    assert.deepEqual(invocation.args.slice(0, 2), ['-norc', '-r'])
    assert.equal(invocation.command, path.join(approved, 'latexmk.exe'))
    if (process.platform === 'win32') {
        assert.equal(invocation.args.at(-1), './t.tex')
        const otherDrive = project.startsWith('Z:') ? 'Y:/extension/policy' : 'Z:/extension/policy'
        const other = prepareWindowsBuild('latexmk', ['-pdf', 't.tex'], { PATH: approved }, [project], otherDrive, undefined, project)
        assert.equal(other.args[2], otherDrive)
    }
})

test('the same validation child times first receipt and ACL read across split writes', async () => {
    const {createTiming, stages} = await import('../../dev/storageTiming.mjs')
    let clock = 0
    const timer = createTiming(() => clock)
    assert.equal(timer.report().lastMarker, null)
    clock = 15
    timer.spawned()
    clock = 1300
    timer.receive('LW_STORAGE_CHECK phase=script-st')
    clock += 3
    timer.receive('art elapsedMs=4\r\n')
    timer.receive('ignored line with private data\nLW_STORAGE_CHECK phase=validated elapsedMs=1\n')
    for (const [i, name] of stages.entries()) {
        if (i > 0) {
            clock += 10
            timer.receive(`LW_STORAGE_CHECK phase=${name} elapsedMs=${i * 10}\n`)
        }
    }
    const result = timer.report()
    assert.equal(result.spawnMs, 15)
    assert.equal(result.firstStderrMs, 1300)
    assert.equal(result.firstMarkerMs, 1303)
    assert.equal(result.nextMarker, null)
    assert.equal(result.aclReadMs, 10)
    assert.equal(result.validationMs, 1353)
    assert.deepEqual(result.phases.map(x => x.phase), stages)
    assert.doesNotMatch(JSON.stringify(result), /private data/)
})

test('a silent 15056 ms timeout carries no evidence of an ACL read', async () => {
    const {createTiming} = await import('../../dev/storageTiming.mjs')
    let clock = 0
    const timer = createTiming(() => clock)
    clock = 15056
    timer.receive('')
    const silent = timer.report()
    assert.deepEqual(silent, {
        validationMs: 15056, spawnMs: null, firstStderrMs: null,
        firstMarkerMs: null, lastMarker: null, nextMarker: 'script-start', aclReadMs: null, phases: []
    })
    clock = 0
    const launched = createTiming(() => clock)
    clock = 21
    launched.spawned()
    clock = 15056
    assert.deepEqual(launched.report(), {...silent, spawnMs: 21})
})

test('a silent storage termination samples the next startup once and reports only timing and status', async () => {
    const {sampleStartupAfterSilentTermination} = await import('../../dev/storageTiming.mjs')
    const silent = {firstStderrMs: null, firstMarkerMs: null}
    const termination = {killed: true, signal: 'SIGTERM', code: null, stdout: '', stderr: ''}
    let clock = 15_000
    let calls = 0
    const result = await sampleStartupAfterSilentTermination(silent, {...termination, code: 1}, async () => {
        calls++
        clock += 83
        return {stdout: Buffer.from('ready\r\n'), stderr: 'untrusted test output'}
    }, () => clock)
    assert.deepEqual(result, {outcome: 'ready', elapsedMs: 83})
    assert.equal(calls, 1)

    const diagnosticFailure = await sampleStartupAfterSilentTermination(silent, termination, async () => {
        clock += 5000
        throw Object.assign(new Error('untrusted test diagnostic'), termination)
    }, () => clock)
    assert.deepEqual(diagnosticFailure, {outcome: 'terminated', elapsedMs: 5000})
    const unexpected = await sampleStartupAfterSilentTermination(silent, termination, async () => {
        return {stdout: 'untrusted test output'}
    }, () => clock)
    assert.deepEqual(unexpected, {outcome: 'unexpected-output', elapsedMs: 0})
    const missingOutput = await sampleStartupAfterSilentTermination(silent, termination, async () => ({}), () => clock)
    assert.deepEqual(missingOutput, {outcome: 'unexpected-output', elapsedMs: 0})

    let clockReads = 0
    const unavailableElapsed = await sampleStartupAfterSilentTermination(silent, termination, async () => {
        return {stdout: 'ready'}
    }, () => {
        if (clockReads++ > 0) throw new Error('clock unavailable')
        return clock
    })
    assert.deepEqual(unavailableElapsed, {outcome: 'ready', elapsedMs: null})

    let unexpectedStarts = 0
    const unavailableStart = await sampleStartupAfterSilentTermination(silent, termination, async () => {
        unexpectedStarts++
        return {stdout: 'ready'}
    }, () => { throw new Error('clock unavailable') })
    assert.deepEqual(unavailableStart, {outcome: 'failed', elapsedMs: null})
    assert.equal(unexpectedStarts, 0)
})

test('other storage failures never start a second PowerShell process', async () => {
    const {sampleStartupAfterSilentTermination} = await import('../../dev/storageTiming.mjs')
    const silent = {firstStderrMs: null, firstMarkerMs: null}
    const termination = {killed: true, signal: 'SIGTERM', code: null, stdout: '', stderr: ''}
    let calls = 0
    const probe = async () => {
        calls++
        return {stdout: 'ready'}
    }
    for (const [timing, error] of [
        [{}, termination],
        [{...silent, firstStderrMs: 22}, termination],
        [{...silent, firstMarkerMs: 22}, termination],
        [silent, {...termination, code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'}],
        [silent, {...termination, stdout: 'partial output'}],
        [silent, {...termination, stderr: 'partial output'}],
        [silent, {...termination, killed: false, signal: null, code: 1}],
    ]) {
        assert.equal(await sampleStartupAfterSilentTermination(timing, error, probe), null)
    }
    assert.equal(calls, 0)
})

test('unrecognized stderr and fragments of an oversized line cannot imply script start', async () => {
    const {createTiming} = await import('../../dev/storageTiming.mjs')
    let clock = 0
    const timer = createTiming(() => clock)
    timer.spawned()
    clock = 32
    timer.receive('private data'.repeat(100))
    timer.receive('LW_STORAGE_CHECK phase=script-start elapsedMs=1\r')
    timer.receive('\n')
    const result = timer.report()
    assert.equal(result.spawnMs, 0)
    assert.equal(result.firstStderrMs, 32)
    assert.equal(result.firstMarkerMs, null)
    assert.equal(result.nextMarker, 'script-start')
    assert.doesNotMatch(JSON.stringify(result), /private data/)
    clock = 100
    timer.receive('LW_STORAGE_CHECK phase=script-start elapsedMs=2\r\n')
    assert.equal(timer.report().firstMarkerMs, 100)
    assert.equal(timer.report().nextMarker, 'module-loaded')
    assert.equal(timer.report().firstStderrMs, 32)
})

test('an incomplete phase sequence cannot imply validation or a timed ACL read', async () => {
    const {createTiming, stages} = await import('../../dev/storageTiming.mjs')
    const timer = createTiming(() => 0)
    for (const [i, name] of stages.slice(0, 4).entries()) {
        timer.receive(`LW_STORAGE_CHECK phase=${name} elapsedMs=${i}\n`)
    }
    timer.receive('LW_STORAGE_CHECK phase=acl-read elapsedMs=1\n' + 'x'.repeat(8000))
    assert.equal(timer.report().lastMarker, 'acl-start')
    assert.equal(timer.report().nextMarker, 'acl-read')
    assert.equal(timer.report().aclReadMs, null)
})

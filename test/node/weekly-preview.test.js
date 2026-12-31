const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.resolve(__dirname, '../../src/utils/weekly-preview.ts'), 'utf8')
const commandSource = fs.readFileSync(path.resolve(__dirname, '../../src/preview/weekly-preview-command.ts'), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2021 } })
const checker = import('data:text/javascript;base64,' + Buffer.from(compiled.outputText).toString('base64'))

const run = { id: 11, run_number: 42, run_attempt: 2, head_sha: 'a'.repeat(40), head_branch: 'master',
    path: '.github/workflows/daily-release.yml', event: 'schedule', status: 'completed', conclusion: 'success' }
const sha256 = 'b'.repeat(64)
const receipt = { runId: 11, attempt: 2, commit: run.head_sha, version: '11.6.42',
    asset: 'tex-workspace-secure-11.6.42-11-2.vsix', bytes: 456, sha256,
    platform: 'universal', testedOS: 'Linux', testedVSCode: '1.96.0' }
const assets = [{ id: 1, state: 'uploaded', name: receipt.asset, size: 456, digest: 'sha256:' + sha256 },
    { id: 2, state: 'uploaded', name: 'verification-11-2.json', size: 250 }]
const release = { tag_name: 'daily', prerelease: true, draft: false, assets }

function fixture(options = {}) {
    const calls = []
    let latestQueries = 0
    return {
        calls,
        request: async (input, init) => {
            const url = new URL(input)
            calls.push(url.pathname)
            assert.equal(url.origin, 'https://api.github.com')
            assert.ok(!('Authorization' in init.headers))
            if (url.pathname.endsWith('/runs')) {
                assert.equal(url.searchParams.get('branch'), 'master')
                assert.equal(url.searchParams.get('per_page'), '1')
                assert.equal(url.searchParams.has('status'), false)
                return options.runError || Response.json({ workflow_runs: [(latestQueries++ > 0 && options.secondRun) || options.run || run] })
            }
            if (url.pathname.endsWith('/contents/package.json')) {
                assert.equal(url.searchParams.get('ref'), run.head_sha)
                return Response.json({ publisher: 'ToppyMicroServices', name: 'tex-workspace-secure', version: '11.5.5' })
            }
            if (url.pathname.endsWith('/releases/tags/daily')) {
                return options.releaseError || Response.json(options.release || release)
            }
            assert.ok(url.pathname.endsWith('/releases/assets/2'))
            return Response.json(options.receipt || receipt)
        }
    }
}

test('offers the exact attempt and unverified download only after comparing the package metadata', async () => {
    const { checkWeeklyPreview, previewRunUrl, previewDownloadUrl } = await checker
    const result = await checkWeeklyPreview(fixture().request)
    assert.equal(result.status, 'available')
    assert.equal(result.version, '11.6.42')
    assert.match(previewRunUrl(result), /\/runs\/11\/attempts\/2$/)
    assert.ok(previewDownloadUrl(result).endsWith('/daily/' + receipt.asset))
})

test('labels the mutable release download as unverified', () => {
    assert.match(commandSource, /Unverified weekly preview available/)
    assert.match(commandSource, /rolling GitHub release is mutable and is not independently verified/)
    assert.match(commandSource, /Download unverified VSIX/)
    assert.match(commandSource, /未検証の VSIX/)
    assert.doesNotMatch(commandSource, /Verified weekly preview|Download verified VSIX|Open verified run|検証済み/)
    assert.doesNotMatch(source, /status:\s*'verified'|verified(?:Download|Run)Url/)
})

test('never recommends a stale successful asset after a failed, pending or inaccessible latest attempt', async () => {
    const { checkWeeklyPreview, previewDownloadUrl } = await checker
    for (const [options, expected] of [
        [{ run: { ...run, conclusion: 'failure' } }, 'failed'],
        [{ run: { ...run, status: 'in_progress', conclusion: null } }, 'running'],
        [{ runError: new Response(null, { status: 403 }) }, 'denied'],
        [{ runError: new Response(null, { status: 401 }) }, 'denied'],
        [{ runError: new Response(null, { status: 403, headers: { 'X-RateLimit-Remaining': '0' } }) }, 'rate-limited'],
        [{ runError: new Response(null, { status: 502 }) }, 'unavailable']
    ]) {
        const f = fixture(options)
        const result = await checkWeeklyPreview(f.request)
        assert.equal(result.status, expected)
        assert.equal(previewDownloadUrl(result), undefined)
        assert.ok(!f.calls.some(u => u.includes('/releases/')))
    }
})

test('withholds a download on missing metadata, mismatched identity/digest, or a new attempt during lookup', async () => {
    const { checkWeeklyPreview, previewDownloadUrl } = await checker
    for (const [options, status] of [
        [{ release: { ...release, assets: assets.slice(0, 1) } }, 'mismatch'],
        [{ receipt: { ...receipt, attempt: 1 } }, 'mismatch'],
        [{ receipt: { ...receipt, commit: 'c'.repeat(40) } }, 'mismatch'],
        [{ receipt: { ...receipt, sha256: '0'.repeat(64) } }, 'mismatch'],
        [{ receipt: { ...receipt, asset: 'older.vsix' } }, 'mismatch'],
        [{ receipt: { ...receipt, testedOS: 'Windows' } }, 'mismatch'],
        [{ releaseError: new Response(null, { status: 403 }) }, 'denied'],
        [{ secondRun: { ...run, run_attempt: 3, status: 'queued', conclusion: null } }, 'changed']
    ]) {
        const result = await checkWeeklyPreview(fixture(options).request)
        assert.equal(result.status, status)
        assert.equal(previewDownloadUrl(result), undefined)
    }
})

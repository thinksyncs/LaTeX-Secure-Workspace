import assert from 'node:assert/strict'
import test from 'node:test'
import { buildReleaseNotes } from './buildDailyReleaseNotes.mjs'

const env = { GITHUB_REPOSITORY: 'owner/example', GITHUB_TOKEN: 'fixture' }
function nextPage(items, url) {
    const next = new URL(url)
    next.searchParams.set('after', 'fixture-cursor')
    return Response.json(items, { headers: { Link: `<${next}>; rel="next"` } })
}
const json = items => Response.json(items)

test('publishes complete counts across pages without rendering alert records', async () => {
    const marker = 'private-alert-detail'
    const codeql = { rule: { id: marker, security_severity_level: 'high' }, html_url: marker,
        most_recent_instance: { location: { path: marker } } }
    const dependabot = { dependency: { package: { name: marker } }, html_url: marker,
        security_advisory: { severity: marker, summary: marker } }
    const urls = []
    const notes = await buildReleaseNotes(env, async input => {
        const url = new URL(input)
        urls.push(url)
        if (url.pathname.endsWith('/pulls')) {
            return json([{ number: 7, html_url: 'https://example.org/7', title: 'Public PR', user: { login: 'author' } }])
        }
        if (url.pathname.endsWith('/code-scanning/alerts')) {
            return url.searchParams.has('after') ? json([codeql]) : nextPage(Array(100).fill(codeql), url)
        }
        return json([dependabot])
    })
    const pages = urls.filter(url => url.pathname.endsWith('/code-scanning/alerts'))
    assert.deepEqual(pages.map(url => url.searchParams.get('after')), [null, 'fixture-cursor'])
    assert.ok(pages.every(url => url.searchParams.get('tool_name') === 'CodeQL'))
    assert.match(notes, /Public PR/)
    assert.match(notes, /Open CodeQL Alerts\n\n- Open alerts: 101\n- By severity: high: 101/)
    assert.match(notes, /Open Dependabot Alerts\n\n- Open alerts: 1\n- By severity: unknown: 1/)
    assert.ok(!notes.includes(marker))
})

test('renders pull request titles as inert Markdown text', async () => {
    const titles = [
        { title: '[Download](https://attacker.invalid/payload.vsix)',
            rendered: String.raw`\[Download\]\(https\:\/\/attacker\.invalid\/payload\.vsix\)` },
        { title: '![Status](https://attacker.invalid/image.svg)',
            rendered: String.raw`\!\[Status\]\(https\:\/\/attacker\.invalid\/image\.svg\)` },
        { title: '<https://attacker.invalid/download>',
            rendered: String.raw`\<https\:\/\/attacker\.invalid\/download\>` },
        { title: '<img src="https://attacker.invalid/image.svg">',
            rendered: String.raw`\<img src\=\"https\:\/\/attacker\.invalid\/image\.svg\"\>` },
        { title: String.raw`Use \server and **bold**`, rendered: String.raw`Use \\server and \*\*bold\*\*` },
        { title: 'First line\nSecond line\r\nThird\tcolumn', rendered: 'First line Second line Third column' },
        { title: 'Improve naïve parsing — safely', rendered: 'Improve naïve parsing — safely' }
    ]
    const notes = await buildReleaseNotes(env, async input => {
        const url = new URL(input)
        if (url.pathname.endsWith('/pulls')) {
            return json(titles.map(({ title }, index) => ({
                number: index + 1,
                html_url: `https://github.com/owner/example/pull/${index + 1}`,
                title,
                user: { login: 'author' }
            })))
        }
        return json([])
    })
    const pullLines = notes.split('\n').filter(line => line.startsWith('- [#'))
    assert.deepEqual(pullLines, titles.map(({ rendered }, index) =>
        `- [#${index + 1}](https://github.com/owner/example/pull/${index + 1}) ${rendered} (@author)`))
})

test('discards partial counts and hides diagnostics when a page fails', async () => {
    const marker = 'private-api-error'
    const notes = await buildReleaseNotes(env, async input => {
        const url = new URL(input)
        if (url.pathname.endsWith('/pulls')) {
            throw new Error(marker)
        }
        if (url.pathname.endsWith('/dependabot/alerts')) {
            return json([])
        }
        return !url.searchParams.has('after')
            ? nextPage(Array(100).fill({ rule: { severity: 'warning' } }), url)
            : new Response(marker, { status: 403, statusText: marker })
    })
    assert.match(notes, /Open Pull Requests\n\nUnavailable/)
    assert.match(notes, /Open CodeQL Alerts\n\nUnavailable/)
    assert.match(notes, /Open Dependabot Alerts\n\n- Open alerts: 0/)
    assert.ok(!notes.includes(marker))
    assert.ok(!notes.includes('warning: 100'))
})

test('declines a pagination link outside the original alert endpoint', async () => {
    const requested = []
    const notes = await buildReleaseNotes(env, async input => {
        const url = new URL(input)
        requested.push(url.href)
        if (url.pathname.endsWith('/dependabot/alerts')) {
            return Response.json([], { headers: { Link: '<https://example.org/private>; rel="next"' } })
        }
        return json([])
    })
    assert.equal(requested.length, 3)
    assert.ok(requested.every(url => url.startsWith('https://api.github.com/repos/owner/example/')))
    assert.match(notes, /Open Dependabot Alerts\n\nUnavailable/)
})

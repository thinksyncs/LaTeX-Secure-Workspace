import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const severities = ['critical', 'high', 'medium', 'low', 'error', 'warning', 'note', 'unknown']

function escapeMarkdownText(value) {
    return String(value)
        .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
        // CommonMark allows a backslash escape before any ASCII punctuation.
        .replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/gu, '\\$&')
}

async function alertSummary(getPage, path, getSeverity) {
    const counts = new Map()
    const visited = new Set()
    let next = path
    while (next) {
        if (visited.has(next)) {
            return 'Unavailable'
        }
        visited.add(next)
        const page = await getPage(next)
        if (!page) {
            return 'Unavailable'
        }
        for (const item of page.items) {
            const value = getSeverity(item)
            const severity = severities.includes(value) ? value : 'unknown'
            counts.set(severity, (counts.get(severity) ?? 0) + 1)
        }
        next = page.next
    }
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0)
    const breakdown = severities.filter(value => counts.has(value))
        .map(value => `${value}: ${counts.get(value)}`).join(', ')
    return `- Open alerts: ${total}${breakdown ? `\n- By severity: ${breakdown}` : ''}`
}

export async function buildReleaseNotes(env, request = fetch) {
    const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repository } = env
    if (!token || !repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) {
        throw new Error('A GitHub token and owner/repository are required')
    }
    const headers = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'latex-workspace-secure-weekly-preview'
    }
    async function getPage(path) {
        try {
            const url = new URL(`https://api.github.com/repos/${repository}${path}`)
            const response = await request(url, { headers })
            if (response.ok) {
                const items = await response.json()
                if (Array.isArray(items)) {
                    const nextLink = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1]
                    if (!nextLink) {
                        return { items }
                    }
                    const next = new URL(nextLink, url)
                    if (next.origin === url.origin && next.pathname === url.pathname) {
                        return { items, next: `${path.split('?')[0]}${next.search}` }
                    }
                }
            }
        } catch {
            // Keep transport errors and response content out of the public release.
        }
        return undefined
    }

    const [pulls, codeql, dependabot] = await Promise.all([
        getPage('/pulls?state=open&per_page=10'),
        alertSummary(getPage, '/code-scanning/alerts?state=open&tool_name=CodeQL&per_page=100',
            alert => alert?.rule?.security_severity_level ?? alert?.rule?.severity),
        alertSummary(getPage, '/dependabot/alerts?state=open&per_page=100',
            alert => alert?.security_advisory?.severity)
    ])
    const pullList = pulls?.items.map(pull =>
        `- [#${pull.number}](${pull.html_url}) ${escapeMarkdownText(pull.title)} (@${pull.user?.login ?? 'unknown'})`).join('\n')
    return [
        '# Weekly Preview',
        '',
        '- Channel: GitHub weekly preview (`daily` tag)',
        `- Stable base version: ${env.STABLE_VERSION ?? 'unknown'}`,
        `- Preview version: ${env.DAILY_VERSION ?? 'unknown'}`,
        `- GitHub run number: ${env.GITHUB_RUN_NUMBER ?? 'unknown'}`,
        `- Commit: ${env.GITHUB_SHA ?? 'unknown'}`,
        `- Generated at: ${new Date().toISOString()}`,
        '',
        '## Open Pull Requests',
        '',
        pulls ? pullList || '- None' : 'Unavailable',
        '',
        '## Open CodeQL Alerts',
        '',
        codeql,
        '',
        '## Open Dependabot Alerts',
        '',
        dependabot,
        ''
    ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const outputPath = process.argv[2]
    if (!outputPath) {
        throw new Error('Usage: node ./dev/buildDailyReleaseNotes.mjs <output-path>')
    }
    writeFileSync(outputPath, await buildReleaseNotes(process.env), 'utf8')
}

const repository = 'thinksyncs/LaTeX-Secure-Workspace'
const api = `https://api.github.com/repos/${repository}`
const workflow = 'daily-release.yml'
const runsUrl = `${api}/actions/workflows/${workflow}/runs?branch=master&per_page=1`
export const marketplaceUrl = 'https://marketplace.visualstudio.com/items?itemName=ToppyMicroServices.tex-workspace-secure'

type Run = { id: number, attempt: number, number: number, sha: string, status: string, conclusion: string | null }
type ReadMetadata = (url: string, init: { headers: Record<string, string>, signal: AbortSignal }) => Promise<{
    ok: boolean, status: number, headers: { get: (key: string) => string | null, has: (key: string) => boolean },
    json: () => Promise<unknown>
}>
type Asset = { id: number, state: string, name: string, digest?: string, size: number }
type Status = 'verified' | 'running' | 'failed' | 'denied' | 'unavailable' | 'unverified' | 'rate-limited' | 'changed'
export type PreviewStatus = {
    status: Status, run?: Run, version?: string, assetName?: string, sha256?: string, testedVSCode?: string
}

class LookupError extends Error {
    constructor(readonly status: Status) {
        super(status)
    }
}

export async function checkWeeklyPreview(request: ReadMetadata = fetch): Promise<PreviewStatus> {
    let run: Run | undefined
    let version: string | undefined
    async function get(url: string, accept = 'application/vnd.github+json') {
        const response = await request(url, {
            headers: { Accept: accept, 'Cache-Control': 'no-cache' },
            signal: AbortSignal.timeout(10000)
        })
        if (response.status === 429 || (response.status === 403 &&
                (response.headers.get('X-RateLimit-Remaining') === '0' || response.headers.has('Retry-After')))) {
            throw new LookupError('rate-limited')
        }
        if (response.status === 401 || response.status === 403) {
            throw new LookupError('denied')
        }
        if (!response.ok) {
            throw new LookupError(response.status === 404 ? 'unverified' : 'unavailable')
        }
        const body: unknown = await response.json()
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new LookupError('unverified')
        }
        return body as Record<string, unknown>
    }
    async function latestRun(): Promise<Run> {
        const result = await get(runsUrl)
        const candidate = (Array.isArray(result.workflow_runs) ? result.workflow_runs[0] : undefined) as Record<string, unknown> | undefined
        if (!candidate || typeof candidate.id !== 'number' || !Number.isSafeInteger(candidate.id) || candidate.id < 1 ||
            typeof candidate.run_attempt !== 'number' || !Number.isSafeInteger(candidate.run_attempt) || candidate.run_attempt < 1 ||
            typeof candidate.run_number !== 'number' || !Number.isSafeInteger(candidate.run_number) || candidate.run_number < 1 ||
            typeof candidate.head_sha !== 'string' || !/^[0-9a-f]{40}$/.test(candidate.head_sha) || candidate.head_branch !== 'master' ||
            candidate.path !== `.github/workflows/${workflow}` ||
            typeof candidate.status !== 'string' || (candidate.conclusion !== null && typeof candidate.conclusion !== 'string') ||
            (candidate.event !== 'workflow_dispatch' && candidate.event !== 'schedule')) {
            throw new LookupError('unverified')
        }
        return { id: candidate.id, attempt: candidate.run_attempt, number: candidate.run_number, sha: candidate.head_sha,
            status: candidate.status, conclusion: candidate.conclusion }
    }
    try {
        run = await latestRun()
        const terminal = run.status === 'completed'
        // A missing manifest must not obscure a known failed or running attempt.
        try {
            const pkg = await get(`${api}/contents/package.json?ref=${run.sha}`, 'application/vnd.github.raw+json')
            const stable = typeof pkg.version === 'string' && /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(pkg.version)
            if (pkg.name === 'tex-workspace-secure' && pkg.publisher === 'ToppyMicroServices' && stable) {
                version = `${Number(stable[1])}.${Number(stable[2]) + 1}.${run.number}`
            }
        } catch (error) {
            if (terminal && run.conclusion === 'success') {
                throw error
            }
        }
        if (!terminal || run.conclusion !== 'success') {
            return { status: terminal ? 'failed' : 'running', run, version }
        }
        if (!version) {
            throw new LookupError('unverified')
        }
        const release = await get(`${api}/releases/tags/daily`)
        const assets = release.assets as Asset[]
        if (release.tag_name !== 'daily' || release.prerelease !== true || release.draft !== false || !Array.isArray(assets)) {
            throw new LookupError('unverified')
        }
        const suffix = `${run.id}-${run.attempt}`
        const vsix = assets.find(asset => asset.state === 'uploaded' && asset.name === `tex-workspace-secure-${version}-${suffix}.vsix`)
        const record = assets.find(asset => asset.state === 'uploaded' && asset.name === `verification-${suffix}.json`)
        if (!vsix || !record || !Number.isSafeInteger(record.id) || record.id < 1 || record.size < 1 ||
            record.size > 8192 || !Number.isSafeInteger(vsix.size) || vsix.size < 1) {
            throw new LookupError('unverified')
        }
        const receipt = await get(`${api}/releases/assets/${record.id}`, 'application/octet-stream')
        if (receipt.runId !== run.id || receipt.attempt !== run.attempt || receipt.commit !== run.sha ||
            receipt.version !== version || receipt.asset !== vsix.name || receipt.bytes !== vsix.size ||
            receipt.platform !== 'universal' || receipt.testedOS !== 'Linux' ||
            typeof receipt.testedVSCode !== 'string' || !/^\d+\.\d+\.\d+$/.test(receipt.testedVSCode) ||
            typeof receipt.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.sha256) ||
            vsix.digest !== `sha256:${receipt.sha256}`) {
            throw new LookupError('unverified')
        }
        const current = await latestRun()
        if (current.id !== run.id || current.attempt !== run.attempt || current.sha !== run.sha ||
            current.status !== 'completed' || current.conclusion !== 'success') {
            return { status: 'changed', run: current }
        }
        return { status: 'verified', run, version, assetName: vsix.name, sha256: receipt.sha256, testedVSCode: receipt.testedVSCode }
    } catch (error) {
        return { status: error instanceof LookupError ? error.status : 'unavailable', run, version }
    }
}

export function verifiedDownloadUrl(result: PreviewStatus) {
    if (result.status === 'verified' && result.assetName) {
        return `https://github.com/${repository}/releases/download/daily/${encodeURIComponent(result.assetName)}`
    }
    return undefined
}

export function verifiedRunUrl(result: PreviewStatus) {
    if (result.status === 'verified' && result.run) {
        return `https://github.com/${repository}/actions/runs/${result.run.id}/attempts/${result.run.attempt}`
    }
    return undefined
}

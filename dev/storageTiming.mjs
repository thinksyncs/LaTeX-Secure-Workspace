// Accept only known markers. Never copy paths or arbitrary stderr to the report.
export const stages = ['script-start', 'module-loaded', 'path-checked', 'acl-start', 'acl-read', 'validated']

export function createTiming(now = () => performance.now()) {
    const start = now()
    const phases = []
    let spawnMs = null
    let firstStderrMs = null
    let pending = ''
    let discard = false
    const sinceStart = () => Math.round(now() - start)
    function spawned() {
        spawnMs ??= sinceStart()
    }
    function receive(chunk) {
        if (!chunk.length) return
        firstStderrMs ??= sinceStart()
        const lines = (pending + chunk).split(/\r?\n/)
        const tail = lines.pop()
        // Never turn the suffix of a discarded line into a marker.
        if (discard) {
            if (!lines.length) return
            lines.shift()
        }
        discard = tail.length > 128
        pending = discard ? '' : tail
        for (const line of lines) {
            const parsed = /^LW_STORAGE_CHECK phase=([a-z-]+) elapsedMs=(\d{1,8})$/.exec(line)
            if (!parsed || parsed[1] !== stages[phases.length]) {
                continue
            }
            const elapsedMs = Number(parsed[2])
            if (elapsedMs < (phases.at(-1)?.elapsedMs ?? 0)) {
                continue
            }
            phases.push({phase: parsed[1], elapsedMs, receivedMs: sinceStart()})
        }
    }
    function report() {
        const elapsed = name => phases.find(p => p.phase === name)?.elapsedMs
        return {
            validationMs: sinceStart(),
            spawnMs,
            firstStderrMs,
            firstMarkerMs: phases[0]?.receivedMs ?? null,
            lastMarker: phases.at(-1)?.phase ?? null,
            nextMarker: stages[phases.length] ?? null,
            aclReadMs: elapsed('acl-read') === undefined ? null : elapsed('acl-read') - elapsed('acl-start'),
            phases: [...phases]
        }
    }
    return {spawned, receive, report}
}

function wasTerminated(error) {
    // Retain the signal check so max-buffer and other launcher errors do not
    // become eligible merely because execFile marked the child killed.
    return error?.killed === true && error.signal === 'SIGTERM'
        && (error.code === null || Number.isInteger(error.code))
}

// This sample runs only after a confirmed absence of output. It measures the
// next startup and cannot establish what happened in the first child.
export async function sampleStartupAfterSilentTermination(timing, error, probe, now = () => performance.now()) {
    if (timing?.firstStderrMs !== null || timing.firstMarkerMs !== null
        || !wasTerminated(error) || error.stdout?.length || error.stderr?.length) {
        return null
    }
    let started
    let outcome
    try {
        started = now()
        const {stdout} = (await probe()) ?? {}
        const output = Buffer.isBuffer(stdout) ? stdout.toString('utf8') : stdout
        outcome = typeof output === 'string' && output.trim() === 'ready' ? 'ready' : 'unexpected-output'
    } catch (probeError) {
        outcome = wasTerminated(probeError) ? 'terminated' : 'failed'
    }
    let elapsedMs = null
    if (started !== undefined) {
        try {
            elapsedMs = Math.round(now() - started)
        } catch {
            // Without a working clock the probe outcome still has value.
        }
    }
    return { outcome, elapsedMs }
}

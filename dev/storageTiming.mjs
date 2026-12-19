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

// Accept only known markers. Never copy paths or arbitrary stderr to the report.
export const stages = ['script-start', 'module-loaded', 'path-checked', 'acl-start', 'acl-read', 'validated']

export function createTiming(now = () => performance.now()) {
    const start = now()
    const phases = []
    let pending = ''
    function receive(chunk) {
        const lines = (pending + chunk).split(/\r?\n/)
        pending = lines.pop().slice(-128)
        for (const line of lines) {
            const parsed = /^LW_STORAGE_CHECK phase=([a-z-]+) elapsedMs=(\d{1,8})$/.exec(line)
            if (!parsed || parsed[1] !== stages[phases.length]) {
                continue
            }
            const elapsedMs = Number(parsed[2])
            if (elapsedMs < (phases.at(-1)?.elapsedMs ?? 0)) {
                continue
            }
            phases.push({phase: parsed[1], elapsedMs, receivedMs: Math.round(now() - start)})
        }
    }
    function report() {
        const elapsed = name => phases.find(p => p.phase === name)?.elapsedMs
        return {
            validationMs: Math.round(now() - start),
            firstMarkerMs: phases[0]?.receivedMs ?? null,
            lastMarker: phases.at(-1)?.phase ?? null,
            aclReadMs: elapsed('acl-read') === undefined ? null : elapsed('acl-read') - elapsed('acl-start'),
            phases: [...phases]
        }
    }
    return {receive, report}
}

import assert from 'node:assert/strict'

// ASCII-only PDF with one numbered line and a thin rule on every page.
export function document(count = 36) {
    const refs = Array.from({ length: count }, (_, i) => (4 + i*2) + ' 0 R')
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [' + refs.join(' ') + '] /Count ' + count + ' >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    for (let n = 1; n <= count; n++) {
        const text = 'BT /F1 26 Tf 48 700 Td (Scrolling sample ' + n + ') Tj ET\n48 680 496 3 re f\n'
        objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ' +
            '/Resources << /Font << /F1 3 0 R >> >> /Contents ' + (objects.length + 2) + ' 0 R >>',
        '<< /Length ' + text.length + ' >>\nstream\n' + text + 'endstream')
    }
    let pdf = '%PDF-1.4\n'
    const offsets = []
    for (const [i, obj] of objects.entries()) {
        offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n \n')
        pdf += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n'
    }
    const start = pdf.length
    return pdf + 'xref\n0 ' + (offsets.length + 1) + '\n0000000000 65535 f \n' + offsets.join('')
        + 'trailer\n<< /Root 1 0 R /Size ' + (offsets.length + 1) + ' >>\nstartxref\n' + start + '\n%%EOF\n'
}

export async function check(frame, screenshot) {
    await frame.locator('[data-page-number="36"]').waitFor({ state: 'attached' })
    await frame.locator('[data-page-number="1"] canvas:not(.pageCanvasPlaceholder)').waitFor()
    await screenshot('scroll-start')
    const stats = await frame.evaluate(async () => {
        const pages = [...globalThis.document.querySelectorAll('.pageShell')]
        const viewer = globalThis.document.querySelector('#viewerContainer')
        const trace = []
        for (const page of [...pages.slice(1), ...pages.slice(3, 34).reverse()]) {
            viewer.scrollTop = page.offsetTop - 12
            await new Promise(done => globalThis.requestAnimationFrame(done))
            const canvas = page.querySelector('canvas')
            const context = canvas.getContext('2d')
            const pixel = context.getImageData(0, 0, 1, 1).data
            trace.push({
                page: page.dataset.pageNumber,
                white: pixel[0] > 240 && pixel[1] > 240 && pixel[2] > 240 && pixel[3] === 255,
                painted: !canvas.classList.contains('pageCanvasPlaceholder')
            })
        }
        return trace
    })
    await frame.locator('[data-page-number="4"] canvas:not(.pageCanvasPlaceholder)').waitFor()
    await screenshot('scroll-return')
    assert.equal(stats.length, 66)
    assert.deepEqual(stats.filter(s => !s.white), [])
    const retained = await frame.locator('.pageCanvas:not(.pageCanvasPlaceholder)').count()
    assert.ok(retained > 0 && retained <= 20)
    return { samples: stats.length, paintedOnFirstFrame: stats.filter(s => s.painted).length, retained }
}

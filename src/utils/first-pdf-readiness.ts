import fs from 'fs'
import path from 'path'
import { MAC_TEX_BIN } from './tex-path'

export interface FirstPdfFiles {
    latexmk: boolean,
    pdflatex: boolean,
    cjk: boolean,
    ipaex: boolean,
    mincho: boolean,
    gothic: boolean
}

// Inspect only known files and the IPAex Type1 font directory. Never execute a tool,
// run TeX package lookup (which may install on demand), or open a document.
export function inspectFirstPdfFiles(managedBin?: string, env = process.env, systemTrees?: string[]): FirstPdfFiles {
    const windows = process.platform === 'win32'
    const pathKey = Object.keys(env).find(key => windows ? key.toLowerCase() === 'path' : key === 'PATH')
    const directories = managedBin ? [managedBin] : (env[pathKey ?? 'PATH'] ?? '').split(path.delimiter).filter(dir => path.isAbsolute(dir))
    if (process.platform === 'darwin' && !managedBin) {
        directories.push(MAC_TEX_BIN)
    }
    function isFile(file: string) {
        try { return fs.statSync(file).isFile() } catch { return false }
    }
    function findTool(tool: string) {
        for (const dir of directories) {
            for (const suffix of windows ? ['.exe', '.bat', '.cmd'] : ['']) {
                const candidate = path.join(dir, tool + suffix)
                if (isFile(candidate)) {
                    try { return fs.realpathSync(candidate) } catch { continue }
                }
            }
        }
        return undefined
    }
    const pdflatex = findTool('pdflatex')
    const trees = new Set<string>(managedBin ? [] : systemTrees ?? (process.platform === 'linux' ? ['/usr/share/texlive/texmf-dist', '/usr/share/texmf', '/usr/local/share/texmf'] : []))
    const bin = managedBin ?? (pdflatex && path.dirname(pdflatex))
    if (bin && path.basename(path.dirname(bin)).toLowerCase() === 'bin') {
        const root = path.resolve(bin, '..', '..')
        trees.add(path.join(root, 'texmf-local'))
        trees.add(path.join(root, 'texmf-dist'))
    }
    const has = (relative: string) => [...trees].some(tree => isFile(path.join(tree, relative)))
    const fontFiles = [...trees].flatMap(tree => {
        try {
            const directory = path.join(tree, 'fonts/type1/public/ipaex-type1')
            return fs.readdirSync(directory, { withFileTypes: true })
                .filter(entry => entry.isFile() || (entry.isSymbolicLink() && isFile(path.join(directory, entry.name))))
                .map(entry => entry.name)
        } catch { return [] }
    })
    return {
        latexmk: Boolean(findTool('latexmk')), pdflatex: Boolean(pdflatex),
        cjk: has('tex/latex/cjk/texinput/CJKutf8.sty'),
        ipaex: has('tex/latex/ipaex-type1/ipaex-type1.sty') && has('fonts/map/dvips/ipaex-type1/ipaex-type1.map'),
        mincho: fontFiles.some(name => /^ipxm-.*\.pfb$/i.test(name)),
        gothic: fontFiles.some(name => /^ipxg-.*\.pfb$/i.test(name))
    }
}

export function describeFirstPdfReadiness(files: FirstPdfFiles, options: {
    platform: NodeJS.Platform, arch: string, source: string, canInstall: boolean, needsAscii: boolean, language?: string
}): string {
    const tools = [!files.latexmk && 'latexmk', !files.pdflatex && 'pdflatex'].filter(Boolean)
    const japanese = [!files.cjk && 'CJKutf8.sty (CJK)', !files.ipaex && 'ipaex-type1 package/map',
        !files.mincho && 'IPAex Mincho fonts', !files.gothic && 'IPAex Gothic fonts'].filter(Boolean)
    if (options.language?.toLowerCase().startsWith('ja')) {
        return [
            `実行環境: ${options.platform}/${options.arch}。ローカルエンジン: pdfLaTeX（${options.source}）。LuaLaTeX は Docker が必要です。`,
            `英語サンプル: ${tools.length ? '見つからないツール: ' + tools.join(', ') : '必要なツールを確認しました'}。`,
            `日本語サンプル: ${japanese.length ? '確認した TeX ツリーで見つからないパッケージ・フォント: ' + japanese.join(', ') : 'CJK と IPAex 明朝・ゴシックのファイルを確認しました'}。`,
            ...(options.platform === 'win32' ? [options.needsAscii ? 'この Windows アカウントでは TeX の導入先に個人用の ASCII パスを選択してください。原稿は移動不要です。' : 'Windows での TeX 導入には個人用の ASCII パスが必要です。'] : []),
            options.canInstall ? '既存の TeX、検証済みオフラインバンドル、または個別に同意して導入する Lightweight / Japanese TeX を選べます。日本語リソース不足時は Japanese TeX を選んでください。' : 'この環境では既存の TeX または設定済みの Docker を使用してください。',
            'ファイルの確認のみで、ビルドやダウンロードは開始しません。独自の TeX ツリーは別途確認してください。'
        ].join('\n')
    }
    return [
        `Host: ${options.platform}/${options.arch}. Local engine: pdfLaTeX (${options.source}). LuaLaTeX requires Docker.`,
        `English sample: ${tools.length ? 'tools not found: ' + tools.join(', ') : 'required tool files found'}.`,
        `Japanese sample also requires CJK and IPAex: ${japanese.length ? 'not found in inspected TeX trees: ' + japanese.join(', ') : 'package and font files found'}.`,
        ...(japanese.length && options.canInstall ? ['For the Japanese sample, select the Japanese TeX profile or an equivalent system installation.'] : []),
        ...(options.platform === 'win32' ? [options.needsAscii ? 'Managed TeX needs a private ASCII install folder on this Windows account. The project can stay in its current folder.' : 'Windows managed TeX requires a private ASCII install path.'] : []),
        options.canInstall ? 'Options: use existing TeX, import a verified offline bundle, or install the Lightweight / Japanese profile with separate consent.' : 'Use your approved TeX installation or a configured Docker environment. Managed installation is unavailable on this host.',
        'This file check does not run a build or download software. Custom system TeX trees may need a separate check.'
    ].join('\n')
}

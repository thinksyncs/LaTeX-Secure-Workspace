import * as fs from 'fs'
import * as path from 'path'
import * as vscode from 'vscode'
import { lw } from '../lw'
import { getCurrentTinyTexAsset, getManagedTexStorage } from '../utils/managed-tex'
import { getSecureConfigurationValueSync, requireTrustedWorkspace } from '../utils/security'

export async function copyFirstPdfSample(folder: string, language: 'english' | 'japanese'): Promise<string> {
    const target = path.join(folder, `first-pdf-${language}.tex`)
    await fs.promises.copyFile(path.join(lw.extensionRoot, 'resources', `sample-${language}.tex`), target, fs.constants.COPYFILE_EXCL)
    return target
}

export async function createFirstPdfSample(): Promise<void> {
    if (!requireTrustedWorkspace('Create first-PDF sample') || vscode.env.remoteName
        || !vscode.workspace.workspaceFolders?.length
        || vscode.workspace.workspaceFolders.some(folder => folder.uri.scheme !== 'file')) {
        return
    }
    const ja = vscode.env.language.toLowerCase().startsWith('ja')
    const text = (en: string, jp: string) => ja ? jp : en
    const selection = await vscode.window.showQuickPick([
        {label: 'English', description: text('Minimal pdfLaTeX document', 'pdfLaTeX で作る短い英語の文書'), language: 'english' as const},
        {label: '日本語', description: text('pdfLaTeX with CJK and IPAex fonts', 'pdfLaTeX と CJK、IPAex 明朝・ゴシックを使う文書'), language: 'japanese' as const}
    ], {title: text('Create a first-PDF sample', '最初のPDFサンプルを作成'), placeHolder: text('Creates one new file. No download or build starts.', '言語を選んで原稿を1つ作成します。ダウンロードとビルドは別の操作です。')})
    if (!selection) { return }
    const folders = await vscode.window.showOpenDialog({
        title: text('Choose a folder inside the current workspace', '開いているワークスペース内のフォルダーを選択'), openLabel: text('Create Sample Here', 'ここにサンプルを作成'),
        canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
        defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri
    })
    const selected = folders?.[0]
    if (!selected || selected.scheme !== 'file' || !vscode.workspace.isTrusted || vscode.env.remoteName) { return }
    try {
        const folder = await fs.promises.realpath(selected.fsPath)
        const roots = await Promise.all((vscode.workspace.workspaceFolders ?? [])
            .filter(item => item.uri.scheme === 'file').map(item => fs.promises.realpath(item.uri.fsPath)))
        if (!roots.some(root => {
            const relative = path.relative(root, folder)
            return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))
        })) {
            throw new Error(text('Choose a folder inside the current workspace; links outside it are not followed.', '開いているワークスペース内のフォルダーを選んでください。外部へのリンクは使用できません。'))
        }
        if (!vscode.workspace.isTrusted) { return }
        const target = await copyFirstPdfSample(folder, selection.language)
        await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(target))
        const status = text('Show Build Status', 'セキュアビルドの状態を表示')
        const setup = text('Choose TeX Profile…', 'TeXプロファイルを選ぶ…')
        const japanese = selection.language === 'japanese'
        const offerProfile = japanese && !getSecureConfigurationValueSync(vscode.Uri.file(target), 'docker.enabled', false)
            && Boolean(getManagedTexStorage() && getCurrentTinyTexAsset())
        let instructions = text('Sample created. Review the source, then run Build LaTeX project.', 'サンプルを作成しました。原稿を確認して「LaTeXプロジェクトをビルド」を実行してください。')
        if (japanese) {
            instructions += ' ' + text('This sample uses pdfLaTeX with CJK and IPAex fonts.', 'この日本語サンプルは pdfLaTeX、CJK、IPAex フォントを使います。')
        }
        if (offerProfile) {
            instructions += ' ' + text('If you need these packages, choose the Japanese TeX — 日本語 profile.', 'パッケージが必要な場合は、プロファイル一覧から「Japanese TeX — 日本語」を選んでください。')
        }
        const action = await vscode.window.showInformationMessage(instructions, status, ...(offerProfile ? [setup] : []))
        if (action === status) {
            await vscode.commands.executeCommand('latex-workshop.secure-build-status')
        } else if (offerProfile && action === setup) {
            await vscode.commands.executeCommand('latex-workshop.install-tex')
        }
    } catch (error) {
        const message = (error as NodeJS.ErrnoException).code === 'EEXIST'
            ? text('The sample filename already exists. It was not overwritten; choose another folder.', '同名のサンプルがあるため、別のフォルダーを選んでください。')
            : error instanceof Error ? error.message : String(error)
        void vscode.window.showErrorMessage(text(`Could not create the sample: ${message}`, `サンプルを作成できませんでした。 ${message}`))
    }
}

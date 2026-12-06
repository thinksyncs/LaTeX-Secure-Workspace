import * as vscode from 'vscode'
import { checkWeeklyPreview, marketplaceUrl, verifiedDownloadUrl, verifiedRunUrl } from '../utils/weekly-preview'

export async function showWeeklyPreview(context: vscode.ExtensionContext) {
    const ja = vscode.env.language.toLowerCase().startsWith('ja')
    const text = (en: string, jp: string) => ja ? jp : en
    const pkg = context.extension.packageJSON as { version: string, texWorkspaceChannel?: string }
    const channel = pkg.texWorkspaceChannel === 'weekly' ? text('weekly preview', '週次プレビュー') : text('standard build', '通常ビルド')
    const result = await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: text('Checking the latest weekly preview on GitHub…', 'GitHub で最新の週次プレビューを確認しています…')
    }, () => checkWeeklyPreview())
    const descriptions = {
        verified: text('Verified weekly preview', '検証済みの週次プレビュー'),
        failed: text('The latest run did not succeed.', '最新の実行は成功しませんでした。'),
        running: text('The latest run is still pending.', '最新の実行は完了していません。'),
        denied: text('GitHub denied access to the verification data.', '検証情報の閲覧権限がありません。'),
        'rate-limited': text('GitHub’s request limit was reached. Try again later.', 'GitHub の取得制限に達しました。時間をおいて再確認してください。'),
        unavailable: text('GitHub verification data is unavailable.', 'GitHub の検証情報を取得できません。'),
        unverified: text('A verified package for the latest attempt could not be confirmed.', '最新の実行に対応する検証済みパッケージを確認できません。'),
        changed: text('A different attempt became current. Check again.', '確認中に最新の実行が変わりました。もう一度確認してください。')
    }
    const lines = [text(`Installed: ${pkg.version} (${channel})`, `インストール済み: ${pkg.version}（${channel}）`),
        text('Stable releases are distributed on VS Code Marketplace.', '安定版の配布元は VS Code Marketplace です。')]
    if (result.run) {
        lines.push(text(`GitHub run #${result.run.number}, attempt ${result.run.attempt}: ${result.run.conclusion ?? result.run.status}`,
            `GitHub 実行 #${result.run.number}、試行 ${result.run.attempt}: ${result.run.conclusion ?? result.run.status}`),
        `Commit: ${result.run.sha}`)
    }
    if (result.version) {
        lines.push(text(`Preview version: ${result.version}`, `プレビューの版: ${result.version}`))
    }
    if (result.sha256) {
        lines.push(text(`Universal VSIX; tested on Ubuntu with VS Code ${result.testedVSCode}.`,
            `汎用 VSIX。週次実行での検証環境は Ubuntu、VS Code ${result.testedVSCode} です。`), `SHA-256: ${result.sha256}`)
    }
    const stable = text('Open stable Marketplace listing', 'Marketplace の安定版を開く')
    const preview = text('Open verified run', '検証済みの実行を開く')
    const download = text('Download verified VSIX', '検証済み VSIX をダウンロード')
    const url = verifiedRunUrl(result)
    const downloadUrl = verifiedDownloadUrl(result)
    const choice = await vscode.window.showInformationMessage(descriptions[result.status],
        { modal: true, detail: lines.join('\n') }, ...(url && downloadUrl ? [download, preview, stable] : [stable]))
    const target = choice === stable ? marketplaceUrl : choice === preview ? url : choice === download ? downloadUrl : undefined
    if (target) {
        await vscode.env.openExternal(vscode.Uri.parse(target))
    }
}

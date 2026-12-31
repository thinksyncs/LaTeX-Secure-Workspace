import * as vscode from 'vscode'
import { checkWeeklyPreview, marketplaceUrl, previewDownloadUrl, previewRunUrl } from '../utils/weekly-preview'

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
        available: text('Unverified weekly preview available', '未検証の週次プレビューを利用できます'),
        failed: text('The latest run did not succeed.', '最新の実行は成功しませんでした。'),
        running: text('The latest run is still pending.', '最新の実行は完了していません。'),
        denied: text('GitHub denied access to the preview metadata.', 'プレビュー情報の閲覧権限がありません。'),
        'rate-limited': text('GitHub’s request limit was reached. Try again later.', 'GitHub の取得制限に達しました。時間をおいて再確認してください。'),
        unavailable: text('GitHub preview metadata is unavailable.', 'GitHub のプレビュー情報を取得できません。'),
        mismatch: text('The rolling preview does not match the latest successful attempt.', 'ローリングプレビューが最新の成功した実行と一致しません。'),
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
    if (result.status === 'available') {
        lines.push(text('Security notice: this rolling GitHub release is mutable and is not independently verified. Review the workflow run before installing.',
            'セキュリティ上の注意: この GitHub のローリングリリースは変更可能で、独立した検証は行われていません。インストール前にワークフロー実行を確認してください。'))
    }
    const stable = text('Open stable Marketplace listing', 'Marketplace の安定版を開く')
    const preview = text('Open workflow run', 'ワークフロー実行を開く')
    const download = text('Download unverified VSIX', '未検証の VSIX をダウンロード')
    const url = previewRunUrl(result)
    const downloadUrl = previewDownloadUrl(result)
    const choice = await vscode.window.showInformationMessage(descriptions[result.status],
        { modal: true, detail: lines.join('\n') }, ...(url && downloadUrl ? [download, preview, stable] : [stable]))
    const target = choice === stable ? marketplaceUrl : choice === preview ? url : choice === download ? downloadUrl : undefined
    if (target) {
        await vscode.env.openExternal(vscode.Uri.parse(target))
    }
}

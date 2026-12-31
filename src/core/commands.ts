import * as path from 'path'
import * as vscode from 'vscode'
import { getAvailableRecipes } from '../compile/recipe'
import {
    getBuildRootCandidates,
    getEngineRecommendation,
    recordBuildProvenance,
    showBuildProvenance,
    showBuildRootInspector,
    showProjectHealth
} from './project-insight'
import { showSecureBuildStatus, showSecureModeReport } from './secure-status'
import { lw } from '../lw'
import { requireTrustedWorkspace } from '../utils/security'
import { getSurroundingMacroRange, stripText } from '../utils/utils'

const logger = lw.log('Commander')

function showDisabledFeature(feature: string) {
    logger.log(`${feature} is disabled in this secure build.`)
    void vscode.window.showWarningMessage(`${feature} is disabled in this secure build.`)
}

export function hostPort() {
    showDisabledFeature('Live Share integration')
}

export async function build(skipSelection: boolean = false, rootFile: string | undefined = undefined, languageId: string | undefined = undefined, recipe: string | undefined = undefined) {
    logger.log('BUILD command invoked.')
    if (!requireTrustedWorkspace('Build')) {
        return
    }
    const startedAt = Date.now()
    const source = getBuildSource()
    const result = await lw.compile.buildWithResult(skipSelection, rootFile, languageId, recipe)
    const builtRoot = rootFile ?? lw.root.file.path
    const builtLanguageId = languageId ?? lw.root.file.langId
    if (result !== 'succeeded' || !builtRoot) {
        if (result === 'failed' && builtRoot && recipe !== 'secure-lualatexmk') {
            const recommendation = await getEngineRecommendation(builtRoot)
            if (recommendation?.engine === 'lualatex') {
                const action = await vscode.window.showWarningMessage(
                    `This project uses ${recommendation.signals.join(', ')}, which may require LuaLaTeX.`,
                    'Build with LuaLaTeX'
                )
                if (action === 'Build with LuaLaTeX') {
                    await build(skipSelection, builtRoot, builtLanguageId, 'secure-lualatexmk')
                }
            }
        }
        return
    }
    const pdfUri = vscode.Uri.file(lw.file.getSecurityPdfPath(builtRoot))
    if (await lw.file.exists(pdfUri.fsPath)) {
        await recordBuildProvenance({
            activeSource: source?.filePath,
            pdfPath: pdfUri.fsPath,
            recipeName: recipe,
            rootFile: builtRoot,
            startedAt
        })
        if (source) {
            await lw.locate.synctex.toPDF(pdfUri, source)
        }
    }
}

function getBuildSource(): {line: number, filePath: string} | undefined {
    const editor = vscode.window.activeTextEditor ?? lw.previousActive
    if (!editor || !lw.file.hasLaTeXLangId(editor.document.languageId)) {
        return
    }
    let line = editor.selection.active.line + 1
    if (line > 1 && editor.document.lineCount === line && editor.document.lineAt(line - 1).text === '') {
        line -= 1
    }
    return {
        line,
        filePath: editor.document.fileName
    }
}

export async function buildRecipe() {
    logger.log('BUILD RECIPE command invoked.')
    if (!requireTrustedWorkspace('Build')) {
        return
    }
    const configuredRecipes = await getAvailableRecipes(lw.root.getWorkspace())
    if (configuredRecipes.length === 0) {
        void vscode.window.showWarningMessage('No LaTeX recipes are configured.')
        return
    }
    const picked = await vscode.window.showQuickPick(configuredRecipes.map(recipe => recipe.name), {
        placeHolder: 'Select a recipe to build the current LaTeX project'
    })
    if (!picked) {
        return
    }
    await build(false, undefined, undefined, picked)
}

export async function revealOutputDir() {
    if (!requireTrustedWorkspace('Reveal output directory')) {
        return
    }
    const rootFile = await lw.root.resolveSecurityRoot()
    let outDir = rootFile ? lw.file.getSecurityOutDir(rootFile) : lw.file.getSecurityOutDir()
    if (!path.isAbsolute(outDir)) {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0]
        const rootDir = (rootFile ? path.dirname(rootFile) : undefined) || workspaceFolder?.uri.fsPath
        if (rootDir === undefined) {
            logger.log(`Cannot reveal ${lw.file.toUri(outDir)}: no root dir can be identified.`)
            return
        }
        outDir = path.resolve(rootDir, outDir)
    }
    logger.log(`Reveal ${lw.file.toUri(outDir)}`)
    await vscode.commands.executeCommand('revealFileInOS', lw.file.toUri(outDir))
}

export async function recipes(recipe?: string) {
    logger.log('RECIPES command invoked.')
    if (!requireTrustedWorkspace('Build')) {
        return
    }
    const configuredRecipes = await getAvailableRecipes(lw.root.getWorkspace())
    if (configuredRecipes.length === 0) {
        void vscode.window.showWarningMessage('No LaTeX recipes are configured.')
        return
    }
    if (recipe) {
        await build(false, undefined, undefined, recipe)
        return
    }
    const picked = await vscode.window.showQuickPick(configuredRecipes.map(candidate => candidate.name), {
        placeHolder: 'Please Select a LaTeX Recipe'
    })
    if (!picked) {
        return
    }
    await build(false, undefined, undefined, picked)
}

export async function view(mode?: 'tab' | 'browser' | 'external' | vscode.Uri) {
    logger.log('VIEW command invoked.')
    if (mode instanceof vscode.Uri) {
        await lw.viewer.view(mode, 'tab')
        return
    }
    const resolvedRoot = await lw.root.resolveSecurityRoot()
    const currentRoot = lw.root.file.path
    if (!resolvedRoot && !currentRoot && !lw.compile.compiledPDFPath) {
        logger.log('Cannot view PDF because no root file or compiled PDF is available.')
        return
    }

    const candidates = [
        resolvedRoot ? lw.file.getSecurityPdfPath(resolvedRoot) : undefined,
        currentRoot ? lw.file.getSecurityPdfPath(currentRoot) : undefined,
        lw.compile.compiledPDFPath
    ].filter((p): p is string => !!p)

    const visited = new Set<string>()
    for (const candidate of candidates) {
        const normalized = path.normalize(candidate)
        if (visited.has(normalized)) {
            continue
        }
        visited.add(normalized)
        if (await lw.file.exists(candidate)) {
            await lw.viewer.view(vscode.Uri.file(candidate), mode === 'browser' || mode === 'external' ? mode : 'tab')
            return
        }
    }

    const notFound = resolvedRoot ? lw.file.getSecurityPdfPath(resolvedRoot) : (candidates[0] ?? '')
    void vscode.window.showWarningMessage(`PDF file not found: ${notFound}`)
}

export function refresh() {
    logger.log('REFRESH command invoked.')
    lw.viewer.refresh()
}

export async function secureBuildStatus() {
    logger.log('SECURE BUILD STATUS command invoked.')
    await showSecureBuildStatus()
}

export async function secureModeReport() {
    logger.log('SECURE MODE REPORT command invoked.')
    await showSecureModeReport()
}

export async function buildRootInspector() {
    logger.log('BUILD ROOT INSPECTOR command invoked.')
    await showBuildRootInspector()
}

export async function projectHealth() {
    logger.log('PROJECT HEALTH command invoked.')
    await showProjectHealth()
}

export async function buildProvenance() {
    logger.log('BUILD PROVENANCE command invoked.')
    await showBuildProvenance()
}

export async function buildWithRootCandidate() {
    logger.log('BUILD WITH ROOT CANDIDATE command invoked.')
    if (!requireTrustedWorkspace('Build')) {
        return
    }
    const candidates = await getBuildRootCandidates()
    if (candidates.length === 0) {
        void vscode.window.showWarningMessage('No project-local LaTeX root candidates were found.')
        return
    }
    const items = candidates.map(filePath => {
        const workspace = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(filePath))
        return {
            description: workspace ? path.relative(workspace.uri.fsPath, filePath) : filePath,
            filePath,
            label: path.basename(filePath)
        }
    })
    const selected = items.length === 1 ? items[0] : await vscode.window.showQuickPick(items, {
        placeHolder: 'Select a project-local root for this build'
    })
    if (!selected) {
        return
    }
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(selected.filePath))
    await build(false, selected.filePath, document.languageId)
}

export function kill() {
    logger.log('KILL command invoked.')
    if (!requireTrustedWorkspace('Build termination')) {
        return
    }
    lw.compile.terminate()
}

export function synctex() {
    logger.log('SYNCTEX command invoked.')
    const editor = vscode.window.activeTextEditor ?? lw.previousActive
    if (!editor || !lw.file.hasLaTeXLangId(editor.document.languageId)) {
        logger.log('Cannot start SyncTeX. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.synctex.toPDF()
}

export function synctexonref(line: number, filePath: string) {
    logger.log('SYNCTEX command invoked on a reference.')
    const editor = vscode.window.activeTextEditor ?? lw.previousActive
    if (!editor || !lw.file.hasLaTeXLangId(editor.document.languageId)) {
        logger.log('Cannot start SyncTeX. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.synctex.toPDFFromRef({line, filePath})
}

export async function clean(): Promise<void> {
    logger.log('CLEAN command invoked.')
    if (!requireTrustedWorkspace('Clean')) {
        return
    }
    const rootFile = await lw.root.resolveSecurityRoot()
    if (rootFile === undefined) {
        logger.log('Cannot find LaTeX root file to clean.')
        return
    }
    return lw.extra.clean(rootFile)
}

export function addTexRoot() {
    logger.log('ADDTEXROOT command invoked.')
    if (!vscode.window.activeTextEditor || (
        !lw.file.hasLaTeXLangId(vscode.window.activeTextEditor.document.languageId)
        && !lw.file.hasLaTeXClassPackageLangId(vscode.window.activeTextEditor.document.languageId)
    )) {
        logger.log('Cannot add tex root. The active editor is undefined, or the document is not related to a LaTeX document.')
        return
    }
    lw.extra.texroot()
}

export function citation() {
    logger.log('CITATION command invoked.')
    lw.completion.citation.browser()
}

export function wordcount() {
    showDisabledFeature('TeX word count')
}

export function showLog(compiler?: string) {
    logger.log(`SHOWLOG command invoked: ${compiler || 'default'}`)
    if (compiler) {
        logger.showCompilerLog()
    } else {
        logger.showLog()
    }
}

export async function gotoSection(filePath: string, lineNumber: number) {
    logger.log(`GOTOSECTION command invoked. Target ${filePath}, line ${lineNumber}`)

    const doc = await vscode.workspace.openTextDocument(filePath)
    await vscode.window.showTextDocument(doc)
    await vscode.commands.executeCommand('revealLine', { lineNumber, at: 'center' })
    if (vscode.window.activeTextEditor) {
        vscode.window.activeTextEditor.selection = new vscode.Selection(new vscode.Position(lineNumber, 0), new vscode.Position(lineNumber, 0))
        if (vscode.workspace.getConfiguration('latex-workshop').get('view.outline.sync.viewer') as boolean) {
            await lw.locate.synctex.toPDF(undefined, { line: lineNumber + 1, filePath: doc.fileName })
        }
    }
}

export function navigateToEnvPair() {
    logger.log('JumpToEnvPair command invoked.')
    if (!vscode.window.activeTextEditor || !lw.file.hasLaTeXLangId(vscode.window.activeTextEditor.document.languageId)) {
        logger.log('Cannot run navigateToEnvPair. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.pair.goto()
}

export function selectEnvContent(mode: 'content' | 'whole') {
    logger.log('SelectEnv command invoked.')
    if (!vscode.window.activeTextEditor || !lw.file.hasLaTeXLangId(vscode.window.activeTextEditor.document.languageId)) {
        logger.log('Cannot run selectEnvContent. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.pair.select(mode)
}

export function selectEnvName() {
    logger.log('SelectEnvName command invoked.')
    if (!vscode.window.activeTextEditor || !lw.file.hasLaTeXLangId(vscode.window.activeTextEditor.document.languageId)) {
        logger.log('Cannot run selectEnvName. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.pair.name('selection')
}

export function multiCursorEnvName() {
    logger.log('MutliCursorEnvName command invoked.')
    if (!vscode.window.activeTextEditor || !lw.file.hasLaTeXLangId(vscode.window.activeTextEditor.document.languageId)) {
        logger.log('Cannot run multiCursorEnvName. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.pair.name('cursor')
}

export function toggleEquationEnv() {
    logger.log('toggleEquationEnv command invoked.')
    if (!vscode.window.activeTextEditor || !lw.file.hasLaTeXLangId(vscode.window.activeTextEditor.document.languageId)) {
        logger.log('Cannot run toggleEquationEnv. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.pair.name('equationToggle')
}

export function closeEnv() {
    logger.log('CloseEnv command invoked.')
    if (!vscode.window.activeTextEditor || !lw.file.hasLaTeXLangId(vscode.window.activeTextEditor.document.languageId)) {
        logger.log('Cannot run closeEnv. The active editor is undefined, or the document is not a LaTeX document.')
        return
    }
    void lw.locate.pair.close()
}

export async function actions() {
    logger.log('ACTIONS command invoked.')
    return vscode.commands.executeCommand('workbench.view.extension.latex-workshop-activitybar').then(() => vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup'))
}

/**
 * Insert the snippet with name name.
 * @param name  the name of a snippet contained in latex.json
 */
export async function insertSnippet(name: 'wrapEnv' | 'item') {
    const editor = vscode.window.activeTextEditor
    if (!editor) {
        return
    }
    switch (name) {
        case 'wrapEnv':
            await editor.insertSnippet(new vscode.SnippetString('\n\\begin{$1}\n\t${0:${TM_SELECTED_TEXT}}\n\\end{$1}'))
            return
        case 'item':
            await editor.insertSnippet(new vscode.SnippetString('\n\\item '))
            return
        default:
            return
    }
}

/**
 * If the current line starts with \item or \item[], do the same for
 * the new line when hitting enter.
 * Note that hitting enter on a line containing only \item or \item[]
 * actually deletes the content of the line.
 */
export function onEnterKey(modifiers?: string) {
    const editor = vscode.window.activeTextEditor
    if (!editor) {
        return
    }
    const configuration = vscode.workspace.getConfiguration('latex-workshop')
    if (!configuration.get('bind.enter.key')) {
        return vscode.commands.executeCommand('type', { source: 'keyboard', text: '\n' })
    }
    if (modifiers === 'alt') {
        return vscode.commands.executeCommand('editor.action.insertLineAfter')
    }

    // Test if every cursor is at the end of a line starting with \item
    const allCursorsOnItem = editor.selections.every((selection: vscode.Selection) => {
            const cursorPos = selection.active
            const line = editor.document.lineAt(cursorPos.line)
            return /^\s*\\item/.test(line.text) && (line.text.substring(cursorPos.character).trim().length === 0)
    })
    if (!allCursorsOnItem) {
        return vscode.commands.executeCommand('type', { source: 'keyboard', text: '\n' })
    }

    return editor.edit(editBuilder => {
        // If we arrive here, all the cursors are at the end of a line starting with `\s*\\item`.
        // Yet, we keep the conditions for the sake of maintenance.
        for (const selection of editor.selections) {
            const cursorPos = selection.active
            const line = editor.document.lineAt(cursorPos.line)
            const indentation = line.text.substring(0, line.firstNonWhitespaceCharacterIndex)

            if (/^\s*\\item(\[\s*\])?\s*$/.test(line.text)) {
                // The line is an empty \item or \item[]
                const rangeToDelete = line.range.with(cursorPos.with(line.lineNumber, line.firstNonWhitespaceCharacterIndex), line.range.end)
                editBuilder.delete(rangeToDelete)
            } else if(/^\s*\\item\[[^[\]]*\]/.test(line.text)) {
                // The line starts with \item[blabla] or \item[] blabla
                const itemString = `\n${indentation}\\item[] `
                editBuilder.insert(cursorPos, itemString)
            } else if(/^\s*\\item\s*[^\s]+.*$/.test(line.text)) {
                // The line starts with \item blabla
                const itemString = `\n${indentation}\\item `
                editBuilder.insert(cursorPos, itemString)
            } else {
                // If we do not know what to do, insert a newline and indent using the current indentation
                editBuilder.insert(cursorPos, `\n${indentation}`)
            }
        }
    })
}

/**
* Toggle a keyword. This function works with multi-cursors or multi-selections
*
* If the selection is empty, a snippet is added.
*
* If the selection is not empty and matches `\keyword{...}`, it is replaced by
* the argument of `keyword`. If the selection does not start with `\keyword`, it is surrounded by `\keyword{...}`.
*
*  @param keyword the keyword to toggle without backslash eg. textbf or underline
*/
export async function toggleSelectedKeyword(keyword: string) {
    const editor = vscode.window.activeTextEditor
    if (editor === undefined) {
        return
    }

    const editActions: {range: vscode.Range, text: string}[] = []
    const snippetActions: vscode.Position[] = []

    for (const selection of editor.selections) {
        // If the selection is empty, determine if a snippet should be inserted or the cursor is inside \keyword{...}
        if (selection.isEmpty) {
            const surroundingCommandRange = getSurroundingMacroRange(keyword, selection.anchor, editor.document)
            if (surroundingCommandRange) {
                editActions.push({range: surroundingCommandRange.range, text: surroundingCommandRange.arg})
            } else {
                snippetActions.push(selection.anchor)
            }
            continue
        }

        // When the selection is not empty, decide if \keyword must be inserted or removed
        const text = editor.document.getText(selection)
        if (text.startsWith(`\\${keyword}{`) || text.startsWith(`${keyword}{`)) {
            const start = text.indexOf('{') + 1
            const insideText = text.slice(start).slice(0, -1)
            editActions.push({range: selection, text: insideText})
        } else {
            editActions.push({range: selection, text: `\\${keyword}{${text}}`})
        }
    }

    if (editActions.length === 0 && snippetActions.length > 0) {
        const snippet = new vscode.SnippetString(`\\\\${keyword}{$1}`)
        await editor.insertSnippet(snippet, snippetActions)
    } else if (editActions.length > 0 && snippetActions.length === 0) {
        await editor.edit((editBuilder) => {
            editActions.forEach(action => {
                editBuilder.replace(action.range, action.text)
            })
        })
    } else {
        logger.log('toggleSelectedKeyword: cannot handle mixed edit and snippet actions')
    }
}

/**
 * Shift the level sectioning in the selection by one (up or down)
 * @param change
 */
export function shiftSectioningLevel(change: 'promote' | 'demote') {
    lw.extra.section(change)
}

export function selectSection() {
    lw.extra.section('select')
}

export function devParseLog() {
    if (vscode.window.activeTextEditor === undefined) {
        return
    }
    lw.parser.parse.log(vscode.window.activeTextEditor.document.getText())
}

export async function devParseTeX() {
    if (vscode.window.activeTextEditor === undefined) {
        return
    }
    const ast = await lw.parser.parse.tex(vscode.window.activeTextEditor.document.getText())
    return vscode.workspace.openTextDocument({content: JSON.stringify(ast, null, 2), language: 'json'}).then(doc => vscode.window.showTextDocument(doc))
}

export async function devParseBib() {
    if (vscode.window.activeTextEditor === undefined) {
        return
    }
    const ast = await lw.parser.parse.bib(
        vscode.window.activeTextEditor.document.uri,
        vscode.window.activeTextEditor.document.getText()
    )
    return vscode.workspace.openTextDocument({content: JSON.stringify(ast, null, 2), language: 'json'}).then(doc => vscode.window.showTextDocument(doc))
}

export async function checkCitations() {
    if (!requireTrustedWorkspace('Check citations')) {
        return
    }
    const unused = lw.extra.checkCitations()
    if (unused.length === 0){
        return
    }
    const selected = await vscode.window.showQuickPick(unused, {title: 'Unused citations'})
    if (!selected){
        return
    }

    const bibFiles = lw.cache.getIncludedBib(lw.root.file.path)
    for(const bibFile of bibFiles){
        const content = await lw.file.read(bibFile)
        if (content && content.includes(selected)){
            const doc = await vscode.workspace.openTextDocument(bibFile)

            const {line, index} = content
                .split(doc.eol === vscode.EndOfLine.LF ? '\n' : '\r\n')
                .map((l, i) => ({line: l, index: i}))
                .find(({line: l}) => l.includes(selected))!

            const start = new vscode.Position(index, line.indexOf(selected))
            const end = new vscode.Position(index, line.indexOf(selected) + selected.length)

            await vscode.window.showTextDocument(doc, {
                selection: new vscode.Range(start, end),
            })
            return
        }
    }
}

export async function devStripText() {
    if (vscode.window.activeTextEditor === undefined) {
        return
    }
    const content = stripText(vscode.window.activeTextEditor.document.getText())
    return vscode.workspace.openTextDocument({content}).then(doc => vscode.window.showTextDocument(doc))
}

export function texdoc(packageName?: string) {
    logger.log('TEXDOC command invoked.')
    if (!requireTrustedWorkspace('Texdoc')) {
        return
    }
    void lw.extra.texdoc(packageName)
}

export function texdocUsepackages() {
    logger.log('TEXDOC USEPACKAGES command invoked.')
    if (!requireTrustedWorkspace('Texdoc')) {
        return
    }
    void lw.extra.texdoc(undefined, true)
}

export async function saveActive() {
    lw.compile.lastAutoBuildTime = Date.now()
    await vscode.window.activeTextEditor?.document.save()
}

export function openMathPreviewPanel() {
    showDisabledFeature('Math preview panel')
}

export function closeMathPreviewPanel() {
    showDisabledFeature('Math preview panel')
}

export function toggleMathPreviewPanel() {
    showDisabledFeature('Math preview panel')
}

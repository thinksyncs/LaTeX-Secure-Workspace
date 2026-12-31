import * as vscode from 'vscode'
import { lw } from '../lw'

lw.onConfigChange('latex.recipes', update)
lw.onDispose(vscode.workspace.onDidGrantWorkspaceTrust(update))

function buildNode(parent: LaTeXCommand, children: LaTeXCommand[]) {
    if (children.length > 0) {
        parent.collapsibleState = vscode.TreeItemCollapsibleState.Collapsed
        parent.children = children
        children.forEach((c) => c.parent = parent)
    }
    return parent
}

async function buildCommandTree(): Promise<LaTeXCommand[]> {
    const commands: LaTeXCommand[] = []

    const buildCommand = new LaTeXCommand(await lw.language.getLocaleString('command.build'), {command: 'latex-workshop.build'}, 'debug-start')
    const buildRecipeCommand = new LaTeXCommand(await lw.language.getLocaleString('command.buildRecipe'), {command: 'latex-workshop.build-recipe'}, 'tools')
    const viewCommand = new LaTeXCommand(await lw.language.getLocaleString('activity.view'), {command: 'latex-workshop.view'}, 'file-media')
    let node: LaTeXCommand
    commands.push(viewCommand)
    commands.push(buildRecipeCommand)

    node = buildNode(buildCommand, [
        new LaTeXCommand(await lw.language.getLocaleString('command.secure-build-status'), {command: 'latex-workshop.secure-build-status'}, 'shield'),
        new LaTeXCommand(await lw.language.getLocaleString('command.clean'), {command: 'latex-workshop.clean'}, 'clear-all'),
        new LaTeXCommand(await lw.language.getLocaleString('command.kill'), {command: 'latex-workshop.kill'}, 'debug-stop')
    ])
    commands.push(node)

    const logCommand = new LaTeXCommand(await lw.language.getLocaleString('activity.log'), {command: 'latex-workshop.log'}, 'output')
    const compilerLog = new LaTeXCommand(await lw.language.getLocaleString('command.compilerlog'), {command: 'latex-workshop.compilerlog'}, 'output')
    const latexWorkshopLog = new LaTeXCommand(await lw.language.getLocaleString('command.log'), {command: 'latex-workshop.log'}, 'output')
    const problems = new LaTeXCommand(await lw.language.getLocaleString('command.problems'), {command: 'workbench.actions.view.problems'}, 'warning')
    node = buildNode(logCommand, [
        latexWorkshopLog,
        compilerLog,
        problems
    ])
    commands.push(node)

    const navCommand = new LaTeXCommand(await lw.language.getLocaleString('activity.navigate'), undefined, 'edit')
    node= buildNode(navCommand, [
        new LaTeXCommand(await lw.language.getLocaleString('command.navigate-envpair'), {command: 'latex-workshop.navigate-envpair'}),
        new LaTeXCommand(await lw.language.getLocaleString('command.select-envcontent'), {command: 'latex-workshop.select-envcontent'}),
        new LaTeXCommand(await lw.language.getLocaleString('command.select-envname'), {command: 'latex-workshop.select-envname'}),
        new LaTeXCommand(await lw.language.getLocaleString('command.close-env'), {command: 'latex-workshop.close-env'}),
        new LaTeXCommand(await lw.language.getLocaleString('command.wrap-env'), {command: 'latex-workshop.wrap-env'}),
        new LaTeXCommand(await lw.language.getLocaleString('command.addtexroot'), {command: 'latex-workshop.addtexroot'})
    ])
    commands.push(node)

    const miscCommand = new LaTeXCommand(await lw.language.getLocaleString('activity.misc'), undefined, 'menu')
    node = buildNode(miscCommand, [
        new LaTeXCommand(await lw.language.getLocaleString('command.citation'), {command: 'latex-workshop.citation'}),
        new LaTeXCommand(await lw.language.getLocaleString('command.saveWithoutBuilding'), {command: 'latex-workshop.saveWithoutBuilding'}, 'save'),
        new LaTeXCommand(await lw.language.getLocaleString('command.revealoutput'), {command: 'latex-workshop.revealOutputDir'}, 'folder-opened'),
        new LaTeXCommand(await lw.language.getLocaleString('command.secure-mode-report'), {command: 'latex-workshop.secure-mode-report'}, 'checklist')
    ])
    commands.push(node)

    const bibtexCommand = new LaTeXCommand(await lw.language.getLocaleString('activity.bibtex'), undefined, 'references')
    node = buildNode(bibtexCommand, [
        new LaTeXCommand(await lw.language.getLocaleString('command.bibalign'), {command: 'latex-workshop.bibalign'}),
        new LaTeXCommand(await lw.language.getLocaleString('command.bibsort'), {command: 'latex-workshop.bibsort'}, 'sort-precedence'),
        new LaTeXCommand(await lw.language.getLocaleString('command.bibalignsort'), {command: 'latex-workshop.bibalignsort'}),
        ...(vscode.workspace.isTrusted ? [
            new LaTeXCommand(await lw.language.getLocaleString('command.checkcitations'), {command: 'latex-workshop.checkcitations'})
        ] : [])
    ])
    commands.push(node)
    return commands
}


async function update() {
    state.commands = await buildCommandTree()
    state.treeDataProvider._onDidChangeTreeData.fire(undefined)
}

class CommandProvider implements vscode.TreeDataProvider<LaTeXCommand> {
    readonly _onDidChangeTreeData: vscode.EventEmitter<LaTeXCommand | undefined> = new vscode.EventEmitter<LaTeXCommand | undefined>()
    readonly onDidChangeTreeData: vscode.Event<LaTeXCommand | undefined> = this._onDidChangeTreeData.event

    getTreeItem(element: LaTeXCommand): vscode.TreeItem {
        const treeItem: vscode.TreeItem = new vscode.TreeItem(element.label, element.collapsibleState)
        treeItem.command = element.command
        treeItem.iconPath = element.codicon && new vscode.ThemeIcon(element.codicon)
        return treeItem
    }

    async getChildren(element?: LaTeXCommand): Promise<LaTeXCommand[]> {
        if (element) {
            return element.children
        }
        if (state.commands.length > 0) {
            return state.commands
        }
        state.commands = await buildCommandTree()
        return state.commands
    }

    getParent(element: LaTeXCommand) {
        return element.parent
    }
}

class LaTeXCommand {
    public children: LaTeXCommand[] = []
    public readonly command: vscode.Command | undefined
    public collapsibleState = vscode.TreeItemCollapsibleState.None
    public parent: LaTeXCommand | undefined

    constructor(
        public readonly label: string,
        command?: {command: string, arguments?: string[]},
        public readonly codicon?: string
    ) {
        if (command) {
            this.command = {...command, title: ''}
        }
    }
}

const treeDataProvider = new CommandProvider()
const state = {
    commands: [] as LaTeXCommand[],
    view: vscode.window.createTreeView('latex-workshop-commands', { treeDataProvider, showCollapseAll: true }),
    treeDataProvider
}

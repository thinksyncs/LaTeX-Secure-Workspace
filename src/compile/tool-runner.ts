import vscode from 'vscode'
import type { SpawnOptions, SpawnSyncOptions } from 'child_process'
import { fileURLToPath } from 'url'
import { lw } from '../lw'
import { resolveWindowsBuildTool, windowsBuildEnvironment, windowsToolInvocation } from '../utils/windows-build'

function windowsToolRoots(cwd: SpawnOptions['cwd']): string[] {
    const roots = vscode.workspace.workspaceFolders?.filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath) ?? []
    if (typeof cwd === 'string') {
        roots.push(cwd)
    } else if (cwd?.protocol === 'file:') {
        roots.push(fileURLToPath(cwd))
    }
    return roots
}

export function runBuildTool(command: string, args: readonly string[], options: SpawnSyncOptions = {}) {
    if (process.platform !== 'win32') {
        return lw.external.sync(command, args, options)
    }
    const roots = windowsToolRoots(options.cwd)
    const env = windowsBuildEnvironment(options.env ?? process.env, roots)
    const resolved = resolveWindowsBuildTool(command, env, roots)
    const invocation = windowsToolInvocation(resolved, args, env, roots)
    return lw.external.sync(invocation.command, invocation.args, {
        ...options, env: invocation.env, windowsVerbatimArguments: invocation.windowsVerbatimArguments
    })
}

export function spawnBuildTool(command: string, args: readonly string[], options: SpawnOptions = {}) {
    if (process.platform !== 'win32') {
        return lw.external.spawn(command, args, options)
    }
    const roots = vscode.workspace.workspaceFolders?.filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath) ?? []
    const env = windowsBuildEnvironment(options.env ?? process.env, roots)
    const resolved = resolveWindowsBuildTool(command, env, roots)
    const invocation = windowsToolInvocation(resolved, args, env, roots)
    return lw.external.spawn(invocation.command, invocation.args, {
        ...options, env: invocation.env, windowsVerbatimArguments: invocation.windowsVerbatimArguments
    })
}

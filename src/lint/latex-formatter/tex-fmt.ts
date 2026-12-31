import * as vscode from 'vscode'
import * as path from 'path'
import { lw } from '../../lw'
import { LaTeXFormatter } from '../../types'
import { confirmWorkspaceCommandExecution, getSecureConfigurationValue, requireTrustedWorkspace } from '../../utils/security'
import { replaceArgumentPlaceholders } from '../../utils/utils'
import { prepareWindowsTool } from '../../utils/windows-build'


const logger = lw.log('Format', 'tex-fmt')

export const texfmt: LaTeXFormatter = {
    formatDocument
}

async function formatDocument(document: vscode.TextDocument, range?: vscode.Range): Promise<vscode.TextEdit | undefined> {
    if (!requireTrustedWorkspace('LaTeX formatting')) {
        return
    }
    const program = await getSecureConfigurationValue(document.uri, 'formatting.tex-fmt.path', 'tex-fmt')
    if (!await confirmWorkspaceCommandExecution(document.uri, 'formatting.tex-fmt.path', program)) {
        return
    }
    const rootFile = lw.root.file.path || document.fileName
    const args = (await getSecureConfigurationValue(document.uri, 'formatting.tex-fmt.args', [] as string[]))
        .map(arg => replaceArgumentPlaceholders(rootFile, lw.file.tmpDirPath)(arg))
    args.push('--stdin')
    logger.logCommand('Formatting LaTeX.', program, args)
    const documentDirectory = path.dirname(document.uri.fsPath)
    let formatterProcess: ReturnType<typeof lw.external.spawn>
    try {
        if (process.platform === 'win32') {
            const roots = [
                ...(vscode.workspace.workspaceFolders?.filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath) ?? []),
                documentDirectory
            ]
            const invocation = prepareWindowsTool(program, args, process.env, roots)
            formatterProcess = lw.external.spawn(invocation.command, invocation.args, {
                cwd: documentDirectory, env: invocation.env,
                windowsVerbatimArguments: invocation.windowsVerbatimArguments
            })
        } else {
            formatterProcess = lw.external.spawn(program, args, { cwd: documentDirectory })
        }
    } catch (err) {
        logger.logError(`Failed to run ${program}`, err)
        logger.showErrorMessage(`Failed to run ${program}. See extension log for more information.`)
        return
    }

    let stdout: Buffer = Buffer.alloc(0)
    formatterProcess.stdout?.on('data', (msg: Buffer | string) => {
        stdout = Buffer.concat([stdout, Buffer.isBuffer(msg) ? msg : Buffer.from(msg)])
    })

    let stderr: Buffer = Buffer.alloc(0)
    formatterProcess.stderr?.on('data', (msg: Buffer | string) => {
        stderr = Buffer.concat([stderr, Buffer.isBuffer(msg) ? msg : Buffer.from(msg)])
    })

    const promise = new Promise<vscode.TextEdit | undefined>(resolve => {
        formatterProcess.on('error', err => {
            logger.logError(`Failed to run ${program}`, err)
            logger.showErrorMessage(`Failed to run ${program}. See extension log for more information.`)
            resolve(undefined)
        })

        formatterProcess.on('exit', code => {
            if (code !== 0) {
                logger.log(`${program} returned ${code} .`)
                if (stderr.length > 0) {
                    logger.log(stderr.toString())
                }
                if (stdout.length > 0) {
                    logger.log(stdout.toString())
                }
                logger.showErrorMessage(`${program} returned ${code} . Be cautious on the edits.`)
                resolve(undefined)
                return
            }
            let stdoutStr = stdout.toString()
            // tex-fmt adds an extra newline at the end
            if (stdoutStr.endsWith('\n\n')) {
                stdoutStr = stdoutStr.slice(0, -1)
            }
            logger.log(`Formatted using ${program} ${document.fileName}.`)
            resolve(vscode.TextEdit.replace(range ?? document.validateRange(new vscode.Range(0, 0, Number.MAX_VALUE, Number.MAX_VALUE)), stdoutStr))
        })
    })

    // 2024-12-4, for tex-fmt 0.4.7, when using `--stdin`, it requires a newline at the end of the input; Therefore, we need to add a newline at the end of the input if it doesn't exist, and remove it from the output if it exists.
    const text = document.getText(range)
    const endsWithNewline = text.endsWith('\n')
    formatterProcess.stdin?.write(endsWithNewline ? text : text + '\n')
    formatterProcess.stdin?.end()
    const edits = await promise
    if (edits) {
        edits.newText = endsWithNewline ? edits.newText : edits.newText.replace(/\n$/, '')
    }
    return edits
}

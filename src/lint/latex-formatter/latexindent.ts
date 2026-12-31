import * as vscode from 'vscode'
import * as os from 'os'
import * as cs from 'cross-spawn'
import type { ChildProcessByStdio } from 'child_process'
import type { Readable } from 'stream'
import * as path from 'path'
import * as fs from 'fs'
import { lw } from '../../lw'
import { confirmWorkspaceCommandExecution, getSecureConfigurationValue, getSecureConfigurationValueSync, requireTrustedWorkspace } from '../../utils/security'
import { replaceArgumentPlaceholders } from '../../utils/utils'
import type { LaTeXFormatter } from '../../types'
import { prepareWindowsDockerWrapper, prepareWindowsTool, resolveWindowsBuildTool, windowsBuildEnvironment } from '../../utils/windows-build'

const logger = lw.log('Format', 'latexindent')

export const latexindent: LaTeXFormatter = {
    formatDocument
}

const currentOs = [
    { name: 'win32', fileExt: '.exe', checker: 'where' },
    { name: 'linux', fileExt: '.pl', checker: 'which' },
    { name: 'darwin', fileExt: '.pl', checker: 'which' }
].find(system => system.name === os.platform())

let formatter: string = ''
let formatterUsesDocker: boolean | undefined
let formatterArgs: string[] = []
let formatting: boolean = false

function resetFormatter() {
    formatter = ''
    formatterUsesDocker = undefined
}

lw.onConfigChange('formatting.latexindent.path', resetFormatter)
lw.onConfigChange('docker.enabled', resetFormatter)

async function formatDocument(document: vscode.TextDocument, range?: vscode.Range): Promise<vscode.TextEdit | undefined> {
    if (formatting) {
        logger.log('Formatting in progress. Aborted.')
        return
    }
    if (!requireTrustedWorkspace('LaTeX formatting')) {
        return
    }
    formatting = true
    try {
        const useDocker = getSecureConfigurationValueSync(document.uri, 'docker.enabled', false)
        const pathMeta = await getSecureConfigurationValue(document.uri, 'formatting.latexindent.path', 'latexindent')
        if (!useDocker && !await confirmWorkspaceCommandExecution(document.uri, 'formatting.latexindent.path', pathMeta)) {
            return
        }
        formatterArgs = await getSecureConfigurationValue(document.uri, 'formatting.latexindent.args', [] as string[])
        logger.log('Start formatting with latexindent.')
        if (formatter === '' || formatterUsesDocker !== useDocker) {
            formatter = pathMeta
            const latexindentPresent = await checkPath(useDocker, path.dirname(document.fileName))
            if (!latexindentPresent) {
                const unavailableFormatter = formatter
                resetFormatter()
                logger.log(`Can not find ${unavailableFormatter} in PATH: ${process.env.PATH}`)
                void logger.showErrorMessage('Can not find latexindent in PATH.')
                return undefined
            }
            formatterUsesDocker = useDocker
        }
        const edit = await format(document, range)
        return edit
    } finally {
        formatting = false
    }
}


function checkPath(useDocker: boolean, documentDirectory: string): Thenable<boolean> {
    if (useDocker) {
        logger.log('Use Docker to invoke the command.')
        if (process.platform === 'win32') {
            formatter = path.resolve(lw.extensionRoot, './scripts/latexindent.bat')
        } else {
            formatter = path.resolve(lw.extensionRoot, './scripts/latexindent')
            fs.chmodSync(formatter, 0o755)
        }
        return Promise.resolve(true)
    }

    if (process.platform === 'win32') {
        const roots = [
            ...(vscode.workspace.workspaceFolders?.filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath) ?? []),
            documentDirectory
        ]
        const env = windowsBuildEnvironment(process.env, roots)
        try {
            formatter = resolveWindowsBuildTool(formatter, env, roots)
            logger.log(`Checking latexindent is ok: ${formatter}`)
            return Promise.resolve(true)
        } catch (error) {
            logger.logError(`Error when checking latexindent: ${formatter}`, error)
            return Promise.resolve(false)
        }
    }

    if (path.isAbsolute(formatter)) {
        if (fs.existsSync(formatter)) {
            return Promise.resolve(true)
        } else {
            logger.log(`The path of latexindent is absolute and not found: ${formatter}`)
            return Promise.resolve(false)
        }
    }

    if (!currentOs) {
        logger.log('The current platform is undefined.')
        return Promise.resolve(false)
    }
    const checker = currentOs.checker
    const fileExt = currentOs.fileExt

    const checkFormatter = (resolve: (value: boolean) => void, isFirstTry: boolean = true) => {
        const check = cs.spawn(checker, [formatter])
        let stdout: string = ''
        let stderr: string = ''
        check.stdout.setEncoding('utf8')
        check.stderr.setEncoding('utf8')
        check.stdout.on('data', d => { stdout += d})
        check.stderr.on('data', d => { stderr += d})
        check.on('close', code => {
            if (code && isFirstTry) {
                logger.log(`Error when checking latexindent: ${stderr}`)
                formatter += fileExt
                logger.log(`Checking latexindent: ${checker} ${formatter}`)
                checkFormatter(resolve, false)
            } else if (code) {
                logger.log(`Error when checking latexindent: ${stderr}`)
                resolve(false)
            } else {
                logger.log(`Checking latexindent is ok: ${stdout.trim()}`)
                resolve(true)
            }
        })
    }

    return new Promise((resolve, _) => {
        logger.log(`Checking latexindent: ${checker} ${formatter}`)
        checkFormatter(resolve)
    })
}

function format(document: vscode.TextDocument, range?: vscode.Range): Thenable<vscode.TextEdit | undefined> {
    return new Promise((resolve, _reject) => {
        const useDocker = getSecureConfigurationValueSync(document.uri, 'docker.enabled', false)

        if (!vscode.window.activeTextEditor) {
            logger.log('Exit formatting. The active textEditor is undefined.')
            return
        }
        const options = vscode.window.activeTextEditor.options
        const tabSize = options.tabSize ? +options.tabSize : 4
        const useSpaces = options.insertSpaces

        const indent = useSpaces ? ' '.repeat(tabSize): '\\t'

        const documentDirectory = path.dirname(document.fileName)
        const trustedTmpRoot = lw.file.tmpDirPath.split('/').join(path.sep)

        // The version of latexindent shipped with current latex distributions doesn't support piping in the data using stdin, support was
        // only added on 2018-01-13 with version 3.4 so we have to create a temporary file
        const textToFormat = document.getText(range)
        const temporaryDirectory = fs.mkdtempSync(path.join(trustedTmpRoot, 'latexindent-'))
        const temporaryFile = path.join(temporaryDirectory, path.basename(document.fileName))
        const temporaryFileDescriptor = fs.openSync(temporaryFile, 'wx', 0o600)
        fs.writeFileSync(temporaryFileDescriptor, textToFormat, 'utf8')
        fs.closeSync(temporaryFileDescriptor)

        const removeTemporaryFiles = () => {
            try {
                fs.rmSync(temporaryDirectory, { recursive: true, force: true })
                fs.rmSync(documentDirectory + path.sep + 'indent.log', { force: true })
            } catch (err) {
                logger.logError('Error when removing temporary file', err)
            }
        }

        // generate command line arguments
        const rootFile = lw.root.file.path || document.fileName
        const args = formatterArgs.map(arg => { return replaceArgumentPlaceholders(rootFile, lw.file.tmpDirPath)(arg)
            // ts specific tokens
            .replace(/%TMPFILE%/g, useDocker ? `/latexindent-tmp/${path.basename(temporaryFile)}` : temporaryFile.split(path.sep).join('/'))
            .replace(/%INDENT%/g, indent)
        })

        logger.logCommand('Formatting LaTeX.', formatter, args)
        const env = {
            ...process.env,
            LATEXWORKSHOP_TMPDIR_CONTAINER: '/latexindent-tmp',
            LATEXWORKSHOP_TMPDIR_HOST: temporaryDirectory
        }
        let worker: ChildProcessByStdio<null, Readable, Readable>
        try {
            if (process.platform === 'win32') {
                const roots = [
                    ...(vscode.workspace.workspaceFolders?.filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath) ?? []),
                    documentDirectory
                ]
                const invocation = useDocker
                    ? prepareWindowsDockerWrapper(formatter, args, env, roots,
                        getSecureConfigurationValueSync(document.uri, 'docker.path', 'docker').trim() || 'docker')
                    : prepareWindowsTool(formatter, args, env, roots)
                worker = cs.spawn(invocation.command, invocation.args, {
                    stdio: ['ignore', 'pipe', 'pipe'], cwd: documentDirectory, env: invocation.env,
                    windowsVerbatimArguments: invocation.windowsVerbatimArguments
                })
            } else {
                worker = cs.spawn(formatter, args, {
                    stdio: ['ignore', 'pipe', 'pipe'], cwd: documentDirectory, env
                })
            }
        } catch (error) {
            removeTemporaryFiles()
            void logger.showErrorMessage('Formatting failed. Open the "LaTeX Workspace Security" output channel for details.')
            logger.logError('Formatting failed before latexindent started.', error)
            resolve(undefined)
            return
        }
        // handle stdout/stderr
        const stdoutBuffer: Buffer[] = []
        const stderrBuffer: Buffer[] = []
        worker.stdout.on('data', (chunk: Buffer | string) => {
            stdoutBuffer.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        })
        worker.stderr.on('data', (chunk: Buffer | string) => {
            stderrBuffer.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        })
        worker.on('error', err => {
            removeTemporaryFiles()
            void logger.showErrorMessage('Formatting failed. Open the "LaTeX Workspace Security" output channel for details.')
            logger.log(`Formatting failed: ${err.message}`)
            logger.log(`stderr: ${Buffer.concat(stderrBuffer).toString()}`)
            resolve(undefined)
        })
        worker.on('close', code => {
            if (code !== 0) {
                removeTemporaryFiles()
                void logger.showErrorMessage('Formatting failed. Open the "LaTeX Workspace Security" output channel for details.')
                logger.log(`Formatting failed with exit code ${code}`)
                logger.log(`stderr: ${Buffer.concat(stderrBuffer).toString()}`)
                return resolve(undefined)
            }
            const stdout = Buffer.concat(stdoutBuffer).toString()
            let formattedText = stdout
            if (formattedText === '' && fs.existsSync(temporaryFile)) {
                formattedText = fs.readFileSync(temporaryFile, 'utf8')
                logger.log('Formatting produced no stdout, using the temporary file content instead.')
            }
            removeTemporaryFiles()
            if (formattedText !== '' && formattedText !== textToFormat) {
                const edit = vscode.TextEdit.replace(range ?? document.validateRange(new vscode.Range(0, 0, Number.MAX_VALUE, Number.MAX_VALUE)), formattedText)
                logger.log(`Formatted using ${formatter} ${document.fileName}.`)
                return resolve(edit)
            }
            if (Buffer.concat(stderrBuffer).length > 0) {
                logger.log(`stderr: ${Buffer.concat(stderrBuffer).toString()}`)
            }
            logger.log(`Formatting finished without document changes for ${document.fileName}.`)

            return resolve(undefined)
        })
    })
}

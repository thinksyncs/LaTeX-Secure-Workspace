# Workbench acceptance on 18 December 2026

[Desktop run 50294334108](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/50294334108) tested PR head `339d16a` on disposable GitHub-hosted machines. The workbench ran the development extension. Each scenario had its own profile and project. The images cover the controlled workbench only. CI retains them for seven days. Use the Desktop acceptance workflow to repeat the test.

| Scenario | Observation |
| --- | --- |
| Linux x64, VS Code 1.100.3, no TeX | The first-run dialog displayed the local execution scope and alternatives. With missing tools the installation action and the bundled guide were reachable. The guide opened in the Markdown preview. |
| Linux, fixed Docker image | After an explicit pull the manual build of an unchanged copy of `samples/sample/t.tex` produced `.lw-security/t.pdf`. The rendered page displayed `abcd` at 200% and the viewer search returned a single matching page. |
| Linux, local TeX | A fresh profile required consent. The same source, manual build, search and visible text checks passed with system TeX. |
| User Settings | The control query first located Docker settings. The unset `latex-workshop.latex.autoBuild.run` was absent. A separate profile configured with `onSave` displayed the deprecation warning and the disabled auto-build explanation. |
| macOS 15, virtual Apple M1, VS Code 1.96.0 | Scrolling a 36-page fixture in both directions sampled 66 first frames. The tested paper corner was opaque white in every sample. 35 samples had a non-placeholder canvas on that frame. Page 4 rendered on return, with 20 retained canvases. |

The scroll input uses the real viewer in an Electron workbench and advances the scroll position on animation frames. It does not measure physical wheel events, every pixel, every GPU, or time to render under all workloads. The zoom check covers horizontal reachability and the rounded 1,500,000-pixel backing limit. The source branch has no new Marketplace release.

VS Code 1.96.0 also hid the configured deprecated entry in the initial Linux run. The [1.96 settings code](https://github.com/microsoft/vscode/blob/1.96.0/src/vs/workbench/contrib/preferences/browser/settingsTreeModels.ts#L594-L598) filters by configuration before inspecting this field. [1.100.3](https://github.com/microsoft/vscode/blob/1.100.3/src/vs/workbench/contrib/preferences/browser/settingsTreeModels.ts#L596-L609) inspects the setting before filtering. Retain the manifest compatibility marker. The verified warning behavior applies to the tested Linux version.

## Private storage timing on Windows

[The original Windows run](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/35817047877) terminated the child with SIGTERM and supplied no phase evidence. It cannot identify the historical cause. The 15-second timeout, ACL policy and read-only check are unchanged. The diagnostic records allowlisted phase names and integer durations from the actual validation child before measuring a separate warm startup.

| Japanese non-admin account | First marker | ACL read | Total check |
| --- | ---: | ---: | ---: |
| [Run 50293604422](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/50293604422/job/155129650886) | 3,094 ms | 32 ms | 3,629 ms |
| [Run 50294334040](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/50294334040/job/155132103160) | 5,247 ms | 34 ms | 5,674 ms |

Both reached the validated phase. The time before the first marker includes launch, startup and pipe delivery. It dominated these two successful runs. On a recurrence use the last marker and elapsed time to distinguish pre-marker delay, module loading, path checks and ACL access. Do not infer that a previous timeout was an ACL error or that a retry fixed it.

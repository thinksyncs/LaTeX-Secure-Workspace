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
| [Push 50291034353](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/50291034353/job/155120935190) | None received | Unknown | 15,056 ms (SIGTERM) |
| [PR 50291041455](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/50291041455/job/155120958358) | 4,947 ms | 31 ms | 5,522 ms |
| [Run 50293604422](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/50293604422/job/155129650886) | 3,094 ms | 32 ms | 3,629 ms |
| [Run 50294334040](https://github.com/thinksyncs/LaTeX-Secure-Workspace/actions/runs/50294334040/job/155132103160) | 5,247 ms | 34 ms | 5,674 ms |

The first two jobs ran the same commit (`a40d5a0dd`). The push timed out without an observed `script-start` marker. The PR job reached `validated`. Across 15 Japanese-user jobs on 18 December with identical validation and timing scripts, the 14 successful checks took 2,293–7,125 ms. The first marker arrived after 1,880–6,686 ms and the ACL read took 27–44 ms. The single timeout gives no duration for the ACL read. The cause of the original failure remains open.

For future runs, compare `spawnMs` (Node observed the child spawn), `firstStderrMs` (even a partial or unrecognized line) and `firstMarkerMs` (the first complete, accepted marker). These are elapsed times on the parent clock. `nextMarker` names the first phase still unobserved. A silent child after spawn leaves PowerShell startup, script entry and pipe delivery unresolved. Only an ordered pair of `acl-start` and `acl-read` markers measures the ACL read on the child's clock. The separate warm startup still runs only after successful validation.

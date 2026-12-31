# LaTeX Workspace Security

VS Code で論文や技術文書を書き、好きなタイミングで PDF を作成できます。SyncTeX で原稿の行と PDF の該当箇所を行き来できます。入力補完、ラベルへの移動、診断、エディター内の PDF プレビューに対応しています。ビルドには手元の pdfLaTeX または Docker コンテナを選べます。

[VS Code Marketplace からインストール](https://marketplace.visualstudio.com/items?itemName=ToppyMicroServices.tex-workspace-secure) · [English](./README.md) · [マニュアル（英語）](./docs/manual/README.md)

## 最初の PDF を作る

デスクトップ版 VS Code 1.96 以降を使います。拡張機能ビューで `@id:ToppyMicroServices.tex-workspace-secure` を検索し、発行元 **ToppyMicroServices** の **LaTeX Workspace Security** をインストールします。最初のビルドには、自分で用意した空のローカルフォルダーを開き、信頼済みにします。

1. `F1` でコマンドパレットを開き、**最初のPDFサンプルを作成（英語 / 日本語）** を実行します。言語と、先ほど開いたフォルダーを選ぶと、新しい `.tex` ファイルが開きます。ビルドする前に内容を確認できます。
2. 日本語サンプルをローカルでビルドするには CJK と IPAex フォントも必要です。導入する場合は、作成通知の **TeXプロファイルを選ぶ…** から **Japanese TeX — 日本語** を選び、ダウンロード内容を確認します。手元の TeX に含まれているか調べたい場合は **セキュアビルドの状態を表示** を選んでください。通知を閉じた後も、コマンドパレットの **TeXを導入・選択（軽量版 / 日本語版）** から選べます。
3. サンプルを開いて **LaTeXプロジェクトをビルド** を実行します。ローカル実行の確認が表示されたら **Use Local TeX** を選びます。英語サンプルで `latexmk` または `pdflatex` が見つからない場合は、**Install Lightweight TeX** から軽量版を選んでください。
4. 成功すると PDF が VS Code のタブで開きます。日本語サンプルの出力は `.lw-security/first-pdf-japanese.pdf` です。明朝体とゴシック体の文字を確認できます。英語サンプルでは `abcd` が表示されます。タブを閉じた後は **LaTeX PDFファイルを表示** で開き直せます。

既存の原稿では、メインの `.tex` ファイルを開いて同じビルドコマンドを実行します。ファイルを保存した後、自分が確認したいときにビルドできます。

## ビルドで困ったとき

| 症状 | 確認すること |
| --- | --- |
| ビルドやサンプル作成のコマンドを選べない | デスクトップ版 VS Code でプロジェクトのローカルフォルダーを開き、ワークスペースの信頼状態を確認します。ビルド時はメインの `.tex` ファイルを選びます。 |
| TeX が見つからない、日本語フォントが表示されない | **セキュアビルドの状態を表示** でツールとプロファイルを確認します。`CJKutf8.sty` や IPAex が不足していれば **TeXを導入・選択（軽量版 / 日本語版）** で日本語版を選びます。システムの TeX を使う場合は、その環境に必要なパッケージがあるか確認します。 |
| Windows で管理対象 TeX の導入先を変更するよう求められる | 導入先には ASCII 文字の専用パスが必要です。原稿は元の場所に置いたまま、[Windows の設定手順（英語）](./resources/local-setup.md#2-enable-local-builds)に沿って導入先を選びます。 |
| ビルド後に PDF が表示されない | **LaTeX Workspace Security メッセージを表示** で最初のエラーを確認します。原因を直して再度ビルドし、**LaTeX PDFファイルを表示** を実行します。 |

## TeX の実行環境を選ぶ

**ローカルの pdfLaTeX** は Docker がなくても使えます。**Use Local TeX** を選ぶと、信頼済みのすべてのワークスペースで TeX が OS アカウントの権限で動きます。許可はユーザー設定の `latex-workshop.security.allowLocalPdfLaTeX` で解除できます。管理対象 TeX はシステムの PATH を変更せずに導入できます。オフライン環境での準備と取り込みは[セットアップガイド（英語）](./resources/local-setup.md)を参照してください。

**Docker** は LuaLaTeX を使う場合や、ビルドをコンテナ内で隔離したい場合に選びます。固定のビルドレシピでは shell escape が無効です。Docker ビルドはネットワークを無効にし、原稿を読み取り専用でマウントして、成果物を `.lw-security` に出力します。[Docker の設定（英語）](./docs/manual/README.md#optional-docker-setup)と[セキュリティ上の境界](./docs/security-hardening.ja.md)で詳しく確認できます。

### Docker で最初の PDF を作る

1. Docker を起動し、`docker version` でクライアントとサーバーの両方が応答することを確認します。ビルドの前に次のイメージを取得します。

   ```sh
   docker pull texlive/texlive@sha256:bd551dda2195c6830bb714f731d74c4f71cda812178abae15a206fd68b5dbb7c
   ```

2. **Preferences: Open User Settings (JSON)** を開き、他の設定を残して次の項目を反映します。

   ```json
   {
     "latex-workshop.docker.enabled": true,
     "latex-workshop.docker.image.latex": "texlive/texlive@sha256:bd551dda2195c6830bb714f731d74c4f71cda812178abae15a206fd68b5dbb7c",
     "latex-workshop.docker.path": "docker"
   }
   ```

3. 信頼できる空のフォルダーに[サンプル](./samples/sample/t.tex)を `t.tex` として保存します。フォルダーを開き、ファイルを選んで **LaTeXプロジェクトをビルド**（**Build LaTeX project**）を実行します。`.lw-security/t.pdf` のプレビューで `abcd` を確認してください。[マニュアル](./docs/manual/README.md#optional-docker-setup)に検証した環境と切り替え方法を記載しています。

## 更新と問い合わせ

- **安定版** は [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=ToppyMicroServices.tex-workspace-secure) からインストール・更新できます。組織での導入確認には、[GitHub の安定版リリース](https://github.com/thinksyncs/LaTeX-Secure-Workspace/releases/latest)から VSIX、SPDX SBOM、ビルドのアテステーションを確認できます。
- **週次プレビュー** は [GitHub のプレリリース](https://github.com/thinksyncs/LaTeX-Secure-Workspace/releases/tag/daily)にあります。ローリング `daily` リリースは変更可能で、独立した検証は行われていません。**GitHub の週次プレビューを確認** コマンドを含む版では、リリース情報と最新の成功した週次実行の対応を確認し、ダウンロードを未検証と明示して、インストール前に確認できるワークフロー実行へのリンクを表示します。
- **ビルドの相談** は[セットアップガイド（英語）](./resources/local-setup.md)を確認し、[このフォークの Issue](https://github.com/thinksyncs/LaTeX-Secure-Workspace/issues)で検索・報告できます。OS、VS Code と拡張機能のバージョン、実行環境、サンプルの言語と、個人のパスを伏せた最初のエラーを添えてください。脆弱性の疑いは[セキュリティポリシー](./SECURITY.md)にある非公開窓口へご連絡ください。

[LaTeX Workshop](https://github.com/James-Yu/LaTeX-Workshop) を基に ToppyMicroServices が独立して保守するフォークです。[MIT ライセンス](./LICENSE.txt)、[上流と第三者への帰属表示](./NOTICE)、[開発への参加](./CONTRIBUTING.md)、[テスト](./test/README.md)、[リリース手順](./RELEASING.md)を参照できます。

[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/14764/badge)](https://www.bestpractices.dev/projects/14764)

# 選択タブをコピー

Chrome と Firefox で、選択した複数タブを Markdown リンクとしてクリップボードへコピーする Manifest V3 拡張機能です。

## 機能

- タブの右クリックメニューから、選択中のタブをまとめてコピー
- ツールバーアイコンのクリックでも同じ操作を実行
- タブバーの表示順で `[タイトル](URL)` を1行ずつ出力
- 日本語・英語の表示に対応
- 外部通信、閲覧履歴の保存、ページへのスクリプト注入なし

たとえば2つのタブを選択してコピーすると、次のテキストがクリップボードに入ります。

```markdown
[Example](https://example.com/)
[MDN Web Docs](https://developer.mozilla.org/)
```

## 必要環境とビルド

- Node.js 20 以上
- npm パッケージのインストールは不要

```powershell
npm run build
```

ビルドすると、次の成果物が生成されます。

- `dist/chrome` — Chrome で「パッケージ化されていない拡張機能を読み込む」ためのフォルダ
- `dist/firefox` — Firefox で一時的に読み込むためのフォルダ
- `artifacts/copy-selected-tabs-chrome-0.1.0.zip`
- `artifacts/copy-selected-tabs-firefox-0.1.0.zip`

## インストール

### Chrome

1. `chrome://extensions` を開きます。
2. 「デベロッパー モード」を有効にします。
3. 「パッケージ化されていない拡張機能を読み込む」を選び、`dist/chrome` を指定します。

### Firefox

1. `about:debugging#/runtime/this-firefox` を開きます。
2. 「一時的なアドオンを読み込む」を選びます。
3. `dist/firefox/manifest.json` を指定します。

Firefox の一時的なアドオンはブラウザを終了すると削除されます。通常配布には AMO での署名が必要です。

## 使い方

1. Ctrl（macOS では Cmd）を押しながらタブをクリックするか、Shift を使って複数のタブを選択します。
2. 選択したタブのいずれかを右クリックします。
3. 「選択したタブを Markdown でコピー」を選びます。

右クリックしたタブが現在の複数選択に含まれていない場合は、そのタブだけをコピーします。複数選択していない場合も、現在のタブ1件をコピーできます。

成功時はツールバーバッジにコピー件数、失敗時は `!` が短時間表示されます。

## 権限

| 権限 | ブラウザ | 用途 |
| --- | --- | --- |
| `tabs` | Chrome / Firefox | 選択タブのタイトルと URL を取得 |
| `contextMenus` / `menus` | Chrome / Firefox | タブの右クリックメニューを追加 |
| `clipboardWrite` | Chrome / Firefox | Markdown テキストをクリップボードへ書き込み |
| `offscreen` | Chrome のみ | Service Worker から安全にコピー処理を実行 |

ホスト権限は要求しません。取得したタイトルと URL はクリップボードへの書き込みにだけ使い、保存・送信しません。

## 開発

```powershell
npm test
```

テストは、Markdown のエスケープ、タブ順と選択処理、ブラウザ別 manifest、PNG アイコン、ZIP の内容を検証します。

ソースは `src`、ブラウザ別 manifest は `manifests`、依存なしのビルド処理は `scripts/build.mjs` にあります。

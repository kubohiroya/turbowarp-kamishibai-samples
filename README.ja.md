# TurboWarp紙芝居 作品ライブラリ

[公開カタログ](https://kubohiroya.github.io/turbowarp-kamishibai-samples/)の掲載情報、作品カード、旧公開 URL の互換配信を管理します。

各作品のソース、ビルド、編集・再生・配布の検証は作品別リポジトリで管理します。公開先の一覧は [site/independent-work-pages.json](site/independent-work-pages.json) を参照してください。

## カタログの更新

- 掲載情報、作品カードとライセンスは [site/works.json](site/works.json) と [作品掲載方針](WORKS_POLICY.md) で管理します。
- 配布形式と編集・再生の対応は [site/work-delivery.json](site/work-delivery.json) に記録します。
- 作品の参照先を切り替える前に、版付き URL で再生・編集・ダウンロードを確認します。
- 参照を切り戻すには、対象作品の設定を直前の検証済み URL に戻します。その項目を外すと旧 Samples URL に戻ります。

```sh
pnpm install --frozen-lockfile
pnpm check
```

Node.js と pnpm の版は `.nvmrc` と `package.json` に記録しています。`pnpm check` は型、テスト、カタログ生成を検査します。出力は `dist/` に作ります。

## 旧 URL の互換配信

カタログの初回ビルドでは、[site/legacy-publication.json](site/legacy-publication.json) が固定する Samples の Git コミットを取得します。互換ファイルは検証済みの公開物で、各ファイルのサイズと SHA-256 を照合してから旧 URL に配置します。

旧公開物の版と作品別 Pages の版はそれぞれの公開記録を参照してください。移転前に公開した SB3 リリース資産と、作品側が参照する過去のコミットは互換性のために保管します。

サイトのコードと個別のライセンス表示がない資料には [MPL-2.0](LICENSE) が適用されます。

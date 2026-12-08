# TurboWarp紙芝居 作品ライブラリ

[公開カタログ](https://kubohiroya.github.io/turbowarp-kamishibai-samples/)の掲載情報、作品カード、サイト共通の資料を管理します。

各作品のソース、ビルド、編集・再生・配布の検証は作品別リポジトリで管理します。公開先の一覧は [site/independent-work-pages.json](site/independent-work-pages.json) を参照してください。

## カタログの更新

- 掲載情報、作品カードとライセンスは [site/works.json](site/works.json) と [作品掲載方針](WORKS_POLICY.md) で管理します。
- 配布形式と編集・再生の対応は [site/work-delivery.json](site/work-delivery.json) に記録します。
- 作品の参照先を切り替える前に、版付き URL で再生・編集・ダウンロードを確認します。
- 参照を切り戻すには、対象作品の設定を直前の検証済み URL に戻します。

```sh
pnpm install --frozen-lockfile
pnpm check
```

Node.js と pnpm の版は `.nvmrc` と `package.json` に記録しています。`pnpm check` は型、テスト、カタログ生成を検査します。出力は `dist/` に作ります。

## 作品ファイルの公開先

作品のファイルは、作品別リポジトリが公開する版付き URL だけで配布します。移転前にこのサイトが `stories/<作品>/` で配っていた複製は配信しません。各作品の公開先は [site/independent-work-pages.json](site/independent-work-pages.json) に記録し、カタログのリンクはそこで解決します。

このリポジトリが旧 URL のまま公開し続けるのは、カタログ自身の資料です。[ライセンス・権利表示](site/licenses/index.html)と[資料](site/resources/)を `site/` に置き、`dist/` へそのまま配置します。

App の公開版を固定するのは各作品のリポジトリです。カタログは App の版を固定せず、`app-release.json` も公開しません。どの App 版でその作品が作られたかは、作品リポジトリの `app-release.json` と生成 lock で確認します。

サイトのコードと個別のライセンス表示がない資料には [MPL-2.0](LICENSE) が適用されます。

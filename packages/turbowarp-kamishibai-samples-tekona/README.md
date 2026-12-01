# 真間の手児奈

`turbowarp-kamishibai-samples-tekona` は参加型紙芝居「真間の手児奈」の公式サンプルを構成するパッケージです。

- [作品の台本・素材・生成手順](stories/tekona/README.md)
- [ワークショップ教材と組み立て補助ツール](resources/tekona-workshop/README.md)
- [公式サンプルの再生・編集・ダウンロード](https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/tekona/)

公式SB3・Web版の生成はサンプル集のワークスペースで `pnpm update:tekona`、検証は `pnpm verify:tekona` です。サンプル集の `app-release.json` が公開App版の正本です。SB3取得・生成先は引き続きサンプル集の `stories/tekona/` です。生成済みのSB3とWeb版はこのパッケージに含めません。

作品単体のビルド: `pnpm --filter turbowarp-kamishibai-samples-tekona build`。公開版のAppベースと同版のCLIを使い、`.tmp/work-packages/tekona/` に出力します。

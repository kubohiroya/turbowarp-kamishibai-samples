# 浦島太郎（DSL 4.0）

TurboWarp紙芝居 4.0版の共通台本、場面別YAML、素材、ブロック台本の生成設定を含むワークスペースパッケージです。
`urashima.k4.yml` が入口で、`project.source.json` が台本グラフを指定します。
Appの版はカタログの `app-release.json` に従い、YAML版SB3・ブロック台本SB3・Web版の成果物は各ロックに照合します。

カタログのルートで `pnpm sb3:fetch` して、同じ公開版のApp CLIとともに `pnpm --filter turbowarp-kamishibai-samples-urashima-4 build` を実行します。
4.0版は[従来の作品ページ](https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/urashima/#dsl4)で配布します。
素材とランタイムのライセンスについては [LICENSES.md](LICENSES.md) を参照してください。

このコマンドは `.tmp/work-packages/urashima-4/` に生成し、公開ファイルを書き換えません。

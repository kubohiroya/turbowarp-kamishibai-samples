# 浦島太郎（DSL 3.2）

TurboWarp紙芝居 3.2版の台本と素材のワークスペースパッケージです。
`source.txt` が編集元、`urashima.txt` が公開用の変換済み台本です。
App 3.2.5・汎用SB3・プレーヤー／エディター／Webの生成設定は `sample.config.json` にあります。
生成物は `artifacts.lock.json` のサイズとSHA-256に照合します。

カタログのルートで `pnpm sb3:fetch` してから `pnpm --filter turbowarp-kamishibai-samples-urashima-3 build` を実行します。
3.2版は[従来の作品ページ](https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/urashima/#dsl32)で配布します。
素材とランタイムのライセンスについては [LICENSES.md](LICENSES.md) を参照してください。

このコマンドは `.tmp/work-packages/urashima-3/` に生成し、公開ファイルを書き換えません。

# turbowarp-kamishibai-samples-lighthouse

「灯台に火をともす」の台本・立ち絵・演技差分・言語稿と、公式サンプル用の生成ロジックを管理するパッケージです。[作品・生成手順](story/README.md)

ESM API の `storyRoot` は素材のディレクトリ、`buildLighthousePlayback` は配布用ファイルの生成関数です。呼び出し側から検証済みの公開AppベースSB3と同版のCLI、ブロック移行・HTML生成処理を渡します。Appやサンプルカタログの設定をこのパッケージに複製しません。

作品単体のビルド: `pnpm --filter turbowarp-kamishibai-samples-lighthouse build`

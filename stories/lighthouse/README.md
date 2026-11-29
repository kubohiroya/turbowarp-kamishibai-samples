# 灯台に火をともす

夕暮れの港で石段か水辺の道を選び、灯台に火をともす短いDSL 4.0の紙芝居です。日本語・英語・フランス語で、同じボタンの表示文と到着場面の文言が切り替わります。

## 台本と素材

- [共通台本](main.k4.yml)に場面、ボタン、文字用アクター、分岐先を定義します。
- 言語稿の入口 [日本語](tracks/ja.k4.yml)、[英語](tracks/en.k4.yml)、[フランス語](tracks/fr.k4.yml) から、それぞれの `labels.k4.yml` を相対 `include` で取り込みます。
- `StairsLabel.setText` と `ShoreLabel.setText` の `labelId` が、言語稿の `labels.crossroads` を参照します。分岐先は `touchInputToChangeScene` に置きます。到着場面の両方で同じ `arrived` を使い、シーンごとに別の文言を引く例も示しています。
- `assets/` には4枚の背景と、各言語で共用するボタンのコスチューム、文字用の透明なコスチュームがあります。

## 対応Appと生成

2026年11月29日確認時点の公開最新版はApp 4.0.39です。公開SB3のSHA-256を照合し、この作例に必要な `localized-labels-v1` が含まれていないことを確認しました。作例の公開版向け配布物は、対応するAppの公開後に生成します。[App 4.0.39のRelease](https://github.com/kubohiroya/turbowarp-kamishibai-app/releases/tag/v4.0.39) · [対応実装 App #1237](https://github.com/kubohiroya/turbowarp-kamishibai-app/pull/1237)

対応する公開版へSamplesの `app-release.json` が更新されたら、同じ版の公式ベースSB3とCLIを用意し、リポジトリのルートで `node scripts/build-lighthouse.ts` を実行します。公式ベースのサイズとSHA-256、CLIのコミット、選択肢ラベルの対応能力を照合します。成果物は `.tmp/lighthouse/` に生成します。

| 成果物 | 内容 |
| --- | --- |
| `lighthouse-editor.sb3` | 共通台本と分割した言語稿を同梱した編集用 |
| `lighthouse.sb3` | 上演データと素材を同梱した配布用 |
| `web/index.html` | 配布用SB3から生成した単一HTML |
| `manifest.json` | 生成元の公開App版、成果物のサイズとSHA-256 |

編集用SB3では、TurboWarp Plus Editorの文書パネルから各言語稿・モジュールを開いて編集できます。表紙の「設定」から「字幕」を選びます。上演中は Esc で設定を開き、選択待ちで閉じると表示中の文言が切り替わります。「なし」にすると日本語のラベルを表示します。

## オフライン確認項目

編集用・配布用SB3と単一HTMLを外部通信を遮断した環境で起動します。日英仏それぞれについて、石段・水辺の両方を選び、対応する到着場面を経て灯台が点灯することを確かめます。幅390pxの画面でのタップ、選択待ち中の言語変更、字幕「なし」の日本語表示も確認します。

対応実装を含むAppの開発コミット `76a47464` を使った試写では、3形式×3言語×2ルートの18ケースすべてで灯台の点灯まで確認しました。単一HTMLの外部リクエストは0件です。SB3試写ではEditorの拡張カタログリクエストを遮断しました。この結果は開発版のもので、対応する公開App版での確認は保留です。

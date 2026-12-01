# 灯台に火をともす

ミオとレンが、明かりの消えた灯台へ向かう短いDSL 4.0の紙芝居です。文字送りをクリックまたはタップで完了し、もう一度操作すると次へ進みます。石段と水辺のどちらかを選ぶと別の場面を経て灯台に着きます。台詞・選択肢は日・英・仏で切り替えられます。

## 再生

[作品ページ](https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/lighthouse/)から、3言語を切り替えられるHTML版を再生できます。日・英・仏の台本を同梱したSB3 1本をダウンロードし、TurboWarp Plus Editorで開いて緑の旗を押します。作品内の「設定」→「字幕」で台詞と選択肢を切り替えられます。日本語の表示文や分岐を編集できるブロック台本SB3も提供しています。

## 台本と素材

- [共通台本](main.k4.yml)に場面、ボタン、文字用アクター、分岐先を定義します。
- 言語稿の入口 [日本語](tracks/ja.k4.yml)、[英語](tracks/en.k4.yml)、[フランス語](tracks/fr.k4.yml) から、それぞれの `lines.k4.yml` と `labels.k4.yml` を相対 `include` で取り込みます。
- `StairsLabel.setText` と `ShoreLabel.setText` の `labelId` が、言語稿の `labels.crossroads` を参照します。分岐先は `touchInputToChangeScene` に置きます。選択後は台本変数 `route` を設定し、石段と水辺のどちらの場面に進むかを決めます。
- `art/` と [アクター定義](actors.source.json) には背景、立ち絵、目・口・腕の差分、セリフ欄の顔を収めています。`assets/` の共通ボタン自体には文字を描き込まず、言語稿の文字を重ねます。

舞台のまばたきと口パクは、セリフ欄の顔とは別に、立ち絵に重ねた目と口のアクターで再生します。まばたきは上映中に続き、口は話し手だけが動き、次の台詞や選択肢に移ると閉じます。

## 対応Appと生成

サイトのビルドは、Samplesの `app-release.json` に記録した公開Appから、HTML版、日本語ブロック台本SB3、共通台本と3言語の言語稿を同梱した1本の再生用SB3を生成します。公式ベースのサイズとSHA-256、CLIのコミット、選択肢ラベルの対応能力 `localized-labels-v1` を照合します。作品ページの生成記録で、Appの版・コミットと各成果物のSHA-256を確認できます。 [対応実装 App #1237](https://github.com/kubohiroya/turbowarp-kamishibai-app/pull/1237)

編集用SB3と単一HTMLを手元で試すには、同じ版の公式ベースSB3とCLIを用意し、リポジトリのルートで `pnpm --filter turbowarp-kamishibai-samples-lighthouse build` を実行します。成果物は `.tmp/lighthouse/` に生成します。

| 成果物 | 内容 |
| --- | --- |
| `lighthouse.sb3` | 共通台本、3言語の言語稿と素材を同梱した再生・編集用 |
| `lighthouse-blocks-4.0.sb3` | 日本語の表示文と分岐を編集できるブロック台本 |
| `web/index.html` | 配布用SB3から生成した単一HTML |
| `manifest.json` | 生成元の公開App版、成果物のサイズとSHA-256 |

HTML版と `lighthouse.sb3` には日・英・仏の言語稿が入ります。SB3 では、TurboWarp Plus Editorの文書パネルから各言語稿・モジュールを開いて編集できます。選択待ちに「字幕」を変更すると、設定を閉じたときに表示中の文言が切り替わります。「なし」を選ぶと、日本語でラベルを表示します。

## オフライン確認項目

1本の再生用SB3から生成したHTMLを外部通信を遮断した環境で起動し、ブラウザー言語の設定と、上演中の字幕設定の切り替えを確認します。石段・水辺の両方を選び、対応する到着場面を経て灯台が点灯することも確認します。

編集用SB3と単一HTMLの試写では、幅390pxの画面でのタップと、選択待ち中の言語変更も確認します。

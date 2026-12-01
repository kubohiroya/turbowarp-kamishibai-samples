# まんじゅうこわい

古典落語『まんじゅうこわい』をもとに再話した、TurboWarp紙芝居 DSL 4.0の全6場面です。上演時間は、字幕の選択後、表紙から約3分35秒です。字幕を消して読み聞かせることもできます。

## 上演する

- Web版では「紙芝居を始める」を押し、「字幕の表示」で希望の形式を選びます。形式をクリック、タップ、または数字キーの1〜5で選ぶと上演が始まります。
- SB3版はTurboWarpで開き、緑の旗を押してから「紙芝居を始める」を押します。拡張機能の確認が出た場合は、プロジェクトに同梱されたTurboWarp紙芝居の実行を許可します。
- 一度見終えた場面では、スペースキーまたは右矢印キーで待ち時間を切り上げられます。初めて見る場面は、App 4.0.68 の視聴済み判定に従って通常の速度で進みます。
- 字幕の形式はその回の上演を通して使われます。終演後に「もう一度」を押すと、別の形式を選べます。カメラなしで上演できます。
- 「吹き出し」では、文字送り中に舞台をクリック・タップするか Enter を押すと、全文が表示されます。文末の▼が点滅したら、同じ操作で次へ進めます。操作しない場合は、台詞に設定された時間が経つと上演が進みます。

| 字幕の設定 | 見え方 |
| --- | --- |
| 画面下の字幕 | 絵の下に横書きの字幕を表示します。 |
| 吹き出し | 台詞は画面上方の吹き出しに入り、尻尾が話者を指します。地の文も上方に表示します。 |
| 左縁の縦字幕 | 左側の余白に縦書きの字幕を表示します。 |
| 活動写真風 | 字幕だけの画面を短く挟み、絵に戻ります。 |
| 字幕なし | 絵と場面の間だけで上演します。 |

## 場面と演じ方

| 場面 | 時間の目安 | 演じ方 |
| --- | ---: | --- |
| 1．井戸ばたの夕暮れ | 31秒 | 草履をぬぐ松つぁんを、吉・八・熊が膝を寄せて迎える。最後だけ八の声をひそめる。 |
| 2．こわいもの比べ | 39秒 | 吉は腕を蛇のようにくねらせ、八は肩をすくめ、熊はへそをかばう。各台詞の直後に想像の絵が入る。松つぁんだけがじっと見ている。 |
| 3．松つぁんの告白 | 33秒 | 腕を組んだまま「ま、ま、ま」と詰まり、「まんじゅうが、こわい！」に合わせて袖で顔を隠す。三人は一斉に身を乗り出す。 |
| 4．枕もとのいたずら | 37秒 | 松が帰ったあと、1.4秒かけて暗転し、黒画面を0.8秒保つ。白いレイヤーを0.6秒かけて重ね、次の絵の上で1.4秒かけて白を透かす。戸を開ける手も、お盆を運ぶ膝もゆっくり。絵を替える直前に三秒ほど沈黙する。 |
| 5．空っぽのお盆 | 37秒 | 寝たふりの松つぁんから、まんじゅうを食べ始めた姿へ1.35秒のクロスフェードで移る。三人はそれぞれ、あっけにとられ、疑い、むっとする。 |
| 6．熱いお茶 | 34秒 | 松つぁんが両手を広げ、間をとってお茶をねだる。三人の笑いから湯気に視線を移して終える。 |

## 怖がる人物の動き

第2場面では、蛇を怖がる吉が横に揺れ、蜘蛛を怖がる八が上下に揺れ、雷を怖がる熊が小さな楕円を描くように身をすくめます。第3場面では「まんじゅうが、こわい！」と話す松つぁんが細かく震えます。活動写真風では、台詞の画面から絵に戻ったところで人物が動きます。動きを入れる台詞は `story-text.json` の `reaction` で指定します。

### 観客がポーズをまねる

字幕を選ぶ画面の左下で「カメラでポーズ参加」をオンにします。吉・八・熊・松つぁんの台詞のあとに、それぞれのポーズ案内が出ます。「次へ」を押すか、映像と判定の準備ができてから45秒待つと上演が続きます。カメラの初期設定はオフです。

- 吉は片手を胸から肩の高さに上げ、小さく左右に動かします。
- 八は片手で首元を押さえ、もう一方の手を頭上で横に払います。
- 熊は首をすくめて両手でへそを押さえ、顔をしかめて演じます。骨格から肩と手の位置を確認できます。
- 松つぁんは片手で袖を口元まで引き上げ、顔を隠して身をすくめます。長い袖がないときは、前腕で口元を覆うように構えます。

カメラは参加を選んだときにオンになり、終演または上演の中断でオフになります。タイトル画面ではカメラはオフです。4回のポーズ案内中だけ鏡像プレビューを表示し、検出した関節と骨格を映像に重ねます。「カメラでポーズ参加」をオンにすると、PoseNetと、学習済みのTeachable Machine分類モデルを取得し、映像を端末内で判定します。最初の取得にはインターネット接続が必要です。カメラやモデルを利用できない場合も上演できます。[学習済みモデル](https://teachablemachine.withgoogle.com/models/j-sxs6FA-/)

学習済みモデルのクラスは `Kichi`、`Hachi`、`Kuma`、`Matsu`、`Other` です。ポーズ案内中は、浦島太郎と同じく、カメラ映像を不透明度20%でステージ全体に重ねます。案内と判定はステージ上部に表示します。案内には登場人物の見本と手順を表示します。パネルには5クラスのスコアをリアルタイムで表示し、対象ポーズを保持できた場合は緑、別のポーズを認識した場合は赤、姿勢を合わせている途中は黄で示します。対象クラスが最上位で、信頼度60%以上の状態を0.3秒保持すると「判定成功」が表示され、上演が進みます。骨格から動作を検出できたかも別に表示します。袖などで関節が隠れて動作を検出できない場合も、スコアが条件を満たせば上演が進みます。使用するURLは台本の `assets.PoseClassifier`、各クラス名は `variables.poseClass…` にあります。台本でURLやクラス名を編集したときは、その台本を使って `install-layers.mjs` から再生成します。

冒頭では、草鞋を脱ぐ台詞に合わせて松つぁんが草鞋と一緒に小さく2回跳ねます。行灯のある室内では、4人の輪郭をもとにした半透明の影が壁の上で揺れます。各場面の壁の範囲と影の位置は `wall-shadows.mjs` で調整できます。

## 第2場面の想像カット

吉・八・熊の台詞の直後に、4つの字幕形式と字幕なしのすべてで、白黒の想像カットが約1.4秒ずつ入ります。蛇は身をくねらせ、蜘蛛は糸を伝って揺れ、雷神は連鼓を打ちます。各カットに描き分けた3コマを使い、長屋の絵に戻ってから次の台詞へ進みます。

白黒グラデーションの背景と3組の透過PNGは [assets/imagination](assets/imagination/) に入っています。[imagination-cuts.json](imagination-cuts.json) の各要素は `[コマ番号, 表示秒数]` です。雷神の連鼓と桴の描写は、江戸の絵画に見られる姿を参照しました。[東京国立博物館「風神雷神図屏風」](https://www.tnm.jp/modules/r_collection/index.php?colid=A11189.1&controller=dtl&id=11t%3Dtype&lang=ja)

## 時代設定と絵

天保年間ごろの江戸・深川を想定しました。共同井戸のある路地、土間から一段上がる狭い畳の居室、角形の紙行灯を描いています。集まる家と松つぁんが寝る家は、同じ裏長屋の隣り合う二戸です。夕暮れから日が落ちるまでを、外光の金色と行灯の明かりでつなぎました。

人物を見分けやすいよう、松は藍無地、吉は柿色、八は青緑の縞、熊は黄土色の格子にしました。絵は内蔵ImageGenで作成しています。生成に使用した文面は [image-prompts.txt](image-prompts.txt) に収録しています。

- 天保年間ごろの深川佐賀町と共同井戸。[深川江戸資料館の常設展示](https://www.kcf.or.jp/fukagawa/josetsu/)
- 九尺二間の長屋の間取りと共同設備。[東京都「長屋」](https://www.edotokyo.metro.tokyo.lg.jp/ja/basics/glossary/nagaya/)
- 照明用具としての行灯と江戸で多かった角形。[玉川大学教育博物館「行灯」](https://www.tamagawa.ac.jp/museum/archive/1996/067.html)
- 饅頭の来歴と江戸期における砂糖の流通。[国立国会図書館「駆け足でたどる和菓子の歴史」](https://www.ndl.go.jp/kaleido/entry/25/1.html)
- 山盛りのまんじゅうと熱いお茶のサゲ。[山本山「落語『まんじゅうこわい』」](https://yamamotoyama.co.jp/read/reading-lifestyle-13/)

## 編集用素材

[manju-kowai.k4.yml](manju-kowai.k4.yml) は親台本です。設定画面、扉絵、本編6場面のYAML（`scene-*.k4.yml`）を順に `include` します。SB3にもこの構成で収録しています。絵と字幕スプライトの素材は [assets](assets/) に入っています。台詞、字幕の秒数、各場面の絵を編集できます。再生用SB3は公開済みのTurboWarp紙芝居 App 4.0.68をベースにし、字幕、設定ボタン、人物、小物のスプライト、台本、絵を同梱しています。[App 4.0.68の公開情報](https://github.com/kubohiroya/turbowarp-kamishibai-app/releases/tag/v4.0.68)

全形式に台詞の変更を反映する場合は、[story-text.json](story-text.json) を編集し、[prepare.mjs](prepare.mjs) で台本と字幕画像を再生成します。再生成には Node.js 24 以降、`yaml` と `fflate` パッケージ、ImageMagick が必要です。日本語フォントのファイルを指定する場合は `KAMISHIBAI_JAPANESE_FONT` を設定します。

吹き出しモード用の絵は、上方に空や壁の余白を残した構図です。 [assets/layers](assets/layers/) には各場面の背景JPEGと、松・吉・八・熊それぞれの透過PNGがあります。 [assets/props](assets/props/) には戸板、行灯、お茶、草履、枕、寝具、お盆、まんじゅうの透過PNGがあります。背景はTurboWarpの背景、人物と小物はそれぞれ別のスプライトのコスチュームとして収録しており、TurboWarpのエディターでも差し替えられます。 第1場面の井戸と桶は、路地の背景の左手前に描き込んでいます。

配置は [layer-layout.json](layer-layout.json) で編集できます。各場面の `layers` は奥から手前の順です。各 `box` は480×360の絵の左上を基準にした `[x, y, 幅, 高さ]` で、素材は縦横比を保って下端をそろえます。戸板は戸口の人物より後に並べると手前に出ます。

吹き出しの位置は、`story-text.json` の各場面にある `voices` で調整できます。`anchor` は絵の左上を基準とした480×360の座標です。`placement` は上が0度、右が90度です。人物の位置を変えたときは、吹き出し本体と尻尾が顔から離れるよう `anchor`、`distance`、`tailLength`、必要に応じて `offset` を調整します。

シーン別YAMLの編集をSB3に反映するには、付属のSB3を素材フォルダーの一つ上に置き、展開先で App 4.0.68 のCLIを実行します。台詞と字幕画像を `story-text.json` から作り直すときだけ、先に `node prepare.mjs` を実行してください。画像ファイルを差し替えた場合は `install-layers.mjs` で新しい画像を素材入りSB3に反映します。背景は960×720のJPEG、人物と小物は透過PNGで用意してください。ここでは `/path/to/app` をApp 4.0.68のCLIがあるパッケージルートに置き換えます。

```sh
node install-layers.mjs ../manju-kowai-4.0.sb3 ../manju-kowai-layer-base.sb3
node /path/to/app/bin/turbowarp-kamishibai.mjs build-dsl4 \
  --embedded-source-documents --base ../manju-kowai-layer-base.sb3 \
  --project-root . --source manju-kowai.k4.yml \
  --output ../manju-kowai-edited.sb3 \
  --control-profile production --channel bundled --replace-existing
```

ブロック台本版を作るには、上で生成したSB3を土台に、シーン別YAMLを編集可能なブロックへ変換します。親台本の include ブロックが場面別の文書を参照します。

```sh
node /path/to/app/bin/turbowarp-kamishibai.mjs author-block-dsl \
  --input manju-kowai.k4.yml --base ../manju-kowai-edited.sb3 \
  --output ../manju-kowai-blocks-authoring.sb3 --max-source-bytes 262144
node /path/to/app/bin/turbowarp-kamishibai.mjs migrate-embedded-yaml \
  --input ../manju-kowai-blocks-authoring.sb3 --output ../manju-kowai-blocks-4.0.sb3 \
  --entry-file manju-kowai.k4.yml
```

生成元の公開タグ、コミット、配布SB3・CLI・再生ランタイムのハッシュ、認識モデルのURLとハッシュ、成果物のハッシュは [build-provenance.json](build-provenance.json) に記録しています。

ポーズの判定と参加画面のソースは [pose](pose/) にあります。同梱の作品SB3から再生成する場合は、収録済みのポーズ拡張機能が使われます。拡張機能を作り直す場合は、Node.js 24 以降、ImageMagick、`esbuild`、`@tensorflow/tfjs@4.22.0`、`@tensorflow-models/posenet@2.2.2`、`@teachablemachine/pose@0.8.6`、`@kubohiroya/turbowarp-teachable-machine@4.4.0` をインストールし、`node pose/build.mjs` を実行します。

### BGMを含めて再生成する

[Pixabayの曲ページ](https://pixabay.com/music/reggae-one-croquette-riddim-127848/) から irieweb537 の「One Croquette Riddim」をダウンロードし、FFmpeg が使える環境で `node prepare-music.mjs /path/to/original.mp3` を実行します。入力のSHA-256を照合し、曲の前後の無音を短くした上演用MP3を `assets/music/` に生成します。BGMは開始ボタンを押してから終演までループ再生します。編集素材ZIPには音源を収録していません。音楽の利用条件は `LICENSES.md` にあります。

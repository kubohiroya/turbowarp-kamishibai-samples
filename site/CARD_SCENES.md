# 作品カード場面画像

## 作品一覧の画像を更新するには

一覧の6作品はそれぞれの公開サイトの `latest/gallery/` を使います。各作品の公開時に、作品詳細と同じ検証済みの GIF、WebP 4枚、`manifest.json` をこの場所に配置します。撮影元と各画像の SHA-256 は作品側の `latest/gallery/manifest.json` で確認できます。画像の更新時に一覧の URL を書き換える必要はありません。

新しい作品を追加するときは、作品側の固定 URL が使えることを確認してから `site/work-thumbnails.json` と `site/works.json` に登録します。通常表示は `card-scenes.gif`、動きを減らす設定では `card-scenes/01.webp` を使います。切り戻し時も固定 URL を維持し、作品側で直前の検証済み画像一式を再配信します。

## 過去の画像と配信方法

作品一覧のカードには4〜5場面を1.6秒ずつ表示する480×270のループGIFを掲載し、クリック後のカルーセルでは各場面のWebPを表示します。GIFは64色・ディザリングなしで最適化しています。実人物のカメラ映像、アカウント情報、連絡先、ローカルファイルパスは含みません。

## 画像ごとの来歴

### 浦島太郎

- 撮影基準: `turbowarp-kamishibai-app@19474e1e49572a5997d1737e63e10bac67a179e9`（4.0.0-rc.6）、`turbowarp-kamishibai-samples@a88c89f`を基準に、2026年8月16日の復元画像を組み込んだ作業ツリー
- 撮影条件: Chrome、1280×720表示、実人物のカメラ映像なし。新しい浦島・亀・乙姫の表示を固定した撮影専用の一時台本を使用し、ローディングUIとポーズ待機を除外しています。公開するSB3・台本の内容は変更していません。
- 場面: 浜辺で亀と出会う、亀と進む海中、乙姫の歓迎、玉手箱の受け渡し。実行中UIが重なる画面と、結末を先取りするカーテンコール以降の画面は使用していません。
- ループGIF: `stories/urashima/card-scenes.gif`、480×270、4フレーム、94,007 bytes、SHA-256 `14017e311a55f7294d35a05abd5fdcae821146e14a3e93603a1dddec335353c2`

| WebP | 寸法 | サイズ | SHA-256 |
| --- | ---: | ---: | --- |
| `card-scenes/01.webp` | 1280×720 | 86,190 bytes | `9b4b5669415f3a044e5cdf73a93e14588ce8e56a1446c1751eb87a8ddc243886` |
| `card-scenes/02.webp` | 1280×720 | 94,400 bytes | `3516da92d36753c44c837fcbd36d45b0b795702461fda392a291e8af1f197827` |
| `card-scenes/03.webp` | 1280×720 | 151,552 bytes | `b8bf66ed6ee492cb030f1e587d4e1061e8856de841b729afd2437a025645d9c5` |
| `card-scenes/04.webp` | 1280×720 | 150,396 bytes | `fb7ac92cb00ee84f2946ad3114fe7e08c523a9b498dac953ecfd45079d827c10` |

### my-urashima（ワークショップにおける作業用）

- 撮影基準: `turbowarp-kamishibai-app@19474e1e49572a5997d1737e63e10bac67a179e9`（4.0.0-rc.6）、`turbowarp-kamishibai-samples@a88c89f`を基準に、2026年8月16日の復元画像を組み込んだ作業ツリー
- 撮影条件: Chrome、1280×720表示、実人物のカメラ映像なし。共通DSL 3.2ランタイム上で、新しい浦島・亀・乙姫・魚の表示を固定した撮影専用の一時台本を使用しています。公開するSB3・台本の内容は変更していません。
- 場面: 浜辺、亀と進む海中、正規化後の乙姫による歓迎、玉手箱の受け渡し。結末を先取りするカーテンコールは使用していません。
- ループGIF: `stories/my-urashima/card-scenes.gif`、480×270、4フレーム、96,518 bytes、SHA-256 `1b33afc41316e906fafa8a97d8ff32e155e2cf06d7689a5b9c104c1e76f0c83d`

| WebP | 寸法 | サイズ | SHA-256 |
| --- | ---: | ---: | --- |
| `card-scenes/01.webp` | 1280×720 | 86,352 bytes | `c0794984e3f8034ddeb4aedfbd83cfbf1ce9be8203ad8220ef41598fb107103e` |
| `card-scenes/02.webp` | 1280×720 | 94,400 bytes | `3516da92d36753c44c837fcbd36d45b0b795702461fda392a291e8af1f197827` |
| `card-scenes/03.webp` | 1280×720 | 157,440 bytes | `769042e304dff8f433d95d8d0ccfb758482e660e18e9e2caacd135757ce214e2` |
| `card-scenes/04.webp` | 1280×720 | 150,396 bytes | `fb7ac92cb00ee84f2946ad3114fe7e08c523a9b498dac953ecfd45079d827c10` |

### 地震だ！頭を守ろう（DSL 4.0チュートリアル）

- 撮影基準: タイトルは`turbowarp-kamishibai-app@19474e1e49572a5997d1737e63e10bac67a179e9`（4.0.0-rc.6）。ほか4枚は`turbowarp-kamishibai-docs/docs/images/tutorials/dsl4/play/`の`tutorial-play-04`から`07`
- 撮影条件: Chrome、1280×720、合成人物fixture、実人物のcamera映像なし。タイトル画面下部の連絡先行は単色背景で除外しています。
- 場面: rc.6タイトル、camera確認、ポーズ認識、ポーズ成功、達成メッセージ
- ループGIF: `stories/tutorial/card-scenes.gif`、480×270、5フレーム、82,272 bytes、SHA-256 `9c1af3b448a1c5adff65f8f4b463d23d0eaf2744fb2b05c1467d8b72c1009257`

| WebP | 寸法 | サイズ | SHA-256 |
| --- | ---: | ---: | --- |
| `card-scenes/01.webp` | 1280×720 | 35,554 bytes | `80d9d0ccc322b9d9a1be38d588c1a32b98a79f373dacc51884d05d78e227ae2a` |
| `card-scenes/02.webp` | 1280×720 | 35,070 bytes | `92abac9c8a76b6c1e8c6e29464cfe635cd6b6bb70bf961f6a2fb1aa53b8b06b3` |
| `card-scenes/03.webp` | 1280×720 | 32,978 bytes | `ccb174a3e904902cf97bc21b9374b974a7711a3a8afec7c8a34b022407a027ad` |
| `card-scenes/04.webp` | 1280×720 | 16,662 bytes | `8104143d8d297724b463dd4e7989f8cc352ad940f602edc73727b46e077e4632` |
| `card-scenes/05.webp` | 1280×720 | 33,164 bytes | `351655dbaf80fcccb536809f29254179d0f933fca364d8bd8cd1f0a3d07c7409` |

## 権利とライセンス

画面内のTurboWarp紙芝居runtime、UI、台本、背景、Actor画像などには、各作品のライセンス・利用条件が適用されます。

- [浦島太郎・my-urashimaのライセンス](stories/urashima/LICENSES.md)
- [DSL 4.0チュートリアルのライセンス](stories/tutorial/LICENSES.md)

スクリーンショットとしての場面選択、切り出し、キャプションおよびWebP変換物の権利者はHiroya Kuboです。この部分は[Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/)（CC BY-SA 4.0）で提供します。この表示は、画面内のMPL-2.0対象要素や第三者素材をCC BY-SA 4.0として再許諾するものではありません。


## 音声再生サンプル（rc.39）

`stories/audio-playback/instructions.svg`を基に、終了待ち・バックグラウンド・ミュート/再開・ループの4場面を説明するカードを書き出しました。写真・第三者素材は含みません。元のSVG・台本・合成音はMPL-2.0、場面選択・キャプションと変換物は下記と同じCC BY-SA 4.0です。

このサンプルのカードは元のステージに合わせ480×360です。`stories/audio-playback/card-scenes.gif`は4フレーム・64色・ディザリングなし、23,462 bytesです。WebPは同フォルダーの`card-scenes/01.webp`〜`04.webp`に収録しています。

## 三人の訪問（物語制御のStandardサンプル）

`stories/three-visits/card-scenes.gif`と`card-scenes/01.webp`〜`04.webp`は、三人の訪問と各人の結末を説明する新規の文字・図形カードです。640×400、GIFは4フレームです。スクリーンショットや第三者素材は含みません。この節のカードはHiroya Kuboが権利を持ち、[サンプルのライセンス](stories/three-visits/LICENSES.md)に従いMPL-2.0で提供します。上記のスクリーンショットのCC BY-SA 4.0とは区別します。

## 市川市国府台の伝承物語　真間の手児奈

App 4.0.33へ追従した作品の最新SVG素材を使い、井戸と求婚の場面画像（02・03）を更新しました。`stories/tekona/assets/mama-well.svg`を背景に、`tekona-stand.svg`と`sato-kime.svg`を本編と同じ配置・60％の倍率で重ねて描画しています。実人物の写真・カメラ映像は含みません。月夜の入江と継橋（01・04）は既存の場面画像を保持しています。

WebPは480×360、GIFは400×300・4フレーム・各1.6秒・64色・ディザリングなしです。この節の画像は作品のSVGから直接描画した変換物であり、[手児奈のライセンス](stories/tekona/LICENSES.md)に従いMPL-2.0で提供します。

| ファイル | サイズ | SHA-256 |
| --- | ---: | --- |
| `stories/tekona/card-scenes.gif` | 48,549 bytes | `5716c540adfbb8a642e420d18d2d9cc550ef3813ddd5e16f01ecbeef249d3c95` |
| `stories/tekona/card-scenes/02.webp` | 11,652 bytes | `63b97b2a9e0fc2c12d95a82b58a78e7148d70f5f42e35980d8bf627c574fb630` |
| `stories/tekona/card-scenes/03.webp` | 13,668 bytes | `a507e9ffbdaeeba2b32a9a62f26145d7b62b99611a06001e46ef66f87e47467e` |


## 灯台に火をともす

ミオとレンが登場する港・石段・水辺・点灯の4場面を、統合版の上映画面から480×360のWebPに変換しました。ループGIFはその4場面を収録します。素材と変換物には[作品のライセンス](stories/lighthouse/LICENSES.md)が適用されます。

## まんじゅうこわい

井戸端、怖いもの比べ、松つぁんの告白、まんじゅうの行方の4場面を、作品用の画像から480×360のWebPに変換しています。ループGIFは320×240、4フレームで、各場面を1.85秒表示します。画像と変換物には[作品の利用条件](stories/manju-kowai/LICENSES.md)が適用されます。


## 2026-12-03: 現行の作品別ページへの追従

一覧と作品詳細ページのサムネイルを、現在公開されている6作品から撮り直す。旧Samplesの`stories/*/card-scenes*`は互換公開物として保持する。現行画像は各作品リポジトリの`site/thumbnails/manifest.json`に入力・撮影URL・配置・SHA-256を記録し、`media/card-scenes-<manifestのSHA-256先頭16桁>/`に配信する。

一覧の参照は`site/work-thumbnails.json`で固定する。個別ページを先に公開し、公開画像とmanifestを照合した後に一覧を公開する。reduced-motion用の先頭WebPも同じ世代へ揃える。GIFは4場面・1600ms/場面・64色・200KB以下、WebPは960×720。まんじゅうこわいのGIFは容量を抑えて400×300、他は480×360。

撮影時はカメラ・認識UIを停止し、公開された絵を台本に沿って静止配置する。コウノトリの飛び立ちと「地震だ！」のせりふは、作品を実際に再生して撮る。文字が中心のタイトル画面は紹介画像に使わない（2026-12-27改定）。真間の手児奈はコウノトリの飛び立ち、手児奈の足と井戸、国府の役人の求婚、防人と父母の別れの4枚、地震教材は授業中、「地震だ！」のせりふ、地震発生、頭を守る行動の4枚とし、認識成功を模擬した画面は使わない。

DoD: 6作品の画像・説明が現行の絵に一致し、一覧・個別ページ・reduced-motionが同一の画像集合を使用する。旧版付きURLのバイト列は変更しない。切戻しは参照マッピングと作品詳細の画像参照をrevertして行う。

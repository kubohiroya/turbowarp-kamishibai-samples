# 市川市国府台の伝承物語　真間の手児奈 のライセンス

Copyright © 2026 Hiroya Kubo.

次のファイルはMozilla Public License 2.0（SPDX: `MPL-2.0`）で提供します。

- 台本`tekona.k4.yml`（伝承を参考にした新しい再話。外部の物語本文は引用していません）
- `project-assets-dsl4.yml`
- `assets/`配下の立ち絵・ポーズ絵・背景・ナレーション用SVG（すべて新規作成した仮素材）
- `../../resources/tekona-workshop/art-versions/`に保存した、仮素材の過去の版のSVG・一覧画像・生成スクリプト
- 本ディレクトリの説明

効果音は、浦島太郎サンプルの`../urashima/assets/sounds/`にある2ファイル（Goal Cheer、Crowd Gasp）を参照します。これらは[`../urashima/LICENSES.md`](../urashima/LICENSES.md)のとおりMPL-2.0です。パッケージにはこの2ファイルの同一バイトとライセンスを同梱します。BGMは使用しません。

`tekona-workshop-4.0.sb3`、`tekona-4.0.sb3`、`tekona-blocks-4.0.sb3`は、上記の素材に、rootの`app-release.json`が固定する
TurboWarp-Kamishibaiの公開Releaseのruntime base（MPL-2.0）を組み合わせた結合物です。
統合されたJavaScriptの冒頭には、各機能拡張ソースの名称、著作権表示、ライセンス表示を保持しています。

`../../resources/tekona-workshop/assistant/`の補助ページと組み立て処理もMPL-2.0です。

ワークショップ当日に参加者がつくる求婚者の絵・セリフ、撮影したポーズの写真、Teachable Machineのプロジェクトとモデルは、
このライセンスの対象外です。扱いは[`resources/tekona-workshop/`](../../resources/tekona-workshop/README.md)の資料に従ってください。

ライセンス全文はリポジトリルートの[`LICENSE`](../../LICENSE)を参照してください。

This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.

- `assets/sakimori-departure.svg`・`assets/ambient/departure-01.svg`〜`departure-16.svg`：既存の版4人物・住居表現を用いて新規に描いた家族の別れの背景（MPL-2.0）。生成元は `resources/tekona-workshop/art-versions/v4-detailed-acting/generator/sakimori-departure.cjs`。

- `assets/ambient/hama-empty-still.svg`：遠浅の浜の背景（版4）から、浜で働く女と子どもを除いたもの（MPL-2.0）。生成元は `resources/tekona-workshop/art-versions/v4-detailed-acting/generator/sea.cjs`（`hama-empty`）と `ambient.cjs`。

- `assets/ambient/mama-well-dusk-still.svg`・`assets/ambient/mama-well-dusk-reeds-01.svg`〜`16.svg`：真間の井の背景（版4）の空を防人の家族の別れと同じ夕暮れの空に替え、海を青暗く、地上と葦を夕闇の色にしたもの（MPL-2.0）。生成元は `resources/tekona-workshop/art-versions/v4-detailed-acting/generator/backdrops.cjs`（`mama-well-dusk`）と `ambient.cjs`。

- `assets/avant-dusk.svg`：アバンタイトル用の夕暮れの入江（MPL-2.0）。生成元は `resources/tekona-workshop/art-versions/v4-detailed-acting/generator/avant-dusk.cjs`。

## BGM

「[Nature](https://pixabay.com/music/ambient-nature-643452/)」「[Soundscape](https://pixabay.com/music/ambient-soundscape-643451/)」 by [BerryDeep](https://pixabay.com/users/berrydeep-54750654/) via Pixabay。両曲には [Pixabay Content License](https://pixabay.com/service/license-summary/) が適用されます。曲の前後の無音を短くした上演用音源を作品に組み込んでいます。音源を単体では配布しません。「Soundscape」の曲ページではYouTubeのContent ID登録が表示されています。[ライセンス証明書](https://pixabay.com/music/643451/license/)

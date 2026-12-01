# TurboWarp SVG Render Cache

[Samples #388](https://github.com/kubohiroya/turbowarp-kamishibai-samples/issues/388) の検証用パッケージ。保存元 SVG には手を加えず、長い上映で蓄積するラスター化用 Canvas、SVG テクスチャ、当たり判定用のピクセルだけを解放する。

## 接続

```js
import { attachSvgRenderCache } from "@kubohiroya/turbowarp-svg-render-cache";

const cache = attachSvgRenderCache(vm.runtime.renderer, {
  budgetBytes: 512 * 1024 * 1024,
  idleMs: 2000,
  sweepMs: 250,
});
cache.stats(); // RGBA 寸法換算。ブラウザや GPU の実使用量ではない。
cache.detach(); // この接続を外す。その後の描画は従来どおり。
```

接続はレンダラーごとに一回。レンダラー本体には変更・追加依存なし。別パッケージが既存の描画・SVG スキン作成／更新・テクスチャ取得にインスタンス単位で接続する。プロトタイプや別のレンダラーには変更を加えない。Samples の公開ビルドでは手児奈の Web 版だけが明示的に接続する。ほかの作品と SB3 は従来のまま。切り戻しは `build-tekona.ts` の接続を外して Web 版の生成記録を再生成する。

**互換性:** 3.13.0 の `@turbowarp/packager` に含まれる `scratch-render` の内部構造（SVG スキン、解像度別の MIP 配列、シルエット）に依存する検証版。バージョン更新時には接続点とデータ構造を再検証する。検証用 HTML 生成コマンドは、対象の構造が一致しないファイルの変換を拒否する。

## キャッシュ

- 描画後に予算を調べ、現在の描画や直近で利用されたものを保護し、それより古いものを最終利用時刻順に解放する。短いアニメーションが再利用している間は保持する。保護対象だけで上限を超える場合は一時超過する。
- 512 MiB／2 秒は手児奈で評価するための**暫定値**。テクスチャごとの RGBA 基底レベル、Canvas、実体化済みシルエットを見積もるが、プロセス常駐量や GPU の割当量の上限ではない。
- 解放時にシルエットの遅延 Canvas 参照も破棄する。次の描画・CPU 当たり判定時には同じ SVG を同じ設定で再生成する。スキン ID、中心座標、元の SVG は保持する。
- ビットマップ、台本、DPR、画質には手を加えない。WebGL コンテキストが失われている間は解放処理を止めるが、復旧自体は行わない。

## 検証

Samples の依存を導入した状態で、リポジトリ直下から実行する。INPUT は既存の単一 HTML、OUTPUT は既存ファイルと異なる名前を指定する。

```sh
node --test packages/turbowarp-svg-render-cache/test/*.test.mjs
p=packages/turbowarp-svg-render-cache
node "$p/bin/verification-html.mjs" INPUT.html OUTPUT.html
node "$p/bin/verify-renderer.mjs" OUTPUT.html
node "$p/bin/verify-tekona.mjs" OUTPUT.html webkit full
node "$p/bin/verify-tekona.mjs" OUTPUT.html webkit history
node "$p/bin/verify-tekona.mjs" INPUT.html webkit baseline
```

`verify-renderer` は共有スキンの保持、実 WebGL テクスチャの削除と再生成、透明画素の当たり判定を実ブラウザーで確認する。 `verify-tekona` は、手児奈の公開版と同じ台本・素材・解像度で比較するローカル検証。実行時間にはブラウザーやデバイスの差がある。iPad 実機の不具合が修正されたかどうかは別途確認する。

### 手児奈の計測結果

変更前後とも、同じ App 4.0.54 世代の公開版 HTML（変更前 SHA-256 `f977e35859385a19481b86005eaeb72ef53e32800d7a0c760ef50921ebe64d71`）から、Mac の WebKit で iPad Pro 横向き、DPR 2 相当の全 17 シーンを上映した。両方とも表示を続けて完走し、WebGL コンテキストの喪失は検出されなかった。

| 終幕の保持量（RGBA 換算） |      未接続 |      接続 |
| ------------------------- | ----------: | --------: |
| ラスター化用 Canvas       | 2,361.9 MiB | 250.9 MiB |
| SVG テクスチャ            | 2,386.9 MiB | 250.9 MiB |

接続版では 290 回解放し、71 回再生成した。容量チェック直前のサンプルの最大値は約 574 MiB、解放処理後は約 512 MiB（Canvas、テクスチャ、シルエットの見積もり合計）。描画関数の実行時間は、単回計測で両方 p95 が 1 ms、p99 が未接続 11 ms／接続 9 ms。実端末のメモリ消費や速度を示すものではない。

同じ WebKit で、巻き戻しが井戸のシーンから生活シーンの開始位置まで戻ることと、緑の旗による再上映で解放済みの背景が再生成されることも確認した。別途、実 WebGL で共有スキンの削除と再生成、透明画素の当たり判定を検証した。iPad 実機は未検証。

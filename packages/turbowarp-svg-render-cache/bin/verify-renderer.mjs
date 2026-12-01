import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { devices, webkit } from "playwright";
import { attachSvgRenderCache } from "../src/index.mjs";

const [input] = process.argv.slice(2);
assert(input, "Usage: node verify-renderer.mjs PACKAGED.html");
const html = await readFile(input);
const server = createServer((req, res) => {
  if (req.url !== "/") return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
});
await new Promise((resolve, reject) =>
  server.once("error", reject).listen(0, "127.0.0.1", resolve),
);
const browser = await webkit.launch().catch((error) => {
  server.close();
  throw error;
});
try {
  const page = await browser.newPage(devices["iPad Pro 11 landscape"]);
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page
    .locator("[data-dsl4-title-action=close]")
    .waitFor({ timeout: 45_000 });
  await page.addScriptTag({
    content: "window.attachForTest = " + attachSvgRenderCache.toString() + ";",
  });
  await page.evaluate(() => {
    window.__twSvgRenderCacheProbe?.detach();
    const renderer = window.Scratch.vm.runtime.renderer;
    const c = { renderer, ms: 0 };
    window.testCache = c;
    c.cache = window.attachForTest(renderer, {
      budgetBytes: 1,
      idleMs: 10,
      sweepMs: 0,
      now: () => c.ms,
    });
    const image =
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" ' +
      'viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" fill="#acf"/></svg>';
    const id = renderer.createSVGSkin(image, [10, 10]);
    c.skin = renderer._allSkins[id];
    c.ids = Array.from({ length: 2 }, () => {
      const drawable = renderer.createDrawable("sprite");
      renderer.updateDrawableSkinId(drawable, id);
      renderer.updateDrawableVisible(drawable, true);
      return drawable;
    });
  });
  await page.waitForFunction(() => window.testCache.skin._svgImageLoaded);
  const result = await page.evaluate(() => {
    const c = window.testCache;
    const { renderer, cache, skin, ids } = c;
    function shape() {
      return [
        Boolean(skin.isTouchingNearest([0.5, 0.5])),
        Boolean(skin.isTouchingNearest([0, 0])),
      ];
    }
    renderer.draw();
    const t = skin.getTexture([100, 100]);
    const originalSvg = skin._svgImage;
    skin.updateSilhouette([100, 100]);
    const before = shape();
    c.ms = 20;
    renderer.updateDrawableVisible(ids[0], false);
    renderer.draw();
    const preserved = renderer.gl.isTexture(t);
    c.ms = 40;
    renderer.updateDrawableVisible(ids[1], false);
    renderer.draw();
    const deleted = !renderer.gl.isTexture(t);
    const released =
      skin._canvas.width === 0 && skin._silhouette._lazyData === null;
    renderer.updateDrawableVisible(ids[0], true);
    renderer._allDrawables[ids[0]].updateCPURenderAttributes();
    const after = shape();
    const regenerated = renderer.gl.isTexture(skin.getTexture([100, 100]));
    return {
      before,
      after,
      preserved,
      deleted,
      released,
      regenerated,
      originalRetained: originalSvg === skin._svgImage,
      stats: cache.stats(),
    };
  });
  assert.deepEqual(result.before, [true, false]);
  assert.deepEqual(result.after, result.before);
  for (const flag of [
    "preserved",
    "deleted",
    "released",
    "regenerated",
    "originalRetained",
  ]) {
    assert.equal(result[flag], true, flag);
  }
  assert(result.stats.regeneratedSkins >= 1);
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
  server.close();
}

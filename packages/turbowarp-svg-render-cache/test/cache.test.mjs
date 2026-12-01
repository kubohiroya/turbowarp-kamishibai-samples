import assert from "node:assert/strict";
import test from "node:test";
import { attachSvgRenderCache } from "../src/index.mjs";

class Silhouette {
  unlazy() {
    if (!this._lazyData) return;
    this._colorData = new Uint8Array(
      this._lazyData.width * this._lazyData.height * 4,
    );
    this._colorData[3] = 255;
    this._lazyData = null;
  }
}

class Skin {
  _svgImage = { original: true };
  _canvas = { width: 300, height: 150 };
  _scaledMIPs = [];
  _silhouette = new Silhouette();
  _largestMIPScale = 0;
  size = [8, 4];
  builds = 0;
  deleted = 0;

  getTexture(index = 8) {
    if (!this._scaledMIPs[index]) {
      this.builds++;
      const scale = 2 ** (index - 8);
      this._canvas.width = this.size[0] * scale;
      this._canvas.height = this.size[1] * scale;
      this._scaledMIPs[index] = { index };
      if (this._largestMIPScale < scale) {
        this._largestMIPScale = scale;
        this._silhouette._lazyData = this._canvas;
      }
    }
    return this._scaledMIPs[index];
  }

  resetMIPs() {
    this.deleted += this._scaledMIPs.filter(Boolean).length;
    this._scaledMIPs.length = 0;
    this._largestMIPScale = 0;
  }

  updateSilhouette() {
    if (!this._largestMIPScale) this.getTexture();
    this._silhouette.unlazy();
  }
}

class Renderer {
  _allSkins = [];
  gl = { isContextLost: () => this.lost };
  lost = false;

  createSVGSkin() {
    return this._allSkins.push(new Skin()) - 1;
  }

  updateSVGSkin(id) {
    this._allSkins[id] = new Skin();
  }

  draw(ids) {
    for (const id of ids) this._allSkins[id]?.getTexture();
    return "draw result";
  }
}

function fixture(options = {}) {
  const renderer = new Renderer();
  let time = 0;
  const cache = attachSvgRenderCache(renderer, {
    now: () => time,
    idleMs: 100,
    sweepMs: 0,
    budgetBytes: 256,
    ...options,
  });
  function draw(timeMs, ...skins) {
    time = timeMs;
    assert.equal(renderer.draw(skins), "draw result");
  }
  return { renderer, cache, draw };
}

test("releases backing canvas, cached silhouette and every texture before regenerating", () => {
  const { renderer, cache, draw } = fixture();
  const a = renderer.createSVGSkin();
  const b = renderer.createSVGSkin();
  const skin = renderer._allSkins[a];
  const originalImage = skin._svgImage;
  draw(0, a);
  const firstSilhouette = skin._silhouette;
  skin.updateSilhouette();
  skin.getTexture(9);
  assert.equal(cache.stats().textureBytes, 640);
  assert.equal(cache.stats().silhouetteBytes, 128);

  draw(101, b);
  assert.equal(skin._svgImage, originalImage);
  assert.equal(skin.deleted, 2);
  assert.deepEqual(skin._canvas, { width: 0, height: 0 });
  assert.notEqual(skin._silhouette, firstSilhouette);
  assert.equal(cache.stats().cachedSkins, 1);
  assert.equal(cache.stats().totalBytes, 256);

  skin.updateSilhouette();
  assert.equal(skin._silhouette._colorData[3], 255);
  assert.equal(cache.stats().regeneratedSkins, 1);
  assert.equal(skin._canvas.width, 8);
});

test("protects current, shared and recent skins even above budget; does not thrash short loops", () => {
  const { renderer, cache, draw } = fixture();
  const ids = [
    renderer.createSVGSkin(),
    renderer.createSVGSkin(),
    renderer.createSVGSkin(),
  ];
  for (let t = 0; t < 400; t += 20) {
    const id = ids[(t / 20) % ids.length];
    draw(t, id, id);
  }
  assert.equal(cache.stats().evictions, 0);
  assert.equal(cache.stats().peakRetainedBytes, 768);
  assert.deepEqual(
    renderer._allSkins.map((s) => s.builds),
    [1, 1, 1],
  );
  draw(600, ids[0], ids[1]);
  assert.equal(cache.stats().evictions, 1);
  assert.equal(cache.stats().cachedSkins, 2);
  assert.equal(cache.stats().totalBytes, 512);
});

test("does not evict on loss, releases oldest first, and drops replaced/destroyed skin records", () => {
  const { renderer, cache, draw } = fixture({ budgetBytes: 512 });
  const [a, b, c] = Array.from({ length: 3 }, () => renderer.createSVGSkin());
  draw(0, a);
  draw(40, b);
  renderer.lost = true;
  draw(160, c);
  assert.equal(cache.stats().evictions, 0);
  renderer.lost = false;
  draw(180, c);
  assert.equal(renderer._allSkins[a].deleted, 1);
  assert.equal(renderer._allSkins[b].deleted, 0);
  const oldB = renderer._allSkins[b];
  renderer.updateSVGSkin(b);
  assert(!Object.hasOwn(oldB, "getTexture"));
  delete renderer._allSkins[c];
  draw(181, b);
  assert.equal(cache.stats().cachedSkins, 1);
});

test("detach restores the renderer and affects no second instance", () => {
  const { renderer, cache } = fixture();
  const other = new Renderer();
  const id = renderer.createSVGSkin();
  assert.equal(other.draw, Renderer.prototype.draw);
  assert.notEqual(renderer.draw, other.draw);
  cache.detach();
  cache.detach();
  assert.equal(renderer.draw, other.draw);
  assert(!Object.hasOwn(renderer, "createSVGSkin"));
  assert(!Object.hasOwn(renderer._allSkins[id], "getTexture"));
  assert.throws(
    () => attachSvgRenderCache(renderer, { budgetBytes: -2 }),
    RangeError,
  );
});

test("supports skins already loaded when the application attaches the package", () => {
  const renderer = new Renderer();
  const a = renderer.createSVGSkin();
  renderer.draw([a]);
  const cache = attachSvgRenderCache(renderer);
  assert.equal(cache.stats().cachedSkins, 1);
  assert.equal(cache.stats().totalBytes, 256);
  cache.detach();
});

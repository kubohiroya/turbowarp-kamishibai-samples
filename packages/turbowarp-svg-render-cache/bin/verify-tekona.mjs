import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { chromium, devices, webkit } from "playwright";

const [input, engine = "webkit", mode = "full"] = process.argv.slice(2);
assert(
  input &&
    ["webkit", "chromium"].includes(engine) &&
    ["full", "baseline", "history"].includes(mode),
  "Usage: node verify-tekona.mjs INPUT.html [webkit|chromium] [full|baseline|history]",
);
const html = await readFile(input);
const server = createServer((req, res) => {
  if (req.url !== "/") return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
});
await new Promise((resolve, reject) =>
  server.once("error", reject).listen(0, "127.0.0.1", resolve),
);
const browser = await (engine === "webkit" ? webkit : chromium)
  .launch()
  .catch((error) => {
    server.close();
    throw error;
  });
try {
  const page = await browser.newPage({
    ...devices["iPad Pro 11 landscape"],
    locale: "ja-JP",
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("requestfailed", (request) =>
    errors.push(request.url() + " " + request.failure()?.errorText),
  );
  page.on("console", (message) => {
    if (message.type() === "error")
      console.error("browser:", message.text().slice(0, 250));
  });
  await page.goto("http://127.0.0.1:" + server.address().port);
  const start = page.locator("[data-dsl4-title-action=close]");
  await start.waitFor({ timeout: 45_000 });

  await page.evaluate((mode) => {
    const vm = window.Scratch.vm;
    const renderer = vm.runtime.renderer;
    if (mode !== "baseline" && !window.__twSvgRenderCacheProbe)
      throw new Error("Missing cache");
    const canvas = renderer.gl.canvas;
    let losses = 0;
    canvas.addEventListener("webglcontextlost", () => {
      losses++;
    });
    const durations = [];
    const draw = renderer.draw;
    renderer.draw = function (...args) {
      const start = performance.now();
      const value = draw.apply(this, args);
      durations.push(performance.now() - start);
      return value;
    };
    const key =
      "kubohiroyakamishibai4_kubohiroyakamishibairuntime4__runtimeDiagnosticsReporter";
    window.readVerification = () => {
      const { sceneId, actionIndex, status } = JSON.parse(
        vm.runtime._primitives[key]({}, {}),
      ).runtime;
      const cache = window.__twSvgRenderCacheProbe?.stats();
      const backdrop =
        renderer._allDrawables[vm.runtime.getTargetForStage().drawableID]
          ?._skin;
      let baseline;
      if (!cache) {
        baseline = { canvasBytes: 0, textureBytes: 0, silhouetteBytes: 0 };
        for (const skin of renderer._allSkins) {
          if (!skin?._svgImage || !skin._scaledMIPs.some(Boolean)) continue;
          baseline.canvasBytes += skin._canvas.width * skin._canvas.height * 4;
          baseline.silhouetteBytes +=
            skin._silhouette._colorData?.byteLength ?? 0;
          skin._scaledMIPs.forEach((texture, i) => {
            if (texture)
              baseline.textureBytes +=
                Math.floor(skin.size[0] * 2 ** (i - 8)) *
                Math.floor(skin.size[1] * 2 ** (i - 8)) *
                4;
          });
        }
      }
      return {
        sceneId,
        actionIndex,
        status,
        cache,
        baseline,
        losses,
        lost: renderer.gl.isContextLost(),
        runtimeError:
          document.querySelector("[data-dsl4-runtime-error=true]")?.style
            .display === "flex",
        backdrop: backdrop?.id,
        backdropCached: backdrop?._scaledMIPs?.some(Boolean),
      };
    };
    window.verificationFrameTimes = () => {
      const sorted = durations.toSorted((a, b) => a - b);
      return {
        samples: sorted.length,
        p50: sorted[Math.floor(sorted.length * 0.5)],
        p95: sorted[Math.floor(sorted.length * 0.95)],
        p99: sorted[Math.floor(sorted.length * 0.99)],
      };
    };
    window.verifyKey = (key) => {
      const ev = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        code: key,
        key,
      });
      canvas.dispatchEvent(ev);
      canvas.dispatchEvent(
        new KeyboardEvent("keyup", { bubbles: true, code: key, key }),
      );
      return ev.defaultPrevented;
    };
  }, mode);

  await start.click();
  const scenes = new Set();
  let finished = false;
  let rewound = false;
  let replayed = false;
  let waitedAfterRewind = 0;
  for (
    const startTime = performance.now();
    performance.now() - startTime < 420_000;
  ) {
    await page.waitForTimeout(820);
    const result = await page.evaluate(() => window.readVerification());
    console.log(JSON.stringify(result));
    assert.deepEqual(errors, []);
    assert(
      !result.runtimeError && !result.lost && !result.losses,
      "Rendering or runtime error",
    );
    if (result.sceneId) scenes.add(result.sceneId);
    if (
      mode === "history" &&
      !rewound &&
      result.cache.evictions > 0 &&
      result.sceneId === "well" &&
      result.actionIndex >= 35
    ) {
      // The first ArrowUp goes to the start of the current scene.
      assert(await page.evaluate(() => window.verifyKey("ArrowUp")));
      await page.waitForFunction(() => {
        const state = window.readVerification();
        return (
          state.status === "paused" &&
          state.actionIndex === 0 &&
          state.sceneId === "well"
        );
      });
      assert(await page.evaluate(() => window.verifyKey("ArrowUp")));
      await page.waitForFunction(
        () => window.readVerification().sceneId === "kurashi",
      );
      rewound = true;
    } else if (
      mode === "history" &&
      rewound &&
      !replayed &&
      result.backdropCached
    ) {
      assert.equal(result.sceneId, "kurashi");
      // History pauses before action zero. The backdrop is allowed to remain
      // on the last frame; the stage action of kurashi hasn't run yet.
      assert.equal(result.status, "paused");
      assert.equal(result.actionIndex, 0);
      const beforeRestart = result.cache.regeneratedSkins;
      // Reuse the same VM and renderer rather than reloading the HTML.
      await page.evaluate(() => window.Scratch.vm.greenFlag());
      await start.waitFor({ timeout: 20_000 });
      await start.click();
      await page.waitForFunction((beforeRestart) => {
        const state = window.readVerification();
        return (
          state.sceneId === "avant" &&
          state.status === "running" &&
          state.backdropCached &&
          state.cache.regeneratedSkins > beforeRestart
        );
      }, beforeRestart);
      const restarted = await page.evaluate(() => window.readVerification());
      assert.deepEqual(errors, []);
      assert(!restarted.lost && !restarted.losses && !restarted.runtimeError);
      console.log("RESTART", JSON.stringify(restarted));
      replayed = true;
      break;
    } else if (rewound && ++waitedAfterRewind > 12) {
      throw new Error("Expected earlier scene to be drawn after rewinding");
    }
    if (result.status === "finished") {
      finished = true;
      if (mode !== "baseline") {
        assert(result.cache.evictions > 0);
        assert(result.cache.totalBytes < 800 * 1024 ** 2);
      }
      break;
    }
  }
  if (mode === "history") assert(rewound && replayed);
  else
    assert(finished && scenes.size === 17, "Expected all 17 scenes to finish");
  console.log(
    "SUMMARY",
    JSON.stringify({
      finished,
      scenes: [...scenes],
      rewound,
      replayed,
      durations: await page.evaluate(() => window.verificationFrameTimes()),
    }),
  );
} finally {
  await browser.close();
  server.close();
}

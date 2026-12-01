import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const command = fileURLToPath(
  new URL("../bin/verification-html.mjs", import.meta.url),
);

test("verification build appends only the binding, and never overwrites an existing file", () => {
  const dir = mkdtempSync(join(tmpdir(), "tw-svg-cache-"));
  try {
    const input = join(dir, "before.html");
    const output = join(dir, "after.html");
    const markers = [
      "window.scaffolding = scaffolding;",
      "createSVGSkin(e,t){",
      "updateSVGSkin(e,t,n){",
      "this._scaledMIPs=[],this._largestMIPScale=0",
      "i=Math.pow(2,r-8)",
      "this._silhouette.update(s)",
      "r.createTexture(this._renderer.gl,o)",
    ];
    const prefix = "<html><body><!--" + markers.join("\n") + "-->手児奈\n";
    const suffix = "</body>\n</html>\n";
    const fixture = prefix + suffix;
    writeFileSync(input, fixture);
    const run = (from = input, to = output) =>
      spawnSync(process.execPath, [command, from, to], { encoding: "utf8" });
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    const produced = readFileSync(output, "utf8");
    assert(produced.startsWith(prefix + "<script>"));
    assert(produced.endsWith(suffix));
    assert.match(
      produced,
      /window\.__twSvgRenderCacheProbe = attachSvgRenderCache\(renderer\)/u,
    );
    assert.equal(readFileSync(input, "utf8"), fixture);
    assert.notEqual(run().status, 0);
    assert.notEqual(run(input, input).status, 0);
    assert.notEqual(run(output, join(dir, "second.html")).status, 0);
    writeFileSync(input, "<html><body>unknown version</body></html>");
    const incompatible = run(input, join(dir, "unknown.html"));
    assert.notEqual(incompatible.status, 0);
    assert.match(incompatible.stderr, /supported scratch-render layout/u);
    assert.equal(readFileSync(output, "utf8"), produced);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

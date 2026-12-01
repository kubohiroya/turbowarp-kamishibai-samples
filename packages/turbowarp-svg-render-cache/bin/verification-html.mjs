#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { attachSvgRenderCache } from "../src/index.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output || process.argv.length !== 4) {
  console.error("Usage: node verification-html.mjs INPUT.html NEW-OUTPUT.html");
  process.exit(2);
}
const html = await readFile(input, "utf8");
const end = /<\/body>\s*<\/html>\s*$/iu.exec(html);
const required = [
  "window.scaffolding = scaffolding;",
  "createSVGSkin(e,t){",
  "updateSVGSkin(e,t,n){",
  "this._scaledMIPs=[],this._largestMIPScale=0",
  "i=Math.pow(2,r-8)",
  "this._silhouette.update(s)",
  "r.createTexture(this._renderer.gl,o)",
];
if (
  !end ||
  required.some((marker) => !html.includes(marker)) ||
  html.includes("__twSvgRenderCacheProbe")
) {
  throw new Error(
    "Expected an unmodified Packager 3.13.0 HTML with the supported scratch-render layout",
  );
}
// Only the verification output is changed. Do not change existing HTML or
// default build/Pages outputs. Bundle the separate adapter as a local script.
const script =
  "<script>\n(() => {\n" +
  attachSvgRenderCache.toString() +
  `
  const renderer = window.scaffolding?.vm?.runtime?.renderer;
  window.__twSvgRenderCacheProbe = attachSvgRenderCache(renderer);
})();\n</script>\n`;
await writeFile(
  output,
  html.slice(0, end.index) + script + html.slice(end.index),
  { flag: "wx" },
);

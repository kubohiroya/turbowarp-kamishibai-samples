#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { bindSvgRenderCacheToHtml } from "../src/packaged-html.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output || process.argv.length !== 4) {
  console.error("Usage: node verification-html.mjs INPUT.html NEW-OUTPUT.html");
  process.exit(2);
}
const html = await readFile(input, "utf8");
await writeFile(output, bindSvgRenderCacheToHtml(html), { flag: "wx" });

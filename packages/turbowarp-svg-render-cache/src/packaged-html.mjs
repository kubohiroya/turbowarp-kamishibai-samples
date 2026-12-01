import { attachSvgRenderCache } from "./index.mjs";

export function bindSvgRenderCacheToHtml(html) {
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
  // Bundle the separate adapter only for the caller that explicitly opts in.
  // The original Packager scripts and payload are not rewritten.
  const script =
    "<script>\n(() => {\n" +
    attachSvgRenderCache.toString() +
    `
    const renderer = window.scaffolding?.vm?.runtime?.renderer;
    try {
      const cache = attachSvgRenderCache(renderer);
      window.__twSvgRenderCacheProbe = cache;
    } catch (error) {
      console.warn("SVG render cache was not attached.", error);
    }
  })();\n</script>\n`;
  return html.slice(0, end.index) + script + html.slice(end.index);
}

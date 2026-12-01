/**
 * Opt-in adapter for scratch-render as shipped in Packager 3.13.0.
 * No patches to the renderer source or process-wide prototypes. Keep this
 * function self-contained: the verification HTML embeds its source verbatim.
 */
export function attachSvgRenderCache(
  renderer,
  {
    budgetBytes = 512 * 1024 * 1024,
    idleMs = 2000,
    sweepMs = 250,
    now = () => performance.now(),
  } = {},
) {
  if (
    !Number.isSafeInteger(budgetBytes) ||
    budgetBytes < 1 ||
    !Number.isFinite(idleMs) ||
    idleMs < 0 ||
    !Number.isFinite(sweepMs) ||
    sweepMs < 0
  ) {
    throw new RangeError("Invalid SVG render cache budget or interval");
  }
  if (
    !renderer ||
    !Array.isArray(renderer._allSkins) ||
    !["draw", "createSVGSkin", "updateSVGSkin"].every(
      (key) => typeof renderer[key] === "function",
    ) ||
    typeof renderer.gl?.isContextLost !== "function"
  ) {
    throw new TypeError("Unsupported scratch-render adapter");
  }

  const entries = new Map();
  const rendererHooks = [];
  let nextSweep = -Infinity;
  let sweeps = 0;
  let evictions = 0;
  let regeneratedSkins = 0;
  let frame = 0;
  let drawDepth = 0;
  let detached = false;
  let peakBytes = 0;
  let peakRetainedBytes = 0;
  let rebuildMs = 0;

  // Restore property ownership too: the usual methods are inherited.
  function hook(object, key, wrap) {
    const original = object[key];
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    const wrapper = wrap(original);
    object[key] = wrapper;
    return () => {
      if (object[key] !== wrapper) return;
      if (descriptor) Object.defineProperty(object, key, descriptor);
      else delete object[key];
    };
  }

  function supportsSkin(skin) {
    return Boolean(
      skin?._svgImage &&
      skin._canvas &&
      Array.isArray(skin._scaledMIPs) &&
      skin._silhouette &&
      typeof skin._silhouette.unlazy === "function" &&
      ["getTexture", "resetMIPs", "updateSilhouette"].every(
        (key) => typeof skin[key] === "function",
      ),
    );
  }

  function observe(id) {
    const skin = renderer._allSkins[id];
    const previous = entries.get(id);
    if (previous?.skin === skin) return;
    if (previous) {
      previous.unhook();
      entries.delete(id);
    }
    if (!supportsSkin(skin)) return;
    const entry = {
      skin,
      frame: -1,
      last: now(),
      evicted: false,
      unhook: () => {},
    };
    entry.unhook = hook(
      skin,
      "getTexture",
      (original) =>
        function (...args) {
          const started = now();
          entry.last = started;
          entry.frame = frame;
          const result = original.apply(this, args);
          if (entry.evicted && this._scaledMIPs.some(Boolean)) {
            entry.evicted = false;
            regeneratedSkins++;
            rebuildMs += now() - started;
          }
          return result;
        },
    );
    entries.set(id, entry);
  }

  function estimate(skin) {
    const [width, height] = skin.size;
    let textureBytes = 0;
    // Scratch-render stores a base-level texture per power-of-two SVG scale.
    // The backing canvas dimensions used for the upload are integers.
    skin._scaledMIPs.forEach((texture, index) => {
      if (!texture) return;
      const scale = 2 ** (index - 8);
      textureBytes +=
        Math.floor(width * scale) * Math.floor(height * scale) * 4;
    });
    const canvasBytes =
      textureBytes > 0 || skin._largestMIPScale > 0
        ? skin._canvas.width * skin._canvas.height * 4
        : 0;
    const silhouetteBytes = skin._silhouette._colorData?.byteLength ?? 0;
    // _lazyData points at the existing canvas; it is not a third copy.
    return {
      canvasBytes,
      textureBytes,
      silhouetteBytes,
      totalBytes: canvasBytes + textureBytes + silhouetteBytes,
    };
  }

  function evict(entry) {
    const skin = entry.skin;
    // resetMIPs deletes textures and resets _largestMIPScale. Replacing the
    // silhouette first drops its lazy canvas reference and any materialized
    // pixels. SVG updateSilhouette() will rebuild on next CPU hit-test;
    // getTexture() does so on the normal render path.
    skin._silhouette = new skin._silhouette.constructor();
    skin.resetMIPs();
    skin._canvas.width = 0;
    skin._canvas.height = 0;
    entry.evicted = true;
    evictions++;
  }

  function currentStats() {
    const stats = {
      canvasBytes: 0,
      textureBytes: 0,
      silhouetteBytes: 0,
      totalBytes: 0,
      cachedSkins: 0,
    };
    for (const [id, { skin }] of entries) {
      if (renderer._allSkins[id] !== skin) continue;
      const sizes = estimate(skin);
      for (const key of [
        "canvasBytes",
        "textureBytes",
        "silhouetteBytes",
        "totalBytes",
      ]) {
        stats[key] += sizes[key];
      }
      if (sizes.totalBytes > 0) stats.cachedSkins++;
    }
    return stats;
  }

  function sweep(time) {
    if (renderer.gl.isContextLost()) return;
    sweeps++;
    let total = 0;
    const candidates = [];
    for (const [id, entry] of entries) {
      if (renderer._allSkins[id] !== entry.skin) {
        entry.unhook();
        entries.delete(id);
        continue;
      }
      const { totalBytes } = estimate(entry.skin);
      total += totalBytes;
      if (
        totalBytes > 0 &&
        entry.frame !== frame &&
        time - entry.last >= idleMs
      ) {
        candidates.push({ entry, totalBytes });
      }
    }
    peakBytes = Math.max(peakBytes, total);
    if (total > budgetBytes) {
      candidates.sort(
        (a, b) => a.entry.last - b.entry.last || a.entry.frame - b.entry.frame,
      );
      for (const { entry, totalBytes } of candidates) {
        if (total <= budgetBytes) break;
        evict(entry);
        total -= totalBytes;
      }
    }
    peakRetainedBytes = Math.max(peakRetainedBytes, total);
  }

  function detach() {
    if (detached) return;
    detached = true;
    for (const undo of rendererHooks.reverse()) undo();
    for (const { unhook } of entries.values()) unhook();
    entries.clear();
  }

  try {
    renderer._allSkins.forEach((_, id) => observe(id));
    rendererHooks.push(
      hook(
        renderer,
        "createSVGSkin",
        (original) =>
          function (...args) {
            const id = original.apply(this, args);
            observe(id);
            return id;
          },
      ),
    );
    rendererHooks.push(
      hook(
        renderer,
        "updateSVGSkin",
        (original) =>
          function (id, ...args) {
            const result = original.call(this, id, ...args);
            observe(id);
            return result;
          },
      ),
    );
    rendererHooks.push(
      hook(
        renderer,
        "draw",
        (original) =>
          function (...args) {
            const outer = drawDepth++ === 0;
            if (outer) frame++;
            try {
              const result = original.apply(this, args);
              if (outer) {
                const time = now();
                if (time >= nextSweep) {
                  nextSweep = time + sweepMs;
                  sweep(time);
                }
              }
              return result;
            } finally {
              drawDepth--;
            }
          },
      ),
    );
  } catch (error) {
    detach();
    throw error;
  }

  return Object.freeze({
    stats: () => ({
      ...currentStats(),
      budgetBytes,
      peakBytes,
      peakRetainedBytes,
      sweeps,
      evictions,
      regeneratedSkins,
      rebuildMs,
      framesObserved: frame,
    }),
    detach,
  });
}

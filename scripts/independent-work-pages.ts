import assert from 'node:assert/strict';
import thumbnails from '../site/work-thumbnails.json' with {type: 'json'};
import pages from '../site/independent-work-pages.json' with {type: 'json'};

const detailPages = new Map([
  ['stories/urashima/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-urashima/'],
  ['stories/my-urashima/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-my-urashima/'],
  ['stories/tutorial/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-earthquake/'],
  ['stories/tekona/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-tekona/'],
  ['stories/lighthouse/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-lighthouse/'],
  ['stories/manju-kowai/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-manju-kowai/'],
  ['stories/audio-playback/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-audio-playback/'],
  ['stories/three-visits/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-three-visits/'],
  ['stories/editor-guide/', 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-editor-guide/'],
]);

/** Resolve distribution links while keeping the old Samples paths available. */
export function independentWorkHref(href: string): string {
  const entry = Object.entries(pages).find(([prefix]) => href.startsWith(prefix));
  return entry ? new URL(href.slice(entry[0].length), entry[1]).href : href;
}

/** Resolve catalog titles to the work's detail page, preserving section links. */
export function independentWorkDetailHref(href: string): string {
  const [pathname = href] = href.split('#', 1);
  const delivery = pages[pathname as keyof typeof pages];
  if (delivery?.endsWith('/latest/')) return delivery + href.slice(pathname.length);
  const detail = detailPages.get(pathname);
  return detail ? detail + href.slice(pathname.length) : independentWorkHref(href);
}

/** Resolve current gallery media independently from immutable work editions. */
export function independentWorkThumbnailHref(href: string): string {
  const entry = Object.entries(thumbnails).find(([prefix]) => href.startsWith(prefix));
  if (!entry) return href;
  const [prefix, media] = entry;
  const filename = href.slice(prefix.length);
  assert.match(filename, /^(?:card-scenes\.gif|card-scenes\/\d{2}\.webp)$/u);
  if ('manifestSha256' in media) {
    assert.match(media.manifestSha256, /^[a-f0-9]{64}$/u);
    assert.equal(media.publicUrl, `${detailPages.get(prefix)}media/card-scenes-${media.manifestSha256.slice(0, 16)}/`);
  } else {
    const latest = independentWorkHref(prefix);
    assert(latest.endsWith('/latest/'), 'Moving gallery URLs require a latest work page.');
    assert.equal(media.publicUrl, new URL('gallery/', latest).href);
    assert.equal(media.captureUrl, new URL('web/', latest).href);
  }
  return new URL(filename, media.publicUrl).href;
}

/** Only allow media explicitly pinned to a work's own publication origin. */
export function isIndependentWorkThumbnailHref(href: string): boolean {
  return Object.keys(thumbnails).some(prefix => {
    const filename = href.slice(href.lastIndexOf('/card-scenes') + 1);
    if (!/^(?:card-scenes\.gif|card-scenes\/0[1-4]\.webp)$/u.test(filename)) return false;
    return independentWorkThumbnailHref(prefix + filename) === href;
  });
}

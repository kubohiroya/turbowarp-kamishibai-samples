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
  const detail = detailPages.get(pathname);
  return detail ? detail + href.slice(pathname.length) : independentWorkHref(href);
}

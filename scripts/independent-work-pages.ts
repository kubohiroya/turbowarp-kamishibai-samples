import pages from '../site/independent-work-pages.json' with {type: 'json'};

/** Resolve distribution links while keeping the old Samples paths available. */
export function independentWorkHref(href: string): string {
  const entry = Object.entries(pages).find(([prefix]) => href.startsWith(prefix));
  return entry ? new URL(href.slice(entry[0].length), entry[1]).href : href;
}

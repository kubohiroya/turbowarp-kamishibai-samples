import {existsSync} from 'node:fs';
import pages from '../site/independent-work-pages.json' with {type: 'json'};

/** Resolve distribution links while keeping the old Samples paths available. */
export function independentWorkHref(href: string): string {
  const entry = Object.entries(pages).find(([prefix]) => href.startsWith(prefix));
  return entry ? new URL(href.slice(entry[0].length), entry[1]).href : href;
}

/** Compatibility files continue to be frozen if the catalog rolls a link back. */
export function hasWorkCompatibilitySnapshot(href: string): boolean {
  const story = /^stories\/([a-z0-9-]+)\//u.exec(href)?.[1];
  return story !== undefined && existsSync(new URL(
    `../compat/independent-work-pages/${story}/index.html`, import.meta.url,
  ));
}

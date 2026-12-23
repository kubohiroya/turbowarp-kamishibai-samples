import assert from 'node:assert/strict';
import {copyFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';

import {replaceSiteHeader, SITE_SHELL_CSS_URL} from '@kubohiroya/turbowarp-plus-site-header/kamishibai';
import {renderRootIndex} from './catalog-render.ts';
import {independentWorkHref} from './independent-work-pages.ts';
import {publishUrashimaModels} from './urashima-compat.ts';
import {readWorksCatalog} from './works-catalog.ts';

const root = path.resolve(import.meta.dirname, '..');
const site = path.join(root, 'site');
const temporaryRoot = path.join(root, '.tmp');
const output = path.join(root, 'dist');

/**
 * Point the site's own documents at the works' publications.
 *
 * The catalog kept the works' files at their old paths until each work moved to its own
 * repository. Only legacy pose assets remain, so a `../stories/…` link in a document this repository still
 * publishes resolves through the same pin the catalog's links use.
 */
function resolveWorkLinks(document: string): string {
  return document.replaceAll(/href="\.\.\/(stories\/[^"]+)"/gu, (_match, href: string) => {
    const resolved = independentWorkHref(href);
    assert.notEqual(resolved, href, `No independent work publication for ${href}.`);
    return `href="${resolved}"`;
  });
}

const works = await readWorksCatalog(path.join(site, 'works.json'));

await mkdir(temporaryRoot, {recursive: true});
const stage = await mkdtemp(path.join(temporaryRoot, 'catalog-'));
try {
  await mkdir(path.join(stage, 'licenses'), {recursive: true});
  await Promise.all([
    publishUrashimaModels(site, stage),
    cp(path.join(site, 'resources'), path.join(stage, 'resources'), {recursive: true}),
    ...['favicon.png', 'favicon.source.json', 'works.schema.json', 'CARD_SCENES.md',
      'independent-work-pages.json', 'work-thumbnails.json'].map(name =>
      copyFile(path.join(site, name), path.join(stage, name))),
    ...['LICENSE', 'WORKS_POLICY.md'].map(name =>
      copyFile(path.join(root, name), path.join(stage, name))),
    readFile(path.join(site, 'licenses/index.html'), 'utf8').then(document =>
      writeFile(path.join(stage, 'licenses/index.html'), replaceSiteHeader(resolveWorkLinks(document), {
        site: 'turbowarp-kamishibai-samples', pathname: '/turbowarp-kamishibai-samples/licenses/', assetBase: '../',
      }))),
    writeFile(path.join(stage, '.nojekyll'), ''),
    writeFile(path.join(stage, 'index.html'), renderRootIndex(works)),
    writeFile(path.join(stage, 'works.json'), `${JSON.stringify(works, null, 2)}\n`),
    writeFile(path.join(stage, 'site-shell.css'),
      `${await readFile(SITE_SHELL_CSS_URL, 'utf8')}\n${await readFile(path.join(site, 'editor-button.css'), 'utf8')}`),
  ]);
  await rm(output, {recursive: true, force: true});
  await rename(stage, output);
} finally {
  await rm(stage, {recursive: true, force: true});
}
console.log('Built the catalog from its own sources.');

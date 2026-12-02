import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {access, copyFile, cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';

import {SITE_SHELL_CSS_URL} from '@kubohiroya/turbowarp-kamishibai-site-navigation';
import legacy from '../site/legacy-publication.json' with {type: 'json'};
import {renderRootIndex} from './catalog-render.ts';
import type {MyUrashimaDsl4Manifest, SiteManifest} from './site-manifest.ts';
import {readTutorialStoryConfig} from './story-config.ts';
import {readWorksCatalog, validateWorksCatalog} from './works-catalog.ts';

const root = path.resolve(import.meta.dirname, '..');
const site = path.join(root, 'site');
const temporaryRoot = path.join(root, '.tmp');
const snapshotRoot = path.join(temporaryRoot, 'legacy-publication');
const output = path.join(root, 'dist');

type Snapshot = {
  samplesSourceCommit: string;
  files: Record<string, {size: number; sha256: string}>;
};

async function checkoutLegacyPublication(): Promise<string> {
  await mkdir(temporaryRoot, {recursive: true});
  try {
    await access(snapshotRoot);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    execFileSync('git', ['clone', '--single-branch', '--depth', '1', '--branch', legacy.ref,
      legacy.repository, snapshotRoot], {stdio: 'inherit'});
  }
  const commit = execFileSync('git', ['-C', snapshotRoot, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  assert.equal(commit, legacy.commit, 'The legacy publication checkout differs from its pin.');
  return path.join(snapshotRoot, 'public');
}

async function verifyLegacyPublication(source: string): Promise<void> {
  const contents = await readFile(path.join(snapshotRoot, 'snapshot.json'));
  const snapshotPath = 'HEAD:snapshot.json';
  const committed = execFileSync('git', ['-C', snapshotRoot, 'show', snapshotPath]);
  assert(contents.equals(committed), 'The legacy publication manifest differs from its pin.');
  const snapshot = JSON.parse(contents.toString('utf8')) as Snapshot;
  assert.equal(snapshot.samplesSourceCommit, legacy.samplesSourceCommit);
  const files = new Set(Object.keys(snapshot.files));
  for (const entry of await readdir(source, {recursive: true, withFileTypes: true})) {
    if (entry.isDirectory()) continue;
    assert(entry.isFile(), 'The legacy publication may contain only regular files.');
    const absolute = path.join(entry.parentPath, entry.name);
    const relative = path.relative(source, absolute).split(path.sep).join('/');
    assert(files.delete(relative), `Unexpected legacy publication file: ${relative}`);
    const bytes = await readFile(absolute);
    const expected = snapshot.files[relative]!;
    assert.equal(bytes.length, expected.size, relative);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected.sha256, relative);
  }
  assert.equal(files.size, 0, `Missing legacy files: ${[...files].join(', ')}`);
}

const snapshot = await checkoutLegacyPublication();
await verifyLegacyPublication(snapshot);
const [catalog, tutorial, urashima, myUrashima] = await Promise.all([
  readWorksCatalog(path.join(site, 'works.json')),
  readTutorialStoryConfig(path.join(root, 'stories/tutorial'), path.join(root, 'compat/independent-work-pages')),
  readFile(path.join(snapshot, 'stories/urashima/manifest.json'), 'utf8').then(
    contents => JSON.parse(contents) as SiteManifest),
  readFile(path.join(snapshot, 'stories/my-urashima/dsl4-manifest.json'), 'utf8').then(
    contents => JSON.parse(contents) as MyUrashimaDsl4Manifest),
]);
const works = tutorial.publication.enabled
  ? validateWorksCatalog({...catalog, works: [...catalog.works, tutorial.work]})
  : catalog;

const stage = await mkdtemp(path.join(temporaryRoot, 'catalog-'));
try {
  await cp(snapshot, stage, {recursive: true});
  await Promise.all([
    ...['favicon.png', 'favicon.source.json', 'works.schema.json', 'CARD_SCENES.md',
      'independent-work-pages.json'].map(name => copyFile(path.join(site, name), path.join(stage, name))),
    ...['LICENSE', 'WORKS_POLICY.md'].map(name => copyFile(path.join(root, name), path.join(stage, name))),
    writeFile(path.join(stage, '.nojekyll'), ''),
    writeFile(path.join(stage, 'index.html'), renderRootIndex(urashima, myUrashima, works)),
    writeFile(path.join(stage, 'works.json'), `${JSON.stringify(works, null, 2)}\n`),
    writeFile(path.join(stage, 'site-shell.css'),
      `${await readFile(SITE_SHELL_CSS_URL, 'utf8')}\n${await readFile(path.join(site, 'editor-button.css'), 'utf8')}`),
  ]);
  await rm(output, {recursive: true, force: true});
  await rename(stage, output);
} finally {
  await rm(stage, {recursive: true, force: true});
}
console.log('Built the catalog using its verified legacy publication.');

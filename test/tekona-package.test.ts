import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

import {tekonaPackageRoot, tekonaStoryRoot, tekonaSoundRoot, tekonaWorkshopRoot} from 'turbowarp-kamishibai-samples-tekona';
import {test} from 'vitest';

import {renderComposePage} from '../scripts/build-tekona.ts';
import {readStoryArtifactRecords} from '../scripts/story-artifact-records.ts';

test('Tekona package owns the inputs while release artifact paths stay stable', async () => {
  const root = path.resolve(import.meta.dirname, '..');
  const lock = JSON.parse(await readFile(path.join(tekonaStoryRoot, 'dsl4-artifacts.lock.json'), 'utf8'));
  const release = JSON.parse(await readFile(path.join(root, 'sb3-assets.json'), 'utf8'));
  const artifactRecords = await readStoryArtifactRecords(root);
  for (const output of Object.values(lock.outputs) as {path: string; size: number; sha256: string}[]) {
    const publishedPath = `stories/tekona/${output.path}`;
    const record = artifactRecords.get(publishedPath);
    assert.equal(record?.size, output.size);
    assert.equal(record?.sha256, output.sha256);
    assert.equal(release.files.find(({path}: {path: string}) => path === publishedPath)?.sha256, output.sha256);
  }
  for (const source of lock.sources as {path: string; size: number; sha256: string}[]) {
    const base = source.path.startsWith('resources/') || source.path === 'source-modules.js'
      ? tekonaPackageRoot : tekonaStoryRoot;
    const bytes = await readFile(path.join(base, source.path));
    assert.equal(bytes.length, source.size, source.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256, source.path);
  }
  await readFile(path.join(tekonaSoundRoot, 'sounds/12e6c84f065d6a8b651e8fbb4b246e2a.mp3'));
  await readFile(path.join(tekonaSoundRoot, 'sounds/72a029d02f38062e3d3eecc5605b2289.mp3'));
  assert.equal(await renderComposePage(), await readFile(path.join(tekonaWorkshopRoot, 'assistant/compose.html'), 'utf8'));
});

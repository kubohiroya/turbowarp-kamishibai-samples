import assert from 'node:assert/strict';
import {cp, mkdtemp, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'vitest';
import {publishUrashimaModels} from '../scripts/urashima-compat.ts';

test('keeps only the original nine files at the URLs baked into Urashima', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'catalog-pose-'));
  try {
    const source = path.join(root, 'compat/urashima-pose-models');
    await cp('site/compat/urashima-pose-models', source, {recursive: true});
    const stage = path.join(root, 'stage');
    await publishUrashimaModels(root, stage);
    const models = path.join(stage, 'stories/urashima/pose-models');
    assert.deepEqual((await readdir(models)).sort(), ['1and2', '3and4', '6and7']);
    for (const group of await readdir(models)) {
      const weights = group === '1and2' ? 'model.weights.bin' : 'weights.bin';
      assert.deepEqual((await readdir(path.join(models, group))).sort(), ['metadata.json', 'model.json', weights]);
    }
    await writeFile(path.join(source, '3and4/weights.bin'), 'corrupt');
    await assert.rejects(publishUrashimaModels(root, path.join(root, 'bad')), /3and4\/weights.bin/u);
    await rm(path.join(source, '3and4/weights.bin'));
    await assert.rejects(publishUrashimaModels(root, path.join(root, 'missing')), /Unexpected legacy/u);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

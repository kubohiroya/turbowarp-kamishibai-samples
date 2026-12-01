import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {test} from 'vitest';

import {
  urashima3Directory,
  urashima4Directory,
  urashimaPublicationSources,
  urashimaPublicConfig,
} from '../scripts/urashima-packages.ts';

test('Urashima keeps separately owned editions and the historical distribution surface', async () => {
  const [legacy, modern] = await Promise.all([urashima3Directory, urashima4Directory].map((root) =>
    readFile(path.join(root, 'sample.config.json'), 'utf8').then(JSON.parse)));
  assert.equal(legacy.builder.version, '3.2.5');
  assert(!Object.hasOwn(legacy, 'dsl4'));
  assert.equal(modern.dsl4.output, 'urashima-4.0.sb3');
  assert(!Object.hasOwn(modern, 'builder'));

  assert.deepEqual(JSON.parse(await urashimaPublicConfig()), {...legacy, ...modern});
  const files = await urashimaPublicationSources();
  assert.equal(files.get('source.txt'), path.join(urashima3Directory, 'source.txt'));
  assert.equal(files.get('urashima.k4.yml'), path.join(urashima4Directory, 'urashima.k4.yml'));
  assert(files.has('card-scenes.gif'));
  assert(files.has('pose-models/3and4/metadata.json'));
  assert(!files.has('package.json'));
});

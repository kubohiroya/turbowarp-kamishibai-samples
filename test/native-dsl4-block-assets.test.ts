import {urashima4Directory} from '../scripts/urashima-packages.ts';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {webcrypto} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {test} from 'vitest';
import {parse} from 'yaml';
import {strFromU8, unzipSync} from 'fflate';
import {canonicalDsl4ProjectStory} from '../scripts/simplify-published-dsl4-blocks.ts';

const root = path.resolve(import.meta.dirname, '..');
const appRoot =
  process.env.TURBOWARP_KAMISHIBAI_APP_ROOT ??
  path.resolve(root, '../turbowarp-kamishibai-app');

test('published Urashima blocks use exact source image/audio bytes as native slots without media asset declarations', async () => {
  const archive = unzipSync(
    await readFile(path.join(root, 'stories/urashima/urashima-blocks-4.0.sb3')),
  );
  const project = JSON.parse(strFromU8(archive['project.json']!));
  const {extractEmbeddedYamlDocumentSources} = await import(
    pathToFileURL(path.join(appRoot, 'dist/dsl4/embedded-yaml-migration.js'))
      .href
  );
  const {readProjectMaterial} = await import(
    pathToFileURL(
      path.join(appRoot, 'dist/builder/dsl4-asset-project-material.js'),
    ).href
  );
  const {validateKamishibaiEmbeddedYamlRoot} = await import(
    pathToFileURL(
      path.join(appRoot, 'dist/dsl4/embedded-yaml-root-validation.js'),
    ).href
  );
  const {createDsl4ProductionSourceFrontend} = await import(
    pathToFileURL(path.join(appRoot, 'dist/builder/dsl4-source-frontend.js'))
      .href
  );
  const schema = JSON.parse(
    await readFile(path.join(appRoot, 'schema/dsl-4.schema.json'), 'utf8'),
  );
  const frontend = createDsl4ProductionSourceFrontend(schema, {
    narrativeControlEnabled: true,
  });
  const selection = validateKamishibaiEmbeddedYamlRoot(project, {
    allowLegacySingle: false,
  });
  const graph = await extractEmbeddedYamlDocumentSources(project, frontend);
  assert.equal(
    selection.path,
    graph.entryPath,
    'The independent root must select the exported named file.',
  );
  const exported = graph.sources[graph.entryPath];
  assert.equal(typeof exported, 'string');
  const sourcePath = path.join(urashima4Directory, 'urashima.k4.yml');
  const source = await readFile(sourcePath, 'utf8');
  const original = parse(source);
  const simplified = parse(exported);
  assert.deepEqual(simplified.include, original.include);
  assert.deepEqual(Object.keys(graph.sources).sort(), [graph.entryPath, ...original.include].sort());
  for (const filename of original.include) {
    assert.deepEqual(
      Object.keys(parse(graph.sources[filename]).scenes),
      Object.keys(parse(await readFile(path.join(path.dirname(sourcePath), filename), 'utf8')).scenes),
    );
  }
  for (const asset of Object.values(simplified.assets ?? {}) as {
    kind: string;
  }[])
    assert(
      !['backdrop', 'costume', 'sound'].includes(asset.kind),
      'Native media must not retain asset declarations.',
    );
  const bundle =
    project.extensionStorage.kubohiroyakamishibai4.components
      .kubohiroyakamishibairuntime4.assets;
  // The Bubble renderer needs the two indicator images in the file bundle. Sprite and stage
  // media use native slots, and the three pose models are named by address.
  const bundledFiles = bundle.files as {assetId: string; path: string; data: string}[];
  assert.deepEqual(
    bundledFiles.map(({assetId, path}) => [assetId, path]).sort(),
    [['DialogueNextA', 'next-a.svg'], ['DialogueNextB', 'next-b.svg']],
    'Only the indicator frames belong in the file bundle.',
  );
  for (const {assetId, data} of bundledFiles) {
    const expected = await readFile(path.resolve(path.dirname(sourcePath), original.assets[assetId].file));
    assert.deepEqual(Buffer.from(data, 'base64'), expected, assetId);
  }
  const {prepareDsl4EmbeddedBlockStoryProject} = await import(
    pathToFileURL(
      path.join(appRoot, 'dist/dsl4/platform/embedded-block-story.js'),
    ).href
  );
  await prepareDsl4EmbeddedBlockStoryProject(project, frontend, {
    maxSourceBytes: 262144,
    maxAssetFiles: 4096,
    maxTotalAssetBytes: 256 * 1024 * 1024,
    subtleCrypto: webcrypto.subtle,
  });
  let checked = 0;
  for (const [id, raw] of Object.entries(original.assets)) {
    const asset = raw as {kind: string; file?: string};
    if (!['backdrop', 'costume', 'sound'].includes(asset.kind) || !asset.file)
      continue;
    const expected = await readFile(
      path.resolve(path.dirname(sourcePath), asset.file),
    );
    const actual = readProjectMaterial(archive, project, id, asset).files[0]
      .bytes;
    assert.deepEqual(
      Buffer.from(actual),
      expected,
      `Native media changed: ${id}`,
    );
    checked++;
  }
  assert.equal(checked, 46);
  const urashima = project.targets.find(
    (target: {name: string}) => target.name === 'Urashima',
  );
  const costume = urashima.costumes.find(
    (entry: {name: string}) => entry.name === 'Urashima-walk-1',
  );
  assert.equal(costume.md5ext, '9a8cf053f6169ea9b530a852ab62c5a0.png');
  assert.equal(costume.bitmapResolution, 1);
  assert.equal(
    await canonicalDsl4ProjectStory(
      exported,
      project,
      archive,
      appRoot,
      path.dirname(sourcePath),
    ),
    await canonicalDsl4ProjectStory(
      source,
      project,
      archive,
      appRoot,
      path.dirname(sourcePath),
    ),
  );
});

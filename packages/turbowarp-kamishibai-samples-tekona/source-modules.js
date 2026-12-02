import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';

import {parse, stringify} from 'yaml';

const assetModuleNames = new Map([
  ['image', 'images'],
  ['backdrop', 'backdrops'],
  ['costume', 'costumes'],
  ['sound', 'sounds'],
  ['recognitionModel', 'recognition-models'],
]);

function assetModules(assets = {}) {
  const modules = new Map();
  for (const [id, asset] of Object.entries(assets)) {
    const kind = typeof asset === 'string' ? asset.split(':', 1)[0] : asset?.kind;
    const family = kind === 'costume' && /^([a-z][a-z0-9-]+)-[0-9]{2}$/u.exec(id)?.[1];
    const name = family ? `motion-${family}` : assetModuleNames.get(kind) ?? 'other';
    const filename = `assets-${name}.k4.yml`;
    if (!modules.has(filename)) modules.set(filename, []);
    modules.get(filename).push([id, asset]);
  }
  return modules;
}

/**
 * Split scenes into documents. The block build also opts into separate asset documents.
 *
 * `switches` maps a scene to a boolean story constant. That scene's include is kept behind "use
 * this part" switched by the constant (a top-level `invalidate` placed `after` the plain include
 * before it), so turning the constant on composes the scene back in its story position.
 */
export function tekonaSourceModules(
  source,
  entryPath = 'tekona.k4.yml',
  switches = {},
  {splitAssets = false} = {},
) {
  const document = parse(source);
  assert(document.scenes && !document.include && !document.invalidate,
    'Tekona input must be the composed authoring source.');
  const {scenes, ...definitions} = document;
  const byAssetGroup = splitAssets ? assetModules(definitions.assets) : new Map();
  if (splitAssets) delete definitions.assets;
  const entries = Object.entries(scenes);
  assert(entries.length > 0);
  for (const [scene] of entries) assert(/^[a-z][a-z0-9-]*$/u.test(scene), 'Unsafe scene filename.');
  const include = [];
  const invalidate = [];
  for (const [scene] of entries) {
    const file = `${scene}.k4.yml`;
    assert(!byAssetGroup.has(file), `Scene ${scene} uses a generated asset document name.`);
    const constant = switches[scene];
    if (constant === undefined) {
      include.push(file);
      continue;
    }
    assert.equal(typeof definitions.constants?.[constant], 'boolean',
      `Scene ${scene} needs the boolean story constant ${constant}.`);
    const after = include.at(-1);
    assert(after, `Switched scene ${scene} cannot come before every other scene.`);
    invalidate.push({condition: {constant}, after, then: {include: [file]}});
  }
  for (const scene of Object.keys(switches))
    assert(Object.hasOwn(scenes, scene), `Switched scene ${scene} is not in the story.`);
  assert(!byAssetGroup.has(entryPath), 'The entry uses a generated asset document name.');
  return {
    [entryPath]: stringify(
      {...definitions, include: [...byAssetGroup.keys(), ...include], ...(invalidate.length ? {invalidate} : {})},
      {lineWidth: 0},
    ),
    ...Object.fromEntries(Array.from(byAssetGroup, ([filename, group]) => [
      filename, stringify({assets: Object.fromEntries(group)}, {lineWidth: 0}),
    ])),
    ...Object.fromEntries(entries.map(([scene, body]) => [
      `${scene}.k4.yml`, stringify({scenes: {[scene]: body}}, {lineWidth: 0}),
    ])),
  };
}

export async function writeTekonaSourceModules(
  directory,
  source,
  switches = {},
  options,
) {
  await mkdir(directory, {recursive: true});
  for (const [filename, text] of Object.entries(tekonaSourceModules(source, 'tekona.k4.yml', switches, options)))
    await writeFile(path.join(directory, filename), text);
}

/** Count dedicated OFF sections that retain a pose block as their body. */
export function countDisabledPoseBlocks(project) {
  let count = 0;
  for (const target of project.targets) {
    for (const block of Object.values(target.blocks)) {
      if (!block.opcode.endsWith('_poseSteps') || !block.parent) continue;
      const parent = target.blocks[block.parent];
      const mode = parent?.fields?.ENABLED?.[0];
      if (parent?.opcode.endsWith('_useSection') && (mode === 'off' || String(mode).startsWith('constant:')))
        count++;
    }
  }
  return count;
}

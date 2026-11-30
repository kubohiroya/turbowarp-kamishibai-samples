import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';

import {parse, stringify} from 'yaml';

import type {ScratchProject} from './scratch.ts';

/**
 * Keep the editable source graph identical to the published include format used by Urashima.
 *
 * `switches` maps a scene to a boolean story constant. That scene's include is kept behind "use
 * this part" switched by the constant (a top-level `invalidate` placed `after` the plain include
 * before it), so turning the constant on composes the scene back in its story position.
 */
export function tekonaSourceModules(
  source: string,
  entryPath = 'tekona.k4.yml',
  switches: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const document = parse(source);
  assert(document.scenes && !document.include && !document.invalidate,
    'Tekona input must be the composed authoring source.');
  const {scenes, ...definitions} = document;
  const entries = Object.entries(scenes);
  assert(entries.length > 0);
  for (const [scene] of entries) assert(/^[a-z][a-z0-9-]*$/u.test(scene), 'Unsafe scene filename.');
  const include: string[] = [];
  const invalidate: Record<string, unknown>[] = [];
  for (const [scene] of entries) {
    const file = `${scene}.k4.yml`;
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
  return {
    [entryPath]: stringify(
      {...definitions, include, ...(invalidate.length ? {invalidate} : {})},
      {lineWidth: 0},
    ),
    ...Object.fromEntries(entries.map(([scene, body]) => [
      `${scene}.k4.yml`, stringify({scenes: {[scene]: body}}, {lineWidth: 0}),
    ])),
  };
}

export async function writeTekonaSourceModules(
  directory: string,
  source: string,
  switches: Readonly<Record<string, string>> = {},
): Promise<void> {
  await mkdir(directory, {recursive: true});
  for (const [filename, text] of Object.entries(tekonaSourceModules(source, 'tekona.k4.yml', switches)))
    await writeFile(path.join(directory, filename), text);
}

/** Count dedicated OFF sections that retain a pose block as their body. */
export function countDisabledPoseBlocks(project: ScratchProject): number {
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

import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, test, vi} from 'vitest';

import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';

import {arrangeSb3} from '../scripts/arrange-sb3.ts';
import {applyStageLayout, layOutStageScripts, stageLayoutPath, type StageLayout} from '../scripts/stage-layout.ts';

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(roots.splice(0).map((root) => rm(root, {recursive: true, force: true})));
});

function project() {
  return {
    targets: [
      {isStage: true, name: 'Stage', blocks: {
        flag: {opcode: 'event_whenflagclicked', next: 'say', parent: null, topLevel: true, x: 0, y: 0},
        say: {opcode: 'looks_say', next: null, parent: 'flag', topLevel: false},
        yaml: {opcode: 'embeddedYaml', next: null, parent: null, topLevel: true, x: 8860, y: 40},
      }, comments: {note: {blockId: null, x: 9000, y: 9000, width: 200, height: 100, text: 'n'}}},
      {isStage: false, name: 'Sprite', blocks: {
        sprite: {opcode: 'event_whenflagclicked', next: null, parent: null, topLevel: true, x: 5000, y: 5000},
      }},
    ],
  };
}

function sb3(): Uint8Array {
  return zipSync({'project.json': strToU8(JSON.stringify(project())), 'asset.svg': strToU8('<svg/>')});
}

const layout: StageLayout = {
  formatVersion: 1,
  generator: 'TurboWarp Plus editor workspace.cleanUp()',
  scripts: {flag: {x: 48, y: 64}, yaml: {x: 612, y: 64}},
  comments: {note: {x: 48, y: 400}},
};

test('moves only the Stage scripts and comments, deterministically', () => {
  const first = applyStageLayout(sb3(), layout, 'sample.sb3');
  assert.deepEqual(first, applyStageLayout(sb3(), layout, 'sample.sb3'));
  const archive = unzipSync(first);
  assert.equal(strFromU8(archive['asset.svg']!), '<svg/>');
  const expected = project();
  const [stage] = expected.targets as unknown as [{blocks: Record<string, object>; comments: Record<string, object>}];
  Object.assign(stage.blocks.flag!, {x: 48, y: 64});
  Object.assign(stage.blocks.yaml!, {x: 612, y: 64});
  Object.assign(stage.comments.note!, {x: 48, y: 400});
  assert.deepEqual(JSON.parse(strFromU8(archive['project.json']!)), expected);
});

test('refuses a layout recorded for other scripts', () => {
  const {yaml: _omitted, ...scripts} = layout.scripts;
  assert.throws(() => applyStageLayout(sb3(), {...layout, scripts}, 'sample.sb3'), /no longer match/u);
});

test('verification arranges sprites and applies a recorded Stage layout', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'stage-layout-'));
  roots.push(root);
  const layoutPath = stageLayoutPath(root, 'sample-blocks-4.0.sb3');
  assert.equal(path.basename(layoutPath), 'sample-blocks-4.0.stage-layout.json');
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

  const input = sb3();
  const arranged = arrangeSb3(input);
  assert.deepEqual(await layOutStageScripts(input, {layoutPath, writeLock: false}), arranged);
  assert.match(String(stderr.mock.calls[0]![0]), /sample-blocks-4\.0\.sb3: Stage layout not applied/u);

  await writeFile(layoutPath, JSON.stringify(layout));
  assert.deepEqual(await layOutStageScripts(input, {layoutPath, writeLock: false}),
    applyStageLayout(arranged, layout, 'sample-blocks-4.0.sb3'));
});

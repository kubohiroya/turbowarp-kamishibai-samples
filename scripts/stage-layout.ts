/**
 * Lay out the Stage scripts of an editable block SB3 as the editor's "Clean up Blocks" does.
 *
 * The positions come from the real TurboWarp Plus editor (`workspace.cleanUp()`), whose result
 * depends on rendered block widths and therefore on the fonts of the machine that runs it. So the
 * editor runs only when artifacts are updated (`--write-lock`), and the positions it chose are
 * committed beside the story as `<output>.stage-layout.json`. Verification applies that committed
 * layout to the rebuilt SB3, which keeps the rebuilt bytes comparable on any machine without a
 * browser. Only the coordinates of the Stage's top-level scripts and comments are changed.
 */
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';

import {arrangeSb3} from './arrange-sb3.ts';
import type {ScratchProject} from './scratch.ts';

// The same fixed timestamp as the SB3 toolchain's deterministic archives (local 1980-01-01).
const fixedZipTimestamp = new Date(1980, 0, 1, 0, 0, 0, 0);

const editorUrl = process.env.TURBOWARP_PLUS_EDITOR_URL ??
  'https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&twPlusYamlEditor=1&twPlusStandardLayout=0';

type Point = {x: number; y: number};

export interface StageLayout {
  formatVersion: 1;
  /** What produced the positions, so a reader knows they are not hand-written. */
  generator: 'TurboWarp Plus editor workspace.cleanUp()';
  scripts: Record<string, Point>;
  comments: Record<string, Point>;
}

type StageTarget = ScratchProject['targets'][number] & {comments?: Record<string, Partial<Point>>};

function stageOf(project: ScratchProject): StageTarget {
  const stage = project.targets.find((target) => target.isStage);
  assert(stage, 'The SB3 must have a Stage.');
  return stage as StageTarget;
}

function stageScriptIds(stage: StageTarget): string[] {
  return Object.entries(stage.blocks)
    .filter(([, block]) => typeof block === 'object' && !Array.isArray(block) && block.topLevel === true)
    .map(([id]) => id)
    .sort();
}

function positionedCommentIds(stage: StageTarget): string[] {
  return Object.entries(stage.comments ?? {})
    .filter(([, comment]) => typeof comment.x === 'number' && typeof comment.y === 'number')
    .map(([id]) => id)
    .sort();
}

/** Move the Stage scripts to the recorded positions, writing the archive deterministically. */
export function applyStageLayout(bytes: Uint8Array, layout: StageLayout, label: string): Buffer {
  assert.equal(layout.formatVersion, 1, `${label}: unsupported Stage layout format.`);
  const archive = unzipSync(bytes);
  const project = JSON.parse(strFromU8(archive['project.json']!)) as ScratchProject;
  const stage = stageOf(project);
  assert.deepEqual(stageScriptIds(stage), Object.keys(layout.scripts).sort(),
    `${label}: the Stage scripts no longer match the recorded layout.`);
  assert.deepEqual(positionedCommentIds(stage), Object.keys(layout.comments).sort(),
    `${label}: the Stage comments no longer match the recorded layout.`);
  for (const [id, point] of Object.entries(layout.scripts)) Object.assign(stage.blocks[id]!, point);
  for (const [id, point] of Object.entries(layout.comments)) Object.assign(stage.comments![id]!, point);
  archive['project.json'] = strToU8(`${JSON.stringify(project)}\n`);
  return Buffer.from(zipSync(archive, {level: 6, mtime: fixedZipTimestamp}));
}

/** Open the SB3 in the editor, clean up the Stage workspace and read the resulting positions. */
export async function measureStageLayout(bytes: Uint8Array, label: string): Promise<StageLayout> {
  // Loaded lazily so that verification, which never opens the editor, does not need Playwright.
  const [{chromium}, {loadVerifiedBlockProject, openBlockEditor, selectBlockEditorStage}] = await Promise.all([
    import('playwright'),
    import('./block-diagnostic-fixture.ts'),
  ]);
  const directory = await mkdtemp(path.join(tmpdir(), 'kamishibai-stage-layout-'));
  const input = path.join(directory, label);
  await writeFile(input, bytes);
  const browser = await chromium.launch({headless: true});
  try {
    const context = await browser.newContext({locale: 'en-US', viewport: {width: 1500, height: 1000}});
    // Use the <input type=file> path that Playwright's file chooser can fill.
    await context.addInitScript(() => {
      delete (window as any).showOpenFilePicker;
      delete (window as any).showSaveFilePicker;
    });
    let page = await context.newPage();
    await openBlockEditor(page, editorUrl);
    await page.waitForFunction(() => Boolean(window.vm && window.ScratchBlocks?.getMainWorkspace()), undefined,
      {timeout: 120_000});
    const project = JSON.parse(strFromU8(unzipSync(bytes)['project.json']!)) as ScratchProject;
    await loadVerifiedBlockProject(page, input, project, {onPage: (next) => { page = next; }});
    await selectBlockEditorStage(page);
    await page.evaluate(() => window.ScratchBlocks.getMainWorkspace().cleanUp());
    // Blockly fires its move events asynchronously; the VM records the positions from them.
    await delay(1_000);
    const measured = await page.evaluate(() => {
      const workspace = window.ScratchBlocks.getMainWorkspace();
      const stage = window.vm.runtime.getTargetForStage();
      const scripts: Record<string, {x: number; y: number}> = {};
      for (const id of stage.blocks.getScripts()) {
        const xy = workspace.getBlockById(id).getRelativeToSurfaceXY();
        const recorded = stage.blocks.getBlock(id);
        if (recorded.x !== xy.x || recorded.y !== xy.y) throw new Error(`The VM did not record the move of ${id}.`);
        scripts[id] = {x: xy.x, y: xy.y};
      }
      const comments: Record<string, {x: number; y: number}> = {};
      for (const [id, comment] of Object.entries(stage.comments as Record<string, {x: number; y: number}>)) {
        comments[id] = {x: comment.x, y: comment.y};
      }
      return {scripts, comments};
    });
    const round = (points: Record<string, Point>) => Object.fromEntries(Object.entries(points)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([id, {x, y}]) => [id, {x: Math.round(x), y: Math.round(y)}]));
    return {
      formatVersion: 1,
      generator: 'TurboWarp Plus editor workspace.cleanUp()',
      scripts: round(measured.scripts),
      comments: round(measured.comments),
    };
  } finally {
    await browser.close();
    await rm(directory, {recursive: true, force: true});
  }
}

/** Where the layout of the SB3 named `sb3Name` is recorded: beside it, in `directory`. */
export function stageLayoutPath(directory: string, sb3Name: string): string {
  assert(sb3Name.endsWith('.sb3'), `Expected an SB3 name: ${sb3Name}`);
  return path.join(directory, sb3Name.replace(/\.sb3$/u, '.stage-layout.json'));
}

/**
 * Clean up the Stage scripts of `bytes`. With `writeLock` the editor lays them out and the layout
 * is recorded at `layoutPath`; otherwise the recorded layout is applied.
 *
 * A recorded layout that is missing or no longer fits keeps the compact layout of the archive
 * and says so. The rebuilt SB3 then differs from the published one, and the builder's own
 * freshness check reports that, honouring an allowance for stale artifacts if one is in effect.
 */
export async function layOutStageScripts(
  bytes: Uint8Array,
  {layoutPath, writeLock}: {layoutPath: string; writeLock: boolean},
): Promise<Buffer> {
  const label = path.basename(layoutPath).replace(/\.stage-layout\.json$/u, '.sb3');
  const arranged = arrangeSb3(bytes);
  if (writeLock) {
    const layout = await measureStageLayout(arranged, label);
    await writeFile(layoutPath, `${JSON.stringify(layout, null, 2)}\n`);
    return applyStageLayout(arranged, layout, label);
  }
  try {
    return applyStageLayout(arranged, JSON.parse(await readFile(layoutPath, 'utf8')) as StageLayout, label);
  } catch (error) {
    process.stderr.write(`${label}: Stage layout not applied (${
      error instanceof Error ? error.message.split('\n')[0] : String(error)}).\n`);
    return arranged;
  }
}

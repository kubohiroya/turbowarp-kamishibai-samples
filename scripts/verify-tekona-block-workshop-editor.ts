import {tekonaStoryRoot} from '@kubohiroya/turbowarp-kamishibai-samples-tekona';
/**
 * Rehearse the assistant's block-script workshop integration in TurboWarp Plus Editor:
 * replace a pre-registered slot sprite's placeholder costumes (stand, kime, rejected), fill its texts, turn its
 * `if` condition to true, reflect the document, play the story, then save and read it back.
 *
 * Teachable Machine is replaced by a routed local model answering with the classes stand, kime and
 * rejected, so the story's pose names stay unchanged and no participant photo is needed.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {chromium, type Page} from 'playwright';
import {parse} from 'yaml';
import {strFromU8, unzipSync} from 'fflate';

import {editorControlClick, loadVerifiedBlockProject, openBlockEditor} from './block-diagnostic-fixture.ts';
import {sampleSubmission} from './build-tekona.ts';
import {readExportedDsl4Source} from './simplify-published-dsl4-blocks.ts';
import {countDisabledPoseBlocks} from '@kubohiroya/turbowarp-kamishibai-samples-tekona/source-modules';
import type {ScratchProject} from './scratch.ts';
import {participantPictures, replaceCostumes, routeSubstituteModels} from './tekona-rehearsal-shared.ts';
import {blockEdits, parseSubmission, placeholderModelUrl, type BlockEdit} from '@kubohiroya/turbowarp-kamishibai-samples-tekona/compose-participants';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const editorUrl = process.env.TURBOWARP_PLUS_EDITOR_URL ??
  'https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&twPlusYamlEditor=1&twPlusStandardLayout=0';
const appRoot = path.resolve(
  process.env.TURBOWARP_KAMISHIBAI_APP_ROOT ?? path.join(projectRoot, '../turbowarp-kamishibai-app'),
);

function options() {
  const result = {
    input: path.join(projectRoot, 'stories/tekona/tekona-workshop-blocks-4.0.sb3'),
    images: '',
    outputDirectory: path.join(projectRoot, '.tmp/tekona-block-workshop-editor'),
  };
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  for (let i = 0; i < args.length; i += 2) {
    const value = args[i + 1];
    assert(value, `${args[i]} requires a value.`);
    if (args[i] === '--input') result.input = path.resolve(value);
    else if (args[i] === '--images') result.images = path.resolve(value);
    else if (args[i] === '--output-dir') result.outputDirectory = path.resolve(value);
    else throw new Error(`Unknown argument: ${args[i]}`);
  }
  return result;
}

/**
 * Apply the assistant's edit sheet (blockEdits) to the slot through its Blockly inputs: replace each
 * whole text field shown in the sheet, remove the listed blocks, and turn the condition to true.
 */
async function fillSlot(page: Page, nn: string, edits: BlockEdit[], modelUrl: string) {
  await page.evaluate(() => window.vm.setEditingTarget(window.vm.runtime.getTargetForStage().id));
  await page.getByRole('tab', {name: /コード|Code/u}).click(editorControlClick);
  await page.waitForFunction(() => window.ScratchBlocks.getMainWorkspace().getTopBlocks(false).length > 0);
  return page.evaluate(({nn, edits, modelUrl}) => {
    const workspace = window.ScratchBlocks.getMainWorkspace();
    const all = workspace.getAllBlocks(false);
    const isDeclaration = (block: any, name: string) => block.type === `kubohiroyakamishibaiauthoring4_${name}` ||
      block.type === `kubohiroyakamishibai4_kubohiroyakamishibairuntime4__${name}`;
    const textOf = (block: any, input: string) => block.getInputTargetBlock(input);
    const scene = all.find((block: any) => isDeclaration(block, 'scene') &&
      textOf(block, 'SCENE')?.getFieldValue('TEXT') === `suitor-${nn}`);
    if (!scene) throw new Error(`Slot suitor-${nn} is missing.`);
    const changed: string[] = [];
    // Only the slot's own statements: the scene's next blocks are the following scenes.
    const body = () => scene.getInputTargetBlock('SUBSTACK')?.getDescendants(false) ?? [];
    for (const edit of edits) {
      if (edit.kind === 'enable') {
        const condition = body().find((block: any) => isDeclaration(block, 'narrativeIf'));
        textOf(condition, 'CONDITION').setFieldValue(edit.replacement, 'TEXT');
        changed.push(edit.label);
        continue;
      }
      // The sheet shows each field's whole current text; it must exist exactly once in the slot.
      const fields = body().filter((block: any) => block.type === 'text' && block.getFieldValue('TEXT') === edit.current);
      const pending = fields.filter((block: any) => !block.__tekonaEdited);
      if (!pending.length) throw new Error(`Slot suitor-${nn} has no text "${edit.current}" for ${edit.label}.`);
      const field = pending[0];
      field.__tekonaEdited = true;
      if (edit.kind === 'text') {
        field.setFieldValue(edit.replacement, 'TEXT');
      } else {
        let statement = field;
        while (statement && !statement.previousConnection) statement = statement.getParent();
        statement.unplug(true);
        statement.dispose(false);
      }
      changed.push(`${edit.label}: ${edit.current}`);
    }
    if (!modelUrl) return changed;
    const model = all.find((block: any) => isDeclaration(block, 'asset') &&
      textOf(block, 'NAME')?.getFieldValue('TEXT') === `Pose${nn}`);
    const value = textOf(model, 'VALUE');
    const declaration = JSON.parse(value.getFieldValue('TEXT'));
    declaration.source.url = modelUrl;
    value.setFieldValue(JSON.stringify(declaration), 'TEXT');
    changed.push('model');
    return changed;
  }, {nn, edits, modelUrl});
}

/** Reflect the edited blocks into the story document: hat icon → "convert, validate and save". */
async function reflectDocument(page: Page, evidence: string, nn: string) {
  const before = await page.evaluate((nn) => {
    const workspace = window.ScratchBlocks.getMainWorkspace();
    const owner = window.vm.runtime.extensionStorage.kubohiroyakamishibai4.components.kubohiroyakamishibairuntime4;
    const filename = `suitor-${nn}.k4.yml`;
    const hat = workspace.getTopBlocks(false).find((block: any) => block.type.endsWith('__embeddedYaml') &&
      decodeURIComponent(block.getFieldValue('DOCUMENT')).endsWith(`file:${filename}`));
    if (!hat) throw new Error(`The internal scene document ${filename} is missing.`);
    const position = hat.getRelativeToSurfaceXY();
    const metrics = workspace.getMetrics();
    workspace.scrollbar.set(position.x * workspace.scale - metrics.contentLeft - 30,
      position.y * workspace.scale - metrics.contentTop - 30);
    return {id: hat.id, filename, source: owner.sourceDocuments.files[filename].source};
  }, nn);
  await page.waitForFunction((id) => window.ScratchBlocks.getMainWorkspace().getBlockById(id)
    ?.inputList?.[0]?.fieldRow?.[0]?.fieldGroup_?.hasAttribute('data-twpe-yaml-hat-icon'), before.id);
  const point = await page.evaluate((id) => {
    const rect = window.ScratchBlocks.getMainWorkspace().getBlockById(id).inputList[0].fieldRow[0].fieldGroup_
      .getBoundingClientRect();
    return {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2};
  }, before.id);
  await page.mouse.click(point.x, point.y);
  const saveButton = {name: /^(Convert, validate and save the displayed format|表示されている形式に変換して検証・保存)$/u};
  const dialog = page.getByRole('dialog').filter({has: page.getByRole('button', saveButton)});
  await dialog.waitFor({timeout: 60_000});
  try {
    await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('button.twpe-yaml-save')?.disabled,
      undefined, {timeout: 60_000});
  } catch (error) {
    await page.screenshot({path: path.join(evidence, 'document-dialog.png')});
    throw new Error(`Document save stayed disabled: ${(await dialog.innerText()).slice(0, 1500)}`, {cause: error});
  }
  await dialog.getByRole('button', saveButton).click(editorControlClick);
  const outcome = await (await page.waitForFunction(({filename, original}) => {
    const owner = window.vm.runtime.extensionStorage.kubohiroyakamishibai4.components.kubohiroyakamishibairuntime4;
    const error = document.querySelector('.twpe-yaml-error')?.textContent;
    if (error) return {error};
    const source = owner.sourceDocuments.files[filename].source;
    return source !== original ? {source: owner.source.text} : false;
  }, {filename: before.filename, original: before.source}, {timeout: 120_000, polling: 250})).jsonValue() as
    {error?: string; source?: string};
  assert(!outcome.error, `Document save failed: ${outcome.error}`);
  await dialog.waitFor({state: 'hidden', timeout: 60_000});
  return parse(outcome.source!);
}

async function main() {
  const {input, images, outputDirectory: root} = options();
  await mkdir(root, {recursive: true});
  const outputDirectory = await mkdtemp(path.join(root, 'run-'));
  const submission = parseSubmission(sampleSubmission.replace('：揺れた', '：揺れなかった'));
  const nn = submission.nn;
  const pictures = await participantPictures(outputDirectory, images);
  // The rehearsed participant's heart was not moved, so the sheet also removes the Tekona.think block.
  const edits = blockEdits(await readFile(path.join(tekonaStoryRoot, 'tekona.k4.yml'), 'utf8'), submission);
  assert(edits.some((edit) => edit.kind === 'remove'), 'The rehearsal must remove the Tekona.think block.');
  const project = JSON.parse(strFromU8(unzipSync(await readFile(input))['project.json']!)) as ScratchProject;
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const report: Record<string, unknown> = {input, editorUrl, participant: nn};
  try {
    const context = await browser.newContext({
      locale: 'en-US', viewport: {width: 1500, height: 1000}, permissions: ['camera'],
    });
    await context.addInitScript(() => {
      delete (window as any).showOpenFilePicker;
      delete (window as any).showSaveFilePicker;
    });
    await routeSubstituteModels(context);
    let page = await context.newPage();
    const errors: string[] = [];
    const observeEditorPage = (observed: Page) => observed.on('pageerror', (error) => errors.push(String(error).slice(0, 500)));
    observeEditorPage(page);
    context.on('page', observeEditorPage);
    await openBlockEditor(page, editorUrl);
    await page.waitForFunction(() => Boolean(window.vm && window.ScratchBlocks?.getMainWorkspace()), undefined,
      {timeout: 120_000});
    await loadVerifiedBlockProject(page, input, project, {onPage: (next) => { page = next; }});

    let started = Date.now();
    report.suitorCostumes = await replaceCostumes(page, `Suitor${nn}`, pictures);
    // Every App published up to 4.0.10 refuses a changed remote model URL ("Remote asset source does not
    // match"), so the slot keeps the sample URL. App 4.0.11 makes the URL editable in an unsealed work
    // (kubohiroya/turbowarp-kamishibai-app#1184); TEKONA_REPLACE_MODEL_URL=1 exercises the replacement.
    // Once app-release.json pins 4.0.11, drop the flag and always assert it: the workshop depends on it.
    const replaceModel = Boolean(process.env.TEKONA_REPLACE_MODEL_URL);
    report.replaceModel = replaceModel;
    report.changed = await fillSlot(page, nn, edits, replaceModel ? submission.model! : '');
    const reflected = await reflectDocument(page, outputDirectory, nn);
    report.integrationSeconds = (Date.now() - started) / 1000;
    const scenes = Object.keys(reflected.scenes);
    report.reflectedOrder = scenes.slice(scenes.indexOf('miyako'), scenes.indexOf('miyako') + 3);
    assert.deepEqual(report.reflectedOrder, ['miyako', `suitor-${nn}`, 'suitor-02']);
    if (replaceModel) assert.equal(reflected.assets[`Pose${nn}`].source.url, submission.model);
    const placeholderOnly = submission.model === placeholderModelUrl;
    if (placeholderOnly) {
      const check = (actions: any[], disabled = false) => {
        for (const action of actions) {
          if (action.invalidate) {
            check(action.invalidate.then, disabled || action.invalidate.condition === false);
          } else if (action.if) {
            check(action.if.then, disabled || action.if.condition === false);
            check(action.if.else ?? [], disabled || action.if.condition === true);
          } else if (Object.keys(action).some((name) => name.endsWith('.pose')))
            assert(disabled, 'A dummy pose must stay inside an OFF invalidation block.');
        }
      };
      for (const name of ['sato', 'kokufu', 'miyako', `suitor-${nn}`])
        check(reflected.scenes[name].actions);
    }

    // Play: close the title, skip poses with Space, and keep stage frames as visual evidence.
    await page.locator('[class*="green-flag_green-flag"]').first().click(editorControlClick);
    const close = page.locator('[data-dsl4-title-action=close]');
    await close.waitFor({state: 'visible', timeout: 60_000});
    await close.click(editorControlClick);
    started = Date.now();
    const stageCanvas = page.locator('canvas').first();
    const runtimeError = page.locator('[data-dsl4-runtime-error=true]');
    const stage = page.locator('[class*="stage-wrapper"], [class*="stage_stage"]').first();
    const frames = path.join(outputDirectory, 'frames');
    await mkdir(frames, {recursive: true});
    // The full story now includes eight prepared suitors and the seasonal scenes.
    const deadline = Date.now() + 600_000;
    let frame = 0;
    let completed = false;
    while (Date.now() < deadline) {
      if (await runtimeError.isVisible()) {
        report.runtimeError = await runtimeError.innerText();
        break;
      }
      await stage.screenshot({path: path.join(frames, `${String(frame++).padStart(3, '0')}.png`)});
      const menu = await page.evaluate(() =>
        document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display === 'block');
      if (menu && frame > 5) { completed = true; break; }
      await stageCanvas.focus().catch(() => undefined);
      if (!placeholderOnly) await page.keyboard.press('Space');
      await page.waitForTimeout(1_500);
    }
    report.playback = {frames: frame, seconds: (Date.now() - started) / 1000, framesDirectory: frames,
      skippedPoses: !placeholderOnly, completed};
    assert(!report.runtimeError, `Story failed: ${report.runtimeError}`);
    assert(completed, 'The story must finish without relying on pose skips for dummy models.');

    // The saved SB3 must read back with the filled slot and the replaced costumes.
    const bytes = await page.evaluate(async () => {
      const blob = await window.vm.saveProjectSb3();
      return [...new Uint8Array(await blob.arrayBuffer())];
    });
    const saved = path.join(outputDirectory, 'tekona-shared-blocks.sb3');
    await writeFile(saved, Uint8Array.from(bytes));
    if (placeholderOnly) {
      const savedProject = JSON.parse(strFromU8(unzipSync(Uint8Array.from(bytes))['project.json']!)) as ScratchProject;
      const before = countDisabledPoseBlocks(project), after = countDisabledPoseBlocks(savedProject);
      report.disabledPoseBlocks = {before, after};
      assert.equal(after, before, 'Saving must preserve the disabled pose blocks for future real models.');
      const files = savedProject.extensionStorage!.kubohiroyakamishibai4.components!.kubohiroyakamishibairuntime4.sourceDocuments as any;
      report.internalDocuments = Object.keys(files.files);
      assert.equal(Object.keys(files.files).length, 43, 'The workshop must retain its root and 42 scene documents.');
    }
    const exported = path.join(outputDirectory, 'exported');
    const result = spawnSync(process.execPath, [path.join(appRoot, 'bin/turbowarp-kamishibai.mjs'),
      'export-block-dsl', '--input', saved, '--output-dir', exported, '--name', 'tekona', '--format', 'json'], {encoding: 'utf8'});
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const savedProject = JSON.parse(strFromU8(unzipSync(Uint8Array.from(bytes))['project.json']!));
    const story = parse(await readExportedDsl4Source(result.stdout, appRoot, savedProject));
    const slot = story.scenes[`suitor-${nn}`];
    assert.equal(slot.actions[0].if.condition, true);
    const then = JSON.stringify(slot.actions[0].if.then);
    assert(!then.includes('Tekona.think'), 'The unmoved participant must not keep the Tekona.think block.');
    for (const edit of edits.filter((edit) => edit.kind === 'text')) assert(then.includes(edit.replacement!), edit.label);
    assert.equal(story.scenes['suitor-02'].actions[0].if.condition, false);
    report.status = 'passed';
    report.pageErrors = errors;
  } catch (error) {
    for (const page of browser.contexts().flatMap((context) => context.pages()))
      await page.screenshot({path: path.join(outputDirectory, 'failure.png')}).catch(() => undefined);
    report.error = String(error).slice(0, 2000);
    throw error;
  } finally {
    await writeFile(path.join(outputDirectory, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    await browser.close();
  }
  console.log(`Tekona block workshop rehearsal passed: ${outputDirectory}`);
}

await main();

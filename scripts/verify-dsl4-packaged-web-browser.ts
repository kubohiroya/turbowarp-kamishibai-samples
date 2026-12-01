import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {chromium, type Browser, type ConsoleMessage} from 'playwright';
import {parse} from 'yaml';

import {urashima4Directory} from './urashima-packages.ts';
import {readDsl4StoryConfig} from './story-config.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const [urashimaConfig, myUrashimaConfig, tutorialConfig] = await Promise.all([
  readDsl4StoryConfig(urashima4Directory),
  readDsl4StoryConfig(path.join(projectRoot, 'stories/my-urashima')),
  readDsl4StoryConfig(path.join(projectRoot, 'stories/tutorial')),
]);
const urashimaEnabled = urashimaConfig.web?.enabled === true;
const myUrashimaEnabled = myUrashimaConfig.web?.enabled === true;
const tutorialEnabled = tutorialConfig.web?.enabled === true;
const fixtures = new Map<string, Buffer>(
  await Promise.all(
    ([
      urashimaEnabled
        ? readFile(path.join(projectRoot, 'dist/stories/urashima/web-4.0/index.html')).then(
            (contents): [string, Buffer] => ['/urashima', contents],
          )
        : null,
      myUrashimaEnabled
        ? readFile(path.join(projectRoot, 'dist/stories/my-urashima/web-4.0/index.html')).then(
            (contents): [string, Buffer] => ['/my-urashima', contents],
          )
        : null,
      tutorialEnabled
        ? readFile(
            path.join(projectRoot, 'tmp/tutorial-candidate/web-4.0/index.html'),
          ).then((contents): [string, Buffer] => ['/tutorial', contents])
        : null,
      ...['web-4.0', 'web-blocks-4.0'].map((directory) =>
        readFile(path.join(projectRoot, 'dist/stories/three-visits', directory, 'index.html')).then(
          (contents): [string, Buffer] => [`/three-visits/${directory}`, contents],
        ),
      ),
      readFile(path.join(projectRoot, 'dist/stories/audio-playback/web-4.0/index.html')).then(
        (contents): [string, Buffer] => ['/audio', contents],
      ),
      readFile(
        path.join(projectRoot, 'dist/stories/audio-playback/web-blocks-4.0/index.html'),
      ).then((contents): [string, Buffer] => ['/audio-blocks', contents]),
    ].filter((entry) => entry !== null) as Promise<[string, Buffer]>[]),
  ),
);
const workshopSource = await readFile(
  path.join(projectRoot, 'stories/my-urashima/my-urashima.k4.yml'),
  'utf8',
);
const urashimaSource = await readFile(
  path.join(urashima4Directory, 'urashima.k4.yml'),
  'utf8',
);
// Both stories name their recognition models by address (`delivery: remote`). From App 4.0.5 the
// runtime loads a scene's models in the background, so those addresses are fetched while the
// check runs; they are the story's own network use, not the runtime's. Every other external
// request still fails the check, so the addresses a story may reach are read off that story
// rather than allowed by host.
function remoteModelUrls(source: string): string[] {
  return Object.values(
    (parse(source) as {assets?: Record<string, {delivery?: string; source?: {url?: string}}>})
      .assets ?? {},
  ).flatMap((asset) => (asset.delivery === 'remote' && asset.source?.url ? [asset.source.url] : []));
}

const workshopRemoteModels = remoteModelUrls(workshopSource);
assert(workshopRemoteModels.length > 0, 'The workshop story must name its remote recognition models.');
const urashimaRemoteModels = remoteModelUrls(urashimaSource);
assert.equal(
  urashimaRemoteModels.length,
  3,
  'The Urashima story must name its three remote recognition models.',
);

function conciseFailure(value: unknown): string {
  return String(value).replace(/data:text\/javascript;base64,[^\s)]+/gu, 'data:<embedded-runtime>');
}

const server = createServer((request, response) => {
  const contents = request.url === undefined ? undefined : fixtures.get(request.url);
  if (!contents) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': contents.length,
  });
  response.end(contents);
});
await new Promise<void>((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve());
});

/** listen 済みの HTTP サーバの待受オリジン。address() は string | AddressInfo | null を返す。 */
function listeningOrigin(target: import('node:http').Server): string {
  const address = target.address();
  if (address === null || typeof address === 'string') {
    throw new Error('The verification server is not listening on a TCP port.');
  }
  return `http://127.0.0.1:${address.port}`;
}


async function openDsl4Page(
  browser: Browser,
  origin: string,
  pathname: string,
  {storySource, remotePrefixes = [], withoutUserMediaElement = false}: {
    storySource?: string;
    remotePrefixes?: string[];
    withoutUserMediaElement?: boolean;
  } = {},
) {
  const appTeachableMachineRuntime =
    /^https:\/\/kubohiroya\.github\.io\/turbowarp-kamishibai-app\/(?:teachable-machine\/\d+\.\d+\.\d+\/(?:[\w.-]+\/)*[\w.-]+|posenet\/sha256-[0-9a-f]{64})$/u;
  const page = await browser.newPage({locale: 'ja-JP', viewport: {width: 960, height: 720}});
  if (withoutUserMediaElement) {
    await page.addInitScript(() => {
      Reflect.deleteProperty(globalThis, 'HTMLUserMediaElement');
    });
  }
  const failures: string[] = [];
  const externalRequests: string[] = [];
  const canvasReadbackWarnings: string[] = [];
  page.on('pageerror', (error: Error) => failures.push(conciseFailure(error.stack ?? error)));
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') failures.push(conciseFailure(message.text()));
    if (message.text().includes('willReadFrequently')) {
      canvasReadbackWarnings.push(conciseFailure(message.text()));
    }
  });
  if (storySource !== undefined) {
    await page.addInitScript((source: any) => {
      globalThis.__tmposeFilePickerCalls = [];
      Object.defineProperty(globalThis, 'showOpenFilePicker', {
        configurable: true,
        value: async (options: any) => {
          globalThis.__tmposeFilePickerCalls.push(options);
          const file = new File([source], 'my-urashima.k4.yml', {type: 'application/yaml'});
          return [
            {
              kind: 'file',
              name: file.name,
              async queryPermission() {
                return 'granted';
              },
              async getFile() {
                return file;
              },
            },
          ];
        },
      });
    }, storySource);
  }
  // Since TurboWarp-Kamishibai 4.0.0-rc.12 the Standard runtime renders every say and think
  // through TurboWarp Bubble's SVG overlay, which the packaged stage mounts over the
  // renderer canvas. `Scratch.looks` is deliberately left untouched by that path, so the
  // speech a viewer actually reads has to come off the overlay.
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, '__dsl4SpeechText', {
      configurable: true,
      value: () =>
        Array.from(document.querySelectorAll('svg text, svg foreignObject'))
          .map((element) => (element.textContent ?? '').trim())
          .filter(Boolean)
          .join(''),
    });
  });
  await page.route('**/*', async (route: any) => {
    const url = route.request().url();
    // From App 4.0.4 a work loads the Teachable Machine runtime (TF.js and its backends) from the
    // App site, and from 4.0.3 the content-addressed PoseNet model, once it enters a scene that
    // uses pose recognition. That is the only network use the samples allow; every other external
    // request still fails the check.
    if (
      url.startsWith(origin) ||
      url.startsWith('blob:') ||
      url.startsWith('data:') ||
      appTeachableMachineRuntime.test(url) ||
      remotePrefixes.some((prefix) => url.startsWith(prefix))
    ) {
      await route.continue();
      return;
    }
    externalRequests.push(url);
    await route.abort('blockedbyclient');
  });
  await page.addInitScript(() => {
    const voices: HTMLMediaElement[] = [];
    Object.defineProperty(globalThis, '__audioSampleVoices', {value: voices});
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.tagName === 'AUDIO' && !voices.includes(this)) voices.push(this);
      return play.call(this);
    };
  });
  await page.goto(`${origin}${pathname}`, {waitUntil: 'domcontentloaded', timeout: 120_000});
  await page.waitForFunction(
    () => {
      const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
      return Boolean(vm?.runtime?.getTargetForStage());
    },
    undefined,
    {timeout: 120_000},
  );
  await page.waitForFunction(
    () => document.querySelector<HTMLElement>('[data-dsl4-title-controls=true]')?.style.display === 'block',
    undefined,
    {timeout: 120_000},
  );
  assert.equal(
    await page.evaluate(
      () => document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.style.display === 'flex',
    ),
    false,
  );
  return {canvasReadbackWarnings, externalRequests, failures, page};
}

/**
 * Chromiumの既定のフェイクカメラは、色の帯が流れていく動画を映します。チュートリアルの
 * `Student.pose`は確信度0.5を1秒保てば成立し（`idleChargePerSecond`は0）、その流れる模様は
 * `頭を守る`を56〜85%と読むことがあるので、ポーズ待ちが読み飛ばし操作より先に自力で成立して
 * しまい、下の「skip控えを受け付ける」検証がときどき落ちていました。
 *
 * 一色だけの一枚絵を映せば、推論の入力はカメラ映像の切り出し方や左右反転に左右されません。
 * ポーズ認識拡張の切り出しが変わっても分類結果は変わらず、灰色一色では`頭を守る`は1%に留まる
 * ので、ポーズ待ちは読み飛ばし操作を待ち続けます。
 */
async function writeUniformFakeCameraVideo(): Promise<string> {
  const width = 640;
  const height = 480;
  const frames = 2;
  const luma = 128;
  const chroma = 128;
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F30:1 It A1:1 C420jpeg\n`, 'ascii');
  const frame = Buffer.concat([
    Buffer.from('FRAME\n', 'ascii'),
    Buffer.alloc(width * height, luma),
    Buffer.alloc((width * height) / 2, chroma),
  ]);
  const videoPath = path.join(projectRoot, 'tmp/fake-camera-uniform.y4m');
  await mkdir(path.dirname(videoPath), {recursive: true});
  await writeFile(videoPath, Buffer.concat([header, ...Array.from({length: frames}, () => frame)]));
  return videoPath;
}

const fakeCameraVideoPath = await writeUniformFakeCameraVideo();

let browser;
try {
  const origin = listeningOrigin(server);
  browser = await chromium.launch({
    headless: true,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${fakeCameraVideoPath}`,
    ],
  });

  if (urashimaEnabled) {
    const urashima = await openDsl4Page(browser, origin, '/urashima', {
      remotePrefixes: urashimaRemoteModels,
    });
    const urashimaApplicationMode = await urashima.page.evaluate(() => {
      const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
      const project = JSON.parse(vm.toJSON());
      return project.extensionStorage.kubohiroyakamishibai4.components
        .kubohiroyakamishibairuntime4.application.mode;
    });
    assert.equal(urashimaApplicationMode, 'story');
    await urashima.page.locator('[data-dsl4-title-action=close]').click();
    try {
      await urashima.page.waitForFunction(
        () => {
          const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
          const stage = vm.runtime.getTargetForStage();
          const drawableSkinId = vm.runtime.renderer._allDrawables[stage.drawableID]?._skin?._id;
          const shellSkinIds = stage
            .getCostumes()
            .filter(({name}: any) => /^(?:Title|Menu)/u.test(name))
            .map(({skinId}: any) => skinId);
          return (
            document.querySelector<HTMLElement>('[data-dsl4-title-controls=true]')?.style.display === 'none' &&
            document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display !==
              'block' &&
            Number.isInteger(drawableSkinId) &&
            !shellSkinIds.includes(drawableSkinId)
          );
        },
        undefined,
        {timeout: 30_000},
      );
    } catch (error) {
      const state = await urashima.page.evaluate(() => {
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const stage = vm?.runtime?.getTargetForStage();
        return {
          titleDisplay: document.querySelector<HTMLElement>('[data-dsl4-title-controls=true]')?.style.display,
          menuDisplay: document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display,
          errorDisplay: document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.style.display,
          errorText: document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.textContent,
          stageCostume: stage?.getCostumes()[stage.currentCostume]?.name,
          drawableSkinId: vm?.runtime?.renderer?._allDrawables?.[stage?.drawableID]?._skin?._id,
          shellSkinIds: stage
            ?.getCostumes()
            .filter(({name}: any) => /^(?:Title|Menu)/u.test(name))
            .map(({name, skinId}: any) => ({name, skinId})),
        };
      });
      throw new Error(
        `${(error as Error).message}\n${JSON.stringify({state, failures: urashima.failures}, null, 2)}`,
      );
    }
    assert.deepEqual(urashima.externalRequests, []);
    assert.deepEqual(urashima.failures, []);
    assert.deepEqual(urashima.canvasReadbackWarnings, []);
    await urashima.page.close();
  }

  if (myUrashimaEnabled) {
    const workshop = await openDsl4Page(browser, origin, '/my-urashima', {
      storySource: workshopSource,
      remotePrefixes: workshopRemoteModels,
    });
    const workshopProject = await workshop.page.evaluate(() => {
      const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
      const project = JSON.parse(vm.toJSON());
      const princess = project.targets.filter((target: any) => target.name === 'Princess');
      return {
        applicationMode:
          project.extensionStorage.kubohiroyakamishibai4.components
            .kubohiroyakamishibairuntime4.application.mode,
        princessCostumes: princess.flatMap((target: any) => target.costumes.map(({name}: any) => name)),
        princessTargets: princess.length,
      };
    });
    assert.deepEqual(workshopProject, {
      applicationMode: 'menu',
      princessCostumes: ['Princess'],
      princessTargets: 1,
    });
    await workshop.page.locator('[data-dsl4-title-action=close]').click();
    await workshop.page.waitForFunction(
      () => document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display === 'block',
      undefined,
      {timeout: 120_000},
    );
    const reload = workshop.page.locator('[data-dsl4-menu-action=reload]');
    assert.equal(await reload.isDisabled(), true);
    assert.equal(await reload.getAttribute('aria-disabled'), 'true');
    await workshop.page.locator('[data-dsl4-menu-action=open]').click();
    const sourceChooser = workshop.page.locator('[data-dsl4-source-chooser=true]');
    await sourceChooser.waitFor({state: 'visible', timeout: 30_000});
    const fileChoice = sourceChooser.locator('[data-dsl4-source-choice=file]');
    assert.equal(await fileChoice.isDisabled(), false);
    await fileChoice.click();
    await workshop.page.waitForFunction(
      () => {
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const stage = vm.runtime.getTargetForStage();
        const drawableSkinId = vm.runtime.renderer._allDrawables[stage.drawableID]?._skin?._id;
        const shellSkinIds = stage
          .getCostumes()
          .filter(({name}: any) => /^(?:Title|Menu)/u.test(name))
          .map(({skinId}: any) => skinId);
        const errorVisible =
          document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.style.display === 'flex';
        return (
          !errorVisible &&
          document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display === 'none' &&
          Number.isInteger(drawableSkinId) &&
          !shellSkinIds.includes(drawableSkinId)
        );
      },
      undefined,
      {timeout: 120_000},
    );
    assert.deepEqual(await workshop.page.evaluate(() => globalThis.__tmposeFilePickerCalls), [
      {
        multiple: false,
        types: [
          {
            description: 'Kamishibai DSL 4.0 YAML',
            accept: {'application/yaml': ['.yml', '.yaml']},
          },
        ],
      },
    ]);
    assert.deepEqual(workshop.externalRequests, []);
    assert.deepEqual(workshop.failures, []);
    assert.deepEqual(workshop.canvasReadbackWarnings, []);
    await workshop.page.close();
  }

  if (tutorialEnabled) {
    const tutorial = await openDsl4Page(browser, origin, '/tutorial', {
      withoutUserMediaElement: true,
    });
    const {storyId, ...tutorialProject} = await tutorial.page.evaluate(() => {
      const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
      const project = JSON.parse(vm.toJSON());
      const {application, source} = project.extensionStorage.kubohiroyakamishibai4.components
        .kubohiroyakamishibairuntime4;
      return {
        applicationMode: application.mode,
        storyId: source.cacheIdentity?.id ?? source.sourceId,
        targets: project.targets.map(({name}: any) => name),
      };
    });
    assert.deepEqual(tutorialProject, {
      applicationMode: 'story',
      targets: ['Stage', 'Student'],
    });
    assert.equal(typeof storyId, 'string');
    // The skip control is available after a scene has been completed. Seed a replay of the pose.
    await tutorial.page.evaluate(async (id: string) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('kamishibai-save-data-v1', 1);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore('saveSlots', {keyPath: 'key'});
          store.createIndex('storyId', 'storyId');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction('saveSlots', 'readwrite');
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
          transaction.objectStore('saveSlots').put({
            key: JSON.stringify([id, 'default', 'completedSceneIds']),
            completedSceneIds: ['protect'],
          });
        });
      } finally {
        database.close();
      }
    }, storyId);
    await tutorial.page.locator('[data-dsl4-title-action=close]').click();
    await tutorial.page.waitForFunction(
      () => {
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const stage = vm.runtime.getTargetForStage();
        const drawableSkinId = vm.runtime.renderer._allDrawables[stage.drawableID]?._skin?._id;
        const shellSkinIds = stage
          .getCostumes()
          .filter(({name}: any) => /^(?:Title|Menu)/u.test(name))
          .map(({skinId}: any) => skinId);
        return (
          document.querySelector<HTMLElement>('[data-dsl4-title-controls=true]')?.style.display === 'none' &&
          document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display !== 'block' &&
          Number.isInteger(drawableSkinId) &&
          !shellSkinIds.includes(drawableSkinId)
        );
      },
      undefined,
      {timeout: 120_000},
    );
    const dispatchTutorialKey = (key: any) =>
      tutorial.page.evaluate((pressedKey: any) => {
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const canvas = vm?.runtime?.renderer?._gl?.canvas;
        if (!(canvas instanceof EventTarget)) return false;
        const keydown = new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          code: pressedKey,
          key: pressedKey,
        });
        canvas.dispatchEvent(keydown);
        canvas.dispatchEvent(
          new KeyboardEvent('keyup', {
            bubbles: true,
            cancelable: true,
            code: pressedKey,
            key: pressedKey,
          }),
        );
        return keydown.defaultPrevented;
      }, key);

    await tutorial.page.waitForFunction(
      () => {
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const report = vm?.runtime?._primitives?.[
          'kubohiroyakamishibai4_kubohiroyakamishibairuntime4__runtimeDiagnosticsReporter'
        ];
        if (typeof report !== 'function') return false;
        const {runtime} = JSON.parse(report({}, {}));
        // The third action in protect waits for the pose.
        return (
          runtime?.sceneId === 'protect' &&
          runtime.status === 'running' &&
          runtime.actionIndex === 2 &&
          globalThis.__dsl4SpeechText() === ''
        );
      },
      undefined,
      {timeout: 120_000},
    );
    const poseFeedbackState = await tutorial.page.evaluate(() => {
      const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
      const student = vm.runtime.targets.find(
        (target: any) => !target.isStage && target.getName() === 'Student',
      );
      return {
        menuVisible:
          document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display === 'block',
        visible: student.visible,
      };
    });
    assert.deepEqual(poseFeedbackState, {
      menuVisible: false,
      visible: true,
    });

    // Explicitly exercise the unsupported-browser fallback, independent of Chromium's version.
    // The absent permission element must leave pose playback, skipping and the Dock available.
    const cameraPermissionStep = await tutorial.page.evaluate(() => ({
      supported: 'HTMLUserMediaElement' in globalThis,
      drawn: Boolean(document.querySelector('[data-dsl4-user-media-gate]')),
    }));
    assert.deepEqual(cameraPermissionStep, {supported: false, drawn: false});

    // Packaged HTML keeps the shared Dock's camera control as the one camera entry point.
    // Since 4.0.1 the Player hides the Dock; the playback settings (Esc while playing) open it.
    const dock = tutorial.page.locator('[data-runtime-controls-dock=true]');
    const cameraButton = dock.locator('[data-runtime-dock-control=camera]');
    const cameraPanel = tutorial.page.locator('[data-camera-source-panel=standalone]');
    const playbackSettings = tutorial.page.locator('[data-dsl4-playback-settings=true]');
    await cameraButton.waitFor({state: 'attached'});
    assert.equal(await dock.count(), 1);
    assert.equal(await dock.evaluate((element) => getComputedStyle(element).display), 'none');
    assert.equal(await cameraButton.count(), 1);
    assert.ok((await cameraButton.getAttribute('aria-label'))?.trim());
    assert.ok((await cameraButton.locator('[data-runtime-dock-icon]').textContent())?.trim());
    assert.equal(await cameraButton.getAttribute('aria-expanded'), 'false');
    assert.equal(await cameraPanel.isVisible(), false);
    await tutorial.page.keyboard.press('Escape');
    await playbackSettings.waitFor({state: 'visible'});
    assert.equal(await playbackSettings.getAttribute('data-dsl4-settings-context'), 'playback');
    await playbackSettings.locator('[data-dsl4-settings-open=camera]').click();
    await cameraPanel.waitFor({state: 'visible'});
    assert.equal(await cameraButton.getAttribute('aria-expanded'), 'true');
    assert.equal(await cameraPanel.getAttribute('data-camera-mode'), 'settings');

    const cameraSettings = cameraPanel.locator('[data-camera-source-settings=true]');
    const cameraSelect = cameraSettings.getByRole('combobox');
    await tutorial.page.waitForFunction(() => {
      const select = document.querySelector<HTMLSelectElement>(
        '[data-camera-source-settings=true] select',
      );
      return select !== null && !select.disabled && select.options.length >= 3;
    });
    assert.equal(await cameraSelect.isVisible(), true);
    assert.deepEqual(
      await cameraSelect.locator('option').evaluateAll((options) =>
        options.slice(0, 3).map((option) => (option as HTMLOptionElement).value),
      ),
      ['default', 'front', 'back'],
    );
    const mirrorButton = cameraSettings.getByRole('button');
    const mirrored = await mirrorButton.getAttribute('aria-pressed');
    assert.ok(mirrored === 'true' || mirrored === 'false');
    await mirrorButton.click();
    assert.equal(await mirrorButton.getAttribute('aria-pressed'), String(mirrored !== 'true'));
    await mirrorButton.click();
    assert.equal(await mirrorButton.getAttribute('aria-pressed'), mirrored);
    await cameraPanel.getByRole('button', {name: /^(閉じる|Close)$/u}).click();
    assert.equal(await cameraPanel.isVisible(), false);
    assert.equal(await cameraButton.getAttribute('aria-expanded'), 'false');
    // Closing settings replays the interrupted pose. Send the skip after playback resumes.
    await playbackSettings.locator('[data-dsl4-settings-close]').click();
    await playbackSettings.waitFor({state: 'hidden'});
    let poseSkipAccepted = false;
    for (let index = 0; index < 60 && !poseSkipAccepted; index += 1) {
      poseSkipAccepted = await dispatchTutorialKey('Space');
      if (!poseSkipAccepted) await tutorial.page.waitForTimeout(1_000);
    }
    assert.equal(poseSkipAccepted, true, 'The resumed tutorial pose must accept the skip control.');

    try {
      await tutorial.page.waitForFunction(
        () => {
          const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
          const student = vm?.runtime?.targets?.find(
            (target: any) => !target.isStage && target.getName() === 'Student',
          );
          return (
            student?.visible === true &&
            globalThis.__dsl4SpeechText() ===
              'できた！ 頭を守れたね。揺れがおさまるまで、そのまま待とう。' &&
            document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display !== 'block'
          );
        },
        undefined,
        {timeout: 30_000},
      );
    } catch (error) {
      const state = await tutorial.page.evaluate(() => {
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const student = vm?.runtime?.targets?.find(
          (target: any) => !target.isStage && target.getName() === 'Student',
        );
        return {
          bubble: globalThis.__dsl4SpeechText(),
          errorDisplay: document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.style.display,
          errorText: document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.textContent,
          menuDisplay: document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display,
          visible: student?.visible ?? null,
        };
      });
      throw new Error(`${(error as Error).message}\n${JSON.stringify({state, failures: tutorial.failures})}`);
    }
    try {
      await tutorial.page.waitForFunction(
        () => document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display === 'block',
        undefined,
        {timeout: 30_000},
      );
    } catch (error) {
      const state = await tutorial.page.evaluate(() => {
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const stage = vm?.runtime?.getTargetForStage();
        return {
          titleDisplay: document.querySelector<HTMLElement>('[data-dsl4-title-controls=true]')?.style.display,
          menuDisplay: document.querySelector<HTMLElement>('[data-dsl4-application-menu=true]')?.style.display,
          errorDisplay: document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.style.display,
          errorText: document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]')?.textContent,
          stageCostume: stage?.getCostumes()[stage.currentCostume]?.name,
          actors: vm?.runtime?.targets
            ?.filter((target: any) => !target.isStage)
            .map((target: any) => ({name: target.getName(), visible: target.visible})),
        };
      });
      throw new Error(
        `${(error as Error).message}\n${JSON.stringify(
          {state, failures: tutorial.failures},
          null,
          2,
        )}`,
      );
    }
    assert.deepEqual(tutorial.externalRequests, []);
    assert.deepEqual(tutorial.failures, []);
    // The embedded Teachable Machine extension at 1.12.0 retains the normal Canvas2D context
    // after physical-camera benchmarks found no repeatable gain from the readback hint.
    // Chromium may warn once.
    assert(
      tutorial.canvasReadbackWarnings.length <= 1,
      `Tutorial emitted repeated Canvas readback warnings: ${tutorial.canvasReadbackWarnings.join('\n')}`,
    );
    await tutorial.page.close();
  }

  for (const pathname of ['/audio', '/audio-blocks']) {
    const audio = await openDsl4Page(browser, origin, pathname);
    await audio.page.locator('[data-dsl4-title-action=close]').click();
    await audio.page.waitForFunction(
      () => {
        const voices = Reflect.get(globalThis, '__audioSampleVoices') as HTMLMediaElement[];
        const vm = globalThis.Scratch?.vm ?? globalThis.scaffolding?.vm;
        const status = Object.entries(vm.runtime._primitives).find(([name]) =>
          name.endsWith('kamishibairuntime4__statusReporter'),
        )?.[1] as ((args: object) => string) | undefined;
        const error = document.querySelector<HTMLElement>('[data-dsl4-runtime-error=true]');
        if (error && getComputedStyle(error).display !== 'none') throw new Error(error.textContent ?? 'Audio story failed.');
        return voices.length > 0 && status?.({}) === 'menu';
      },
      undefined,
      {timeout: 30_000},
    );
    const result = await audio.page.evaluate(() => {
      const voices = Reflect.get(globalThis, '__audioSampleVoices') as HTMLMediaElement[];
      return {
        voices: voices.length,
        released: voices.every((voice) => voice.paused && voice.getAttribute('src') === null),
      };
    });
    assert.ok(result.voices > 0, pathname);
    assert.equal(result.released, true, pathname);
    assert.deepEqual(audio.failures, [], pathname);
    assert.deepEqual(audio.externalRequests, [], pathname);
    await audio.page.close();
  }

  for (const directory of ['web-4.0', 'web-blocks-4.0']) {
    const narrative = await openDsl4Page(browser, origin, `/three-visits/${directory}`);
    await narrative.page.evaluate(() => {
      const speech: string[] = [];
      Reflect.set(globalThis, '__narrativeSpeech', speech);
      const expected = new Set(['長兄', '次兄', '末弟', '何もなし', '贈り物']);
      const collect = (node: Node) => {
        const texts = [node.textContent?.trim(), ...(node instanceof Element ? Array.from(node.querySelectorAll('text,tspan'), (child) => child.textContent?.trim()) : [])];
        for (const text of texts) if (text && expected.has(text) && speech.at(-1) !== text) speech.push(text);
      };
      new MutationObserver((records) => {
        for (const record of records) { collect(record.target); for (const node of record.addedNodes) collect(node); }
      }).observe(document.body, {subtree: true, childList: true, characterData: true});
    });
    await narrative.page.locator('[data-dsl4-title-action=close]').click();
    await narrative.page.waitForFunction(() => Reflect.get(globalThis, '__narrativeSpeech').length >= 6);
    assert.deepEqual(await narrative.page.evaluate(() => Reflect.get(globalThis, '__narrativeSpeech')), ['長兄', '何もなし', '次兄', '何もなし', '末弟', '贈り物']);
    assert.deepEqual(narrative.failures, [], directory);
    assert.deepEqual(narrative.externalRequests, [], directory);
    await narrative.page.close();
  }
  const verified = ['narrative YAML/block playback', 'audio YAML/block playback and cleanup',
    ...(urashimaEnabled ? ['Urashima'] : []),
    ...(myUrashimaEnabled ? ['workshop'] : []),
    ...(tutorialEnabled ? ['tutorial release'] : []),
  ];
  process.stdout.write(
    verified.length > 0
      ? `Verified DSL 4.0 packaged ${verified.join(' and ')} Web applications.\n`
      : 'Skipped disabled DSL 4.0 packaged Web applications.\n',
  );
} finally {
  await browser?.close();
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

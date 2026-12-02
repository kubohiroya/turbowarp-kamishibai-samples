import assert from 'node:assert/strict';
import {mkdir, readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {chromium, type Locator, type Page} from 'playwright';
import {parse} from 'yaml';

import {
  lighthousePlaybackLanguages,
  lighthouseSourceRoot,
} from './build-lighthouse.ts';

const htmlPath = process.argv[2] ?? 'dist/stories/lighthouse/web/index.html';
const captureDirectory = process.env.KAMISHIBAI_LIGHTHOUSE_CAPTURE;
const captionLine = '[data-bubble-render-backend="svg-overlay"] text > tspan';
const html = await readFile(htmlPath);
const server = createServer((_request, response) => {
  if (_request.url !== '/') {
    response.writeHead(404).end();
    return;
  }
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.end(html);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert(address && typeof address !== 'string');
const origin = `http://127.0.0.1:${address.port}`;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

type Cast = {visible: boolean; drawableID: number; sprite: {name: string}};
type Runtime = {
  targets?: Cast[];
  renderer?: {
    createSVGSkin: (...args: unknown[]) => unknown;
    updateSVGSkin: (...args: unknown[]) => unknown;
    _allDrawables: Record<number, {_skin?: {id: number}}>;
  };
};
type ProbeGlobals = {
  Scratch?: {vm?: {runtime?: Runtime}};
  scaffolding?: {vm?: {runtime?: Runtime}};
  lighthouseLabels: string[];
};

async function stageTap(page: Page, x: number, y: number) {
  const stage = await page.locator('canvas.sc-canvas').boundingBox();
  assert(stage);
  const point = {
    x: ((x + 240) / 480) * stage.width,
    y: ((180 - y) / 360) * stage.height,
  };
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
    await page.touchscreen.tap(stage.x + point.x, stage.y + point.y);
  } else {
    await page.mouse.click(stage.x + point.x, stage.y + point.y);
  }
}

async function caption(page: Page, text: string, prefixOnly = false) {
  await page.waitForFunction(
    ({text, prefixOnly}) => {
      const normalize = (value: string) => value.replace(/\s/gu, '');
      const current = normalize(
        [
          ...document.querySelectorAll(
            '[data-bubble-render-backend="svg-overlay"] text, [data-bubble-render-backend="svg-overlay"] foreignObject',
          ),
        ]
          .map((node) => node.textContent ?? '')
          .join(''),
      );
      return prefixOnly
        ? current.startsWith(normalize(text))
        : current === normalize(text);
    },
    {text, prefixOnly},
    {timeout: 12_000},
  );
  if (prefixOnly) return;

  const lines = await page
    .locator(captionLine)
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => node.textContent?.trim())
        .map((node) => ({
          anchor: node.parentElement?.getAttribute('text-anchor'),
          x: node.getAttribute('x'),
        })),
    );
  assert(lines.length > 0, 'The caption should have at least one SVG line.');
  const left = lines[0]!.x;
  assert(
    left !== null &&
      lines.every(({anchor, x}) => anchor === 'start' && x === left),
    'Every caption line should start at the same left edge.',
  );
}

async function startAndWatchOpeningCaption(
  page: Page,
  start: Locator,
  prefix: string,
  scenario: string,
) {
  // Register before the click so the browser observes the opening from its first frame.
  const observation = await page.evaluateHandle(
    ({selector, prefix}) => ({
      result: new Promise<{positions: number[]; lastText: string}>((resolve) => {
        const positions: number[] = [];
        let lastText = '';
        let previousText = '';
        let frame = 0;
        let timeout = window.setTimeout(finish, 12_000);

        function finish() {
          window.clearTimeout(timeout);
          cancelAnimationFrame(frame);
          resolve({positions, lastText});
        }

        function sample() {
          const lines = [...document.querySelectorAll(selector)];
          const firstLine = lines[0];
          // A line may stop changing as the rest of the caption wraps below it.
          const text = lines
            .map((line) => line.textContent ?? '')
            .join('')
            .replace(/\s/gu, '');
          if (text) lastText = text;
          if (firstLine && text !== previousText && text.startsWith(prefix)) {
            if (positions.length === 0) {
              window.clearTimeout(timeout);
              timeout = window.setTimeout(finish, 3_000);
            }
            positions.push(firstLine.getBoundingClientRect().left);
            previousText = text;
          }
          if (positions.length === 4) finish();
          else frame = requestAnimationFrame(sample);
        }
        frame = requestAnimationFrame(sample);
      }),
    }),
    {selector: captionLine, prefix: prefix.replace(/\s/gu, '')},
  );
  try {
    await start.click();
    const {positions, lastText} = await observation.evaluate(
      ({result}) => result,
    );
    assert.equal(
      positions.length,
      4,
      `${scenario} should reveal four opening caption frames for ${JSON.stringify(prefix)} (last caption: ${JSON.stringify(lastText)}).`,
    );
    return positions;
  } finally {
    await observation.dispose();
  }
}

async function waitForCast(page: Page, names: string[]) {
  await page.waitForFunction(
    (names) => {
      const scope = globalThis as unknown as ProbeGlobals;
      const targets =
        (scope.Scratch?.vm ?? scope.scaffolding?.vm)?.runtime?.targets ?? [];
      return names.every((name) =>
        targets.some((target) => target.sprite.name === name && target.visible),
      );
    },
    names,
    {timeout: 12_000},
  );
}

async function watchCastSkins(page: Page, names: string[], durationMs: number) {
  return page.evaluate(
    ({names, durationMs}) =>
      new Promise<{skins: number[][]; visibleFrames: number[]}>((resolve) => {
        const scope = globalThis as unknown as ProbeGlobals;
        const runtime = (scope.Scratch?.vm ?? scope.scaffolding?.vm)?.runtime;
        const targets = names.map((name) =>
          runtime?.targets?.find((target) => target.sprite.name === name),
        );
        const seen = names.map(() => new Set<number>());
        const visibleFrames = names.map(() => 0);
        const start = performance.now();
        function sample() {
          targets.forEach((target, index) => {
            if (!target?.visible) return;
            // Composition replaces the renderer skin, not Scratch's currentCostume index.
            const id =
              runtime?.renderer?._allDrawables[target.drawableID]?._skin?.id;
            if (id !== undefined) {
              seen[index]!.add(id);
              visibleFrames[index]!++;
            }
          });
          if (performance.now() - start >= durationMs) {
            resolve({skins: seen.map((ids) => [...ids]), visibleFrames});
          } else {
            requestAnimationFrame(sample);
          }
        }
        sample();
      }),
    {names, durationMs},
  );
}

async function waitForLabels(page: Page, labels: string[]) {
  await page.waitForFunction(
    (labels) => {
      const scope = globalThis as unknown as ProbeGlobals;
      return labels.every((label) => scope.lighthouseLabels.includes(label));
    },
    labels,
    {timeout: 12_000},
  );
}

async function capture(page: Page, name: string) {
  if (!captureDirectory) return;
  await mkdir(captureDirectory, {recursive: true});
  const clip = await page.locator('canvas.sc-canvas').boundingBox();
  assert(clip);
  // The subtitles are a DOM overlay above WebGL.
  await page.screenshot({clip, path: path.join(captureDirectory, name)});
}

try {
  browser = await chromium.launch({headless: true});
  for (const locale of lighthousePlaybackLanguages) {
    const langDirectory = path.join(lighthouseSourceRoot, 'tracks', locale);
    const {lines} = parse(
      await readFile(path.join(langDirectory, 'lines.k4.yml'), 'utf8'),
    ) as {
      lines: Record<string, Record<string, {subtitle: string}>>;
    };
    const {labels} = parse(
      await readFile(path.join(langDirectory, 'labels.k4.yml'), 'utf8'),
    ) as {
      labels: {crossroads: {takeStairs: string; followShore: string}};
    };
    await Promise.all(
      (['stairs', 'shore'] as const).map(async (route) => {
        const touch = route === 'shore';
        const page = await browser!.newPage({
          locale,
          hasTouch: touch,
          viewport: touch
            ? {width: 390, height: 560}
            : {width: 800, height: 600},
        });
        const unexpectedRequests: string[] = [];
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route('**/*', async (request) => {
          const url = request.request().url();
          if (url.startsWith(origin + '/') || /^(?:data|blob):/u.test(url))
            await request.continue();
          else {
            unexpectedRequests.push(url);
            await request.abort();
          }
        });
        try {
          await page.goto(origin + '/');
          const start = page.locator('[data-dsl4-title-action=close]');
          await start.waitFor({state: 'visible', timeout: 30_000});
          // Choice text is rendered as costume SVG on the stage rather than HTML.
          await page.evaluate(() => {
            const scope = globalThis as unknown as ProbeGlobals;
            scope.lighthouseLabels = [];
            const renderer = (scope.Scratch?.vm ?? scope.scaffolding?.vm)
              ?.runtime?.renderer;
            if (!renderer)
              throw new Error('Packaged stage renderer is missing');
            for (const method of ['createSVGSkin', 'updateSVGSkin'] as const) {
              const original = renderer[method]!;
              renderer[method] = function (...args) {
                for (const value of args) {
                  if (typeof value !== 'string' || !value.includes('<text'))
                    continue;
                  const document = new DOMParser().parseFromString(
                    value,
                    'image/svg+xml',
                  );
                  for (const text of document.querySelectorAll('text')) {
                    scope.lighthouseLabels.push(text.textContent ?? '');
                  }
                }
                return original.apply(this, args);
              };
            }
          });
          const first = lines.crossroads!.lightOut!.subtitle;
          const speakerEnd = first.indexOf(':');
          const openingPositions = await startAndWatchOpeningCaption(
            page,
            start,
            first.slice(0, speakerEnd > 0 ? speakerEnd : 2),
            `${locale} ${route}`,
          );
          const mouths = ['MioMouth', 'RenMouth'];
          let renClosed: number | undefined;
          let mioClosed: number | undefined;
          await waitForCast(page, [
            'Mio',
            'Ren',
            'MioEyes',
            'RenEyes',
            'MioArm',
            ...mouths,
          ]);
          if (locale === 'ja' && !touch) {
            const {skins} = await watchCastSkins(page, mouths, 480);
            assert.deepEqual(
              skins.map((ids) => ids.length),
              [2, 1],
              'Only Mio should move her mouth during the opening line.',
            );
            renClosed = skins[1]![0];
          }
          await stageTap(page, 0, -145);
          await caption(page, first);
          const completedLeft = await page
            .locator(captionLine)
            .first()
            .evaluate((line) => line.getBoundingClientRect().left);
          assert(
            openingPositions.every((left) => Math.abs(left - completedLeft) < 1),
            `The opening line moved while revealing: ${openingPositions.join(', ')} → ${completedLeft}`,
          );
          if (locale === 'ja' && !touch) await capture(page, '01.png');
          await stageTap(page, 0, -145);
          const second = lines.crossroads!.chooseRoute!.subtitle;
          await waitForCast(page, ['RenArm']);
          if (locale === 'ja' && !touch) {
            await caption(page, second.slice(0, 2), true);
            const {skins} = await watchCastSkins(page, mouths, 480);
            assert.deepEqual(
              skins.map((ids) => ids.length),
              [1, 2],
              'Ren should speak and Mio should be still after advancing.',
            );
            mioClosed = skins[0]![0];
          }
          await stageTap(page, 0, -145);
          await caption(page, second);
          await stageTap(page, 0, -145);
          await waitForCast(page, ['Mio', 'Ren', 'StairsLabel', 'ShoreLabel']);
          await waitForLabels(page, Object.values(labels.crossroads));
          if (locale === 'ja' && !touch) {
            const {skins, visibleFrames} = await watchCastSkins(
              page,
              ['MioEyes', 'RenEyes', ...mouths],
              3800,
            );
            assert(visibleFrames.every((count) => count > 5));
            assert.deepEqual(
              skins.map((ids) => ids.length),
              [2, 2, 1, 1],
              'Both characters should blink on stage and stop moving their mouths while waiting for a choice.',
            );
            assert.deepEqual(skins.slice(2), [[mioClosed], [renClosed]]);
            const french = parse(
              await readFile(
                path.join(lighthouseSourceRoot, 'tracks/fr/labels.k4.yml'),
                'utf8',
              ),
            ) as {labels: typeof labels};
            const prefs = page.locator(
              '[data-dsl4-settings-language=subtitle]',
            );
            async function chooseLanguage(lang: string, expected: string[]) {
              await page.evaluate(() => {
                (
                  globalThis as unknown as ProbeGlobals
                ).lighthouseLabels.length = 0;
              });
              await page.keyboard.press('Escape');
              await prefs.waitFor({state: 'visible'});
              for (const [command, key] of [
                ['navigation.nextAction', '→'],
                ['history.previousAction', '←'],
                ['navigation.nextScene', '↓'],
                ['history.previousScene', '↑'],
              ]) {
                const codes = await page
                  .locator(`[data-dsl4-settings-key-codes="${command}"]`)
                  .textContent({timeout: 5_000});
                assert.ok(codes?.split(' / ').includes(key), `${command} must default to ${key}.`);
              }
              await prefs.selectOption(lang);
              await page.locator('[data-dsl4-settings-close]').click();
              await waitForLabels(page, expected);
            }
            await chooseLanguage('fr', Object.values(french.labels.crossroads));
            await chooseLanguage('ja', Object.values(labels.crossroads));
          }
          await stageTap(page, 0, route === 'stairs' ? -38 : -104);
          const branch =
            route === 'stairs'
              ? lines.stoneSteps!.spareLantern!.subtitle
              : lines.waterside!.keeperBoat!.subtitle;
          await waitForCast(page, route === 'stairs' ? ['MioArm'] : ['RenArm']);
          await stageTap(page, 0, -145);
          await caption(page, branch);
          if (locale === 'ja') await capture(page, touch ? '03.png' : '02.png');
          await stageTap(page, 0, -145);
          const ending = lines.ending!.answeringLight!.subtitle;
          // The first ending click completes the typewriter rather than ending the story.
          await caption(page, ending.slice(0, 2), true);
          await stageTap(page, 0, -145);
          await caption(page, ending);
          if (locale === 'ja' && !touch) await capture(page, '04.png');
          await stageTap(page, 0, -145);
          await page
            .locator('[data-dsl4-application-menu=true]')
            .waitFor({state: 'visible', timeout: 12_000});
          assert.deepEqual(errors, []);
          assert.deepEqual(unexpectedRequests, []);
          console.log(
            `Lighthouse ${locale} ${route}: cast, labels, subtitles and ending verified`,
          );
        } finally {
          await page.close();
        }
      }),
    );
  }
} finally {
  await browser?.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

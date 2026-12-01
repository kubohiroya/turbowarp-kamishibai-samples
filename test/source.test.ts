import {urashima3Directory, urashima3Package, urashima4Directory, urashimaReleaseDirectory} from '../scripts/urashima-packages.ts';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {test} from 'vitest';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';

import {validateAssetManifest} from '@kubohiroya/turbowarp-kamishibai-app/builder';
import {strFromU8, unzipSync} from 'fflate';
import {parse as parseYaml} from 'yaml';

import type {Dsl4Story} from '../scripts/dsl4.ts';
import type {ScratchProject} from '../scripts/scratch.ts';

import {
  AUDIO_UNLOCK_CLOCK_CHECK_DELAY_MS,
  AUDIO_UNLOCK_EVENTS,
  AUDIO_UNLOCK_LIFECYCLE_EVENTS,
  AUDIO_UNLOCK_SCRIPT,
  buildPackagedWeb,
  DEFAULT_WEB_CONFIGURATION,
} from '../scripts/build-packaged-web.ts';
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const sampleDirectory = urashima3Directory;
const require = createRequire(import.meta.url);

function sha256(contents: Uint8Array | string): string {
  return createHash('sha256').update(contents).digest('hex');
}

function readSb3Project(contents: Uint8Array): ScratchProject {
  const archive = unzipSync(new Uint8Array(contents));
  return JSON.parse(strFromU8(archive['project.json'] as Uint8Array)) as ScratchProject;
}

interface PalettePngInspection {
  colorType?: number;
  height?: number;
  paletteEntries?: number;
  transparent: boolean;
  width?: number;
}

function inspectPalettePng(contents: Buffer): PalettePngInspection {
  assert.deepEqual(
    contents.subarray(0, 8),
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    'PNG signature differs',
  );
  let colorType: number | undefined;
  let height: number | undefined;
  let paletteEntries: number | undefined;
  let transparent = false;
  let width: number | undefined;
  for (let offset = 8; offset + 12 <= contents.length; ) {
    const length = contents.readUInt32BE(offset);
    const type = contents.subarray(offset + 4, offset + 8).toString('ascii');
    const data = contents.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'PLTE') paletteEntries = length / 3;
    else if (type === 'tRNS') transparent = data.some((alpha: number) => alpha < 255);
    offset += length + 12;
    if (type === 'IEND') break;
  }
  return {colorType, height, paletteEntries, transparent, width};
}

function assertLoadingBubbleAnchor(project: ScratchProject, description: string): void {
  const loading = project.targets.find((target) => target.name === 'Loading');
  const anchor = project.targets.find((target) => target.name === 'LoadingBubbleAnchor');
  assert.ok(loading, `${description}: Loading target is missing`);
  assert.ok(anchor, `${description}: LoadingBubbleAnchor target is missing`);
  assert.equal(
    Object.values(loading.blocks).some((block) => block.opcode === 'looks_say'),
    false,
    `${description}: Loading still contains looks_say`,
  );
  assert.equal(
    Object.values(anchor.blocks).some((block) => block.opcode === 'looks_say'),
    true,
    `${description}: LoadingBubbleAnchor does not contain looks_say`,
  );
  assert.deepEqual([anchor.x, anchor.y], [1, -20]);
}

function assertPromptPosition(project: ScratchProject, description: string): void {
  const prompt = project.targets.find((target) => target.name === 'prompt');
  assert.ok(prompt, `${description}: prompt target is missing`);
  assert.deepEqual(
    {x: prompt.x, y: prompt.y, size: prompt.size},
    {x: -8, y: 150, size: 100},
    `${description}: prompt target layout differs`,
  );
}

function assertLoadingSkinPosition(project: ScratchProject, description: string): void {
  const loading = project.targets.find((target) => target.name === 'Loading');
  assert.ok(loading, `${description}: Loading target is missing`);
  assert.deepEqual(
    [loading.x, loading.y],
    [1, -62],
    `${description}: Loading target position differs`,
  );
}

test('licenses the repository, runtime, Urashima content, and Packager notices', async () => {
  const runtimePackagePath = require.resolve('@kubohiroya/turbowarp-kamishibai-app/package.json');
  const runtimePackageLicensePath = path.join(path.dirname(runtimePackagePath), 'LICENSE');
  const [
    packageJson,
    runtimePackageJson,
    license,
    runtimePackageLicense,
    licenseSummary,
    runtimeLicense,
    packagerNotice,
  ] = await Promise.all([
    readFile(path.join(projectRoot, 'package.json'), 'utf8').then(JSON.parse),
    readFile(runtimePackagePath, 'utf8').then(JSON.parse),
    readFile(path.join(projectRoot, 'LICENSE'), 'utf8'),
    readFile(runtimePackageLicensePath, 'utf8'),
    readFile(path.join(sampleDirectory, 'LICENSES.md'), 'utf8'),
    readFile(
      path.join(sampleDirectory, 'licenses/tm-kamishibai-MPL-2.0.txt'),
      'utf8',
    ),
    readFile(path.join(sampleDirectory, 'licenses/turbowarp-packager-NOTICE.md'), 'utf8'),
  ]);
  assert.equal(packageJson.license, 'MPL-2.0');
  assert.equal(runtimePackageJson.license, 'MPL-2.0');
  assert(license.startsWith('Mozilla Public License Version 2.0'));
  assert(runtimePackageLicense.startsWith('Mozilla Public License Version 2.0'));
  assert(licenseSummary.includes('MPL-2.0'));
  assert(licenseSummary.includes('CC BY-SA 2.0'));
  assert(licenseSummary.includes('7bd800cb66d6fb18886a4c5cea1b76a6'));
  assert(licenseSummary.includes('tm-kamishibai-MPL-2.0.txt'));
  assert(licenseSummary.includes('6107ce0e62c32297337f4fde803aaec66c2cea14'));
  assert(runtimeLicense.startsWith('Mozilla Public License Version 2.0'));
  assert.equal(runtimeLicense, runtimePackageLicense);
  assert.equal(runtimeLicense, license);
  assert(licenseSummary.includes('turbowarp-packager-NOTICE.md'));
  assert(packagerNotice.includes('TurboWarp Packager 3.13.0'));
  assert(packagerNotice.includes('MPL-2.0'));
});

test('keeps the migrated Scratch assets complete and content-addressed', async () => {
  const directories: [directory: string, expectedCount: number][] = [
    ['images', 26],
    ['sounds', 22],
  ];
  for (const [directory, expectedCount] of directories) {
    const assetDirectory = path.join(urashima4Directory, 'assets', directory);
    const filenames = await readdir(assetDirectory);
    assert.equal(filenames.length, expectedCount);
    for (const filename of filenames) {
      const contents = await readFile(path.join(assetDirectory, filename));
      const md5 = createHash('md5').update(contents).digest('hex');
      assert.equal(md5, path.parse(filename).name, filename);
      if (directory === 'sounds') {
        assert.equal(path.extname(filename), '.mp3');
        assert.equal(contents.subarray(0, 3).toString('ascii'), 'ID3');
      }
    }
  }
});

test('keeps all Urashima actor costumes as compact transparent 64-color PNGs', async () => {
  interface ActorCostume {
    name: string;
    kind: string;
    target?: string;
    uri: string;
    size: number;
    sha256: string;
    contentType: string;
    dataFormat: string;
    metadata: {bitmapResolution: number; rotationCenterX: number; rotationCenterY: number};
  }
  const manifest = JSON.parse(
    await readFile(path.join(sampleDirectory, 'assets.lock.json'), 'utf8'),
  ) as {assets: ActorCostume[]};
  const actorAssets = manifest.assets.filter(
    (asset) => asset.kind === 'costume' && asset.target === 'Actor',
  );
  const expectedGeometry: Record<string, [number, number, number, number]> = {
    Fish1: [354, 359, 177, 179.5],
    Fish2: [353, 360, 173, 180],
    Princess: [360, 360, 180, 180],
    Turtle: [352, 355, 173, 178],
    'Urashima-box-1': [360, 360, 180, 180],
    'Urashima-box-2': [321, 338, 160.5, 169],
    'Urashima-dance-1': [352, 347, 176, 173.25],
    'Urashima-dance-2': [324, 320, 162, 160],
    'Urashima-help-1': [321, 301, 173, 141],
    'Urashima-old-1': [360, 360, 180, 180],
    'Urashima-old-2': [238, 215, 124, 93.5],
    'Urashima-open-1': [360, 360, 180, 180],
    'Urashima-open-2': [259, 264, 129.25, 132],
    'Urashima-open-3': [360, 360, 180, 180],
    'Urashima-ride-1': [358, 355, 178.75, 177.5],
    'Urashima-ride-2': [360, 360, 180, 180],
    'Urashima-surprised': [321, 338, 160.5, 169],
    'Urashima-walk-1': [360, 360, 180, 180],
  };
  assert.equal(actorAssets.length, 18);
  assert.deepEqual(new Set(actorAssets.map(({name}) => name)), new Set(Object.keys(expectedGeometry)));
  assert.equal(
    actorAssets.find(({name}) => name === 'Turtle')?.sha256,
    '5a0453a5fa35ce55ad7ba06122e983432d8c796af6fb88860a76e46ef90d3cfa',
    'Turtle must preserve the restored right-facing composition',
  );
  for (const asset of actorAssets) {
    assert.equal(asset.contentType, 'image/png');
    assert.equal(asset.dataFormat, 'png');
    assert.equal(asset.metadata.bitmapResolution, 1);
    const contents = await readFile(path.join(sampleDirectory, asset.uri.slice('file:'.length)));
    const png = inspectPalettePng(contents);
    assert.equal(png.colorType, 3, `${asset.name} must use an indexed PNG palette`);
    assert((png.paletteEntries ?? 0) <= 64, `${asset.name} exceeds 64 palette entries`);
    assert.equal(png.transparent, true, `${asset.name} lost transparency`);
    const geometry = expectedGeometry[asset.name];
    assert.ok(geometry, `${asset.name} has no expected geometry`);
    const [width, height, rotationCenterX, rotationCenterY] = geometry;
    assert.deepEqual([png.width, png.height], [width, height], `${asset.name} dimensions differ`);
    assert.deepEqual(
      [asset.metadata.rotationCenterX, asset.metadata.rotationCenterY],
      [rotationCenterX, rotationCenterY],
      `${asset.name} rotation center differs`,
    );
  }
  const originalBytes = 6_161_004;
  const compactBytes = actorAssets.reduce((total: number, asset) => total + asset.size, 0);
  assert(compactBytes < originalBytes * 0.1, 'Actor assets must be at least 90% smaller.');
});

test('pins the generic, editor, and player profile contract', async () => {
  const [packageJson, config, artifactsLock, baseSb3] = await Promise.all([
    readFile(path.join(projectRoot, 'package.json'), 'utf8').then(JSON.parse),
    readFile(path.join(sampleDirectory, 'sample.config.json'), 'utf8').then(JSON.parse),
    readFile(path.join(sampleDirectory, 'artifacts.lock.json'), 'utf8').then(JSON.parse),
    readFile(path.join(urashimaReleaseDirectory, 'base/kamishibai.sb3')),
  ]);
  assert.equal(
    packageJson.dependencies['@kubohiroya/turbowarp-kamishibai-app'],
    '3.2.5',
  );
  assert.equal(config.builder.version, '3.2.5');
  assert.equal(config.builder.commit, '6107ce0e62c32297337f4fde803aaec66c2cea14');
  assert.equal(config.baseSb3.profile, 'generic');
  assert.equal(
    config.baseSb3.source,
    'github-release:kubohiroya/turbowarp-kamishibai-app@v3.2.5/kamishibai-3.2.sb3',
  );
  assert.equal(
    config.baseSb3.commit,
    '6107ce0e62c32297337f4fde803aaec66c2cea14',
  );
  assert.equal(config.baseSb3.size, baseSb3.length);
  assert.equal(config.baseSb3.sha256, sha256(baseSb3));
  const baseArchive = unzipSync(new Uint8Array(baseSb3));
  const baseProject = JSON.parse(
    strFromU8(baseArchive['project.json'] as Uint8Array),
  ) as ScratchProject;
  // 3.2.4 replaced the TMPose Bundle with separate successors that the catalog lists.
  assert.equal(baseProject.extensions?.includes('tmposebundle'), false);
  for (const id of ['kubohiroyaassetcache', 'kubohiroyasvgtext', 'kubohiroyabubble', 'kubohiroyatm']) {
    assert(baseProject.extensions?.includes(id), `generic base: ${id} is missing`);
  }
  assert.equal(baseProject.extensionURLs?.text, 'https://extensions.turbowarp.org/lab/text.js');
  const assetCacheUrl = baseProject.extensionURLs?.kubohiroyaassetcache;
  assert.ok(assetCacheUrl, 'generic base: Asset Cache extension URL is missing');
  const assetCacheSource = Buffer.from(
    assetCacheUrl.split(',')[1] as string,
    'base64',
  ).toString('utf8');
  assert(assetCacheSource.includes('// ID: kubohiroyaassetcache'));
  assert(assetCacheSource.includes('this.actorNameOf(target) === actor'));
  assert(assetCacheSource.includes('target.isOriginal'));
  assert(assetCacheSource.includes('this.displayedAssets.delete(target.id)'));
  assert(assetCacheSource.includes('findProjectTargetByName(runtime, name)'));
  assertPromptPosition(baseProject, 'generic base');
  assertLoadingSkinPosition(baseProject, 'generic base');
  const baseStage = baseProject.targets.find((target) => target.isStage);
  assert.ok(baseStage, 'generic base: stage target is missing');
  const baseBlocks = Object.values(baseStage.blocks);
  const transitionProcedures = new Set(
    baseBlocks
      .filter((block) => block.opcode === 'procedures_prototype')
      .map((block) => block.mutation?.proccode),
  );
  const transitionDispatchNames = new Set(
    baseBlocks
      .filter((block) => block.opcode === 'operator_equals')
      .map((block) => block.inputs?.OPERAND2?.[1]?.[1]),
  );
  for (const transitionAction of ['fadeToWhite', 'fadeFromWhite']) {
    assert(transitionProcedures.has(`exec transition ${transitionAction}`));
    assert(transitionDispatchNames.has(transitionAction));
  }
  const finalBrightnessByTransition = Object.fromEntries(
    ['fadeOut', 'fadeUp', 'fadeToWhite', 'fadeFromWhite'].map((transitionAction) => {
      const prototypeEntry = Object.entries(baseStage.blocks).find(
        ([, block]) =>
          block.opcode === 'procedures_prototype' &&
          block.mutation?.proccode === `exec transition ${transitionAction}`,
      );
      assert.ok(prototypeEntry, `${transitionAction} prototype is missing`);
      const blockAt = (id: string | null | undefined) => {
        assert.ok(id, `${transitionAction}: block reference is missing`);
        const block = baseStage.blocks[id];
        assert.ok(block, `${transitionAction}: block ${id} is missing`);
        return block;
      };
      const definition = blockAt(prototypeEntry[1].parent);
      const repeat = blockAt(definition.next);
      const finalBrightness = blockAt(repeat.next);
      assert.equal(finalBrightness.opcode, 'looks_seteffectto');
      return [transitionAction, Number(finalBrightness.inputs?.VALUE[1][1])];
    }),
  );
  assert.deepEqual(finalBrightnessByTransition, {
    fadeOut: -100,
    fadeUp: 0,
    fadeToWhite: 100,
    fadeFromWhite: 0,
  });
  assert.equal(artifactsLock.formatVersion, 2);
  assert.deepEqual(config.profiles, {
    editor: {outputName: '_urashima', script: 'external', assets: 'embedded'},
    player: {outputName: 'urashima', script: 'embedded', assets: 'embedded'},
  });
  assert.deepEqual(Object.keys(artifactsLock.profiles).sort(), ['editor', 'player']);
  assert.deepEqual(DEFAULT_WEB_CONFIGURATION, {
    enabled: false,
    audioUnlock: {enabled: false},
  });
  assert.equal(packageJson.devDependencies['@turbowarp/packager'], '3.13.0');
  assert.equal(config.web.enabled, true);
  assert.equal(config.web.inputProfile, 'player');
  assert.equal(config.web.scriptMode, 'embedded');
  assert.equal(config.web.assets, 'embedded');
  assert.deepEqual(config.web.audioUnlock, {enabled: true});
  assert.equal(config.web.packager.version, '3.13.0');
  assert.equal(config.web.packager.options.target, 'html');
  assert.equal(config.web.packager.options.autoplay, true);
  assert.equal(config.web.packager.options.app.windowTitle, '浦島太郎 | TurboWarp紙芝居');
  assert.equal(config.web.packager.options.cloudVariables.mode, 'disabled');
  assert.deepEqual(artifactsLock.web.input, {
    profile: 'player',
    path: 'urashima.sb3',
    ...artifactsLock.profiles.player.sb3,
  });

  const project = readSb3Project(baseSb3);
  const stage = project.targets.find((target) => target.isStage);
  assert.ok(stage, 'Urashima base: stage target is missing');
  const titleArchive = unzipSync(new Uint8Array(baseSb3));
  const titleCostume = stage.costumes.find(({name}) => name === 'Title');
  const runtimeTitleCostume = stage.costumes.find(({name}) => name === 'TitleRuntime');
  assert.ok(titleCostume, 'Urashima base: Title costume is missing');
  assert.ok(runtimeTitleCostume, 'Urashima base: TitleRuntime costume is missing');
  assert.equal(
    stage.costumes.some(({name}) => name === 'Title-en'),
    false,
    'Urashima base: retired Title-en costume remains',
  );
  assert.match(
    strFromU8(titleArchive[titleCostume.md5ext as string] as Uint8Array),
    /Version 3\.2\.5 \(2026\/11\/23\)/,
    'Urashima base: Title has an unexpected fallback version label',
  );
  assert.doesNotMatch(
    strFromU8(titleArchive[runtimeTitleCostume.md5ext as string] as Uint8Array),
    /<text\b/u,
    'Urashima base: TitleRuntime must remain blank',
  );
  assert.deepEqual(stage.variables.tmposeEmbeddedScript, ['__tmpose_embedded_script', '']);
  assert.deepEqual(
    project.targets.map((target) => target.name),
    [
      'Stage',
      'Actor',
      'prompt',
      'UiItem',
      'officialWebsiteButton',
      'closeTitleButton',
      'Loading',
      'LoadingBubbleAnchor',
    ],
  );
  assert.equal(
    Object.values(stage.variables).some(([name]) => name === 'featureCloneUiItems'),
    false,
  );
  assert.deepEqual(stage.variables.cloneUiItemsEnabled, ['cloneUiItemsEnabled', true]);
  assertLoadingBubbleAnchor(project, 'Urashima base');
  assertPromptPosition(project, 'Urashima base');
  assertLoadingSkinPosition(project, 'Urashima base');
});

test('keeps my-urashima external-script-only and publishes its DSL 4.0 workshop source', async () => {
  const [myUrashima, script, dsl4, config, projectAssets, artifactsLock, princessSource] =
    await Promise.all([
      readFile(path.join(projectRoot, 'stories/my-urashima/my-urashima.sb3')),
      readFile(path.join(projectRoot, 'stories/my-urashima/my-urashima.txt'), 'utf8'),
      readFile(path.join(projectRoot, 'stories/my-urashima/my-urashima.k4.yml'), 'utf8'),
      readFile(path.join(projectRoot, 'stories/my-urashima/sample.config.json'), 'utf8').then(
        JSON.parse,
      ),
      readFile(path.join(projectRoot, 'stories/my-urashima/project-assets.yml'), 'utf8').then(
        parseYaml,
      ),
      readFile(path.join(projectRoot, 'stories/my-urashima/artifacts.lock.json'), 'utf8').then(
        JSON.parse,
      ),
      readFile(path.join(projectRoot, 'stories/my-urashima/assets/Princess-720.png')),
    ]);
  const archive = unzipSync(new Uint8Array(myUrashima));
  const project = JSON.parse(
    strFromU8(archive['project.json'] as Uint8Array),
  ) as ScratchProject;
  const stage = project.targets.find((target) => target.isStage);
  const actor = project.targets.find((target) => target.name === 'Actor');
  const princess = project.targets.find((target) => target.name === 'Princess');

  assertLoadingBubbleAnchor(project, 'my-urashima');
  assertPromptPosition(project, 'my-urashima');
  assertLoadingSkinPosition(project, 'my-urashima');
  assert.ok(stage, 'my-urashima: stage target is missing');
  assert.ok(actor, 'my-urashima: Actor target is missing');
  assert.ok(princess, 'my-urashima: Princess target is missing');
  assert.deepEqual(
    princess.costumes.map(({name, dataFormat}) => ({name, dataFormat})),
    [{name: 'Princess', dataFormat: 'png'}],
  );
  const princessCostume = princess.costumes[0];
  assert.ok(princessCostume, 'my-urashima: Princess costume is missing');
  const princessAssetId = createHash('md5').update(princessSource).digest('hex');
  assert.equal(princessCostume.assetId, princessAssetId);
  assert.equal(princessCostume.md5ext, `${princessAssetId}.png`);
  assert.equal(
    Buffer.from(archive[princessCostume.md5ext as string] as Uint8Array).equals(princessSource),
    true,
  );
  assert.equal(
    sha256(princessSource),
    artifactsLock.projectAssets.files[0].source.sha256,
  );
  assert.deepEqual(
    {
      bitmapResolution: princessCostume.bitmapResolution,
      rotationCenterX: princessCostume.rotationCenterX,
      rotationCenterY: princessCostume.rotationCenterY,
    },
    {bitmapResolution: 2, rotationCenterX: 360, rotationCenterY: 360},
  );
  assert.deepEqual(
    [princessSource.readUInt32BE(16), princessSource.readUInt32BE(20)],
    [720, 720],
  );
  assert.equal(princess.size, 70);
  assert.equal(
    actor.costumes.some(({name}) => name === 'Princess'),
    false,
  );
  assert.deepEqual(stage.variables.tmposeEmbeddedScript, ['__tmpose_embedded_script', '']);
  assert.equal(
    Object.values(stage.lists).every(([, values]) => values.length === 0),
    true,
  );
  assert.deepEqual(
    Object.keys(archive).filter((filename) => filename.endsWith('.txt')),
    [],
  );
  assert.equal(script.includes('asset=Princess,costume\n'), true);
  assert.equal(script.includes('asset=Princess,costume:Actor'), false);
  assert.equal(script.includes('asset=Sewing Machine,sound:@stage:Sewing Machine'), true);
  assert.equal(
    script.includes('setPoseRecognitionSound=Clock Ticking,Sewing Machine'),
    true,
  );
  assert.equal(script.includes('action=Princess:show:Princess:-130,-27,70'), true);
  assert.equal(script.includes('action=Princess:setSkin:p1:70'), false);
  assert.equal(
    script.includes(
      [
        'action=Urashima:setSkin:Urashima-dance-1:45',
        'action=wait:1',
        '#action=Princess:pose:p1,p2,p1,p2:p1,p2,p1,p2:Drum Funky,Drum Funky,Drum Funky,Drum Funky',
      ].join('\n'),
    ),
    true,
  );
  assert.equal(script.includes('action=Urashima:pose:Urashima-dance-1'), false);
  assert.equal(config.scriptReplacements[0].to, 'action=wait:1');
  assert.deepEqual(config.parentStory, {
    name: 'urashima',
    config: '../urashima/sample.config.json',
  });
  assert.deepEqual(config.profile, {
    outputName: 'my-urashima',
    script: 'external',
    assets: 'embedded',
  });
  assert.deepEqual(config.projectAssets, {
    manifest: 'project-assets.yml',
    allowedRoots: ['assets'],
  });
  assert.deepEqual(projectAssets.sprites.Princess, {
    layerOrder: 6,
    visible: false,
    x: 4,
    y: -16,
    size: 70,
    direction: 90,
    draggable: false,
    rotationStyle: 'all around',
    volume: 100,
  });
  assert.deepEqual(projectAssets.assets.Princess, {
    kind: 'costume',
    target: 'Princess',
    file: 'assets/Princess-720.png',
    bitmapResolution: 2,
    rotationCenterX: 360,
    rotationCenterY: 360,
    license: 'CC-BY-SA-4.0: ../../resources/20260801/LICENSES.md',
  });
  assert.equal(artifactsLock.parentStory.name, 'urashima');
  assert.deepEqual(artifactsLock.sb3Toolchain, {
    package: '@kubohiroya/sb3-toolchain',
    version: '0.28.0',
    source: '^0.28.0',
  });
  assert.equal(artifactsLock.parentStory.sourceScript.path, '../../' + urashima3Package + '/source.txt');
  assert.equal(artifactsLock.parentStory.assetManifest.path, '../../' + urashima3Package + '/assets.lock.json');
  assert.equal(artifactsLock.output.sb3.sha256, sha256(myUrashima));
  assert.equal(artifactsLock.output.script.sha256, sha256(script));
  assert.deepEqual(artifactsLock.projectAssets.files, [
    {
      id: 'Princess',
      kind: 'costume',
      target: 'Princess',
      license: 'CC-BY-SA-4.0: ../../resources/20260801/LICENSES.md',
      source: {
        path: 'assets/Princess-720.png',
        size: 92889,
        sha256: 'aefb045b41322faf9dc2c8117141362206ff5dcfcf6ef9b660c3f2709ab5a178',
      },
    },
  ]);
  assert(dsl4.startsWith('kamishibai: "4.0"\n'));
  const dsl4Document = parseYaml(dsl4) as Dsl4Story & Record<string, any>;
  assert.deepEqual(dsl4Document.controls.keymaps.production, {
    Space: 'rehearsal.skipPose',
    ArrowRight: 'rehearsal.skipAction',
    ArrowDown: 'rehearsal.skipScene',
  });
  assert.equal(dsl4Document.recognition.navigation.allowSkip, true);
  assert.match(dsl4, /^\s{2}Princess: costume:Princess$/mu);
  assert.match(dsl4, /^\s{2}Princess: Princess$/mu);
  assert.match(
    dsl4,
    /^#  p1: costume:Princess\n#  p2: costume:Princess\n#  p3: costume:Princess\n#  p4: costume:Princess$/mu,
  );
  assert.equal((dsl4.match(/^#      - Princess\.pose:/gmu) ?? []).length, 3);
  assert.equal((dsl4.match(/^\s{6}- Princess\.pose:/gmu) ?? []).length, 0);
  assert.match(dsl4, /^\s{2}welcome-to-dragon-castle:\n\s{4}recognitionModel: PoseModel2$/mu);
  assert.match(
    dsl4,
    /^\s{6}- Urashima\.setSkin:\n\s{10}skin: Urashima-dance-1\n\s{6}- wait: 1\n(?:^#.*\n){4}\s{6}- wait: 2$/mu,
  );
});

test('keeps shared Packager output disabled unless a sample enables it', async () => {
  assert.deepEqual(
    await buildPackagedWeb({inputSb3Path: '', outputSampleDirectory: ''}),
    {enabled: false},
  );
});

test('recovers interrupted or stalled-running WebKit audio after touch completion', async () => {
  // 音声アンロックスクリプトを VM サンドボックスで動かすための最小限のブラウザ模造。
  type SandboxListener = (event: Record<string, unknown>) => void;
  const createEventTarget = () => {
    const listeners = new Map<string, Set<SandboxListener>>();
    return {
      listeners,
      addEventListener(eventName: string, listener: SandboxListener) {
        if (!listeners.has(eventName)) listeners.set(eventName, new Set());
        listeners.get(eventName)!.add(listener);
      },
      removeEventListener(eventName: string, listener: SandboxListener) {
        listeners.get(eventName)?.delete(listener);
      },
      dispatch(eventName: string, properties: Record<string, unknown> = {}) {
        for (const listener of [...(listeners.get(eventName) ?? [])]) {
          listener({type: eventName, ...properties});
        }
      },
    };
  };

  let currentTime = 4;
  let resumeCalls = 0;
  let suspendCalls = 0;
  let primeStarts = 0;
  const timers: {callback: () => void; delay: number}[] = [];
  const runNextTimer = () => {
    const timer = timers.shift();
    assert.ok(timer, 'a pending audio-unlock timer is required');
    timer.callback();
  };
  const audioContext = {
    state: 'interrupted',
    sampleRate: 44100,
    destination: {},
    get currentTime() {
      return currentTime;
    },
    createBuffer() {
      return {};
    },
    createBufferSource() {
      return {
        buffer: null as unknown,
        onended: null as (() => void) | null,
        connect() {},
        disconnect() {},
        start() {
          primeStarts += 1;
          this.onended?.();
        },
      };
    },
    async resume() {
      resumeCalls += 1;
      this.state = 'running';
    },
    async suspend() {
      suspendCalls += 1;
      this.state = 'suspended';
    },
  };
  const documentTarget = createEventTarget();
  const windowTarget = createEventTarget();
  const document = Object.assign(documentTarget, {visibilityState: 'visible'});
  const window = Object.assign(windowTarget, {
    scaffolding: {vm: {runtime: {audioEngine: {audioContext}}}},
    setTimeout(callback: () => void, delay: number) {
      timers.push({callback, delay});
    },
  }) as unknown as ReturnType<typeof createEventTarget> & {
    __tmposeAudioUnlockState: TmposeAudioUnlockState;
    [key: string]: unknown;
  };
  runInNewContext(AUDIO_UNLOCK_SCRIPT, {
    console: {warn() {}},
    document,
    window,
  });

  assert.deepEqual(AUDIO_UNLOCK_EVENTS, [
    'pointerdown',
    'pointerup',
    'touchend',
    'mousedown',
    'click',
    'keydown',
  ]);
  assert.deepEqual(AUDIO_UNLOCK_LIFECYCLE_EVENTS, ['visibilitychange', 'pageshow']);
  assert.equal(window.__tmposeAudioUnlockState.listenersInstalled, true);

  document.dispatch('pointerdown', {pointerType: 'touch'});
  assert.equal(window.__tmposeAudioUnlockState.ignoredEvents, 1);
  assert.equal(resumeCalls, 0);

  document.dispatch('pointerup', {pointerType: 'touch'});
  await new Promise(setImmediate);
  assert.equal(resumeCalls, 1);
  assert.equal(suspendCalls, 0);
  assert.equal(primeStarts, 2);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].delay, AUDIO_UNLOCK_CLOCK_CHECK_DELAY_MS);
  currentTime += 0.5;
  runNextTimer();
  assert.equal(window.__tmposeAudioUnlockState.lastEvent, 'pointerup');
  assert.equal(window.__tmposeAudioUnlockState.lastPointerType, 'touch');
  assert.equal(window.__tmposeAudioUnlockState.completed, true);
  assert.equal(window.__tmposeAudioUnlockState.clockAdvanced, true);
  assert.equal(window.__tmposeAudioUnlockState.primeCompletions, 2);
  assert.equal(window.__tmposeAudioUnlockState.listenersInstalled, false);

  window.__tmposeAudioUnlockState.hasActivated = false;
  window.dispatch('pageshow', {persisted: true});
  audioContext.state = 'running';
  document.dispatch('pointerup', {pointerType: 'touch'});
  await new Promise(setImmediate);
  assert.equal(resumeCalls, 2);
  assert.equal(suspendCalls, 1);
  assert.equal(timers.length, 1);
  currentTime += 0.5;
  runNextTimer();
  assert.equal(window.__tmposeAudioUnlockState.completed, true);
  assert.equal(window.__tmposeAudioUnlockState.clockAdvanced, true);
  assert.equal(window.__tmposeAudioUnlockState.primeCompletions, 4);

  audioContext.state = 'suspended';
  window.dispatch('pageshow', {persisted: true});
  await new Promise(setImmediate);
  assert.equal(resumeCalls, 3);
  assert.equal(timers.length, 1);
  currentTime += 0.5;
  runNextTimer();
  assert.equal(window.__tmposeAudioUnlockState.lifecycleEvents, 1);
  assert.equal(window.__tmposeAudioUnlockState.lastLifecycleEvent, 'pageshow');
  assert.equal(window.__tmposeAudioUnlockState.completed, true);
  assert.equal(window.__tmposeAudioUnlockState.clockAdvanced, true);
  assert.equal(window.__tmposeAudioUnlockState.primeCompletions, 6);
});

test('locks every external script asset and publishes DSL 3.2 and DSL 4.0 scripts', async () => {
  const [source, published, dsl4, rawAssetManifest] = await Promise.all([
    readFile(path.join(sampleDirectory, 'source.txt'), 'utf8'),
    readFile(path.join(sampleDirectory, 'urashima.txt'), 'utf8'),
    readFile(path.join(urashima4Directory, 'urashima.k4.yml'), 'utf8'),
    readFile(path.join(sampleDirectory, 'assets.lock.json'), 'utf8').then(JSON.parse),
  ]);
  const assetManifest = validateAssetManifest(rawAssetManifest) as {
    assets: {name: string; kind: string; contentType: string; dataFormat: string}[];
  };
  const expectedSceneComments = Array.from(
    {length: 10},
    (_, index) => `# scene ${index}`,
  );
  for (const script of [source, published]) {
    assert(script.startsWith('kamishibai=3.2\n'));
    assert.deepEqual(script.match(/^# scene \d+$/gmu), expectedSceneComments);
  }
  assert(dsl4.startsWith('kamishibai: "4.0"\n'));
  const dsl4Document = parseYaml(dsl4) as Dsl4Story & Record<string, any>;
  assert.ok(dsl4Document.assets, 'urashima.k4.yml must declare assets');
  const dsl4Assets = Object.values(dsl4Document.assets);
  assert.equal(dsl4Assets.length, 51);
  // The 48 images and sounds travel in the SB3. The three pose models are named by address
  // instead, because their weights alone were 17.7 MB of a 28 MB file; the bytes stay in
  // stories/urashima/pose-models and are published with the story directory, so the addresses
  // below resolve to the files dsl4-inputs.lock.json pins. scripts/verify-urashima-dsl4.ts
  // checks that pairing; this test only fixes which assets are named and which are carried.
  const poseModelBaseUrl =
    'https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/urashima/pose-models';
  const poseModelIds = ['PoseModel1', 'PoseModel2', 'PoseModel3'];
  assert.deepEqual(
    Object.entries(dsl4Document.assets)
      .filter(([, asset]) => asset.delivery === 'remote' || asset.source !== undefined)
      .map(([id]) => id),
    poseModelIds,
  );
  assert.equal(
    Object.entries(dsl4Document.assets)
      .filter(([id]) => !poseModelIds.includes(id))
      .every(
        ([, asset]) =>
          typeof asset === 'object' &&
          typeof asset.file === 'string' &&
          asset.delivery !== 'remote' &&
          asset.source === undefined,
      ),
    true,
  );
  for (const [id, directory] of [
    ['PoseModel1', '1and2'],
    ['PoseModel2', '3and4'],
    ['PoseModel3', '6and7'],
  ] as const) {
    assert.equal(dsl4Document.assets[id].file, undefined, id);
    assert.equal(dsl4Document.assets[id].delivery, 'remote', id);
    assert.equal(dsl4Document.assets[id].source?.url, `${poseModelBaseUrl}/${directory}/`, id);
  }
  assert.equal(dsl4Document.scenes, undefined);
  const sceneNames = [
    'opening', 'beach', 'ocean', 'welcome-to-dragon-castle', 'goodby-dragon-castle',
    'home-village', 'open-the-box', 'regret', 'curtain-call', 'end credit',
  ];
  assert.deepEqual(dsl4Document.include, sceneNames.map((name) => name.replaceAll(' ', '-') + '.k4.yml'));
  for (const [index, filename] of dsl4Document.include.entries()) {
    const module = parseYaml(await readFile(path.join(urashima4Directory, filename), 'utf8'));
    assert.deepEqual(Object.keys(module), ['scenes']);
    assert.deepEqual(Object.keys(module.scenes), [sceneNames[index]]);
    if (sceneNames[index] === 'beach') {
      assert.equal(module.scenes.beach.recognitionModel, 'PoseModel1');
      assert(module.scenes.beach.actions.some((action: object) => Object.hasOwn(action, 'Urashima.pose')));
    }
  }
  assert.deepEqual(dsl4Document.controls.keymaps.production, {
    Space: 'rehearsal.skipPose',
    ArrowRight: 'rehearsal.skipAction',
    ArrowDown: 'rehearsal.skipScene',
  });
  assert.equal(dsl4Document.recognition.navigation.allowSkip, true);
  const externalLines = source
    .split(/\r?\n/u)
    .filter((line) => /^asset=.*,(?:file|https?):/u.test(line));
  assert.equal(externalLines.length, 44);
  assert.equal(assetManifest.assets.length, 44);
  assert.equal(
    assetManifest.assets
      .filter((asset) => asset.kind === 'stageSound')
      .every((asset) => asset.contentType === 'audio/mpeg' && asset.dataFormat === 'mp3'),
    true,
  );
  assert.deepEqual(
    new Set(externalLines.map((line) => line.slice('asset='.length, line.indexOf(',')))),
    new Set(assetManifest.assets.map((asset) => asset.name)),
  );
  assert.equal(/^(?:asset=.*,(?:file|https?):)/mu.test(published), false);
  assert.equal(published.includes('asset=Stars,backdrop'), true);
  assert.equal(
    published.includes('asset=TextPlaceholder,costume:prompt:ui-placeholder'),
    true,
  );
  assert.equal(/^asset=.*?,text$/mu.test(published), false);
  assert.equal(source.includes('setLoadingBackdrop=Stars'), true);
  assert.equal(published.includes('setLoadingBackdrop=Stars'), true);
  assert.equal(source.includes('setLoadingCostume=Fish1,Fish2'), true);
  assert.equal(published.includes('setLoadingCostume=Fish1,Fish2'), true);
  assert.equal(
    source.includes('asset=Sewing Machine,file:assets/sounds/cfc75b8ec10d522a49e754cee372fcb9.mp3'),
    true,
  );
  assert.equal(
    published.includes('asset=Sewing Machine,sound:@stage:Sewing Machine'),
    true,
  );
  assert.equal(
    source.includes('setPoseRecognitionSound=Clock Ticking,Sewing Machine'),
    true,
  );
  assert.equal(
    published.includes('setPoseRecognitionSound=Clock Ticking,Sewing Machine'),
    true,
  );
  for (const definition of ['text=ui.prompt:ポーズをとろう！']) {
    assert.equal(published.includes(definition), true, definition);
  }
  for (const definition of [
    'svgTextStyle=default:#ffffff:#575e75:Helvetica:100:left:up-right',
    'svgTextStyle=narration:#00000000:#ffffff:Noto Sans JP:200:center:up',
    'svgTextStyle=ending:#00000000:#ffffff:Noto Sans JP:300:center:up',
  ]) {
    assert.equal(published.includes(definition), true, definition);
  }
  for (const obsoleteDefinition of [
    'text=ui.invalidScript:',
    'text=ui.open:',
    'text=ui.reload:',
    'text=ui.about:',
  ]) {
    assert.equal(source.includes(obsoleteDefinition), false, obsoleteDefinition);
    assert.equal(published.includes(obsoleteDefinition), false, obsoleteDefinition);
  }
  assert.equal(/^action=text:/mu.test(published), false);
  assert.equal(
    published.includes('action=Narration:setText:むかし:narration'),
    true,
  );
  assert.equal(
    published.includes(
      'action=Narration:setText:むかし　むかし、\\nあるところに...:narration',
    ),
    true,
  );
  assert.equal(
    published.includes('action=Narration:setText:お し ま い:ending'),
    true,
  );
  assert.equal(
    published.match(/^action=Narration:show:TextPlaceholder:0,0,100$/gmu)?.length,
    2,
  );
  const danceScene = published.slice(
    published.indexOf('sceneLabel=welcome to dragon castle'),
    published.indexOf('sceneLabel=goodbye dragon castle'),
  );
  const danceFishActions = [
    'action=bgm:Jump',
    'action=Fish:show:Fish1:-130,-27,70',
    'action=Fish:setLayer:back',
    'action=Fish:loop:Fish1,Fish2:0.3,0.3',
    'action=Urashima:setSkin:Urashima-dance-1:45',
  ];
  assert.equal(danceFishActions.every((action) => danceScene.includes(action)), true);
  assert.deepEqual(
    danceFishActions.map((action) => danceScene.indexOf(action)),
    danceFishActions.map((action) => danceScene.indexOf(action)).toSorted((a, b) => a - b),
  );
  assert.equal(danceScene.includes('action=Fish:show:-130,-27,70'), false);
  assert.equal(/^setRuntimeVariable=Narration:/mu.test(published), false);
  assert.equal(/^action=Prompt:show:Narration:/mu.test(published), false);
});

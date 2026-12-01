import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';
import {parse, parseDocument, stringify} from 'yaml';
export const storyRoot = fileURLToPath(new URL('./story', import.meta.url));
const capability = '// Kamishibai capabilities: localized-labels-v1';
const title = '灯台に火をともす | TurboWarp紙芝居';
const blockProjectFilename = 'lighthouse-blocks-4.0.sb3';
export const lighthousePlaybackLanguages = [
  {locale: 'ja', label: '日本語版', filename: 'lighthouse-ja.sb3'},
  {locale: 'en', label: '英語版', filename: 'lighthouse-en.sb3'},
  {locale: 'fr', label: 'フランス語版', filename: 'lighthouse-fr.sb3'},
];
const spriteSpecs = [
  {
    name: 'StairsChoice',
    costume: 'StairsButton',
    file: 'button.svg',
    center: [153, 25],
  },
  {
    name: 'ShoreChoice',
    costume: 'ShoreButton',
    file: 'button.svg',
    center: [153, 25],
  },
  {
    name: 'StairsLabel',
    costume: 'StairsText',
    file: 'label.svg',
    center: [10, 10],
  },
  {
    name: 'ShoreLabel',
    costume: 'ShoreText',
    file: 'label.svg',
    center: [10, 10],
  },
];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function createActorBase(base) {
  const archive = unzipSync(base);
  const project = JSON.parse(strFromU8(archive['project.json']));
  const url = project.extensionURLs?.kubohiroyakamishibai4;
  const prefix = 'data:text/javascript;base64,';
  assert(
    typeof url === 'string' &&
      url.startsWith(prefix) &&
      Buffer.from(url.slice(prefix.length), 'base64')
        .toString('utf8')
        .includes(capability),
    'The App base does not support localized choice labels (localized-labels-v1).',
  );
  const cast = JSON.parse(
    await readFile(path.join(storyRoot, 'actors.source.json'), 'utf8'),
  );
  const stage = project.targets.find((target) => target.isStage);
  assert(stage);
  for (const {name, costumes, directory} of [
    ...cast.map((actor) => ({...actor, directory: 'art'})),
    ...spriteSpecs.map(({name, costume, file, center}) => ({
      name,
      directory: 'assets',
      costumes: [{name: costume, file, center}],
    })),
  ]) {
    const imported = await Promise.all(
      costumes.map(async ({name, file, center}) => {
        assert.equal(path.basename(file), file);
        const bytes = await readFile(path.join(storyRoot, directory, file));
        const assetId = createHash('md5').update(bytes).digest('hex');
        const md5ext = `${assetId}.svg`;
        if (directory === 'art')
          assert.equal(file, md5ext, 'Illustrated costume digest differs');
        archive[md5ext] = bytes;
        return {
          name,
          assetId,
          md5ext,
          dataFormat: 'svg',
          rotationCenterX: center[0],
          rotationCenterY: center[1],
        };
      }),
    );
    if (name === 'Stage') {
      stage.costumes.push(...imported);
      continue;
    }
    assert(!project.targets.some((target) => target.name === name));
    project.targets.push({
      isStage: false,
      name,
      variables: {},
      lists: {},
      broadcasts: {},
      blocks: {},
      comments: {},
      currentCostume: 0,
      costumes: imported,
      sounds: [],
      volume: 100,
      layerOrder: project.targets.length,
      visible: false,
      x: 0,
      y: 0,
      size: 100,
      direction: 90,
      draggable: false,
      rotationStyle: "don't rotate",
    });
  }
  archive['project.json'] = strToU8(JSON.stringify(project));
  return zipSync(archive, {mtime: new Date(1980, 0, 1)});
}
function lighthouseBuildArgs(basePath, sourceRoot) {
  return [
    'build-dsl4',
    '--base',
    basePath,
    '--project-root',
    sourceRoot,
    '--source',
    'main.k4.yml',
    '--control-profile',
    'production',
    '--channel',
    'bundled',
    '--replace-existing',
  ];
}
async function buildLighthouseBlocks(
  basePath,
  directory,
  builder,
  services,
  run,
) {
  const sourceRoot = path.join(directory, 'block-story');
  const sourcePath = path.join(sourceRoot, 'main.k4.yml');
  const source = await readFile(path.join(storyRoot, 'main.k4.yml'), 'utf8');
  const story = parse(source);
  const [labelText, lineText] = await Promise.all(
    ['labels', 'lines'].map((name) =>
      readFile(path.join(storyRoot, 'tracks/ja', `${name}.k4.yml`), 'utf8'),
    ),
  );
  const {labels} = parse(labelText);
  const {lines} = parse(lineText);
  // App 4.0.54 can play localized graphs but its YAML-to-block CLI does not accept them.
  // Materialize Japanese text in the editing copy; playback uses the shared tracks.
  delete story.localization;
  for (const [scene, actions] of Object.entries(story.scenes)) {
    for (const action of actions) {
      for (const [opcode, value] of Object.entries(action)) {
        if (!value || typeof value !== 'object') continue;
        if (opcode.endsWith('.setText') && 'labelId' in value) {
          const {labelId, ...options} = value;
          assert(typeof labelId === 'string');
          const text = labels[scene]?.[labelId];
          assert(
            typeof text === 'string',
            `Missing Japanese lighthouse label ${scene}.${labelId}.`,
          );
          action[opcode] = {...options, text};
        } else if (opcode.endsWith('.say') && 'lineId' in value) {
          const {lineId, ...options} = value;
          assert(typeof lineId === 'string');
          const text = lines[scene]?.[lineId]?.subtitle;
          assert(
            typeof text === 'string',
            `Missing Japanese lighthouse line ${scene}.${lineId}.`,
          );
          action[opcode] = {...options, text};
        }
      }
    }
  }
  const blockSource = stringify(story);
  await copyStoryInputs(sourceRoot);
  await writeFile(sourcePath, blockSource);
  const built = path.join(directory, 'blocks-base.sb3');
  const authored = path.join(directory, 'blocks-authored.sb3');
  run([
    ...lighthouseBuildArgs(basePath, sourceRoot),
    '--embedded-source-documents',
    '--output',
    built,
  ]);
  run([
    'author-block-dsl',
    '--base',
    built,
    '--input',
    sourcePath,
    '--output',
    authored,
    ...builder.authorOptions,
  ]);
  const output = path.join(directory, blockProjectFilename);
  const baseArchive = await readFile(built);
  const blockArchive = await services.buildEditableBlockSource(
    authored,
    path.join(directory, 'blocks-source'),
    baseArchive,
    builder.refreshRuntime,
    builder.root,
    'main.k4.yml',
  );
  await writeFile(output, blockArchive);
  const exportResult = execFileSync(
    process.execPath,
    [
      builder.cli,
      'export-block-dsl',
      '--input',
      output,
      '--output-dir',
      path.join(directory, 'block-export'),
      '--name',
      'lighthouse',
      '--format',
      'json',
    ],
    {encoding: 'utf8'},
  );
  const original = unzipSync(baseArchive);
  const edited = unzipSync(blockArchive);
  const originalProject = JSON.parse(strFromU8(original['project.json']));
  const editedProject = JSON.parse(strFromU8(edited['project.json']));
  const exported = await services.readExportedDsl4Source(
    exportResult,
    builder.root,
    editedProject,
  );
  const [expected, actual] = await Promise.all([
    services.canonicalDsl4ProjectStory(
      blockSource,
      originalProject,
      original,
      builder.root,
      sourceRoot,
    ),
    services.canonicalDsl4ProjectStory(
      exported,
      editedProject,
      edited,
      builder.root,
      sourceRoot,
    ),
  ]);
  assert.equal(
    actual,
    expected,
    'Lighthouse blocks must retain the Japanese source and assets.',
  );
}
/** Build the Web player and the editable block project from the same Standard base. */
export async function buildLighthouseFromBase({
  base,
  builder,
  services,
  outputDirectory,
  siteOnly = false,
}) {
  const actorBase = await createActorBase(base);
  const temporary = await mkdtemp(
    path.join(tmpdir(), 'kamishibai-lighthouse-'),
  );
  const run = (args) =>
    execFileSync(process.execPath, [builder.cli, ...args], {stdio: 'inherit'});
  try {
    const basePath = path.join(temporary, 'actor-base.sb3');
    await writeFile(basePath, actorBase);
    const buildArgs = [
      ...lighthouseBuildArgs(basePath, storyRoot),
      '--localized-story',
    ];
    const editable = 'lighthouse-editor.sb3';
    const player = 'lighthouse.sb3';
    run([
      'validate-dsl4',
      '--localized-story',
      '--input',
      path.join(storyRoot, 'main.k4.yml'),
    ]);
    if (!siteOnly) {
      run([
        ...buildArgs,
        '--embedded-source-documents',
        '--output',
        path.join(temporary, editable),
      ]);
    }
    run([
      ...buildArgs,
      '--distribution-profile',
      'compiled',
      '--output',
      path.join(temporary, player),
    ]);
    const web = await services.packageWeb(
      path.join(temporary, player),
      temporary,
      title,
    );
    await buildLighthouseBlocks(basePath, temporary, builder, services, run);
    const results = siteOnly
      ? [blockProjectFilename, web]
      : [editable, player, blockProjectFilename, web];
    await mkdir(path.join(outputDirectory, 'web'), {recursive: true});
    return await Promise.all(
      results.map(async (filename) => {
        const input = path.join(temporary, filename);
        const bytes = await readFile(input);
        await copyFile(input, path.join(outputDirectory, filename));
        return {path: filename, size: bytes.length, sha256: digest(bytes)};
      }),
    );
  } finally {
    await rm(temporary, {recursive: true, force: true});
  }
}
async function copyStoryInputs(destination) {
  await mkdir(destination, {recursive: true});
  await Promise.all(
    ['art', 'assets', 'tracks'].map((name) =>
      cp(path.join(storyRoot, name), path.join(destination, name), {
        recursive: true,
      }),
    ),
  );
}
function selectLanguage(source, locale) {
  const document = parseDocument(source);
  assert.equal(document.errors.length, 0);
  const track = document.getIn(['localization', 'tracks', locale]);
  assert(typeof track === 'string');
  // Ship one track in each fixed-language edition, regardless of browser preference.
  document.setIn(
    ['localization', 'tracks'],
    document.createNode({[locale]: track}),
  );
  document.setIn(['localization', 'default'], locale);
  return document.toString();
}
export async function buildLighthousePlayback({
  base,
  builder,
  services,
  outputDirectory,
  runtime,
}) {
  const actorBase = await createActorBase(base);
  const temporary = await mkdtemp(
    path.join(tmpdir(), 'kamishibai-lighthouse-playback-'),
  );
  try {
    const basePath = path.join(temporary, 'actor-base.sb3');
    const source = await readFile(path.join(storyRoot, 'main.k4.yml'), 'utf8');
    await Promise.all([
      writeFile(basePath, actorBase),
      copyStoryInputs(temporary),
    ]);
    const outputs = [];
    const buildArgs = [
      ...lighthouseBuildArgs(basePath, temporary),
      '--localized-story',
    ];
    for (const {locale, filename} of lighthousePlaybackLanguages) {
      await writeFile(
        path.join(temporary, 'main.k4.yml'),
        selectLanguage(source, locale),
      );
      const output = path.join(temporary, filename);
      execFileSync(
        process.execPath,
        [
          builder.cli,
          ...buildArgs,
          '--distribution-profile',
          'compiled',
          '--output',
          output,
        ],
        {stdio: 'inherit'},
      );
      const bytes = await readFile(output);
      outputs.push({
        locale,
        path: filename,
        size: bytes.length,
        sha256: digest(bytes),
      });
    }
    const [blocks, web] = await buildLighthouseFromBase({
      base,
      builder,
      services,
      outputDirectory,
      siteOnly: true,
    });
    assert(blocks && web);
    const manifest = {runtime, outputs, blocks, web};
    await mkdir(outputDirectory, {recursive: true});
    await Promise.all(
      outputs.map(({path: filename}) =>
        copyFile(
          path.join(temporary, filename),
          path.join(outputDirectory, filename),
        ),
      ),
    );
    await writeFile(
      path.join(outputDirectory, 'playback-manifest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
    return manifest;
  } finally {
    await rm(temporary, {recursive: true, force: true});
  }
}

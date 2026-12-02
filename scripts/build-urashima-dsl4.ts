import {urashima4Directory, urashimaReleaseDirectory} from './urashima-packages.ts';
import {composeDsl4Source, simplifyPublishedDsl4Blocks} from './simplify-published-dsl4-blocks.ts';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {createDeterministicSb3, importSb3} from '@kubohiroya/sb3-toolchain';
import {writeSb3ExtensionFormat} from '@kubohiroya/turbowarp-sb3-save-format/writer';
import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';
import {parse} from 'yaml';

import {appBasePath} from './app-dependency.ts';
import {readDsl4StoryConfig} from './story-config.ts';
import {buildEditableBlockSource} from './build-dsl4-block-source.ts';
import {resolveBlockAuthoringBuilder} from './block-authoring-builder.ts';
import {extensionSaveCapabilities, readBlockProjectExtensions} from './block-project-extensions.ts';
import type {Dsl4ArtifactLock, Dsl4Story} from './dsl4.ts';
import type {ScratchProject} from './scratch.ts';
import {verifyStructuredBlockSource} from './verify-structured-block-source.ts';
import type {Dsl4Limits} from './story-config.ts';
import {ensureUrashimaDsl4Inputs} from './update-urashima-dsl4-inputs.ts';
import {assertSameBytes} from './same-bytes.ts';
import {arrangeSb3} from './arrange-sb3.ts';
import {layOutStageScripts, stageLayoutPath} from './stage-layout.ts';
import {requireFresh} from './artifact-freshness.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const storyDirectory = urashima4Directory;
const artifactLockPath = path.join(storyDirectory, 'dsl4-artifacts.lock.json');
const defaultKamishibaiRoot = path.resolve(projectRoot, '../turbowarp-kamishibai-app');
const kamishibaiRootEnvironmentName = 'TURBOWARP_KAMISHIBAI_APP_ROOT';

function sha256(contents: Uint8Array | string): string {
  return createHash('sha256').update(contents).digest('hex');
}

function commandResult(
  command: string,
  arguments_: readonly string[],
  options: {cwd?: string} = {},
): string {
  const result = spawnSync(command, [...arguments_], {encoding: 'utf8', ...options});
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `Command failed (${result.status}): ${command} ${arguments_.join(' ')}\n${result.stdout}${result.stderr}`,
    );
  }
  return result.stdout.trim();
}

export interface BuildUrashimaDsl4Options {
  kamishibaiRoot?: string;
  publishedOutputPath?: string;
  verifyCommittedOutput?: boolean;
  writeLock?: boolean;
}

function parseArguments(arguments_: readonly string[]): BuildUrashimaDsl4Options {
  let kamishibaiRoot = path.resolve(
    process.env[kamishibaiRootEnvironmentName] ?? defaultKamishibaiRoot,
  );
  let writeLock = false;
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (argument === '--write-lock') writeLock = true;
    else if (argument === '--kamishibai-root') {
      index += 1;
      const value = arguments_[index];
      assert(value, '--kamishibai-root requires a directory.');
      kamishibaiRoot = path.resolve(value);
    } else throw new Error(`Unknown argument: ${argument}`);
  }
  return {kamishibaiRoot, writeLock};
}

async function writeAtomically(outputPath: string, contents: Uint8Array): Promise<void> {
  await mkdir(path.dirname(outputPath), {recursive: true});
  const temporaryPath = `${outputPath}.tmp-${process.pid}`;
  await writeFile(temporaryPath, contents);
  await rename(temporaryPath, outputPath);
}

function inspectStory(source: string): {assetCount: number; remoteAssetCount: number} {
  const document = parse(source, {uniqueKeys: true}) as Dsl4Story;
  const assets = Object.values(document.assets ?? {});
  assert(assets.length > 0, 'urashima.k4.yml must declare assets.');
  assert(
    assets.every((asset) => typeof asset === 'object' && asset !== null && !Array.isArray(asset)),
    'Every DSL 4.0 Urashima asset must use an explicit mapping declaration.',
  );
  const remoteAssets = assets.filter(
    (asset) => asset.delivery === 'remote' || asset.source !== undefined,
  );
  /**
   * The three Teachable Machine pose models are named by address; everything else is carried in
   * the SB3. The models' weights were 17.7 MB of a 28 MB file, so embedding them made the work's
   * script and blocks less than a thousandth of what a player downloads. The bytes still live in
   * stories/urashima/pose-models and are published with the story directory, which is what the
   * addresses point at; scripts/verify-urashima-dsl4.ts checks that pairing and refuses any other
   * host.
   */
  assert.equal(remoteAssets.length, 3, 'Only the three pose models may be named by address.');
  assert(
    remoteAssets.every((asset) => asset.kind === 'recognitionModel' && asset.file === undefined),
    'A remotely delivered Urashima asset must be a recognition model with no embedded file.',
  );
  assert(
    assets.every(
      (asset) =>
        remoteAssets.includes(asset) ||
        (typeof asset.file === 'string' && asset.file.length > 0),
    ),
  );
  return {assetCount: assets.length, remoteAssetCount: remoteAssets.length};
}

function inspectProject(sb3Bytes: Uint8Array): {
  archiveEntryCount: number;
  embeddedFileCount: number;
  targetNames: string[];
} {
  const archive = unzipSync(new Uint8Array(sb3Bytes));
  const project = JSON.parse(strFromU8(archive['project.json'] as Uint8Array)) as ScratchProject;
  const requiredTargets = ['Stage', 'Urashima', 'Turtle', 'Princess', 'Fish', 'Narration'];
  for (const name of requiredTargets) {
    assert.equal(
      project.targets.filter((target) => target.name === name).length,
      1,
      `Generated project must contain one ${name} target.`,
    );
  }
  assert(project.extensions?.includes('kubohiroyakamishibai4'));
  const runtimeUrl = project.extensionURLs?.kubohiroyakamishibai4;
  assert.equal(typeof runtimeUrl, 'string');
  assert(runtimeUrl?.startsWith('data:'));
  const component =
    project.extensionStorage?.kubohiroyakamishibai4?.components?.kubohiroyakamishibairuntime4;
  assert(component, 'DSL 4.0 runtime component is missing.');
  return {
    archiveEntryCount: Object.keys(archive).length,
    embeddedFileCount: component.assets.files.length,
    targetNames: project.targets.map((target) => target.name),
  };
}

/** Inspect the final schema block view together with its canonical named source. */
function inspectBlockProject(
  sb3Bytes: Uint8Array,
  sourceText: string,
): {archiveEntryCount: number; targetNames: string[]} {
  const archive = unzipSync(new Uint8Array(sb3Bytes));
  const project = JSON.parse(strFromU8(archive['project.json'] as Uint8Array)) as ScratchProject;
  const stage = project.targets.find((target) => target.name === 'Stage');
  assert(stage, 'The block source project must keep its Stage.');
  for (const name of ['Stage', 'Urashima', 'Turtle', 'Princess', 'Fish', 'Narration']) {
    assert.equal(
      project.targets.filter((target) => target.name === name).length,
      1,
      `The block source project must contain one ${name} target.`,
    );
  }
  assert(project.extensions?.includes('kubohiroyakamishibai4'));
  verifyStructuredBlockSource(project, sourceText, archive);
  const component =
    project.extensionStorage?.kubohiroyakamishibai4?.components?.kubohiroyakamishibairuntime4;
  assert.equal(
    component?.application?.mode,
    'story',
    'The named document root must start the migrated block story.',
  );
  assert(component?.sourceDocuments, 'The block view must retain its canonical named source.');
  assert(component.editorViews, 'The schema block view must be recorded explicitly.');
  assert(component.source.text.length > 0, 'The canonical runtime projection must be present.');
  return {
    archiveEntryCount: Object.keys(archive).length,
    targetNames: project.targets.map((target) => target.name),
  };
}

/** The editor uses the Plus Manifest to read verified JS files from the ZIP. */
async function embedBlockExtensionFiles(input: Uint8Array, version: string): Promise<Buffer> {
  const archive = unzipSync(input);
  const project = JSON.parse(strFromU8(archive['project.json']!)) as ScratchProject;
  const ids = project.extensions?.includes('kubohiroyakamishibaiauthoring4')
    ? ['kubohiroyakamishibai4', 'kubohiroyakamishibaiauthoring4']
    : ['kubohiroyakamishibai4'];
  assert.deepEqual([...(project.extensions ?? [])].sort(), ids);
  if (ids.length === 1) {
    const runtime = readBlockProjectExtensions(project, archive).get(ids[0]!);
    assert(runtime && strFromU8(runtime.bytes).includes('// Kamishibai capabilities: unified-declarations-v1'),
      'A single extension must provide the unified declarations.');
  }
  const {converted} = await writeSb3ExtensionFormat(archive, project, 'embedded-file', {
    capabilities: extensionSaveCapabilities,
    // Runtime declarations and legacy authoring forms use the unsandboxed host APIs.
    unsandboxed: ids,
    // Every extension comes from the pinned App release.
    version,
  });
  assert.deepEqual([...converted].sort(), ids, 'The editor must carry its pinned Kamishibai extensions.');
  archive['project.json'] = strToU8(JSON.stringify(project));
  return Buffer.from(zipSync(archive, {level: 6, mtime: new Date(1980, 0, 1)}));
}

async function canonicalizeSb3(inputPath: string, sourceDirectory: string): Promise<Buffer> {
  await importSb3({inputPath, outputDirectory: sourceDirectory});
  const first = await createDeterministicSb3(sourceDirectory);
  const second = await createDeterministicSb3(sourceDirectory);
  assertSameBytes(
    Buffer.from(first.archive),
    Buffer.from(second.archive),
    `${inputPath} is not reproducible from one source directory.`,
  );
  return Buffer.from(first.archive);
}

export interface BuildUrashimaDsl4Result {
  archive: Buffer;
  artifactLock: Dsl4ArtifactLock;
  embeddedFileCount: number;
  outputPath: string;
}

export async function buildUrashimaDsl4({
  kamishibaiRoot = path.resolve(
    process.env[kamishibaiRootEnvironmentName] ?? defaultKamishibaiRoot,
  ),
  publishedOutputPath,
  verifyCommittedOutput = true,
  writeLock = false,
}: BuildUrashimaDsl4Options = {}): Promise<BuildUrashimaDsl4Result> {
  const config = await readDsl4StoryConfig(storyDirectory);
  const blockAuthoring = await resolveBlockAuthoringBuilder();
  assert.equal(config.formatVersion, 1);
  await ensureUrashimaDsl4Inputs();

  const runtimeCommit = commandResult('git', ['rev-parse', 'HEAD'], {cwd: kamishibaiRoot});
  assert.equal(
    runtimeCommit,
    config.runtime.commit,
    'TurboWarp-Kamishibai checkout differs from app-release.json.',
  );
  assert.equal(
    commandResult('git', ['status', '--porcelain'], {cwd: kamishibaiRoot}),
    '',
    'TurboWarp-Kamishibai checkout must be clean.',
  );
  const basePath = appBasePath(config.runtime.version as string);
  const baseBytes = await readFile(basePath);
  assert.equal(baseBytes.length, config.runtime.baseSize);
  assert.equal(sha256(baseBytes), config.runtime.baseSha256);

  const sourcePath = path.join(storyDirectory, 'urashima.k4.yml');
  const sourceBytes = await readFile(sourcePath);
  const story = inspectStory(sourceBytes.toString('utf8'));
  const outputPath = path.join(urashimaReleaseDirectory, config.output);
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'urashima-dsl4-'));
  try {
    const baseSourceDirectory = path.join(temporaryDirectory, 'base-source');
    await importSb3({inputPath: basePath, outputDirectory: baseSourceDirectory});
    const baseWithActors = await createDeterministicSb3(baseSourceDirectory, {
      allowedAssetRoots: [storyDirectory],
      projectAssetsPath: path.join(storyDirectory, config.projectAssets),
    });
    const actorBasePath = path.join(temporaryDirectory, 'actor-base.sb3');
    const builtPath = path.join(temporaryDirectory, 'runtime-built.sb3');
    await writeFile(actorBasePath, baseWithActors.archive);

    const builderCli = path.join(kamishibaiRoot, 'bin/turbowarp-kamishibai.mjs');
    const limits = config.limits as Dsl4Limits;
    commandResult(
      process.execPath,
      [
        builderCli,
        'build-dsl4',
        '--embedded-source-documents',
        '--base',
        actorBasePath,
        '--project-root',
        storyDirectory,
        '--source-manifest',
        path.join(storyDirectory, config.sourceManifest as string),
        '--output',
        builtPath,
        '--control-profile',
        'production',
        '--channel',
        'bundled',
        '--max-source-bytes',
        String(limits.maxSourceBytes),
        '--max-asset-file-bytes',
        String(limits.maxAssetFileBytes),
        '--max-asset-files',
        String(limits.maxAssetFiles),
        '--max-total-asset-bytes',
        String(limits.maxTotalAssetBytes),
        '--replace-existing',
      ],
      {cwd: kamishibaiRoot},
    );

    const canonicalBytes = arrangeSb3(await canonicalizeSb3(
      builtPath,
      path.join(temporaryDirectory, 'final-source'),
    ));
    const project = inspectProject(canonicalBytes);
    const blocksPath = path.join(temporaryDirectory, 'block-source.sb3');
    commandResult(
      process.execPath,
      [
        blockAuthoring.cli,
        'author-block-dsl',
        ...blockAuthoring.authorOptions,
        '--input',
        sourcePath,
        '--base',
        actorBasePath,
        '--output',
        blocksPath,
        '--max-source-bytes',
        String(limits.maxSourceBytes),
      ],
      {cwd: blockAuthoring.root},
    );
    await simplifyPublishedDsl4Blocks(blocksPath, blockAuthoring.root, blockAuthoring.identity.sourceSections ?? false, storyDirectory);
    const migratedBlocks = await buildEditableBlockSource(
      blocksPath,
      path.join(temporaryDirectory, 'editable-block-source'),
      canonicalBytes,
      blockAuthoring.refreshRuntime,
      blockAuthoring.root,
      path.basename(sourcePath),
    );
    const embeddedBlocks = await embedBlockExtensionFiles(
      migratedBlocks,
      config.runtime.version as string,
    );
    const blocksBytes = await layOutStageScripts(embeddedBlocks, {
      layoutPath: stageLayoutPath(storyDirectory, config.blocksOutput as string), writeLock,
    });
    const composed = await composeDsl4Source(sourceBytes.toString('utf8'), kamishibaiRoot, storyDirectory);
    const blocksProject = inspectBlockProject(blocksBytes, composed);
    const blocksOutputPath = path.join(urashimaReleaseDirectory, config.blocksOutput as string);
    const toolchainPackage = JSON.parse(
      await readFile(
        path.join(projectRoot, 'node_modules/@kubohiroya/sb3-toolchain/package.json'),
        'utf8',
      ),
    ) as {version: string};
    const artifactLock: Dsl4ArtifactLock = {
      formatVersion: 1,
      runtime: config.runtime,
      blockAuthoring: blockAuthoring.identity,
      sb3Toolchain: {
        package: '@kubohiroya/sb3-toolchain',
        version: toolchainPackage.version,
      },
      source: {
        path: 'urashima.k4.yml',
        size: sourceBytes.length,
        sha256: sha256(sourceBytes),
        assetCount: story.assetCount,
        remoteAssetCount: story.remoteAssetCount,
      },
      output: {
        path: config.output,
        size: canonicalBytes.length,
        sha256: sha256(canonicalBytes),
        archiveEntryCount: project.archiveEntryCount,
        targetNames: project.targetNames,
      },
      blocksOutput: {
        path: config.blocksOutput as string,
        size: blocksBytes.length,
        sha256: sha256(blocksBytes),
        archiveEntryCount: blocksProject.archiveEntryCount,
        targetNames: blocksProject.targetNames,
      },
    };
    if (writeLock) {
      await writeAtomically(outputPath, canonicalBytes);
      await writeAtomically(blocksOutputPath, blocksBytes);
      await writeAtomically(
        artifactLockPath,
        Buffer.from(`${JSON.stringify(artifactLock, null, 2)}\n`),
      );
    } else {
      await requireFresh(async () =>
        assert.deepEqual(
          artifactLock,
          JSON.parse(await readFile(artifactLockPath, 'utf8')),
          'dsl4-artifacts.lock.json is stale; run pnpm update:urashima-dsl4.',
        ),
      );
      if (verifyCommittedOutput) {
        await requireFresh(async () =>
          assertSameBytes(
            canonicalBytes,
            await readFile(outputPath),
            'urashima-4.0.sb3 is stale; run pnpm update:urashima-dsl4.',
          ),
        );
        await requireFresh(async () =>
          assertSameBytes(
            blocksBytes,
            await readFile(blocksOutputPath),
            `${config.blocksOutput} is stale; run pnpm update:urashima-dsl4.`,
          ),
        );
      }
    }
    if (publishedOutputPath) {
      await writeAtomically(publishedOutputPath, canonicalBytes);
      await writeAtomically(
        path.join(path.dirname(publishedOutputPath), config.blocksOutput as string),
        blocksBytes,
      );
    }
    return {
      archive: canonicalBytes,
      artifactLock,
      embeddedFileCount: project.embeddedFileCount,
      outputPath: publishedOutputPath ?? outputPath,
    };
  } finally {
    await rm(temporaryDirectory, {recursive: true, force: true});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = await buildUrashimaDsl4(parseArguments(process.argv.slice(2)));
  process.stdout.write(
    `Built ${path.relative(projectRoot, result.outputPath)} (${result.artifactLock.output.size} bytes, sha256 ${result.artifactLock.output.sha256}).\n`,
  );
}

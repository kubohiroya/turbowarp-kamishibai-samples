import {urashima4Directory, urashimaReleaseDirectory} from './urashima-packages.ts';
import {migrateEditableBlockSource} from './migrate-embedded-yaml.ts';
import {simplifyPublishedDsl4Blocks} from './simplify-published-dsl4-blocks.ts';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {createDeterministicSb3, importSb3} from '@kubohiroya/sb3-toolchain';
import {strFromU8, unzipSync} from 'fflate';
import {parse} from 'yaml';

import {appBasePath} from './app-dependency.ts';
import {readDsl4StoryConfig} from './story-config.ts';
import {
  resolveBlockAuthoringBuilder,
  type BlockAuthoringIdentity,
} from './block-authoring-builder.ts';
import {verifyStructuredBlockSource} from './verify-structured-block-source.ts';
import {buildMyUrashimaDialogueBase, buildMyUrashimaWorkshopBlocks, type WorkshopBlockRecord} from './build-my-urashima-workshop-blocks.ts';
import {createMyUrashimaDialogueSource, myUrashimaDialogueFrames} from './my-urashima-workshop.ts';
import {buildPackagedWeb, type PackagedWeb} from './build-packaged-web.ts';
import {buildWebLock} from './update-dsl4-web-artifacts.ts';
import type {ScratchProject, ScratchTarget} from './scratch.ts';
import {assertSameBytes} from './same-bytes.ts';
import {arrangeSb3} from './arrange-sb3.ts';
import {layOutStageScripts, stageLayoutPath} from './stage-layout.ts';
import {requireFresh} from './artifact-freshness.ts';
import type {
  DependencyRecord,
  Dsl4StoryConfig,
  ProjectAssetsManifest,
} from './story-config.ts';

interface ProjectInspection {
  archiveEntryCount: number;
  targetNames: string[];
  stageBackdropCount: number;
  stageSoundCount: number;
  princessCostumes: string[];
}

interface InputFileRecord {
  id: string;
  kind: string;
  target?: string;
  name?: string;
  source: DependencyRecord;
}

export interface MyUrashimaDsl4ArtifactLock {
  formatVersion: number;
  runtime: Record<string, unknown>;
  workshopBlocks: WorkshopBlockRecord[];
  blockAuthoring: BlockAuthoringIdentity;
  blocksOutput: DependencyRecord & {archiveEntryCount: number; targetNames: string[]};
  blocksWeb: PackagedWeb;
  sb3Toolchain: {package: string; version: string};
  source: DependencyRecord;
  dialogueFrames: DependencyRecord[];
  projectAssets: {manifest: DependencyRecord; files: InputFileRecord[]};
  output: {path: string; size: number; sha256: string} & ProjectInspection;
}

export interface BuildMyUrashimaDsl4Options {
  publishedOutputPath?: string;
  verifyCommittedOutput?: boolean;
  writeLock?: boolean;
}

export interface BuildMyUrashimaDsl4Result {
  archive: Buffer;
  artifactLock: MyUrashimaDsl4ArtifactLock;
  config: Dsl4StoryConfig;
  outputPath: string;
}

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const storyDirectory = path.join(projectRoot, 'stories/my-urashima');

function sha256(contents: Uint8Array | string): string {
  return createHash('sha256').update(contents).digest('hex');
}

async function readJson<T>(filePath: string): Promise<T> {
  return JSON.parse(await readFile(filePath, 'utf8')) as T;
}

async function writeAtomically(outputPath: string, contents: Uint8Array): Promise<void> {
  await mkdir(path.dirname(outputPath), {recursive: true});
  const temporaryPath = `${outputPath}.tmp-${process.pid}`;
  await writeFile(temporaryPath, contents);
  await rename(temporaryPath, outputPath);
}

async function fileRecord(
  filePath: string,
  relativeTo: string = storyDirectory,
): Promise<DependencyRecord> {
  const contents = await readFile(filePath);
  return {
    path: path.relative(relativeTo, filePath).split(path.sep).join('/'),
    size: contents.length,
    sha256: sha256(contents),
  };
}

function inspectProject(
  sb3Bytes: Uint8Array,
  expectedAssetNames: readonly string[],
): ProjectInspection {
  const archive = unzipSync(new Uint8Array(sb3Bytes));
  const project = JSON.parse(strFromU8(archive['project.json'] as Uint8Array)) as ScratchProject;
  const target = (name: string): ScratchTarget => {
    const matches = project.targets.filter((candidate) => candidate.name === name);
    assert.equal(matches.length, 1, `Generated project must contain one ${name} target.`);
    return matches[0] as ScratchTarget;
  };
  const stage = target('Stage');
  const princess = target('Princess');
  for (const name of ['Urashima', 'Turtle', 'Fish', 'Narration']) target(name);
  assert.deepEqual(
    princess.costumes.map(({name, dataFormat}) => ({name, dataFormat})),
    [{name: 'Princess', dataFormat: 'png'}],
    'The workshop Princess target must contain only the Princess.png costume.',
  );
  const princessCostume = princess.costumes[0] as (typeof princess.costumes)[number];
  assert.deepEqual(
    {
      bitmapResolution: princessCostume.bitmapResolution,
      rotationCenterX: princessCostume.rotationCenterX,
      rotationCenterY: princessCostume.rotationCenterY,
    },
    {bitmapResolution: 2, rotationCenterX: 360, rotationCenterY: 360},
    'The workshop Princess costume must have a 360x360 logical canvas.',
  );
  assert.equal(project.extensions?.includes('kubohiroyakamishibai4'), true);
  assert.match(project.extensionURLs?.kubohiroyakamishibai4 ?? '', /^data:/u);
  assert.equal(
    project.extensionStorage?.kubohiroyakamishibai4?.components
      ?.kubohiroyakamishibairuntime4?.application?.mode,
    'menu',
    'The workshop SB3 must start as the non-embedded menu application.',
  );
  const projectAssetNames = new Set([
    ...stage.costumes.map(({name}) => name),
    ...stage.sounds.map(({name}) => name),
    ...project.targets.flatMap((candidate) =>
      candidate.isStage ? [] : candidate.costumes.map(({name}) => name),
    ),
  ]);
  for (const name of expectedAssetNames) {
    const expectedName = name === 'TextPlaceholder' ? 'ui-placeholder' : name;
    assert(projectAssetNames.has(expectedName), `Project asset is missing: ${expectedName}`);
  }
  return {
    archiveEntryCount: Object.keys(archive).length,
    targetNames: project.targets.map(({name}) => name),
    stageBackdropCount: stage.costumes.length,
    stageSoundCount: stage.sounds.length,
    princessCostumes: princess.costumes.map(({name}) => name),
  };
}

async function canonicalizeSb3(
  inputPath: string,
  sourceDirectory: string,
  refreshRuntime?: (sourceDirectory: string) => Promise<void>,
): Promise<Buffer> {
  await importSb3({inputPath, outputDirectory: sourceDirectory});
  await refreshRuntime?.(sourceDirectory);
  const first = await createDeterministicSb3(sourceDirectory);
  const second = await createDeterministicSb3(sourceDirectory);
  assertSameBytes(
    Buffer.from(first.archive),
    Buffer.from(second.archive),
    `${inputPath} is not reproducible from one source directory.`,
  );
  return Buffer.from(first.archive);
}

export async function buildMyUrashimaDsl4({
  publishedOutputPath,
  verifyCommittedOutput = true,
  writeLock = false,
}: BuildMyUrashimaDsl4Options = {}): Promise<BuildMyUrashimaDsl4Result> {
  const config = await readDsl4StoryConfig(storyDirectory);
  assert.equal(config.formatVersion, 1);
  const basePath = appBasePath(config.runtime.version as string, projectRoot);
  const baseBytes = await readFile(basePath);
  assert.equal(baseBytes.length, config.runtime.baseSize);
  assert.equal(sha256(baseBytes), config.runtime.baseSha256);

  const sourcePath = path.join(storyDirectory, config.source as string);
  const projectAssetsPath = path.join(storyDirectory, config.projectAssets);
  const projectAssetsBytes = await readFile(projectAssetsPath);
  const projectAssets = parse(projectAssetsBytes.toString('utf8'), {
    uniqueKeys: true,
  }) as ProjectAssetsManifest;
  assert.equal(projectAssets.formatVersion, 1);
  const storyAssetFile = (file: string) => path.resolve(storyDirectory, file);
  const sourceAssetFile = (file: string) => {
    const pathname = storyAssetFile(file);
    if (pathname.startsWith(`${urashimaReleaseDirectory}${path.sep}`)) {
      return path.join(urashima4Directory, path.relative(urashimaReleaseDirectory, pathname));
    }
    return pathname;
  };
  const assetEntries = Object.entries(projectAssets.assets ?? {}).sort(([left], [right]) =>
    left.localeCompare(right, 'en'),
  );
  assert(assetEntries.length > 0, 'The DSL 4.0 workshop project asset list is empty.');
  const inputFiles = await Promise.all(
    assetEntries.map(async ([id, specification]) => ({
      id,
      kind: specification.kind,
      ...(specification.target ? {target: specification.target} : {}),
      ...(specification.name ? {name: specification.name} : {}),
      source: {
        ...await fileRecord(sourceAssetFile(specification.file)),
        // Keep the relative source path in the published companion manifest.
        path: path.relative(storyDirectory, storyAssetFile(specification.file)).split(path.sep).join('/'),
      },
    })),
  );

  const committedOutputPath = path.join(storyDirectory, config.output);
  const artifactLockPath = path.join(storyDirectory, config.artifactsLock as string);
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'my-urashima-dsl4-'));
  try {
    const importedBase = path.join(temporaryDirectory, 'base-source');
    await importSb3({inputPath: basePath, outputDirectory: importedBase});
    // Rebase the build-only manifest without changing the published source links.
    const buildManifest = path.join(temporaryDirectory, 'project-assets.json');
    await writeFile(buildManifest, JSON.stringify({
      ...projectAssets,
      assets: Object.fromEntries(Object.entries(projectAssets.assets).map(([id, specification]) => [id, {
        ...specification,
        file: path.relative(temporaryDirectory, sourceAssetFile(specification.file)),
      }])),
    }));
    const withAssets = await createDeterministicSb3(importedBase, {
      allowedAssetRoots: [
        urashima4Directory,
        path.join(storyDirectory, 'assets'),
        path.join(projectRoot, 'resources/20260801/master'),
      ],
      projectAssetsPath: buildManifest,
    });
    const intermediatePath = path.join(temporaryDirectory, 'with-assets.sb3');
    await writeFile(intermediatePath, withAssets.archive);
    const canonicalBytes = arrangeSb3(await canonicalizeSb3(
      intermediatePath,
      path.join(temporaryDirectory, 'canonical-source'),
    ));
    const project = inspectProject(
      canonicalBytes,
      assetEntries.map(([id]) => id),
    );
    const blockAuthoring = await resolveBlockAuthoringBuilder();
    assert(config.blocksOutput, 'The workshop block source output must be configured.');
    const source = await readFile(sourcePath, 'utf8');
    const dialogueSource = createMyUrashimaDialogueSource(source);
    const dialogueSourcePath = path.join(temporaryDirectory, path.basename(sourcePath));
    await Promise.all([
      writeFile(dialogueSourcePath, dialogueSource),
      ...myUrashimaDialogueFrames.map((name) =>
        copyFile(path.join(storyDirectory, name), path.join(temporaryDirectory, name))),
    ]);
    const dialogueBasePath = path.join(temporaryDirectory, 'dialogue-base.sb3');
    buildMyUrashimaDialogueBase(blockAuthoring.cli, dialogueSourcePath, intermediatePath, dialogueBasePath);
    const blockInputPath = path.join(temporaryDirectory, 'block-source.sb3');
    const authored = spawnSync(
      process.execPath,
      [
        blockAuthoring.cli,
        'author-block-dsl',
        ...blockAuthoring.authorOptions,
        '--input', dialogueSourcePath,
        '--base', dialogueBasePath,
        '--output', blockInputPath,
        '--max-source-bytes', '262144',
      ],
      {cwd: blockAuthoring.root, encoding: 'utf8'},
    );
    if (authored.error) throw authored.error;
    assert.equal(authored.status, 0, authored.stdout + authored.stderr);
    await simplifyPublishedDsl4Blocks(blockInputPath, blockAuthoring.root, blockAuthoring.identity.sourceSections ?? false, path.dirname(sourcePath));
    const legacyBlocksBytes = await canonicalizeSb3(
      blockInputPath,
      path.join(temporaryDirectory, 'block-source-canonical'),
      blockAuthoring.refreshRuntime,
    );
    const editableBytes = await migrateEditableBlockSource(legacyBlocksBytes, {
      appRoot: blockAuthoring.root, entryFile: path.basename(sourcePath),
    });
    const blocksBytes = await layOutStageScripts(editableBytes, {
      layoutPath: stageLayoutPath(storyDirectory, config.blocksOutput), writeLock,
    });
    const blocksArchive = unzipSync(new Uint8Array(blocksBytes));
    const blocksProject = JSON.parse(strFromU8(blocksArchive['project.json']!)) as ScratchProject;
    verifyStructuredBlockSource(blocksProject, dialogueSource);
    assert.deepEqual(blocksProject.targets.map(({name}) => name), project.targetNames);
    const blocksOutputPath = path.join(storyDirectory, config.blocksOutput);
    let blocksWeb: PackagedWeb = {enabled: false};
    if (config.web?.enabled === true) {
      const webInput = path.join(temporaryDirectory, config.blocksOutput);
      await writeFile(webInput, blocksBytes);
      blocksWeb = await buildPackagedWeb({
        inputSb3Path: webInput,
        outputSampleDirectory: temporaryDirectory,
        rawWebConfig: {
          ...config.web,
          outputDirectory: 'web-blocks-4.0',
          scriptMode: 'embedded',
          runtimeCapabilities: config.web.runtimeCapabilities.filter(({capability}) => capability !== 'file-picker'),
        },
      });
    }
    const toolchainPackage = await readJson<{version: string}>(
      path.join(projectRoot, 'node_modules/@kubohiroya/sb3-toolchain/package.json'),
    );
    const princess = projectAssets.assets.Princess;
    assert(princess, 'The workshop Princess costume must exist.');
    const workshopBlocks = await buildMyUrashimaWorkshopBlocks({
      source,
      basePath: intermediatePath,
      storyDirectory,
      temporaryDirectory,
      princess,
      authoring: blockAuthoring,
      writeLock,
    });
    const artifactLock: MyUrashimaDsl4ArtifactLock = {
      workshopBlocks: workshopBlocks.map(({record}) => record),
      formatVersion: 1,
      runtime: config.runtime,
      blockAuthoring: blockAuthoring.identity,
      blocksOutput: {
        path: config.blocksOutput,
        size: blocksBytes.length,
        sha256: sha256(blocksBytes),
        archiveEntryCount: Object.keys(blocksArchive).length,
        targetNames: blocksProject.targets.map(({name}) => name),
      },
      blocksWeb,
      sb3Toolchain: {
        package: '@kubohiroya/sb3-toolchain',
        version: toolchainPackage.version,
      },
      source: await fileRecord(sourcePath),
      dialogueFrames: await Promise.all(myUrashimaDialogueFrames.map((name) => fileRecord(path.join(storyDirectory, name)))),
      projectAssets: {
        manifest: await fileRecord(projectAssetsPath),
        files: inputFiles,
      },
      output: {
        path: config.output,
        size: canonicalBytes.length,
        sha256: sha256(canonicalBytes),
        ...project,
      },
    };
    for (const {record, bytes} of workshopBlocks) {
      const outputPath = path.join(storyDirectory, record.path);
      if (writeLock) await writeAtomically(outputPath, bytes);
      else if (verifyCommittedOutput) {
        await requireFresh(async () =>
          assertSameBytes(
            bytes,
            await readFile(outputPath),
            `${record.path} is stale; run pnpm update:my-urashima-dsl4.`,
          ),
        );
      }
      if (publishedOutputPath) {
        await writeAtomically(path.join(path.dirname(publishedOutputPath), record.path), bytes);
      }
    }
    if (writeLock) {
      await writeAtomically(committedOutputPath, canonicalBytes);
      await writeAtomically(blocksOutputPath, blocksBytes);
      await writeAtomically(
        artifactLockPath,
        Buffer.from(`${JSON.stringify(artifactLock, null, 2)}\n`),
      );
    } else {
      await requireFresh(async () =>
        assert.deepEqual(
          artifactLock,
          await readJson<MyUrashimaDsl4ArtifactLock>(artifactLockPath),
          'dsl4-artifacts.lock.json is stale; run pnpm update:my-urashima-dsl4.',
        ),
      );
      if (verifyCommittedOutput) {
        await requireFresh(async () =>
          assertSameBytes(
            canonicalBytes,
            await readFile(committedOutputPath),
            'my-urashima-4.0.sb3 is stale; run pnpm update:my-urashima-dsl4.',
          ),
        );
        await requireFresh(async () =>
          assertSameBytes(
            blocksBytes,
            await readFile(blocksOutputPath),
            'my-urashima-blocks-4.0.sb3 is stale; run pnpm update:my-urashima-dsl4.',
          ),
        );
      }
    }
    if (publishedOutputPath) {
      await writeAtomically(publishedOutputPath, canonicalBytes);
      await writeAtomically(
        path.join(path.dirname(publishedOutputPath), config.blocksOutput),
        blocksBytes,
      );
      if (blocksWeb.enabled) {
        const {path: output} = blocksWeb.output;
        await writeAtomically(
          path.join(path.dirname(publishedOutputPath), output),
          await readFile(path.join(temporaryDirectory, output)),
        );
      }
    }
    return {
      archive: canonicalBytes,
      artifactLock,
      config,
      outputPath: publishedOutputPath ?? committedOutputPath,
    };
  } finally {
    await rm(temporaryDirectory, {recursive: true, force: true});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const writeLock = process.argv.includes('--write-lock');
  const result = await buildMyUrashimaDsl4({writeLock});
  if (writeLock) await buildWebLock('my-urashima');
  process.stdout.write(
    `Built ${path.relative(projectRoot, result.outputPath)} (${result.artifactLock.output.size} bytes, sha256 ${result.artifactLock.output.sha256}).\n`,
  );
}

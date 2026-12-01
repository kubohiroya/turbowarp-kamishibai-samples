/**
 * Compare block and YAML stories with the published frontend and concrete SB3 context.
 * Formatting, declaration storage and media locations may differ, but executable values
 * and image/audio hashes must match. Check every work that distributes those as a matching pair.
 *
 * @see https://github.com/kubohiroya/turbowarp-kamishibai-samples/issues/132
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

import {strFromU8, unzipSync} from 'fflate';

import {urashima4Directory, urashimaPublicDirectory} from './urashima-packages.ts';
import {canonicalDsl4ProjectStory, composeDsl4Source, readExportedDsl4Source} from './simplify-published-dsl4-blocks.ts';
import {readDsl4StoryConfig} from './story-config.ts';
import type {ScratchProject} from './scratch.ts';
import {verifyStructuredBlockSource} from './verify-structured-block-source.ts';
import {resolveBlockAuthoringBuilder} from './block-authoring-builder.ts';
import {readWorksCatalog, type WorkEntry} from './works-catalog.ts';
import {createMyUrashimaDialogueSource} from './my-urashima-workshop.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

export interface BlockSourceRoundTrip {
  workId: string;
  sourcePath: string;
  blocksPath: string;
  canonicalBytes: number;
}

function commandOutput(command: string, arguments_: readonly string[], cwd: string): string {
  const result = spawnSync(command, [...arguments_], {encoding: 'utf8', cwd});
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `Command failed (${result.status}): ${command} ${arguments_.join(' ')}\n${result.stdout}${result.stderr}`,
    );
  }
  return result.stdout;
}

/** 作品が宣言する標準4形式のうち、YAML台本とブロック台本SB3の両方を持つものだけ。 */
function roundTrippableWorks(works: readonly WorkEntry[]) {
  return works.flatMap((work) => {
    // Tekona's build verifies the active scenes of its section-based authoring project.
    // Lighthouse's build compares the native blocks to its Japanese authoring source.
    if (work.id === 'tekona' || work.id === 'lighthouse') return [];
    const sourceHref = work.artifacts?.['source-yaml']?.href;
    const blocksHref = work.artifacts?.['sb3-blocks']?.href;
    return sourceHref && blocksHref ? [{work, sourceHref, blocksHref}] : [];
  });
}

async function readAuthoredSource(href: string): Promise<{text: string; directory: string}> {
  const filename = href.startsWith(`${urashimaPublicDirectory}/`)
    ? path.join(urashima4Directory, href.slice(urashimaPublicDirectory.length + 1))
    : path.join(projectRoot, href);
  const directory = path.dirname(filename);
  try {
    return {text: await readFile(filename, 'utf8'), directory};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const sourceDirectory = path.join(directory, 'source');
  return {text: await readFile(path.join(sourceDirectory, path.basename(filename)), 'utf8'), directory: sourceDirectory};
}

async function manjuAuthoringRoot(sourceHref: string): Promise<string> {
  const storyDirectory = path.dirname(path.join(projectRoot, sourceHref));
  const lock = JSON.parse(await readFile(path.join(storyDirectory, 'dsl4-artifacts.lock.json'), 'utf8')) as {
    runtime: {version: string};
  };
  const root = path.resolve(process.env.TURBOWARP_KAMISHIBAI_MANJU_APP_ROOT ??
    path.join(projectRoot, '.tmp/turbowarp-kamishibai-app-manju'));
  const app = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as {version: string};
  assert.equal(app.version, lock.runtime.version, 'Manju round-trip needs its published App version.');
  return root;
}

export async function verifyDsl4BlockSourceRoundTrip({
  kamishibaiRoot: rootOverride,
}: {kamishibaiRoot?: string} = {}): Promise<BlockSourceRoundTrip[]> {
  const {root: defaultAppRoot} = await resolveBlockAuthoringBuilder(rootOverride);
  const catalog = await readWorksCatalog(path.join(projectRoot, 'site/works.json'));
  const tutorialConfig = await readDsl4StoryConfig(path.join(projectRoot, 'stories/tutorial'));
  const works = [...catalog.works, tutorialConfig.work as unknown as WorkEntry];
  const candidates = roundTrippableWorks(works);
  assert(
    candidates.length > 0,
    'No work declares both a YAML source and a block source SB3; the round trip would check nothing.',
  );

  const verified: BlockSourceRoundTrip[] = [];
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'dsl4-block-round-trip-'));
  try {
    for (const {work, sourceHref, blocksHref} of candidates) {
      const source = await readAuthoredSource(sourceHref);
      if (work.id === 'my-urashima') source.text = createMyUrashimaDialogueSource(source.text);
      const kamishibaiRoot = work.id === 'manju-kowai' ? await manjuAuthoringRoot(sourceHref) : defaultAppRoot;
      const builderCli = path.join(kamishibaiRoot, 'bin/turbowarp-kamishibai.mjs');
      const archive = unzipSync(new Uint8Array(await readFile(path.join(projectRoot, blocksHref))));
      const yamlHref = work.artifacts?.['sb3-yaml']?.href ?? path.posix.join(
        path.posix.dirname(sourceHref),
        (await readDsl4StoryConfig(source.directory)).output,
      );
      const yamlArchive = unzipSync(await readFile(path.join(projectRoot, yamlHref)));
      // Defaults must use each original project, before and after native media materialization.
      const canonical = async (text: string, context = archive) =>
        canonicalDsl4ProjectStory(
          text, JSON.parse(strFromU8(context['project.json']!)), context, kamishibaiRoot,
          source.directory,
        );
      verifyStructuredBlockSource(
        JSON.parse(strFromU8(archive['project.json']!)) as ScratchProject,
        await composeDsl4Source(
          source.text,
          kamishibaiRoot,
          source.directory,
          JSON.parse(strFromU8(yamlArchive['project.json']!)),
        ),
        archive,
      );
      const exportDirectory = path.join(temporaryDirectory, work.id);
      const cliOutput = commandOutput(
        process.execPath,
        [
          builderCli,
          'export-block-dsl',
          '--input',
          path.join(projectRoot, blocksHref),
          '--output-dir',
          exportDirectory,
          '--name',
          work.id,
          '--format',
          'json',
        ],
        kamishibaiRoot,
      );
      const authored = await canonical(source.text, yamlArchive);
      const exported = await canonical(await readExportedDsl4Source(
        cliOutput, kamishibaiRoot, JSON.parse(strFromU8(archive['project.json']!)),
      ));
      assert.equal(
        exported,
        authored,
        `${work.id}: the YAML exported from ${blocksHref} does not mean the same as ${sourceHref}.`,
      );
      verified.push({
        workId: work.id,
        sourcePath: sourceHref,
        blocksPath: blocksHref,
        canonicalBytes: authored.length,
      });
    }
  } finally {
    await rm(temporaryDirectory, {recursive: true, force: true});
  }
  return verified;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const verified = await verifyDsl4BlockSourceRoundTrip();
  for (const {workId, blocksPath, canonicalBytes} of verified) {
    process.stdout.write(
      `Verified ${workId}: ${blocksPath} round-trips to the authored story (${canonicalBytes} canonical bytes).\n`,
    );
  }
}

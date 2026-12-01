import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

import {projectRoot} from './app-dependency.ts';

/** The App release a work was built from, as its story lock records it. */
export interface ArtifactRuntime {
  repository: string;
  version: string;
  commit: string;
}

/** What a story lock says one built SB3 holds. */
export interface StoryArtifactRecord {
  path: string;
  size: number;
  sha256: string;
  runtime: ArtifactRuntime;
}

function readRuntime(lock: unknown, lockFile: string): ArtifactRuntime {
  const runtime = (lock as {runtime?: Partial<ArtifactRuntime>}).runtime;
  assert(runtime, `${lockFile} records no runtime.`);
  const {repository, version, commit} = runtime;
  assert(typeof repository === 'string' && repository, `${lockFile}: runtime.repository`);
  assert(typeof version === 'string' && version, `${lockFile}: runtime.version`);
  assert(typeof commit === 'string' && /^[a-f0-9]{40}$/u.test(commit), `${lockFile}: runtime.commit`);
  return {repository, version, commit};
}

/** The glob every caller uses to find the story locks. */
const storyArtifactLockGlobs = [
  'stories/*/dsl4-artifacts.lock.json',
  'packages/turbowarp-kamishibai-samples-*/stories/*/dsl4-artifacts.lock.json',
  'packages/turbowarp-kamishibai-samples-urashima-4/dsl4-artifacts.lock.json',
];
const storyArtifactLockPattern =
  /^(?:packages\/turbowarp-kamishibai-samples-[^/]+\/)?(stories\/[^/]+)\/dsl4-artifacts\.lock\.json$/u;

function storyArtifactDirectory(file: string): string | undefined {
  // The 4.0 package uses a flat source tree but retains the shared Urashima release URL.
  if (file === storyArtifactLockGlobs[2]) return 'stories/urashima';
  return storyArtifactLockPattern.exec(file)?.[1];
}

/** Whether a repository-relative path is one of those locks. */
export function isStoryArtifactLockPath(file: string): boolean {
  return storyArtifactDirectory(file) !== undefined;
}

/**
 * The built SB3 files one already-parsed story lock records, by path relative to the repository.
 *
 * Separate from reading the file so that the same traversal serves a lock read off disk and one
 * read out of a commit: see readStoryArtifactRecords and verify-artifact-records.ts.
 */
export function collectStoryArtifactRecords(
  lockFile: string,
  lock: unknown,
  into = new Map<string, StoryArtifactRecord>(),
): Map<string, StoryArtifactRecord> {
  const storyDirectory = storyArtifactDirectory(lockFile.split(path.sep).join('/'));
  assert(storyDirectory, `Not a story artifact lock: ${lockFile}`);
  const runtime = readRuntime(lock, lockFile);
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const value of node) walk(value);
      return;
    }
    if (node === null || typeof node !== 'object') return;
    const record = node as {path?: unknown; size?: unknown; sha256?: unknown};
    if (
      typeof record.path === 'string' &&
      record.path.endsWith('.sb3') &&
      typeof record.sha256 === 'string' &&
      typeof record.size === 'number'
    ) {
      const file = `${storyDirectory}/${record.path}`;
      const built = {path: file, size: record.size, sha256: record.sha256, runtime};
      if (into.has(file)) assert.deepEqual(into.get(file), built, `Conflicting artifact records for ${file}`);
      into.set(file, built);
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(lock);
  return into;
}

/**
 * Every built SB3 the story locks in the working tree record, by its path relative to the
 * repository.
 *
 * One reader for both sides: `sb3:publish` writes each file's provenance from here, and
 * verify-artifact-records.ts checks the published record against the same traversal. A second
 * traversal would be a second answer to the same question.
 */
export async function readStoryArtifactRecords(
  root = projectRoot,
): Promise<Map<string, StoryArtifactRecord>> {
  const found = new Map<string, StoryArtifactRecord>();
  for (const lockFile of globSync(storyArtifactLockGlobs, {cwd: root}).sort()) {
    const lock = JSON.parse(await readFile(path.join(root, lockFile), 'utf8')) as unknown;
    collectStoryArtifactRecords(lockFile, lock, found);
  }
  // No assertion that something was found: a caller publishing from a tree with no locks is not
  // doing anything wrong, while a verification that finds nothing is vacuous. That belongs to the
  // verification, which says so itself.
  return found;
}

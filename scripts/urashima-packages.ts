import assert from 'node:assert/strict';
import {copyFile, mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

import {projectRoot} from './app-dependency.ts';

export const urashima3Package = 'packages/turbowarp-kamishibai-samples-urashima-3';
export const urashima4Package = 'packages/turbowarp-kamishibai-samples-urashima-4';
export const urashimaPublicDirectory = 'stories/urashima';
export const urashima3Directory = path.join(projectRoot, urashima3Package);
export const urashima4Directory = path.join(projectRoot, urashima4Package);
export const urashimaReleaseDirectory = path.join(projectRoot, urashimaPublicDirectory);

/** Files published under the long-standing shared URL; package descriptors stay private. */
export async function urashimaPublicationSources(root = projectRoot) {
  const files = new Map<string, string>();
  for (const directory of [urashima3Package, urashima4Package, urashimaPublicDirectory]) {
    const source = path.join(root, directory);
    for (const entry of await readdir(source, {recursive: true, withFileTypes: true})) {
      if (!entry.isFile()) continue;
      const input = path.join(entry.parentPath, entry.name);
      const relative = path.relative(source, input);
      if (directory === urashimaPublicDirectory) {
        if (relative !== 'README.md' && !relative.endsWith('.sb3')) continue;
      } else if (/^(?:README\.md|package\.json|sample\.config\.json|node_modules(?:\/|$))/u.test(relative)) {
        continue;
      }
      const collision = files.get(relative);
      if (collision) {
        const [previous, next] = await Promise.all([readFile(collision), readFile(input)]);
        assert(previous.equals(next), `Urashima editions disagree on shared public file ${relative}.`);
      }
      files.set(relative, input);
    }
  }
  return files;
}

/** The historical public sample.config.json still describes both editions. */
export async function urashimaPublicConfig(root = projectRoot): Promise<string> {
  const configs = await Promise.all(
    [urashima3Package, urashima4Package].map(async (directory) =>
      JSON.parse(await readFile(path.join(root, directory, 'sample.config.json'), 'utf8')) as
        Record<string, unknown>,
    ),
  );
  return `${JSON.stringify(Object.assign({}, ...configs), null, 2)}\n`;
}

export async function copyUrashimaPublication(destination: string): Promise<void> {
  const files = await urashimaPublicationSources();
  await Promise.all([...files].map(async ([relative, source]) => {
    const target = path.join(destination, relative);
    await mkdir(path.dirname(target), {recursive: true});
    await copyFile(source, target);
  }));
  await writeFile(path.join(destination, 'sample.config.json'), await urashimaPublicConfig());
}

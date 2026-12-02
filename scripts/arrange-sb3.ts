import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';

import {cleanUpSb3Archive} from '@kubohiroya/sb3-toolchain';
import type {Sb3BundleResult} from '@kubohiroya/turbowarp-kamishibai-app/builder';

/** Arrange scripts on the Stage and every sprite before the archive is distributed. */
export function arrangeSb3(archive: Uint8Array): Buffer {
  return Buffer.from(cleanUpSb3Archive(archive).archive);
}

/** Arrange a built archive before it is hashed, copied, or packaged for the Web. */
export async function arrangeSb3File(filename: string): Promise<void> {
  const archive = await readFile(filename);
  const arranged = arrangeSb3(archive);
  if (!archive.equals(arranged)) await writeFile(filename, arranged);
}

/** Keep the legacy App bundle's manifest in sync with its arranged archive. */
export async function arrangeSb3Bundle(bundle: Sb3BundleResult): Promise<Sb3BundleResult> {
  const {sb3, manifest} = bundle.manifest.outputs;
  const filename = bundle.outputPaths[sb3.filename] as string;
  const original = await readFile(filename);
  const arranged = arrangeSb3(original);
  if (!original.equals(arranged)) {
    sb3.size = arranged.length;
    sb3.sha256 = createHash('sha256').update(arranged).digest('hex');
    await writeFile(filename, arranged);
    await writeFile(bundle.outputPaths[manifest.filename] as string, `${JSON.stringify(bundle.manifest, null, 2)}\n`);
  }
  return bundle;
}

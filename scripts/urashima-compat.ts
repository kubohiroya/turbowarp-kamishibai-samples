import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp, readFile, readdir} from 'node:fs/promises';
import path from 'node:path';

// The nine URLs are embedded in already distributed SB3s and packaged Web players.
// Digests come from snapshot.json at legacy/samples-d316974 (fbf5354654c2ab129d7f8368cea0d68c8cb16873).
const digests: Record<string, string> = {
  '1and2/metadata.json': 'c259f3a67fc3288fae0679d9b6608510712e420160fcfb654f975b9e42b66c07',
  '1and2/model.json': '0eaa30bf26e08d096a65bf38098846141f8b64c0078e3514e733e2bbc26b5fa7',
  '1and2/model.weights.bin': '28f0962b3af0829485301d57194a85fda56524dd98e757f1a77749be9b71bcbb',
  '3and4/metadata.json': 'a2dc10c25de4b601ebb88c629b5c80033e1894e6404dc2a3b714f32c90f9bb44',
  '3and4/model.json': '7c83a8d6039b433b9b2a08bd0acdbb5869c2d214ba4376d4d324fb9483f72807',
  '3and4/weights.bin': '5e69509696c4aef6ea8dedcca91c826c6cd556bce687c23388a6f12cf7ff5d51',
  '6and7/metadata.json': 'aeacef87e8d2742f98729e69a9119112f3b2a146251608a5e3806be3434451ca',
  '6and7/model.json': 'fd9f3f13857985eba87fb3a311ead4009536cff9175a752b2cdd5d3887130379',
  '6and7/weights.bin': '670b1ef9064a9c42fc39a51689874c96e20cabeae4077168429186eab5c7ba50'
};

export async function publishUrashimaModels(site: string, stage: string): Promise<void> {
  const destination = path.join(stage, 'stories/urashima/pose-models');
  await cp(path.join(site, 'compat/urashima-pose-models'), destination, {recursive: true});
  const entries = await readdir(destination, {recursive: true, withFileTypes: true});
  const files = entries.filter(entry => !entry.isDirectory()).map(entry => {
    assert(entry.isFile(), entry.name);
    return path.relative(destination, path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
  });
  assert.deepEqual(files.sort(), Object.keys(digests).sort(), 'Unexpected legacy Urashima files');
  for (const file of files) {
    const bytes = await readFile(path.join(destination, file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), digests[file], file);
    if (file.endsWith('/model.json')) {
      const {weightsManifest} = JSON.parse(bytes.toString('utf8'));
      const weights = weightsManifest.flatMap((group: {paths: string[]}) => group.paths);
      const directory = path.posix.dirname(file);
      assert.deepEqual(weights.map((name: string) => path.posix.join(directory, name)),
        files.filter(name => name.startsWith(directory + '/') && name.endsWith('.bin')), file);
    }
  }
}

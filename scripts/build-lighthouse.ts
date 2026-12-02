import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {
  buildLighthouseFromBase,
  buildLighthousePlayback as buildPlayback,
} from 'turbowarp-kamishibai-samples-lighthouse';

import {
  appBasePath,
  appRuntimeIdentity,
  readAppRelease,
} from './app-dependency.ts';
import {resolveBlockAuthoringBuilder} from './block-authoring-builder.ts';
import {buildEditableBlockSource} from './build-dsl4-block-source.ts';
import {buildPackagedWeb} from './build-packaged-web.ts';
import {arrangeSb3} from './arrange-sb3.ts';
import {
  canonicalDsl4ProjectStory,
  readExportedDsl4Source,
} from './simplify-published-dsl4-blocks.ts';

export {
  lighthousePlaybackFilename,
  lighthousePlaybackLanguages,
  storyRoot as lighthouseSourceRoot,
  type LighthousePlaybackManifest,
} from 'turbowarp-kamishibai-samples-lighthouse';

const services = {
  arrangeSb3,
  buildEditableBlockSource,
  canonicalDsl4ProjectStory,
  readExportedDsl4Source,
  async packageWeb(
    inputSb3Path: string,
    outputSampleDirectory: string,
    title: string,
  ) {
    const web = await buildPackagedWeb({
      inputSb3Path,
      outputSampleDirectory,
      rawWebConfig: {
        enabled: true,
        inputProfile: 'dsl4-offline',
        outputDirectory: 'web',
        outputFilename: 'index.html',
        maxOutputBytes: 64 * 1024 * 1024,
        scriptMode: 'embedded',
        assets: 'embedded-project',
        audioUnlock: {enabled: false},
        packager: {
          package: '@turbowarp/packager',
          version: '3.13.0',
          options: {
            target: 'html',
            autoplay: true,
            app: {windowTitle: title},
            cloudVariables: {mode: 'disabled'},
          },
        },
        allowedOnlineDependencies: [],
        runtimeCapabilities: [],
      },
    });
    assert(web.enabled);
    return web.output.path;
  },
};

async function readLighthouseBuildInputs() {
  const release = await readAppRelease();
  assert(
    !/-rc\./u.test(release.version),
    'Use a published stable App release.',
  );
  const base = await readFile(appBasePath(release.version));
  assert.equal(base.length, release.artifact.size);
  assert.equal(
    createHash('sha256').update(base).digest('hex'),
    release.artifact.sha256,
  );
  const builder = await resolveBlockAuthoringBuilder();
  assert.equal(builder.identity.commit, release.commit);
  return {runtime: appRuntimeIdentity(release), base, builder, services};
}

export async function buildLighthousePlayback(outputDirectory: string) {
  return buildPlayback({
    ...(await readLighthouseBuildInputs()),
    outputDirectory,
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const inputs = await readLighthouseBuildInputs();
  const outputDirectory = fileURLToPath(
    new URL('../.tmp/lighthouse/', import.meta.url),
  );
  const outputs = await buildLighthouseFromBase({...inputs, outputDirectory});
  await writeFile(
    path.join(outputDirectory, 'manifest.json'),
    `${JSON.stringify({runtime: inputs.runtime, outputs}, null, 2)}\n`,
  );
}

import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {copyFile, cp, glob, mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {zipSync} from 'fflate';

import {projectRoot} from '../../scripts/app-dependency.ts';
import {buildPackagedWeb} from '../../scripts/build-packaged-web.ts';
import {fetchSb3Assets} from '../../scripts/sb3-assets.ts';
export {default as manjuMusicCredit} from './source/music-credit.json' with {type: 'json'};

const storyDirectory = fileURLToPath(new URL('.', import.meta.url));

interface Artifact {
  path: string;
  size: number;
  sha256: string;
}

export async function buildManjuKowai(
  outputDirectory: string,
  {fetchAssets = false}: {fetchAssets?: boolean} = {},
): Promise<string> {
  const sourceDirectory = path.join(storyDirectory, 'source');
  const lockFilename = 'dsl4-artifacts.lock.json';
  const lock = JSON.parse(await readFile(path.join(storyDirectory, lockFilename), 'utf8')) as {
    runtime: {version: string; commit: string};
    output: Artifact;
    web: Artifact;
    blocks: Artifact;
    blocksWeb: Artifact;
  };
  const provenance = JSON.parse(await readFile(path.join(sourceDirectory, 'build-provenance.json'), 'utf8')) as {
    app: {version: string; commit: string};
    poseParticipation: {modelFiles: {url: string}[]; classifier: {url: string}};
  };
  assert.equal(lock.runtime.version, provenance.app.version);
  assert.equal(lock.runtime.commit, provenance.app.commit);
  const formats = [
    {project: lock.output, web: lock.web, outputDirectory: 'web-4.0'},
    {project: lock.blocks, web: lock.blocksWeb, outputDirectory: 'web-blocks-4.0'},
  ];

  if (fetchAssets) {
    const storyPath = path.relative(projectRoot, storyDirectory).split(path.sep).join('/');
    await fetchSb3Assets({paths: formats.map(({project}) => path.posix.join(storyPath, project.path))});
  }

  const publicSourceFiles = [
    'manju-kowai.k4.yml', 'build-provenance.json',
    'assets/dialogue/next-a.svg', 'assets/dialogue/next-b.svg',
  ];
  for await (const file of glob('scene-*.k4.yml', {cwd: sourceDirectory})) publicSourceFiles.push(file);

  await mkdir(path.join(outputDirectory, 'assets/dialogue'), {recursive: true});
  await Promise.all([
    ...formats.map(async ({project}) => {
      const sb3 = await readFile(path.join(storyDirectory, project.path));
      assert.equal(sb3.byteLength, project.size, `${project.path} size differs from its artifact lock.`);
      assert.equal(createHash('sha256').update(sb3).digest('hex'), project.sha256,
        `${project.path} differs from its artifact lock.`);
      await writeFile(path.join(outputDirectory, project.path), sb3);
    }),
    ...[lockFilename, 'LICENSES.md', 'card-scenes.gif'].map((file) =>
      copyFile(path.join(storyDirectory, file), path.join(outputDirectory, file)),
    ),
    ...publicSourceFiles.map((file) =>
      copyFile(path.join(sourceDirectory, file), path.join(outputDirectory, file)),
    ),
    copyFile(path.join(sourceDirectory, 'pose/THIRD_PARTY_NOTICES.md'), path.join(outputDirectory, 'THIRD_PARTY_NOTICES.md')),
    cp(path.join(storyDirectory, 'card-scenes'), path.join(outputDirectory, 'card-scenes'), {recursive: true}),
  ]);

  const archive: Record<string, Uint8Array> = {};
  const files: string[] = [];
  for await (const file of glob('**/*', {
    cwd: sourceDirectory,
    exclude: ['node_modules', 'node_modules/**', 'pose/extension.bundle.js', 'assets/music', 'assets/music/**'],
    withFileTypes: true,
  })) {
    if (file.isFile()) files.push(path.relative(sourceDirectory, path.join(file.parentPath, file.name)));
  }
  for (const file of files.sort()) archive[file.split(path.sep).join('/')] = await readFile(path.join(sourceDirectory, file));
  archive['LICENSE'] = await readFile(path.join(projectRoot, 'LICENSE'));
  archive['LICENSES.md'] = await readFile(path.join(storyDirectory, 'LICENSES.md'));
  archive['THIRD_PARTY_NOTICES.md'] = archive['pose/THIRD_PARTY_NOTICES.md']!;
  await writeFile(path.join(outputDirectory, 'manju-kowai-source.zip'), zipSync(archive, {mtime: new Date(1980, 0, 1)}));

  const pose = provenance.poseParticipation;
  for (const format of formats) {
    const web = await buildPackagedWeb({
      inputSb3Path: path.join(storyDirectory, format.project.path),
      outputSampleDirectory: outputDirectory,
      rawWebConfig: {
        enabled: true,
        inputProfile: 'dsl4-workshop',
        outputDirectory: format.outputDirectory,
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
            app: {windowTitle: 'まんじゅうこわい | TurboWarp紙芝居'},
            cloudVariables: {mode: 'disabled'},
          },
        },
        allowedOnlineDependencies: [
          {urlPrefix: new URL('./', pose.modelFiles[0]!.url).href, purpose: 'ポーズの骨格推定モデル'},
          {urlPrefix: pose.classifier.url, purpose: '学習済みポーズ分類モデル'},
          {urlPrefix: 'https://storage.googleapis.com/tm-model/j-sxs6FA-/', purpose: '分類モデルファイルの公開先'},
        ],
        runtimeCapabilities: [{capability: 'camera', purpose: '任意のポーズ参加'}],
      },
    });
    assert(web.enabled);
    assert.equal(web.output.path, format.web.path);
    assert.equal(web.output.size, format.web.size);
    assert.equal(web.output.sha256, format.web.sha256);
  }
  return lock.runtime.version;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outputDirectory = path.resolve(process.argv[2] ?? path.join(projectRoot, '.tmp/work-packages/manju-kowai'));
  await buildManjuKowai(outputDirectory, {fetchAssets: true});
}

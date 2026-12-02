import {independentWorkHref} from './independent-work-pages.ts';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {access, readFile, readdir, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

import {validateBundle} from '@kubohiroya/turbowarp-kamishibai-app/builder';
import {strFromU8, unzipSync} from 'fflate';
import {parse} from 'yaml';
import {
  NAVIGATION_CONTRACT,
  SITE_SHELL_CSS_URL,
  renderSiteNavigation,
} from '@kubohiroya/turbowarp-kamishibai-site-navigation';

import {urashima4Package, urashimaPublicationSources, urashimaPublicConfig} from './urashima-packages.ts';
import {appRuntimeIdentity, readAppRelease} from './app-dependency.ts';
import {lighthousePlaybackFilename, lighthousePlaybackLanguages, type LighthousePlaybackManifest} from './build-lighthouse.ts';
import {readDsl4StoryConfig} from './story-config.ts';
import {verifyMyUrashimaOutput} from './build-my-urashima.ts';
import type {ScratchProject} from './scratch.ts';
import type {
  FileRecord,
  MyUrashimaDsl4Manifest,
  ProfileRecord,
  SiteManifest,
} from './site-manifest.ts';
import {validateWorksCatalog, type WorksCatalog} from './works-catalog.ts';

export interface VerifyPublishedSiteOptions {
  projectRoot?: string;
  outputDirectory?: string;
}

/** ビルダーが SB3 と一緒に書き出す manifest。ここで参照する部分だけを型にする。 */
interface BuilderManifestFile {
  profile: string;
  outputName: string;
  script: {mode: string; embeddedVariableId: string | null; [key: string]: unknown};
  assets: unknown[];
  builder: {package: string; version: string; [key: string]: unknown};
  [key: string]: unknown;
}

interface ProfileVerification {
  builderManifest: BuilderManifestFile;
  sb3Contents: Buffer;
  scriptContents: Buffer;
}

function sha256(contents: Uint8Array | string): string {
  return createHash('sha256').update(contents).digest('hex');
}

async function listFiles(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, {withFileTypes: true});
  const files = await Promise.all(
    entries.map(async (entry) => {
      const relativePath = path.join(prefix, entry.name);
      if (entry.isDirectory()) return listFiles(path.join(directory, entry.name), relativePath);
      return entry.isFile() ? [relativePath] : [];
    }),
  );
  return files.flat().sort();
}

async function listFilesIfPresent(directory: string): Promise<string[]> {
  try {
    return await listFiles(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') return [];
    throw error;
  }
}

function localLinks(html: string): string[] {
  return [...html.matchAll(/\bhref="([^"]+)"/gu)]
    .map((match) => match[1] as string)
    .filter((href) => !/^(?:https?:|mailto:|#)/u.test(href));
}

async function verifyLinks(htmlPath: string): Promise<string> {
  const html = await readFile(htmlPath, 'utf8');
  for (const href of localLinks(html)) {
    const target = path.resolve(path.dirname(htmlPath), decodeURIComponent(href.split('#', 1)[0]!));
    await access(target);
  }
  return html;
}

export function verifyNoPlusHeader(html: string, page: string): void {
  assert.doesNotMatch(
    html,
    /turbowarp-plus-site-header|<turbowarp-plus-header(?:\s|>)/iu,
    `TurboWarp Plus header is not allowed on Samples pages: ${page}`,
  );
}

async function verifyFile(
  outputSampleDirectory: string,
  record: FileRecord,
  description: string,
): Promise<Buffer> {
  const contents = await readFile(path.join(outputSampleDirectory, record.path));
  assert.equal(contents.length, record.size, `${description} size mismatch.`);
  assert.equal(sha256(contents), record.sha256, `${description} SHA-256 mismatch.`);
  return contents;
}

export async function verifyLighthousePlaybackPage(outputDirectory: string): Promise<string> {
  const directory = path.join(outputDirectory, 'stories/lighthouse');
  const [html, manifestJson, release] = await Promise.all([
    verifyLinks(path.join(directory, 'index.html')),
    readFile(path.join(directory, 'playback-manifest.json'), 'utf8'),
    readAppRelease(outputDirectory),
  ]);
  verifyNoPlusHeader(html, 'stories/lighthouse/index.html');
  const manifest = JSON.parse(manifestJson) as LighthousePlaybackManifest;
  assert.deepEqual(manifest.runtime, appRuntimeIdentity(release));
  assert.deepEqual(manifest.locales, lighthousePlaybackLanguages);
  assert.equal(manifest.playback.path, lighthousePlaybackFilename);
  const expectedSb3 = [lighthousePlaybackFilename, 'lighthouse-blocks-4.0.sb3'].sort();
  assert.deepEqual((await readdir(directory)).filter((file) => file.endsWith('.sb3')).sort(), expectedSb3);
  const [blockBytes, playbackBytes] = await Promise.all([
    verifyFile(directory, manifest.blocks, 'Lighthouse block project'),
    verifyFile(directory, manifest.playback, 'Lighthouse multilingual SB3'),
    verifyFile(directory, manifest.web, 'Lighthouse HTML player'),
  ]);
  assert(html.includes(`href="${manifest.playback.path}" download`));
  assert.equal(manifest.blocks.path, 'lighthouse-blocks-4.0.sb3');
  assert.equal(manifest.web.path, 'web/index.html');
  assert(html.includes(`href="${manifest.blocks.path}" download`));
  assert(html.includes('href="web/"'));
  const blockProject = JSON.parse(strFromU8(unzipSync(blockBytes)['project.json']!)) as ScratchProject;
  function verifyCast(project: ScratchProject) {
    const costumes = (name: string) => {
      const actor = project.targets.find((target) => target.name === name);
      assert(actor, `Lighthouse actor missing: ${name}`);
      return actor.costumes.map((costume) => costume.name);
    };
    assert.deepEqual(costumes('Mio'), ['mio-base']);
    assert.deepEqual(costumes('Ren'), ['ren-base']);
    for (const actor of ['MioEyes', 'RenEyes']) {
      assert.deepEqual(costumes(actor), ['eyes-open', 'eyes-closed']);
    }
    for (const actor of ['MioMouth', 'RenMouth']) {
      assert.deepEqual(costumes(actor), ['mouth-closed', 'mouth-open']);
    }
    assert.deepEqual(costumes('MioArm'), ['灯台を指差す', '胸の前で握り拳']);
    assert.deepEqual(costumes('RenArm'), ['手のひらを上に向ける', '人差し指を掲げる']);
  }
  verifyCast(blockProject);
  const stage = blockProject.targets.find(({isStage}) => isStage);
  const opcodes = Object.values(stage?.blocks ?? {}).map(({opcode}) => opcode);
  assert.equal(opcodes.filter((opcode) => opcode.endsWith('__scene')).length, 7);
  assert(opcodes.some((opcode) => opcode.endsWith('__touchInputToChangeScene')));
  const playback = JSON.parse(strFromU8(unzipSync(playbackBytes)['project.json']!)) as ScratchProject;
  verifyCast(playback);
  const component = playback.extensionStorage?.kubohiroyakamishibai4?.components
    ?.kubohiroyakamishibairuntime4;
  const documents = component?.sourceDocuments as {
    entryPath: string;
    files: Record<string, {source: string}>;
  } | undefined;
  assert(documents, 'The playback SB3 must carry editable source documents.');
  assert.equal(documents.entryPath, 'main.k4.yml');
  const parseEmbedded = async (name: string) => {
    const stored = documents.files[name]?.source;
    assert.equal(typeof stored, 'string', `Missing embedded Lighthouse YAML: ${name}`);
    const value = parse(stored!);
    assert.deepEqual(value, parse(await readFile(path.join(directory, name), 'utf8')));
    return value;
  };
  const main = await parseEmbedded(documents.entryPath);
  assert.deepEqual(main.localization, {
    default: 'ja',
    tracks: Object.fromEntries(lighthousePlaybackLanguages.map((locale) => [locale, `tracks/${locale}.k4.yml`])),
  });
  for (const locale of lighthousePlaybackLanguages) {
    const track = await parseEmbedded(main.localization.tracks[locale]);
    assert.deepEqual(track.include, [`${locale}/lines.k4.yml`, `${locale}/labels.k4.yml`]);
    const {labels} = await parseEmbedded(`tracks/${locale}/labels.k4.yml`);
    assert.deepEqual(Object.keys(labels.crossroads).sort(), ['followShore', 'takeStairs']);
    const {lines} = await parseEmbedded(`tracks/${locale}/lines.k4.yml`) as {
      lines: Record<string, Record<string, unknown>>;
    };
    assert.equal(Object.values(lines).reduce((sum, scene) => sum + Object.keys(scene).length, 0), 5);
  }
  return html;
}

async function verifyProfile(
  outputSampleDirectory: string,
  profile: string,
  record: ProfileRecord,
): Promise<ProfileVerification> {
  assert.equal(record.profile, profile);
  assert.equal(record.assets, 'embedded');
  assert.equal(record.scriptMode, profile === 'player' ? 'embedded' : 'external');
  const [sb3Contents, scriptContents, builderManifestContents] = await Promise.all([
    verifyFile(outputSampleDirectory, record.sb3, `${profile} SB3`),
    verifyFile(outputSampleDirectory, record.script, `${profile} script`),
    readFile(path.join(outputSampleDirectory, record.builderManifest.path)),
  ]);
  assert.equal(sha256(builderManifestContents), record.builderManifest.sha256);
  const builderManifest = JSON.parse(
    builderManifestContents.toString('utf8'),
  ) as BuilderManifestFile;
  assert.equal(builderManifest.profile, profile);
  assert.equal(builderManifest.outputName, record.outputName);
  assert.equal(builderManifest.assets.length, 44);
  assert.equal(builderManifest.builder.package, '@kubohiroya/turbowarp-kamishibai-app');
  assert.equal(builderManifest.builder.version, '3.2.5');
  validateBundle({sb3Bytes: sb3Contents, scriptBytes: scriptContents, manifest: builderManifest});
  assert.equal(/^(?:asset=.*,(?:file|https?):)/mu.test(scriptContents.toString('utf8')), false);
  return {builderManifest, sb3Contents, scriptContents};
}

function verifySiteHeader(html: string, assetPrefix: string): void {
  const destinations = NAVIGATION_CONTRACT.items.map(({href}) => href);

  assert(html.includes('<a class="skip-link" href="#main-content">本文へ移動</a>'));
  assert(html.includes('<header class="site-header">'));
  assert(html.includes(`<link rel="stylesheet" href="${assetPrefix}site-shell.css">`));
  assert(
    html.includes(
      `<img class="site-brand__symbol" src="${assetPrefix}favicon.png" width="40" height="40" alt="">`,
    ),
  );
  assert(html.includes('<main id="main-content">'));
  assert(html.includes(`data-navigation-contract-version="${NAVIGATION_CONTRACT.contractVersion}"`));
  for (const destination of destinations) {
    assert(html.includes(`href="${destination}"`), `Missing site destination: ${destination}`);
  }
  assert.equal((html.match(/aria-current="page"/gu) ?? []).length, 1);
  assert(
    html.includes(
      '<a class="site-nav__link" href="https://kubohiroya.github.io/turbowarp-kamishibai-docs/workshops/">ワークショップ</a>',
    ),
  );
  assert(
    html.includes(
      renderSiteNavigation({
        site: 'turbowarp-kamishibai-samples',
        pathname: '/turbowarp-kamishibai-samples/',
      }),
    ),
  );
  assert(
    html.includes(
      '<a class="site-repository" href="https://github.com/kubohiroya/turbowarp-kamishibai-samples" target="_blank" rel="noopener" aria-label="turbowarp-kamishibai-samplesをGitHubで開く" title="turbowarp-kamishibai-samplesをGitHubで開く">',
    ),
  );
  assert(html.includes('<svg class="site-repository__icon"'));
}

function verifySiteFooter(html: string, assetPrefix: string): void {
  assert.equal(
    (html.match(/<footer class="site-footer" data-site-footer-version="1">/gu) ?? []).length,
    1,
  );
  const footer = html.match(/<footer class="site-footer"[\s\S]*?<\/footer>/u)?.[0] ?? '';
  assert(footer.includes('© 2026 Hiroya Kubo'));
  assert(footer.includes('各文書・作品・素材には個別の利用条件が適用されます。'));
  assert(
    footer.includes(
      '<a class="site-footer__rights" href="https://kubohiroya.github.io/turbowarp-kamishibai-samples/licenses/">ライセンス・権利表示</a>',
    ),
  );
  assert(
    footer.includes(
      `<img class="site-footer__symbol" src="${assetPrefix}favicon.png" width="36" height="36" alt="">`,
    ),
  );
  assert(!footer.includes('github.com'));
}

export async function verifyPublishedSite(options: VerifyPublishedSiteOptions = {}) {
  const projectRoot = options.projectRoot ?? fileURLToPath(new URL('../', import.meta.url));
  const outputDirectory = options.outputDirectory ?? path.join(projectRoot, 'dist');
  const outputSampleDirectory = path.join(outputDirectory, 'stories/urashima');
  const myUrashimaSourceDirectory = path.join(projectRoot, 'stories/my-urashima');
  const myUrashimaOutputDirectory = path.join(outputDirectory, 'stories/my-urashima');

  const [
    sourceFiles,
    publishedFiles,
    webFiles,
    dsl4WebFiles,
    myDsl4WebFiles,
    rootIndex,
    sampleIndex,
    myUrashimaIndex,
    tutorialIndex,
    rightsIndex,
    manifest,
    myDsl4Manifest,
    dsl4Config,
    myDsl4Config,
    packageJson,
    license,
    licenseSummary,
    runtimeLicense,
    packagerNotice,
    worksCatalog,
    worksSchema,
    worksPolicy,
    lighthouseIndex,
  ] =
    await Promise.all([
      urashimaPublicationSources(projectRoot),
      listFiles(outputDirectory),
      listFiles(path.join(outputSampleDirectory, 'web')),
      listFilesIfPresent(path.join(outputSampleDirectory, 'web-4.0')),
      listFilesIfPresent(path.join(myUrashimaOutputDirectory, 'web-4.0')),
      verifyLinks(path.join(outputDirectory, 'index.html')),
      verifyLinks(path.join(outputSampleDirectory, 'index.html')),
      verifyLinks(path.join(myUrashimaOutputDirectory, 'index.html')),
      verifyLinks(path.join(outputDirectory, 'stories/tutorial/index.html')),
      verifyLinks(path.join(outputDirectory, 'licenses/index.html')),
      readFile(path.join(outputSampleDirectory, 'manifest.json'), 'utf8').then(
        (contents) => JSON.parse(contents) as SiteManifest,
      ),
      readFile(path.join(myUrashimaOutputDirectory, 'dsl4-manifest.json'), 'utf8').then(
        (contents) => JSON.parse(contents) as MyUrashimaDsl4Manifest,
      ),
      readDsl4StoryConfig(path.join(projectRoot, urashima4Package)),
      readDsl4StoryConfig(myUrashimaSourceDirectory),
      readFile(path.join(projectRoot, 'package.json'), 'utf8').then(
        (contents) => JSON.parse(contents) as {devDependencies: Record<string, string>},
      ),
      readFile(path.join(outputDirectory, 'LICENSE'), 'utf8'),
      readFile(path.join(outputSampleDirectory, 'LICENSES.md'), 'utf8'),
      readFile(
        path.join(
          outputSampleDirectory,
          'licenses/tm-kamishibai-MPL-2.0.txt',
        ),
        'utf8',
      ),
      readFile(
        path.join(outputSampleDirectory, 'licenses/turbowarp-packager-NOTICE.md'),
        'utf8',
      ),
      readFile(path.join(outputDirectory, 'works.json'), 'utf8').then(
        (contents) => JSON.parse(contents) as WorksCatalog,
      ),
      readFile(path.join(outputDirectory, 'works.schema.json'), 'utf8').then(
        (contents) => JSON.parse(contents) as {$id: string},
      ),
      readFile(path.join(outputDirectory, 'WORKS_POLICY.md'), 'utf8'),
      verifyLighthousePlaybackPage(outputDirectory),
    ]);

  for (const filename of publishedFiles.filter((file) => file.endsWith('.html'))) {
    verifyNoPlusHeader(await readFile(path.join(outputDirectory, filename), 'utf8'), filename);
  }

  const dsl4WebEnabled = dsl4Config.web?.enabled === true;
  const myDsl4WebEnabled = myDsl4Config.web?.enabled === true;

  validateWorksCatalog(worksCatalog);
  const manjuIndex = await verifyLinks(path.join(outputDirectory, 'stories/manju-kowai/index.html'));
  verifySiteHeader(manjuIndex, '../../');
  assert(manjuIndex.includes('href="web-4.0/"'));
  assert(manjuIndex.includes('href="web-blocks-4.0/"'));
  assert(manjuIndex.includes('href="manju-kowai-blocks-4.0.sb3" download'));
  assert(manjuIndex.includes('href="manju-kowai-source.zip" download'));
  for (const work of worksCatalog.works.filter(({distribution}) => distribution === 'hosted')) {
    assert(work.thumbnail, `${work.id} is missing its representative scene image.`);
    const thumbnail = await stat(path.join(outputDirectory, work.thumbnail.src));
    assert(thumbnail.isFile(), `${work.id} thumbnail is not a file.`);
    assert(thumbnail.size > 0, `${work.id} thumbnail is empty.`);
    assert(thumbnail.size <= 200_000, `${work.id} animated thumbnail exceeds 200 KB.`);
    assert.equal(path.extname(work.thumbnail.src), '.gif', `${work.id} thumbnail must be a GIF.`);
    for (const [index, slide] of work.thumbnail.slides.entries()) {
      const scene = await stat(path.join(outputDirectory, slide.src));
      assert(scene.isFile(), `${work.id} scene ${index + 1} is not a file.`);
      assert(scene.size > 0, `${work.id} scene ${index + 1} is empty.`);
      assert(scene.size <= 250_000, `${work.id} scene ${index + 1} exceeds 250 KB.`);
      assert.equal(path.extname(slide.src), '.webp', `${work.id} scene ${index + 1} must be WebP.`);
    }
  }
  assert.equal(
    worksSchema.$id,
    'https://kubohiroya.github.io/turbowarp-kamishibai-samples/works.schema.json',
  );
  assert(worksPolicy.includes('## 公式サンプル'));
  assert(worksPolicy.includes('## コミュニティ作品'));
  assert(worksPolicy.includes('## 外部作品'));

  for (const [relativePath, sourcePath] of sourceFiles) {
    const [source, published] = await Promise.all([
      readFile(sourcePath),
      readFile(path.join(outputSampleDirectory, relativePath)),
    ]);
    assert(source.equals(published), `Published file differs from source: ${relativePath}`);
  }
  assert.equal(await readFile(path.join(outputSampleDirectory, 'sample.config.json'), 'utf8'), await urashimaPublicConfig(projectRoot));
  const [myUrashimaDsl4Source, myUrashimaDsl4Published] = await Promise.all([
    readFile(path.join(myUrashimaSourceDirectory, 'my-urashima.k4.yml')),
    readFile(path.join(myUrashimaOutputDirectory, 'my-urashima.k4.yml')),
  ]);
  assert(
    myUrashimaDsl4Source.equals(myUrashimaDsl4Published),
    'Published my-urashima DSL 4.0 YAML differs from source.',
  );
  assert(myUrashimaDsl4Published.toString('utf8').startsWith('kamishibai: "4.0"\n'));

  assert.equal(manifest.formatVersion, 5);
  assert.equal(manifest.sample, 'urashima');
  assert.equal(
    manifest.publicUrl,
    'https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/urashima/',
  );
  assert.equal(manifest.license, 'MPL-2.0');
  assert.equal(manifest.builder.version, '3.2.5');
  assert.equal(packageJson.devDependencies['@turbowarp/packager'], '3.13.0');
  assert.equal(manifest.baseSb3.profile, 'generic');
  assert.equal(manifest.baseSb3.published, true);
  assert.deepEqual(manifest.assetCounts, {images: 26, sounds: 22, embedded: 44});
  assert.equal(manifest.assets.length, 48);
  assert.deepEqual(manifest.unusedSourceAssets, [
    'assets/images/47282ff0f7047c6fab9c94b531abf721.png',
    'assets/images/b6c18d2f3df8b5d12e2b6a529109fec2.svg',
    'assets/sounds/9d01505050dea4f782cd59635bcbab63.mp3',
    'assets/sounds/ab4760e0c9f0db6d1f5e83e3a0e9bf4f.mp3',
  ]);
  assert.equal(manifest.dsl4Offline.path, 'urashima-4.0.sb3');
  assert.equal(manifest.dsl4Offline.sourceAssetCount, 51);
  assert.equal(manifest.dsl4Offline.embeddedFileCount, 48);
  // The pinned builder commit is written once, in the build configuration. Restating it here
  // as a literal meant a repin had to edit this file too, so it is read from there instead.
  assert.equal(manifest.dsl4Offline.runtimeCommit, dsl4Config.runtime.commit);
  assert.deepEqual(manifest.dsl4Offline.sb3Toolchain, {
    package: '@kubohiroya/sb3-toolchain',
    version: '0.28.0',
  });
  assert.equal(
    manifest.assets
      .filter((asset) => asset.path.startsWith('assets/sounds/'))
      .every((asset) => asset.contentType === 'audio/mpeg' && asset.path.endsWith('.mp3')),
    true,
  );
  for (const asset of manifest.assets) {
    await verifyFile(outputSampleDirectory, asset, asset.path);
  }

  const [
    editor,
    player,
    dsl4Offline,
    publicScript,
    baseSb3,
    sourceScript,
    dsl4Script,
    assetManifest,
  ] =
    await Promise.all([
      verifyProfile(outputSampleDirectory, 'editor', manifest.profiles.editor),
      verifyProfile(outputSampleDirectory, 'player', manifest.profiles.player),
      verifyFile(outputSampleDirectory, manifest.dsl4Offline, 'DSL 4.0 offline SB3'),
      verifyFile(outputSampleDirectory, manifest.script, 'public script'),
      verifyFile(outputSampleDirectory, manifest.baseSb3, 'generic base SB3'),
      verifyFile(outputSampleDirectory, manifest.source.script, 'source script'),
      verifyFile(outputSampleDirectory, manifest.source.dsl4Script, 'DSL 4.0 script'),
      verifyFile(outputSampleDirectory, manifest.source.assetManifest, 'asset manifest'),
    ]);
  assert(editor.scriptContents.equals(player.scriptContents));
  assert(player.scriptContents.equals(publicScript));
  assert.equal(editor.builderManifest.script.mode, 'external');
  assert.equal(editor.builderManifest.script.embeddedVariableId, null);
  assert.equal(player.builderManifest.script.mode, 'embedded');
  assert.equal(player.builderManifest.script.embeddedVariableId, 'tmposeEmbeddedScript');
  assert.equal(baseSb3.length, manifest.baseSb3.size);
  assert(dsl4Offline.length > baseSb3.length);
  assert(sourceScript.includes(Buffer.from('file:assets/')));
  assert(dsl4Script.toString('utf8').startsWith('kamishibai: "4.0"\n'));
  assert.equal(JSON.parse(assetManifest.toString('utf8')).assets.length, 44);

  assert(manifest.web.enabled, 'The published Urashima manifest must enable its Web build.');
  assert.equal(manifest.web.publicPath, 'web/');
  assert.equal(manifest.web.packager.package, '@turbowarp/packager');
  assert.equal(manifest.web.packager.version, '3.13.0');
  assert.deepEqual(manifest.web.packager.options, {
    target: 'html',
    autoplay: true,
    app: {windowTitle: '浦島太郎 | TurboWarp紙芝居'},
    cloudVariables: {mode: 'disabled'},
    bakeExtensions: true,
  });
  assert.deepEqual(manifest.web.audioUnlock, {
    enabled: true,
    events: ['pointerdown', 'pointerup', 'touchend', 'mousedown', 'click', 'keydown'],
    lifecycleEvents: ['visibilitychange', 'pageshow'],
    verification: {
      strategy: 'state-and-clock',
      clockCheckDelayMs: 250,
      primesOutput: true,
    },
  });
  // 3.2.4 replaced the TMPose Bundle with separate successors that the catalog lists.
  assert.equal(manifest.web.packager.projectExtensions.length, 16);
  const projectExtensionIds = manifest.web.packager.projectExtensions.map(({id}) => id);
  for (const id of [
    'kubohiroyatm',
    'kubohiroyaassetcache',
    'kubohiroyakamishibairuntime',
    'kubohiroyasvgtext',
    'kubohiroyabubble',
    'text',
    'truefantomnetwork',
  ]) {
    assert(projectExtensionIds.includes(id), `${id} is missing from the Packager manifest.`);
  }
  assert(!projectExtensionIds.includes('tmposebundle'), 'The retired TMPose Bundle remains.');
  assert.equal(manifest.web.scriptMode, 'embedded');
  assert.equal(manifest.web.assets, 'embedded');
  assert.deepEqual(manifest.web.reproducibility, {runs: 2, identical: true});
  assert.deepEqual(manifest.web.input, {
    profile: 'player',
    path: manifest.profiles.player.sb3.path,
    size: manifest.profiles.player.sb3.size,
    sha256: manifest.profiles.player.sb3.sha256,
  });
  const webHtml = await verifyFile(outputSampleDirectory, manifest.web.output, 'Packager HTML');
  assert.deepEqual(webFiles, ['index.html']);
  assert(webHtml.length > 0);
  assert(webHtml.length <= 104857600);
  assert(webHtml.toString('utf8', 0, 128).startsWith('<!DOCTYPE html>'));
  assert(webHtml.includes(Buffer.from('<title>浦島太郎 | TurboWarp紙芝居</title>')));
  assert(!webHtml.includes(Buffer.from('class="site-footer"')));
  assert.deepEqual(
    manifest.web.allowedOnlineDependencies.map(({urlPrefix}) => urlPrefix),
    [
      'https://cdn.jsdelivr.net/npm/@kubohiroya/turbowarp-teachable-machine@4.4.0/',
      'https://storage.googleapis.com/tfjs-models/savedmodel/posenet/mobilenet/',
      'https://sqs.prof.cuc.ac.jp/kamishibai/20260630/',
    ],
  );
  assert.deepEqual(
    manifest.web.runtimeCapabilities.map(({capability}) => capability),
    ['camera', 'audio'],
  );

  assert.equal(manifest.dsl4Web.enabled, dsl4WebEnabled);
  if (manifest.dsl4Web.enabled) {
    assert.equal(manifest.dsl4Web.publicPath, 'web-4.0/');
    assert.equal(manifest.dsl4Web.input.profile, 'dsl4-offline');
    assert.equal(manifest.dsl4Web.input.path, 'urashima-4.0.sb3');
    assert.equal(manifest.dsl4Web.input.sha256, manifest.dsl4Offline.sha256);
    assert.equal(manifest.dsl4Web.scriptMode, 'embedded');
    assert.equal(manifest.dsl4Web.assets, 'embedded');
    assert.deepEqual(manifest.dsl4Web.allowedOnlineDependencies, []);
    assert.deepEqual(
      manifest.dsl4Web.runtimeCapabilities.map(({capability}) => capability),
      ['camera', 'audio'],
    );
    assert.deepEqual(manifest.dsl4Web.reproducibility, {runs: 2, identical: true});
    const dsl4WebHtml = await verifyFile(
      outputSampleDirectory,
      manifest.dsl4Web.output,
      'DSL 4.0 Packager HTML',
    );
    assert.deepEqual(dsl4WebFiles, ['index.html']);
    assert(dsl4WebHtml.includes(Buffer.from('<title>浦島太郎 DSL 4.0 | TurboWarp紙芝居</title>')));
  } else {
    assert.deepEqual(manifest.dsl4Web, {enabled: false});
    assert.deepEqual(dsl4WebFiles, []);
  }

  assert.equal(myDsl4Manifest.sample, 'my-urashima');
  assert.equal(
    myDsl4Manifest.publicUrl,
    'https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/my-urashima/',
  );
  assert.equal(myDsl4Manifest.output.path, 'my-urashima-4.0.sb3');
  assert.deepEqual(myDsl4Manifest.output.princessCostumes, ['Princess']);
  assert.equal(myDsl4Manifest.web.enabled, myDsl4WebEnabled);
  assert.equal(myDsl4Manifest.blocksWeb.enabled, myDsl4WebEnabled);
  if (myDsl4Manifest.blocksWeb.enabled) {
    const web = myDsl4Manifest.blocksWeb;
    assert.equal(web.publicPath, 'web-blocks-4.0/');
    assert.equal(web.scriptMode, 'embedded');
    assert.equal(web.input.path, myDsl4Manifest.blocksOutput.path);
    assert.equal(web.input.sha256, myDsl4Manifest.blocksOutput.sha256);
    await verifyFile(myUrashimaOutputDirectory, web.output, 'my-urashima bundled Web');
  }
  await verifyFile(
    myUrashimaOutputDirectory,
    myDsl4Manifest.output,
    'my-urashima DSL 4.0 workshop SB3',
  );
  if (myDsl4Manifest.web.enabled) {
    assert.equal(myDsl4Manifest.web.publicPath, 'web-4.0/');
    assert.equal(myDsl4Manifest.web.input.profile, 'dsl4-workshop');
    assert.equal(myDsl4Manifest.web.input.path, 'my-urashima-4.0.sb3');
    assert.equal(myDsl4Manifest.web.input.sha256, myDsl4Manifest.output.sha256);
    assert.equal(myDsl4Manifest.web.scriptMode, 'external');
    assert.equal(myDsl4Manifest.web.assets, 'embedded-project');
    assert.deepEqual(
      myDsl4Manifest.web.runtimeCapabilities.map(({capability}) => capability),
      ['file-picker', 'camera', 'audio'],
    );
    assert.deepEqual(myDsl4Manifest.web.reproducibility, {runs: 2, identical: true});
    const myDsl4WebHtml = await verifyFile(
      myUrashimaOutputDirectory,
      myDsl4Manifest.web.output,
      'my-urashima DSL 4.0 Packager HTML',
    );
    assert.deepEqual(myDsl4WebFiles, ['index.html']);
    assert(
      myDsl4WebHtml.includes(
        Buffer.from('<title>my-urashima DSL 4.0 | TurboWarp紙芝居</title>'),
      ),
    );
  } else {
    assert.deepEqual(myDsl4Manifest.web, {enabled: false});
    assert.deepEqual(myDsl4WebFiles, []);
  }

  assert(license.startsWith('Mozilla Public License Version 2.0'));
  assert(runtimeLicense.startsWith('Mozilla Public License Version 2.0'));
  assert.equal(runtimeLicense, license);
  assert(licenseSummary.includes('MPL-2.0'));
  assert(licenseSummary.includes('tm-kamishibai-MPL-2.0.txt'));
  assert(!licenseSummary.includes('tm-kamishibai-MIT.txt'));
  assert(licenseSummary.includes('turbowarp-packager-NOTICE.md'));
  assert(licenseSummary.includes('3.2 Web版'));
  assert(licenseSummary.includes('urashima-4.0.sb3'));
  assert(licenseSummary.includes('実行時のモデル取得は不要'));
  assert(packagerNotice.includes('Copyright (C) 2021-2024 Thomas Weber'));
  assert(packagerNotice.includes('MPL-2.0'));
  verifySiteHeader(rootIndex, '');
  verifySiteHeader(sampleIndex, '../../');
  verifySiteHeader(tutorialIndex, '../../');
  verifySiteHeader(rightsIndex, '../');
  verifySiteFooter(rootIndex, '');
  verifySiteFooter(sampleIndex, '../../');
  verifySiteFooter(tutorialIndex, '../../');
  verifySiteFooter(rightsIndex, '../');
  assert(rootIndex.includes('<title>TurboWarp紙芝居 作品ライブラリ</title>'));
  assert(rootIndex.includes('<h1>TurboWarp紙芝居 作品ライブラリ</h1>'));
  assert(rightsIndex.includes('<h1>ライセンス・権利表示</h1>'));
  assert(rightsIndex.includes('外部作品'));
  assert(rightsIndex.includes('Urashima-walk-1'));
  assert(rightsIndex.includes('Mozilla Public License 2.0'));
  assert(rightsIndex.includes('CC BY-SA 2.0'));
  assert(sampleIndex.includes('<title>浦島太郎 | TurboWarp紙芝居 作品ライブラリ</title>'));
  assert(sampleIndex.includes('aria-label="作品内ナビゲーション"'));
  assert(sampleIndex.includes('>作品一覧へ戻る</a>'));
  assert(sampleIndex.includes('<dt>対応DSL</dt><dd>3.2／4.0</dd>'));
  assert(sampleIndex.includes('<dt>掲載形態</dt><dd>当サイトで配布</dd>'));
  assert(sampleIndex.includes('<dt>ライセンス・利用条件</dt>'));
  assert(sampleIndex.includes('src="card-scenes.gif"'));
  assert(sampleIndex.includes('data-work-carousel="urashima"'));
  assert(sampleIndex.includes('src="card-scenes/04.webp"'));
  assert(sampleIndex.includes('href="../../CARD_SCENES.md"'));
  assert(
    myUrashimaIndex.includes(
      '<title>my-urashima（ワークショップにおける作業用） | TurboWarp紙芝居 作品ライブラリ</title>',
    ),
  );
  assert(myUrashimaIndex.includes('<dt>対応DSL</dt><dd>3.2／4.0</dd>'));
  assert(myUrashimaIndex.includes('<dt>掲載形態</dt><dd>当サイトで配布</dd>'));
  assert(myUrashimaIndex.includes('<dt>ライセンス・利用条件</dt>'));
  assert(myUrashimaIndex.includes('src="card-scenes.gif"'));
  assert(myUrashimaIndex.includes('data-work-carousel="my-urashima"'));
  assert(myUrashimaIndex.includes('src="card-scenes/04.webp"'));
  assert(myUrashimaIndex.includes('href="../../CARD_SCENES.md"'));
  assert(tutorialIndex.includes('src="card-scenes.gif"'));
  assert(tutorialIndex.includes('data-work-carousel="tutorial-earthquake-safety"'));
  assert(tutorialIndex.includes('src="card-scenes/05.webp"'));
  assert(tutorialIndex.includes('href="../../CARD_SCENES.md"'));
  // The catalog and detail pages explain camera use. The player requests the camera.
  for (const capabilityPage of [rootIndex, sampleIndex, myUrashimaIndex, tutorialIndex]) {
    assert(
      capabilityPage.includes("document.querySelectorAll('a[data-capability-launch]')"),
      'capability launch script is missing.',
    );
    assert(capabilityPage.includes('Web版を開いた後、ブラウザがカメラの使用許可を求めたら'));
    assert.match(capabilityPage, /start\.href = link\.href/u);
    assert.doesNotMatch(
      capabilityPage,
      /\busermedia\b|\bgetUserMedia\b/iu,
      'only the player may request camera access.',
    );
  }
  for (const detailIndex of [sampleIndex, myUrashimaIndex, tutorialIndex]) {
    assert(detailIndex.includes('>作品の場面紹介</h2>'));
    assert(detailIndex.includes('data-work-carousel-previous'));
    assert(detailIndex.includes('data-work-carousel-next'));
    assert(detailIndex.includes('role="status" aria-live="polite"'));
    assert(detailIndex.includes('ArrowLeft'));
    assert(detailIndex.includes('ArrowRight'));
  }
  assert(myUrashimaIndex.includes('data-script-format="dsl32-txt"'));
  assert(myUrashimaIndex.includes('data-script-format="dsl4-yaml"'));
  assert(myUrashimaIndex.includes('my-urashima.k4.yml'));
  assert(!rootIndex.includes('>GitHubリポジトリ</a>'));
  assert(!rootIndex.includes('https://kubohiroya.github.io/turbowarp-kamishibai-app/stories/'));
  assert(sampleIndex.includes(manifest.profiles.player.sb3.sha256));
  assert(sampleIndex.includes(manifest.profiles.editor.sb3.sha256));
  assert(sampleIndex.includes(manifest.web.output.sha256));
  assert.equal(
    manifest.dsl4Web.enabled
      ? sampleIndex.includes(manifest.dsl4Web.output.sha256)
      : sampleIndex.includes('Web版でプレイ（準備中）') && !sampleIndex.includes('href="web-4.0/"'),
    true,
  );
  assert(myUrashimaIndex.includes(myDsl4Manifest.output.sha256));
  assert.equal(
    myDsl4Manifest.web.enabled
      ? myUrashimaIndex.includes(myDsl4Manifest.web.output.sha256)
      : myUrashimaIndex.includes('Web版でプレイ（準備中）') &&
          !myUrashimaIndex.includes('href="web-4.0/"'),
    true,
  );
  // Detail pages keep every declared script and asset configuration.
  for (const [page, href] of [[sampleIndex, 'urashima-blocks-4.0.sb3'], [myUrashimaIndex, 'my-urashima-blocks-4.0.sb3'], [tutorialIndex, 'tutorial-blocks-4.0.sb3']] as const) {
    assert(!page.includes('<h4>提供形式</h4>'));
    for (const label of ['アセットの持ち方', '台本の持ち方', 'DSL4.0 YAML台本', 'DSL4.0 ブロック台本']) assert(page.includes(label));
    assert(page.includes(`href="${href}" download>ブロック台本SB3をダウンロード</a>`));
  }
  for (const workId of ['audio-playback', 'three-visits']) {
    assert(!rootIndex.includes(`data-work-id="${workId}"`), `${workId} must not be listed as a story.`);
  }
  const listedWorks = worksCatalog.works.filter(({id}) => !['audio-playback', 'three-visits'].includes(id));
  const listedWorkCount = listedWorks.length + 1;
  const workCards = new Map([...rootIndex.matchAll(
    /<article class="work-card" data-work-id="([^"]+)"[^>]*>([\s\S]*?)<\/article>/gu,
  )].map(([, id, card]) => [id!, card!]));
  assert.equal(workCards.size, listedWorkCount);
  const listedFeatures = {
    urashimaWeb: manifest.web.enabled, urashimaDsl4Web: dsl4WebEnabled, myUrashimaDsl4Web: myDsl4WebEnabled,
  };
  const expectedCards = [
    ...listedWorks.map((work) => {
      const html = work.artifacts?.html;
      const play = html && (!html.requires || listedFeatures[html.requires]) ? html.href : undefined;
      return {id: work.id, play, project: work.artifacts?.['sb3-blocks'].href};
    }),
    {id: 'urashima-dsl32', play: manifest.web.enabled ? 'stories/urashima/web/' : undefined, project: 'stories/urashima/urashima.sb3'},
  ];
  assert.doesNotMatch(rootIndex, /関連リンク|再生・編集・配布|場面を見る|場面のループ画像|Samples の制作者/u);
  for (const {id, play, project} of expectedCards) {
    const card = workCards.get(id);
    assert(card, `Missing card ${id}`);
    assert.match(card, /<h3>[\s\S]*?<p class="work-card__summary">[\s\S]*?<dl class="work-meta">[\s\S]*?<div class="work-card__actions">/u);
    assert.deepEqual([...card.matchAll(/<dt>([^<]+)<\/dt>/gu)].map(([, label]) => label), ['更新日', '著作権者']);
    assert.deepEqual([...card.matchAll(/data-work-action="([^"]+)"/gu)].map(([, action]) => action), ['play', 'edit', 'download']);
    assert.doesNotMatch(card, /<details\b|<figcaption\b|class="delivery-groups"/u);
    const playTag = card.match(/<(?:a|span)[^>]*data-work-action="play"[^>]*>/u)?.[0];
    assert(playTag);
    assert.equal(playTag.match(/href="([^"]+)"/u)?.[1], play && independentWorkHref(play));
    assert.equal(playTag.includes('aria-disabled="true"'), !play);
    if (play) await access(path.resolve(outputDirectory, play, 'index.html'));
    assert(project, `Missing editable project for ${id}`);
    assert(card.includes(`href="${independentWorkHref(project)}" download>`));
    const editHref = card.match(/<a[^>]*data-work-action="edit"[^>]*href="([^"]+)"/u)?.[1];
    assert(editHref, `Missing editor link for ${id}`);
    const editor = new URL(editHref.replaceAll('&amp;', '&'));
    assert.equal(editor.origin + editor.pathname, 'https://kubohiroya.github.io/turbowarp-plus-editor/editor.html');
    assert.equal(editor.searchParams.get('twPlusYamlEditor'), '1');
    assert.equal(editor.searchParams.get('project_url'), new URL(independentWorkHref(project), "https://kubohiroya.github.io/turbowarp-kamishibai-samples/").href);
  }
  const urashimaCard = workCards.get('urashima')!;
  const urashima32Card = workCards.get('urashima-dsl32')!;
  assert(urashimaCard.includes('href="stories/urashima/#dsl4">浦島太郎（DSL4.0）</a>'));
  assert(urashima32Card.includes('href="stories/urashima/#dsl32">浦島太郎（DSL3.2）</a>'));
  assert(sampleIndex.includes('id="dsl4"') && sampleIndex.includes('id="dsl32"'));
  assert.equal(urashimaCard.includes('data-capability-launch="camera"'), dsl4WebEnabled);
  assert.equal(urashima32Card.includes('data-capability-launch="camera"'), manifest.web.enabled);
  // Direct editor links use the standard host and load the absolute published SB3 URL.
  const editorSb3Base = 'https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/';
  for (const [page, expectedProjects] of [
    [lighthouseIndex, [
      `lighthouse/${lighthousePlaybackFilename}`,
      'lighthouse/lighthouse-blocks-4.0.sb3',
    ]],
    [sampleIndex, ['urashima/urashima-4.0.sb3', 'urashima/urashima-blocks-4.0.sb3', 'urashima/urashima.sb3']],
    [tutorialIndex, ['tutorial/tutorial-4.0.sb3', 'tutorial/tutorial-blocks-4.0.sb3']],
    [myUrashimaIndex, ['my-urashima/my-urashima-4.0.sb3', 'my-urashima/my-urashima-blocks-4.0.sb3', 'my-urashima/my-urashima.sb3', ...[2, 3, 4].map((n) => `my-urashima/my-urashima-${n}-poses-blocks-4.0.sb3`)]],
  ] as const) {
    const links = [...page.matchAll(/href="([^"]*turbowarp-plus-editor[^"]*)"/gu)]
      .map((match) => new URL(match[1]!.replaceAll('&amp;', '&')));
    assert.deepEqual(links.map((url) => url.searchParams.get('project_url')).sort(),
      expectedProjects.map((project) => `${editorSb3Base}${project}`).sort());
    for (const url of links) {
      assert.equal(url.pathname, '/turbowarp-plus-editor/editor.html');
      assert.equal(url.origin, 'https://kubohiroya.github.io');
      assert.equal(url.searchParams.has('blockEditorDialogs'), false);
      assert.equal(url.searchParams.get('twPlusYamlEditor'), '1');
      assert.equal(url.searchParams.get('lang'), 'ja');
    }
  }
  assert(!myUrashimaIndex.includes('ブロック台本SB3：未提供'));
  assert(myUrashimaIndex.includes('台本ブロックでワークショップを行う場合'));
  assert(myUrashimaIndex.includes('行頭の#を外す'));
  assert.deepEqual(myDsl4Manifest.workshopBlocks.map(({poseCount}) => poseCount), [2, 3, 4]);
  for (const record of myDsl4Manifest.workshopBlocks) {
    await verifyFile(myUrashimaOutputDirectory, record, `${record.poseCount}-pose workshop SB3`);
  }
  await verifyFile(
    myUrashimaOutputDirectory,
    myDsl4Manifest.blocksOutput,
    'my-urashima block source SB3',
  );
  assert(myUrashimaIndex.includes('外部から読み込み'));
  assert(myUrashimaIndex.includes('Web版／SB3内の紙芝居メニュー'));
  assert(sampleIndex.includes('data-capability-launch="camera"'));
  assert.equal(
    myUrashimaIndex.includes('data-capability-launch="camera"'),
    myDsl4Manifest.web.enabled,
  );
  assert(tutorialIndex.includes('data-capability-launch="camera"'));
  assert(urashimaCard.includes('src="stories/urashima/card-scenes.gif"'));
  assert(
    urashimaCard.includes(
      'srcset="stories/urashima/card-scenes/01.webp"',
    ),
  );
  assert(urashimaCard.includes('data-scene-gallery="urashima"'));
  assert(urashimaCard.includes('aria-haspopup="dialog"'));
  assert(urashimaCard.includes('loading="lazy" decoding="async"'));
  assert(urashimaCard.includes('<dt>著作権者</dt><dd>Hiroya Kuboおよび個別素材の権利者（<a href="CARD_SCENES.md">利用条件</a>）</dd>'));
  const myUrashimaCard = workCards.get('my-urashima')!;
  assert(myUrashimaCard.includes(`href="${independentWorkHref('stories/my-urashima/')}">my-urashima（ワークショップにおける作業用）</a>`));
  assert(myUrashimaCard.includes('src="stories/my-urashima/card-scenes.gif"'));
  assert(myUrashimaCard.includes('data-scene-gallery="my-urashima"'));
  assert(rootIndex.includes('src="stories/tutorial/card-scenes.gif"'));
  assert(rootIndex.includes('data-scene-gallery="tutorial-earthquake-safety"'));
  assert.equal((rootIndex.match(/loading="lazy" decoding="async"/gu) ?? []).length, listedWorkCount);
  assert(rootIndex.includes('id="scene-gallery-dialog"'));
  assert(rootIndex.includes('data-scene-gallery-previous'));
  assert(rootIndex.includes('data-scene-gallery-next'));
  assert(rootIndex.includes("event.key === 'ArrowLeft'"));
  assert(rootIndex.includes("event.key === 'ArrowRight'"));
  assert(rootIndex.includes("event.key === 'Escape'"));
  assert(rootIndex.includes('dialog.showModal()'));
  assert.equal((rootIndex.match(/class="work-card__scene-button"/gu) ?? []).length, listedWorkCount);
  for (const id of ['lighthouse', 'manju-kowai']) {
    assert(workCards.get(id)!.includes('<dt>著作権者</dt><dd>Hiroya Kubo（<a href="CARD_SCENES.md">利用条件</a>）</dd>'));
  }
  assert(rootIndex.indexOf('data-work-id="urashima"') < rootIndex.indexOf('data-work-id="urashima-dsl32"'));
  assert(rootIndex.indexOf('data-work-id="urashima-dsl32"') < rootIndex.indexOf('data-work-id="my-urashima"'));
  assert(
    rootIndex.indexOf('<h2 id="category-official">公式サンプル</h2>')
      < rootIndex.indexOf('<h2 id="category-community">コミュニティ作品</h2>') &&
      rootIndex.indexOf('<h2 id="category-community">コミュニティ作品</h2>')
        < rootIndex.indexOf('<h2 id="category-external">外部作品</h2>'),
  );
  assert(rootIndex.includes('現在掲載中のコミュニティ作品はありません。'));
  assert(rootIndex.includes('現在掲載中の外部作品はありません。'));
  assert(rootIndex.includes('<dt>著作権者</dt>'));
  assert(!rootIndex.includes('<dt>対応DSL</dt>'));
  assert(!rootIndex.includes('<dt>掲載形態</dt>'));
  assert(!rootIndex.includes('<dt>ライセンス・利用条件</dt>'));
  assert(rootIndex.includes('<a href="WORKS_POLICY.md">作品掲載方針</a>'));
  const sampleDsl40Actions = sampleIndex.slice(sampleIndex.indexOf('<h4>DSL4.0</h4>'), sampleIndex.indexOf('<h4>DSL3.2 TXT台本</h4>'));
  const sampleDsl32Actions = sampleIndex.slice(sampleIndex.indexOf('<h4>DSL3.2 TXT台本</h4>'));
  assert(sampleDsl32Actions.includes('<h4>DSL3.2 TXT台本</h4>'));
  assert(sampleDsl32Actions.includes('Web版でプレイ'));
  assert(sampleDsl32Actions.includes('SB3をダウンロード'));
  assert(!sampleDsl32Actions.includes('href="urashima.k4.yml"'));
  assert(sampleDsl40Actions.includes('<h4>DSL4.0</h4>'));
  assert(sampleDsl40Actions.includes('urashima.k4.yml'));
  assert(sampleDsl40Actions.includes('urashima-4.0.sb3'));
  assert.equal(
    dsl4WebEnabled
      ? sampleDsl40Actions.includes('href="web-4.0/"')
      : sampleDsl40Actions.includes('<p class="delivery-web-status">Web版でプレイ（準備中）</p>') &&
          !sampleDsl40Actions.includes('href="web-4.0/"'),
    true,
  );
  assert(sampleDsl40Actions.includes('SB3をダウンロード'));
  assert(publishedFiles.includes('.nojekyll'));
  assert(publishedFiles.includes('favicon.png'));
  assert(publishedFiles.includes('favicon.source.json'));
  assert(publishedFiles.includes('site-shell.css'));
  assert(publishedFiles.includes('works.json'));
  assert(publishedFiles.includes('works.schema.json'));
  assert(publishedFiles.includes('CARD_SCENES.md'));
  assert(publishedFiles.includes('WORKS_POLICY.md'));
  assert(publishedFiles.includes('licenses/index.html'));
  assert(publishedFiles.includes('stories/my-urashima/my-urashima.sb3'));
  assert(publishedFiles.includes('stories/my-urashima/my-urashima.txt'));
  assert(publishedFiles.includes('stories/my-urashima/my-urashima.k4.yml'));
  assert(publishedFiles.includes('stories/my-urashima/my-urashima-4.0.sb3'));
  assert(publishedFiles.includes('stories/my-urashima/my-urashima-blocks-4.0.sb3'));
  assert(publishedFiles.includes('stories/my-urashima/card-scenes.gif'));
  assert(publishedFiles.includes('stories/my-urashima/card-scenes/04.webp'));
  assert(!publishedFiles.includes('stories/my-urashima/card-scenes/05.webp'));
  assert(publishedFiles.includes('stories/my-urashima/dsl4-manifest.json'));
  assert.equal(
    publishedFiles.includes('stories/my-urashima/web-4.0/index.html'),
    myDsl4WebEnabled,
  );
  assert(publishedFiles.includes('stories/my-urashima/index.html'));
  assert(publishedFiles.includes('stories/urashima/urashima.k4.yml'));
  assert(publishedFiles.includes('stories/urashima/urashima-4.0.sb3'));
  assert(publishedFiles.includes('stories/urashima/card-scenes.gif'));
  assert(publishedFiles.includes('stories/urashima/card-scenes/04.webp'));
  assert(!publishedFiles.includes('stories/urashima/card-scenes/05.webp'));
  assert(publishedFiles.includes('stories/tutorial/card-scenes.gif'));
  assert(publishedFiles.includes('stories/tutorial/card-scenes/05.webp'));
  assert.equal(publishedFiles.includes('stories/urashima/web-4.0/index.html'), dsl4WebEnabled);
  assert(
    publishedFiles.includes(
      'stories/urashima/licenses/tm-kamishibai-MPL-2.0.txt',
    ),
  );
  assert(
    !publishedFiles.includes('stories/urashima/licenses/tm-kamishibai-MIT.txt'),
  );
  await verifyMyUrashimaOutput(path.join(outputDirectory, 'stories/my-urashima'));

  const [siteCss, packageCss, editorButtonCss, faviconMetadata, favicon] = await Promise.all([
    readFile(path.join(outputDirectory, 'site-shell.css'), 'utf8'),
    readFile(SITE_SHELL_CSS_URL, 'utf8'),
    readFile(path.join(projectRoot, 'site/editor-button.css'), 'utf8'),
    readFile(path.join(outputDirectory, 'favicon.source.json'), 'utf8').then(JSON.parse),
    readFile(path.join(outputDirectory, 'favicon.png')),
  ]);
  assert.equal(siteCss, `${packageCss}\n${editorButtonCss}`, 'The published site shell differs from the shared package and editor button styles.');
  assert.match(
    siteCss,
    /\.site-brand__symbol\s*\{[\s\S]*?border:\s*0;[\s\S]*?border-radius:\s*0;[\s\S]*?background:\s*transparent;/u,
  );
  assert.match(siteCss, /\.site-footer\s*\{[\s\S]*?border-top:/u);
  assert.match(siteCss, /\.site-footer__rights\s*\{[\s\S]*?min-height:\s*44px;/u);
  assert.match(siteCss, /@media print[\s\S]*?\.site-footer\s*\{[\s\S]*?display:\s*none/u);
  assert.equal(faviconMetadata.sourceName, 'Urashima-walk-1');
  assert.equal(
    faviconMetadata.sourcePath,
    'stories/urashima/assets/images/9a8cf053f6169ea9b530a852ab62c5a0.png',
  );
  assert.equal(
    sha256(favicon),
    'd60f222ed9bb0f52377810b4345e4817c81f90758c167af7084c0c3d3b51782c',
  );

  const noJekyll = await stat(path.join(outputDirectory, '.nojekyll'));
  assert(noJekyll.isFile());
  return {assetCount: manifest.assets.length, fileCount: publishedFiles.length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = await verifyPublishedSite();
  console.log(`Verified ${results.fileCount} published files and ${results.assetCount} assets.`);
}

import {copyUrashimaPublication, urashima3Directory, urashima4Directory} from './urashima-packages.ts';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {copyFile, cp, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {editorProjectUrl, renderEditorButton} from './editor-button.ts';
import {assetModeLabels, scriptFormatLabels, workDelivery, type WorkDelivery} from './work-delivery.ts';
import {readDsl4StoryConfig, readTutorialStoryConfig} from './story-config.ts';
import {requireFresh} from './artifact-freshness.ts';
import {buildAudioPlayback} from './build-audio-playback.ts';
import {buildLighthousePlayback, lighthousePlaybackFilename, lighthouseSourceRoot} from './build-lighthouse.ts';
import {buildThreeVisits} from './build-three-visits.ts';
import {buildManjuKowai, manjuMusicCredit} from 'turbowarp-kamishibai-samples-manju-kowai';
import {buildEditorGuide, editorGuideStartUrl} from './build-editor-guide.ts';
import {buildTekona} from './build-tekona.ts';
import {tekonaWorkshopRoot} from 'turbowarp-kamishibai-samples-tekona';
import {buildMyUrashima} from './build-my-urashima.ts';
import {buildMyUrashimaDsl4} from './build-my-urashima-dsl4.ts';
import {buildUrashima} from './build-urashima.ts';
import {buildUrashimaDsl4} from './build-urashima-dsl4.ts';
import {buildPackagedWeb} from './build-packaged-web.ts';
import {
  SITE_SHELL_CSS_URL,
  renderSiteHeader as renderContractSiteHeader,
} from '@kubohiroya/turbowarp-kamishibai-site-navigation';

import {
  buildTutorialDsl4,
  createTutorialPublicSurfaces,
  type TutorialPublicSurfaces,
} from './build-tutorial-dsl4.ts';
import {refreshChangedStoryArtifacts} from './refresh-story-artifacts.ts';
import {verifyTutorialCandidate} from './verify-tutorial-dsl4.ts';
import {verifyPublishedSite} from './verify-site.ts';
import {
  artifactFormatOrder,
  readWorksCatalog,
  validateWorksCatalog,
  type ArtifactFormatId,
  type WorkActionRequirement,
  type WorkArtifactFormat,
  type WorkCapabilities,
  type WorkCategory,
  type WorkEntry,
  type WorksCatalog,
} from './works-catalog.ts';
import type {Sb3BundleResult} from '@kubohiroya/turbowarp-kamishibai-app/builder';
import type {
  ArtifactSizeEntry,
  AssetRecord,
  FileRecord,
  MyUrashimaDsl4Manifest,
  ProfileRecord,
  SiteFeatures,
  SiteManifest,
} from './site-manifest.ts';
import type {ArtifactsLock, ProfileLock} from './story-config.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const sourceDirectory = urashima3Directory;
const mySourceDirectory = path.join(projectRoot, 'stories/my-urashima');
const tutorialSourceDirectory = path.join(projectRoot, 'stories/tutorial');
const siteDirectory = path.join(projectRoot, 'site');
const outputDirectory = path.join(projectRoot, 'dist');
const tutorialCandidateOutputDirectory = path.join(projectRoot, 'tmp/tutorial-candidate');
const outputSampleDirectory = path.join(outputDirectory, 'stories/urashima');
const myOutputSampleDirectory = path.join(outputDirectory, 'stories/my-urashima');
const tutorialOutputDirectory = path.join(outputDirectory, 'stories/tutorial');
const publicUrl = 'https://kubohiroya.github.io/turbowarp-kamishibai-samples/';
const worksCatalogPath = path.join(siteDirectory, 'works.json');
const worksSchemaPath = path.join(siteDirectory, 'works.schema.json');

function sha256(contents: Uint8Array | string): string {
  return createHash('sha256').update(contents).digest('hex');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escapeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

export function formatFileSize(size: number): string {
  assert(Number.isSafeInteger(size) && size >= 0, 'File size must be a non-negative integer.');
  const units = [
    ['GB', 1_000_000_000],
    ['MB', 1_000_000],
    ['KB', 1_000],
  ] as const;
  const unit = units.find(([, divisor]) => size >= divisor);
  if (!unit) return `${size.toLocaleString('ja-JP')} bytes`;
  const [label, divisor] = unit;
  const concise = (size / divisor).toLocaleString('ja-JP', {maximumFractionDigits: 1});
  return `${concise} ${label}（${size.toLocaleString('ja-JP')} bytes）`;
}

function formatDisplayDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return `${year}年${month}月${day}日`;
}

function renderArtifactSizes(label: string, artifacts: readonly ArtifactSizeEntry[]): string {
  const items = artifacts
    .filter((artifact) => artifact.record)
    .map(
      ({name, record}) =>
        `        <li>${escapeHtml(name)}: <data value="${record!.size}">${formatFileSize(record!.size)}</data></li>`,
    )
    .join('\n');
  return `      <ul class="artifact-sizes" aria-label="${escapeHtml(label)}">
${items}
      </ul>`;
}

function renderSiteHeader(assetPrefix: string, pathname = '/turbowarp-kamishibai-samples/'): string {
  return renderContractSiteHeader({
    assetBase: assetPrefix,
    site: 'turbowarp-kamishibai-samples',
    pathname,
  });
}

function renderSiteFooter(assetPrefix: string): string {
  return `<footer class="site-footer" data-site-footer-version="1">
  <div class="site-footer__inner">
    <a class="site-footer__brand" href="https://kubohiroya.github.io/turbowarp-kamishibai-app/">
      <img class="site-footer__symbol" src="${assetPrefix}favicon.png" width="36" height="36" alt="">
      <span>TurboWarp紙芝居</span>
    </a>
    <div class="site-footer__legal">
      <p>© 2026 Hiroya Kubo</p>
      <p class="site-footer__notice">各文書・作品・素材には個別の利用条件が適用されます。</p>
      <a class="site-footer__rights" href="https://kubohiroya.github.io/turbowarp-kamishibai-samples/licenses/">ライセンス・権利表示</a>
    </div>
  </div>
</footer>`;
}

function detailRelativeHref(work: WorkEntry, href: string): string {
  if (/^(?:[a-z]+:|\/|#)/iu.test(href)) return href;
  const detailDirectory = (work.detailHref ?? '').replace(/\/+$/u, '');
  const relative = path.posix.relative(detailDirectory, href) || '.';
  return href.endsWith('/') ? `${relative}/` : relative;
}

function renderDetailMediaStyles() {
  return `
    .work-media { margin: 32px 0; padding: 22px; border: 1px solid var(--line, #d8e0e8); border-radius: 14px; background: var(--paper, #ffffff); box-shadow: 0 8px 24px rgb(89 61 43 / 8%); }
    .work-media h2 { margin: 0; }
    .work-media__intro { margin: .45rem 0 1.25rem; color: var(--muted); line-height: 1.7; }
    .work-media__grid { display: grid; grid-template-columns: minmax(210px, .58fr) minmax(0, 1.42fr); gap: 20px; align-items: start; }
    .work-media__animation { min-width: 0; margin: 0; }
    .work-media__animation-frame { aspect-ratio: 16 / 9; overflow: hidden; border-radius: 10px; background: #111; }
    .work-media__animation picture, .work-media__animation img { display: block; width: 100%; height: 100%; }
    .work-media__animation img { object-fit: cover; object-position: center 55%; }
    .work-media__animation figcaption { padding-top: .65rem; color: var(--muted); font-size: .82rem; line-height: 1.55; }
    .work-media__animation figcaption a { color: inherit; }
    .work-carousel { min-width: 0; }
    .work-carousel__stage { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; align-items: center; overflow: hidden; border-radius: 10px; background: #171311; color: white; }
    .work-carousel__slide { display: grid; min-width: 0; margin: 0; grid-template-rows: auto minmax(2.8rem, auto); }
    .work-carousel__image { display: block; width: 100%; aspect-ratio: 16 / 9; background: #050505; object-fit: contain; }
    .work-carousel__caption { display: flex; justify-content: space-between; gap: 16px; padding: .7rem .8rem .8rem; color: #f4eee8; line-height: 1.45; }
    .work-carousel__counter { flex: 0 0 auto; color: #c8b8ac; font-variant-numeric: tabular-nums; }
    .work-carousel__nav { width: 36px; height: 54px; margin: 4px; padding: 0; border: 1px solid rgb(255 255 255 / 35%); border-radius: 9px; background: rgb(255 255 255 / 10%); color: white; cursor: pointer; font-size: 1.8rem; line-height: 1; }
    .work-carousel__nav:hover { background: rgb(255 255 255 / 20%); }
    .work-carousel__nav:focus-visible, .work-carousel__tab:focus-visible { outline: 3px solid #f2a33a; outline-offset: 2px; }
    .work-carousel__tabs { display: flex; gap: 8px; margin-top: 10px; padding: 3px 2px; overflow-x: auto; }
    .work-carousel__tab { width: 88px; min-width: 64px; aspect-ratio: 16 / 9; padding: 0; overflow: hidden; border: 2px solid transparent; border-radius: 7px; background: #171311; cursor: pointer; opacity: .62; }
    .work-carousel__tab[aria-selected="true"] { border-color: var(--accent); opacity: 1; }
    .work-carousel__tab img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .work-carousel__status { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    @media (max-width: 720px) {
      .work-media { padding: 18px; }
      .work-media__grid { grid-template-columns: 1fr; }
      .work-carousel__tab { width: 78px; }
    }
    @media (max-width: 460px) {
      .work-media { margin-inline: -8px; padding: 14px; }
      .work-carousel__stage { grid-template-columns: 38px minmax(0, 1fr) 38px; }
      .work-carousel__nav { width: 32px; height: 48px; margin: 3px; }
      .work-carousel__caption { display: block; font-size: .9rem; }
      .work-carousel__counter { display: block; margin-top: .2rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .work-carousel { scroll-behavior: auto; }
    }`;
}

function renderDetailMediaGallery(work: WorkEntry): string {
  if (!work.thumbnail) return '';
  const thumbnail = work.thumbnail;
  const slides = thumbnail.slides.map((slide) => ({
    ...slide,
    src: detailRelativeHref(work, slide.src),
  }));
  const animationSrc = detailRelativeHref(work, thumbnail.src);
  const licenseHref = detailRelativeHref(work, thumbnail.licenseHref);
  const headingId = `${work.id}-media-heading`;
  const slideId = `${work.id}-carousel-slide`;
  const tabs = slides
    .map(
      (slide, index) => `        <button class="work-carousel__tab" id="${escapeHtml(work.id)}-carousel-tab-${index + 1}" type="button" role="tab" aria-controls="${escapeHtml(slideId)}" aria-selected="${index === 0}" tabindex="${index === 0 ? '0' : '-1'}" data-work-carousel-index="${index}" aria-label="${escapeHtml(`${index + 1}枚目：${slide.caption}`)}">
          <img src="${escapeHtml(slide.src)}" alt="" loading="lazy" decoding="async">
        </button>`,
    )
    .join('\n');
  const carouselData = escapeInlineJson(slides);
  return `  <section class="work-media" aria-labelledby="${escapeHtml(headingId)}">
    <h2 id="${escapeHtml(headingId)}">作品の場面紹介</h2>
    <p class="work-media__intro">GIFアニメのサムネイルと、${slides.length}枚のスクリーンショットで作品の流れを紹介します。</p>
    <div class="work-media__grid">
      <figure class="work-media__animation">
        <div class="work-media__animation-frame">
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcset="${escapeHtml(slides[0].src)}">
            <img src="${escapeHtml(animationSrc)}" alt="${escapeHtml(thumbnail.alt)}" loading="lazy" decoding="async">
          </picture>
        </div>
        <figcaption>GIFアニメ：${escapeHtml(thumbnail.rightsHolder)}（<a href="${escapeHtml(licenseHref)}">利用条件</a>）</figcaption>
      </figure>
      <div class="work-carousel" data-work-carousel="${escapeHtml(work.id)}" role="region" aria-roledescription="カルーセル" aria-label="${escapeHtml(`${work.title}のスクリーンショット`)}">
        <div class="work-carousel__stage">
          <button class="work-carousel__nav" type="button" data-work-carousel-previous aria-label="前の場面">‹</button>
          <figure class="work-carousel__slide" id="${escapeHtml(slideId)}" role="tabpanel" aria-labelledby="${escapeHtml(work.id)}-carousel-tab-1">
            <img class="work-carousel__image" data-work-carousel-image src="${escapeHtml(slides[0].src)}" alt="${escapeHtml(slides[0].alt)}" decoding="async">
            <figcaption class="work-carousel__caption">
              <span data-work-carousel-caption>${escapeHtml(slides[0].caption)}</span>
              <span class="work-carousel__counter" aria-hidden="true" data-work-carousel-counter>1 / ${slides.length}</span>
            </figcaption>
          </figure>
          <button class="work-carousel__nav" type="button" data-work-carousel-next aria-label="次の場面">›</button>
        </div>
        <div class="work-carousel__tabs" role="tablist" aria-label="スクリーンショットを選択">
${tabs}
        </div>
        <span class="work-carousel__status" role="status" aria-live="polite" data-work-carousel-status>${escapeHtml(`1 / ${slides.length}：${slides[0].caption}`)}</span>
        <script type="application/json" data-work-carousel-data>${carouselData}</script>
      </div>
    </div>
  </section>
  <script>
    (() => {
      const root = document.querySelector('[data-work-carousel="${escapeHtml(work.id)}"]');
      const slides = JSON.parse(root.querySelector('[data-work-carousel-data]').textContent);
      const image = root.querySelector('[data-work-carousel-image]');
      const caption = root.querySelector('[data-work-carousel-caption]');
      const counter = root.querySelector('[data-work-carousel-counter]');
      const status = root.querySelector('[data-work-carousel-status]');
      const panel = root.querySelector('[role="tabpanel"]');
      const tabs = [...root.querySelectorAll('[data-work-carousel-index]')];
      let activeIndex = 0;

      function render(index, focusTab = false) {
        activeIndex = (index + slides.length) % slides.length;
        const slide = slides[activeIndex];
        image.src = slide.src;
        image.alt = slide.alt;
        caption.textContent = slide.caption;
        counter.textContent = String(activeIndex + 1) + ' / ' + String(slides.length);
        status.textContent = String(activeIndex + 1) + ' / ' + String(slides.length) + '：' + slide.caption;
        for (const [tabIndex, tab] of tabs.entries()) {
          const selected = tabIndex === activeIndex;
          tab.setAttribute('aria-selected', String(selected));
          tab.tabIndex = selected ? 0 : -1;
          if (selected) panel.setAttribute('aria-labelledby', tab.id);
          if (selected && focusTab) tab.focus();
        }
      }

      root.querySelector('[data-work-carousel-previous]').addEventListener('click', () => render(activeIndex - 1));
      root.querySelector('[data-work-carousel-next]').addEventListener('click', () => render(activeIndex + 1));
      for (const [index, tab] of tabs.entries()) tab.addEventListener('click', () => render(index));
      root.addEventListener('keydown', (event) => {
        const destinations = {
          ArrowLeft: activeIndex - 1,
          ArrowRight: activeIndex + 1,
          Home: 0,
          End: slides.length - 1,
        };
        if (!Object.hasOwn(destinations, event.key)) return;
        event.preventDefault();
        render(destinations[event.key], true);
      });
    })();
  </script>`;
}

function contentType(filename: string): string {
  if (filename.endsWith('.png')) return 'image/png';
  if (filename.endsWith('.svg')) return 'image/svg+xml';
  if (filename.endsWith('.mp3')) return 'audio/mpeg';
  throw new Error(`Unsupported asset format: ${filename}`);
}

async function fileRecord(filePath: string, publishedPath: string): Promise<FileRecord> {
  const contents = await readFile(filePath);
  return {path: publishedPath, size: contents.length, sha256: sha256(contents)};
}

async function assetRecords(directory: string, kind: string): Promise<AssetRecord[]> {
  const filenames = (await readdir(directory)).sort();
  return Promise.all(
    filenames.map(async (filename) => {
      const filePath = path.join(directory, filename);
      const contents = await readFile(filePath);
      const expectedMd5 = path.parse(filename).name;
      const actualMd5 = createHash('md5').update(contents).digest('hex');
      if (actualMd5 !== expectedMd5) {
        throw new Error(`Scratch md5ext mismatch: ${filename}`);
      }
      return {
        path: `assets/${kind}/${filename}`,
        contentType: contentType(filename),
        size: contents.length,
        sha256: sha256(contents),
      };
    }),
  );
}

/** 標準4形式の表示名。内部識別名は issue #132 で固定したもの。 */
const artifactFormatLabels: Record<ArtifactFormatId, string> = {
  'source-yaml': 'DSL4.0 YAML台本',
  'sb3-yaml': '台本埋め込みSB3',
  'sb3-blocks': 'ブロック台本SB3',
  html: 'Web版',
};

/**
 * 作品が提供する標準4形式。提供しない形式は理由をそのまま載せる。
 * `resolveHref` は詳細ページから見た相対パスへ直すために渡す。
 */
function renderArtifactFormats(
  work: WorkEntry,
  /** その作品のビルド時フラグだけを答える述語。関係しないフラグは false で良い。 */
  isRequirementMet: (requirement: WorkActionRequirement) => boolean,
  indent: string,
  resolveHref: (href: string) => string = (href) => href,
  formats: readonly ArtifactFormatId[] = artifactFormatOrder,
): string {
  if (!work.artifacts) return '';
  const items = formats.map((format) => {
    const entry = work.artifacts![format];
    const label = escapeHtml(artifactFormatLabels[format]);
    const note = entry.note ? `<span class="work-formats__note">${escapeHtml(entry.note)}</span>` : '';
    if (entry.requires && !isRequirementMet(entry.requires)) {
      return `${indent}  <li><span class="work-formats__unavailable">${label}：準備中</span></li>`;
    }
    if (entry.href) {
      let editorLink = '';
      if (format === 'sb3-blocks' || format === 'sb3-yaml') {
        const editorNote = format === 'sb3-blocks'
          ? '「この部分を使う［オン／オフ］」も追加できます。<a href="https://kubohiroya.github.io/turbowarp-kamishibai-docs/4.0/block-author-guides/dsl-4.0-block-author-guide/#use-section">図版付きの使い方</a>'
          : '文書アイコンから原文YAML・共通YAMLブロック・台本ブロックを表示できます。';
        editorLink = `<br>${renderEditorButton(new URL(entry.href, publicUrl).href)}<span class="work-formats__note">${editorNote}</span>`;
      }
      return `${indent}  <li><a href="${escapeHtml(resolveHref(entry.href))}">${label}</a>${note}${editorLink}</li>`;
    }
    return `${indent}  <li><span class="work-formats__unavailable">${label}：未提供</span><span class="work-formats__note">${escapeHtml(entry.unavailableReason ?? '')}</span></li>`;
  });
  return `${indent}<section class="work-formats">
${indent}  <h4>提供形式</h4>
${indent}  <ul>
${items.join('\n')}
${indent}  </ul>
${indent}</section>
`;
}

/** capabilities を宣言した作品に出す、起動前の注意文。 */
function renderCapabilityNotice(capabilities: WorkCapabilities | undefined, indent = '        '): string {
  if (!capabilities?.camera) return '';
  return `${indent}<p class="capability-note">この作品ではカメラを使います。Web版を開いた後、ブラウザがカメラの使用許可を求めたら、許可してください。</p>\n`;
}

function renderCapabilityLaunchStyles(): string {
  return `    .work-formats { margin: .75rem 0; }
    .work-formats h4 { margin: 0 0 .25rem; font-size: .95rem; }
    .work-formats ul { margin: 0; padding-left: 1.2rem; font-size: .9rem; }
    .work-formats__note { display: block; opacity: .8; }
    .work-formats__unavailable { opacity: .8; }
    .capability-note { margin: .5rem 0; font-size: .9rem; }
    .capability-gate { width: min(440px, calc(100vw - 48px)); padding: 24px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper, white); color: var(--ink); box-sizing: border-box; }
    .capability-gate::backdrop { background: rgb(15 23 42 / 45%); }
    .capability-gate h2 { margin: 0 0 12px; font-size: 1.15rem; }
    .capability-gate p { margin: 0 0 20px; line-height: 1.7; }
    .capability-gate__actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .capability-gate .button { min-height: 44px; box-sizing: border-box; font: inherit; font-weight: 700; cursor: pointer; }
`;
}

/**
 * Keep camera acquisition in the player document, where the stream will be used.
 * The link also works without JavaScript.
 */
function renderCapabilityLaunchScript(): string {
  return `<script>
  (() => {
    for (const link of document.querySelectorAll('a[data-capability-launch]')) {
      link.addEventListener('click', (event) => {
        const gate = document.createElement('dialog');
        if (typeof gate.showModal !== 'function') return;
        event.preventDefault();
        gate.className = 'capability-gate';
        gate.setAttribute('aria-labelledby', 'capability-gate-title');
        const title = document.createElement('h2');
        title.id = 'capability-gate-title';
        title.textContent = 'カメラを使う作品です';
        const message = document.createElement('p');
        message.textContent = 'Web版を開いた後、ブラウザがカメラの使用許可を求めたら、許可してください。';
        const start = document.createElement('a');
        start.className = 'button';
        start.href = link.href;
        start.textContent = 'Web版でプレイ';
        const cancel = document.createElement('button');
        cancel.className = 'button secondary';
        cancel.type = 'button';
        cancel.textContent = 'やめる';
        cancel.addEventListener('click', () => gate.close());
        gate.addEventListener('close', () => {
          gate.remove();
          link.focus();
        });
        const actions = document.createElement('div');
        actions.className = 'capability-gate__actions';
        actions.append(start, cancel);
        gate.append(title, message, actions);
        document.body.append(gate);
        gate.showModal();
        start.focus();
      });
    }
  })();
  </script>`;
}

export function renderDeliveryRows(work: WorkEntry, rows: WorkDelivery[], features: SiteFeatures, resolveHref: (href: string) => string = (href) => href): string {
  const renderRow = (row: WorkDelivery): string => {
    const blocks = row.script.format === 'dsl4-blocks';
    const blockFormat = work.artifacts?.['sb3-blocks'];
    const available = !blocks || !blockFormat?.requires || features[blockFormat.requires] === true;
    const project = available
      ? `<a class="work-download" href="${escapeHtml(resolveHref(row.sb3))}" download>${blocks ? 'ブロック台本SB3をダウンロード' : 'SB3をダウンロード'}</a>`
      : '<span class="work-download" aria-disabled="true">ブロック台本SB3（準備中）</span>';
    const editor = available ? renderEditorButton(new URL(row.sb3, publicUrl).href) : '';
    const webAction = row.web ? work.actions.find(({href}) => href === row.web)! : undefined;
    const web = webAction && !webAction.disabled && (!webAction.requires || features[webAction.requires] === true)
      ? `<a class="delivery-play" href="${escapeHtml(resolveHref(webAction.href!))}" title="Web版でプレイ" aria-label="Web版でプレイ"${webAction.external ? ' target="_blank" rel="noopener external"' : ''}${work.capabilities?.camera ? ' data-capability-launch="camera"' : ''}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></a>`
      : '';
    const webStatus = webAction && !web
      ? '<p class="delivery-web-status">Web版でプレイ（準備中）</p>'
      : '';
    const source = row.source
      ? `<a class="work-download" href="${escapeHtml(resolveHref(row.source))}" download>${scriptFormatLabels[row.script.format]}をダウンロード</a>`
      : blocks ? '<span class="delivery-source-note">（台本はSB3にブロックとして埋め込まれています）</span>' : '';
    return `<section class="delivery-option" data-delivery-id="${row.id}" data-script-format="${row.script.format}" data-script-mode="${row.script.mode}">
      <div class="delivery-option__heading"><div class="delivery-option__title"><h5>${scriptFormatLabels[row.script.format]}</h5>${web}</div><p class="delivery-script-mode">台本の持ち方：${row.script.mode === 'external' ? '外部から読み込み' : '組み込み'}</p></div>
      <div class="delivery-assets"><p class="delivery-assets__label">アセットの持ち方</p><dl>${row.assets.map((asset) => `<div><dt>${escapeHtml(asset.scope)}</dt><dd>${assetModeLabels[asset.mode]}</dd></div>`).join('')}</dl></div>
      ${row.note ? `<p class="delivery-note">${escapeHtml(row.note)}</p>` : ''}
      <div class="delivery-actions">${webStatus}<div class="delivery-launch-actions">${editor}</div><div class="delivery-downloads">${project}${source}</div></div>
    </section>`;
  };
  const group = (id: string, title: string, variants: WorkDelivery[]): string => variants.length
    ? `<section class="delivery-group" id="${id}"><h4>${title}</h4><div class="delivery-options">${variants.map(renderRow).join('')}</div></section>`
    : '';
  const learningLinks = work.id === 'tutorial-earthquake-safety'
    ? `<p class="delivery-learning">作り方の教材：<a href="${resolveHref('stories/tutorial/tutorial-story-starter-4.0.zip')}" download>スターター</a> ／ <a href="${resolveHref('stories/tutorial/tutorial-story-addition-kit-4.0.zip')}" download>addition kit</a></p>`
    : '';
  return `<div class="delivery-groups">${group('dsl4', 'DSL4.0', rows.filter(({script}) => script.format !== 'dsl32-txt'))}${group('dsl32', 'DSL3.2 TXT台本', rows.filter(({script}) => script.format === 'dsl32-txt'))}</div>${learningLinks}`;
}

type WorkCard = WorkEntry & { dsl32?: WorkDelivery };

function renderWorkCardActions(work: WorkCard, features: SiteFeatures): string {
  const availableHref = (format: WorkArtifactFormat | undefined) =>
    format && (!format.requires || features[format.requires] === true) ? format.href : undefined;
  const playHref = work.dsl32
    ? availableHref(work.actions.find(({launch, href}) => launch === 'web' && href === work.dsl32?.web))
    : availableHref(work.artifacts?.html);
  const projectHref = work.dsl32?.sb3 ?? availableHref(work.artifacts?.['sb3-blocks']);
  const projectFormat = work.dsl32 ? 'DSL3.2 TXT台本入りSB3' : 'ブロック台本版';
  const editorHref = projectHref ? editorProjectUrl(new URL(projectHref, publicUrl).href) : undefined;
  const actions = [
    {id: 'play', label: '再生', format: 'HTML版', href: playHref, extra: work.capabilities?.camera ? ' data-capability-launch="camera"' : '',
      icon: '<path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none"/>'},
    {id: 'edit', label: '編集', format: projectFormat, href: editorHref, extra: ' target="_blank" rel="noopener noreferrer"',
      icon: '<path d="m14.5 5.5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20z"/>'},
    {id: 'download', label: 'ダウンロード', format: projectFormat, href: projectHref, extra: ' download',
      icon: '<path d="M12 4v11m-4-4 4 4 4-4M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/>'},
  ];
  return `<div class="work-card__actions">
${actions.map(({id, label, format, href, extra, icon}) => {
    const title = `${label}（${format}${href ? '' : '・準備中'}）`;
    const attrs = `class="work-card__action" data-work-action="${id}" title="${title}" aria-label="${escapeHtml(`${title}：${work.title}`)}"`;
    const content = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icon}</svg><span>${label}</span>`;
    return href
      ? `          <a ${attrs} href="${escapeHtml(href)}"${extra}>${content}</a>`
      : `          <span ${attrs} role="link" aria-disabled="true">${content}</span>`;
  }).join('\n')}
        </div>`;
}

function renderWorkCard(work: WorkCard, features: SiteFeatures): string {
  const titleHref = work.detailHref ?? work.actions.find(({external}) => external)?.href;
  const title = titleHref
    ? `<a class="work-card__title-link" href="${escapeHtml(titleHref)}">${escapeHtml(work.title)}</a>`
    : escapeHtml(work.title);
  const imageRights = work.thumbnail && work.thumbnail.rightsHolder !== work.rightsHolder
    ? `／画像：${escapeHtml(work.thumbnail.rightsHolder)}`
    : '';
  const imageTerms = work.thumbnail
    ? `（<a href="${escapeHtml(work.thumbnail.licenseHref)}">利用条件</a>）`
    : '';
  const thumbnailImage = work.thumbnail
    ? `<picture>
              <source media="(prefers-reduced-motion: reduce)" srcset="${escapeHtml(work.thumbnail!.slides[0]!.src)}">
              <img src="${escapeHtml(work.thumbnail.src)}" alt="${escapeHtml(work.thumbnail.alt)}" loading="lazy" decoding="async">
            </picture>`
    : '';
  const thumbnail = work.thumbnail
    ? `        <figure class="work-card__scene">
          <div class="work-card__scene-frame">
            <button class="work-card__scene-button" type="button" data-scene-gallery="${escapeHtml(work.id)}" aria-haspopup="dialog" aria-label="${escapeHtml(`${work.title}の場面画像を拡大`)}">
              ${thumbnailImage}
            </button>
          </div>
        </figure>
`
    : '';
  return `      <article class="work-card" data-work-id="${escapeHtml(work.id)}" data-distribution="${escapeHtml(work.distribution)}">
${thumbnail}        <h3>${title}</h3>
        <p class="work-card__summary">${escapeHtml(work.summary.replaceAll('DSL 4.0実行版', 'DSL4.0実行版'))}</p>
        <dl class="work-meta">
          <div><dt>更新日</dt><dd><time datetime="${work.updatedAt}">${formatDisplayDate(work.updatedAt)}</time></dd></div>
          <div><dt>著作権者</dt><dd>${escapeHtml(work.rightsHolder)}${imageRights}${imageTerms}</dd></div>
        </dl>
        ${renderWorkCardActions(work, features)}
      </article>`;
}

function renderWorkCategory(
  category: WorkCategory,
  works: readonly WorkCard[],
  features: SiteFeatures,
): string {
  const categoryWorks = works.filter((work) => work.category === category.id);
  const contents = categoryWorks.length
    ? `<div class="work-list">\n${categoryWorks.map((work) => renderWorkCard(work, features)).join('\n')}\n      </div>`
    : `<p class="empty-state">${escapeHtml(category.emptyMessage)}</p>`;
  return `    <section class="work-category" aria-labelledby="category-${escapeHtml(category.id)}">
      <h2 id="category-${escapeHtml(category.id)}">${escapeHtml(category.title)}</h2>
      <p>${escapeHtml(category.description)}</p>
      ${contents}
    </section>`;
}

export function renderRootIndex(
  manifest: SiteManifest,
  myDsl4Manifest: MyUrashimaDsl4Manifest,
  worksCatalog: WorksCatalog,
): string {
  const features: SiteFeatures = {
    urashimaWeb: manifest.web.enabled,
    urashimaDsl4Web: manifest.dsl4Web.enabled,
    myUrashimaDsl4Web: myDsl4Manifest.web.enabled,
  };
  const listedWorks = worksCatalog.works
    .filter(({id}) => !['audio-playback', 'three-visits'].includes(id))
    .flatMap((work): WorkCard[] => {
      if (work.id !== 'urashima') return [work];
      const dsl32 = workDelivery(work)?.find(({script}) => script.format === 'dsl32-txt');
      assert(dsl32 && work.detailHref, 'Urashima must provide a DSL 3.2 delivery and a detail page.');
      return [
        {...work, title: `${work.title}（DSL4.0）`, detailHref: `${work.detailHref}#dsl4`,
          summary: 'DSL 4.0の紙芝居です。台本・画像・音声を組み込み、ポーズ認識用のモデルは再生時に読み込みます。'},
        {...work, id: 'urashima-dsl32', title: `${work.title}（DSL3.2）`, detailHref: `${work.detailHref}#dsl32`,
          summary: 'DSL 3.2のTXT台本で動く紙芝居です。カメラでポーズを取ると物語が進みます。', dsl32},
      ];
    });
  const categories = worksCatalog.categories
    .map((category) => renderWorkCategory(category, listedWorks, features))
    .join('\n');
  const galleries = Object.fromEntries(
    listedWorks
      .filter((work) => work.thumbnail?.slides)
      .map((work) => [work.id, {title: work.title, slides: work.thumbnail!.slides}]),
  );
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="TurboWarp紙芝居の公式サンプル、コミュニティ作品、外部作品を掲載する作品ライブラリ">
  <title>TurboWarp紙芝居 作品ライブラリ</title>
  <link rel="icon" href="favicon.png" type="image/png">
  <link rel="stylesheet" href="site-shell.css">
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; --ink: #243247; --muted: #526176; --paper: #ffffff; --canvas: #f5f7fa; --accent: #963f2f; --line: #d8e0e8; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--canvas); color: var(--ink); }
    main { max-width: 1200px; margin: auto; padding: 32px 24px 72px; }
    h1 { font-size: clamp(2rem, 6vw, 3.5rem); line-height: 1.2; margin: 0 0 .35rem; }
    .lead { color: var(--muted); font-size: 1.15rem; }
    .work-category { margin-top: 32px; }
    .work-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
    .work-card { display: grid; grid-template-rows: subgrid; grid-row: span 5; row-gap: .65rem; min-width: 0; padding: 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--paper); box-shadow: 0 3px 12px rgb(89 61 43 / 7%); overflow-wrap: anywhere; }
    .work-card__scene { grid-row: 1; margin: -16px -16px 0; }
    .work-card__scene-frame { aspect-ratio: 16 / 9; overflow: hidden; border-radius: 14px 14px 0 0; background: #111; }
    .work-card__scene-button { position: relative; display: block; width: 100%; height: 100%; padding: 0; overflow: hidden; border: 0; background: #111; color: white; cursor: zoom-in; }
    .work-card__scene picture { display: block; width: 100%; height: 100%; }
    .work-card__scene img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: center 55%; transition: transform .2s ease; }
    .work-card__scene-button:hover img { transform: scale(1.015); }
    .work-card__scene-button:focus-visible { outline: 4px solid #f2a33a; outline-offset: -4px; }
    .work-card h3 { grid-row: 2; margin: 0; font-size: 1.15rem; line-height: 1.45; }
    .work-card__title-link { color: var(--accent); text-decoration-thickness: .08em; text-underline-offset: .16em; }
    .work-card__title-link:hover { text-decoration-thickness: .12em; }
    .work-card__summary { grid-row: 3; margin: 0; font-size: .94rem; line-height: 1.65; }
    .work-meta { grid-row: 4; display: grid; align-content: start; gap: .2rem; margin: 0; font-size: .85rem; line-height: 1.55; }
    .work-meta div { display: grid; grid-template-columns: 4.25rem minmax(0, 1fr); gap: .4rem; }
    .work-meta dt { color: var(--muted); font-weight: 700; }
    .work-meta dd { min-width: 0; margin: 0; }
    .work-meta a { color: var(--accent); text-underline-offset: .14em; }
    .work-card__actions { grid-row: 5; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: stretch; gap: 6px; padding-top: .65rem; border-block-start: 1px solid var(--line); }
    .work-card__action { display: flex; min-width: 0; min-height: 48px; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 5px 2px; border: 1px solid var(--line); border-radius: 8px; color: var(--accent); font-size: .8rem; font-weight: 700; line-height: 1.35; text-align: center; text-decoration: none; }
    a.work-card__action:hover { background: var(--site-accent-soft, #f5e1d8); border-color: var(--accent); }
    .work-card__action:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .work-card__action[aria-disabled="true"] { color: var(--muted); background: var(--canvas); }
    @media (min-width: 680px) { .work-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 1024px) { .work-list { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    .empty-state { padding: 18px; border: 1px dashed var(--line); border-radius: 10px; background: var(--paper); color: var(--muted); }
    .button { display: inline-block; padding: 10px 14px; border-radius: 8px; background: var(--accent); color: white; text-decoration: none; font-weight: 700; }
    .button.secondary { border: 1px solid var(--accent); background: white; color: var(--accent); }
    .button:disabled { cursor: not-allowed; opacity: .55; }
${renderCapabilityLaunchStyles()}    .scene-gallery-dialog { width: min(1120px, calc(100vw - 32px)); max-width: none; max-height: calc(100dvh - 32px); padding: 0; overflow: hidden; border: 1px solid rgb(255 255 255 / 22%); border-radius: 16px; background: #171311; color: white; box-shadow: 0 24px 80px rgb(0 0 0 / 55%); }
    .scene-gallery-dialog::backdrop { background: rgb(20 13 10 / 82%); backdrop-filter: blur(3px); }
    .scene-gallery-dialog__panel { display: grid; max-height: calc(100dvh - 32px); grid-template-rows: auto minmax(0, 1fr) auto; }
    .scene-gallery-dialog__header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; padding: 16px 18px 12px; }
    .scene-gallery-dialog__eyebrow { margin: 0 0 .2rem; color: #d8c9bd; font-size: .78rem; font-weight: 800; letter-spacing: .08em; }
    .scene-gallery-dialog h2 { margin: 0; font-size: clamp(1rem, 3vw, 1.4rem); }
    .scene-gallery-dialog__close { width: 42px; height: 42px; flex: 0 0 auto; border: 1px solid rgb(255 255 255 / 35%); border-radius: 50%; background: rgb(255 255 255 / 10%); color: white; cursor: pointer; font-size: 1.6rem; line-height: 1; }
    .scene-gallery-dialog__stage { position: relative; display: grid; min-height: 0; grid-template-columns: 52px minmax(0, 1fr) 52px; align-items: center; background: #050505; }
    .scene-gallery-dialog__stage figure { display: grid; min-width: 0; min-height: 0; height: 100%; margin: 0; grid-template-rows: minmax(0, 1fr) auto; }
    .scene-gallery-dialog__image { display: block; width: 100%; height: 100%; min-height: 0; max-height: calc(100dvh - 220px); object-fit: contain; }
    .scene-gallery-dialog__caption { display: flex; justify-content: space-between; gap: 20px; padding: .7rem .25rem .8rem; color: #f4eee8; line-height: 1.5; }
    .scene-gallery-dialog__counter { flex: 0 0 auto; color: #c8b8ac; font-variant-numeric: tabular-nums; }
    .scene-gallery-dialog__nav { width: 42px; height: 58px; margin: 5px; border: 1px solid rgb(255 255 255 / 35%); border-radius: 10px; background: rgb(255 255 255 / 10%); color: white; cursor: pointer; font-size: 2rem; line-height: 1; }
    .scene-gallery-dialog__close:hover, .scene-gallery-dialog__nav:hover { background: rgb(255 255 255 / 20%); }
    .scene-gallery-dialog__close:focus-visible, .scene-gallery-dialog__nav:focus-visible, .scene-gallery-dialog__dot:focus-visible { outline: 3px solid #f2a33a; outline-offset: 2px; }
    .scene-gallery-dialog__dots { display: flex; gap: 8px; justify-content: center; padding: 12px 18px 16px; overflow-x: auto; }
    .scene-gallery-dialog__dot { width: 96px; min-width: 64px; aspect-ratio: 16 / 9; padding: 0; overflow: hidden; border: 2px solid transparent; border-radius: 7px; background: #050505; cursor: pointer; opacity: .62; }
    .scene-gallery-dialog__dot[aria-selected="true"] { border-color: #f2a33a; opacity: 1; }
    .scene-gallery-dialog__dot img { display: block; width: 100%; height: 100%; object-fit: cover; }
    @media (max-width: 640px) {
      .scene-gallery-dialog { width: 100vw; max-height: 100dvh; border: 0; border-radius: 0; }
      .scene-gallery-dialog__panel { max-height: 100dvh; }
      .scene-gallery-dialog__header { padding: 12px; }
      .scene-gallery-dialog__stage { grid-template-columns: 40px minmax(0, 1fr) 40px; }
      .scene-gallery-dialog__nav { width: 34px; height: 48px; margin: 3px; }
      .scene-gallery-dialog__image { max-height: calc(100dvh - 200px); }
      .scene-gallery-dialog__caption { display: block; padding: .6rem .25rem; font-size: .9rem; }
      .scene-gallery-dialog__counter { display: block; margin-top: .2rem; }
      .scene-gallery-dialog__dots { justify-content: flex-start; padding: 9px 12px 12px; }
      .scene-gallery-dialog__dot { width: 76px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .work-card__scene img { transition: none; }
    }
    footer { margin-top: 40px; color: var(--muted); }
    code { overflow-wrap: anywhere; }
  </style>
</head>
<body>
${renderSiteHeader('')}
<main id="main-content">
  <h1>TurboWarp紙芝居 作品ライブラリ</h1>
  <p class="lead">公式サンプル、コミュニティ作品、外部サイトで公開されている作品を、掲載形態と権利情報を区別して紹介します。</p>
  <p>区分、ライセンス、外部作品の扱いについては<a href="WORKS_POLICY.md">作品掲載方針</a>をご確認ください。</p>
${categories}
  <aside class="catalog-rights">
    <p>作品ごとの対応DSL・掲載形態・ライセンスは、作品タイトルから開く詳細画面で確認できます。サイト生成コードと個別表示のないファイルには<a href="LICENSE">Mozilla Public License 2.0</a>が適用されます。</p>
  </aside>
</main>
<dialog class="scene-gallery-dialog" id="scene-gallery-dialog" aria-labelledby="scene-gallery-title">
  <div class="scene-gallery-dialog__panel">
    <header class="scene-gallery-dialog__header">
      <div>
        <p class="scene-gallery-dialog__eyebrow">作品スクリーンショット</p>
        <h2 id="scene-gallery-title" data-scene-gallery-title></h2>
      </div>
      <button class="scene-gallery-dialog__close" type="button" data-scene-gallery-close aria-label="カルーセルを閉じる">×</button>
    </header>
    <div class="scene-gallery-dialog__stage">
      <button class="scene-gallery-dialog__nav" type="button" data-scene-gallery-previous aria-label="前の場面">‹</button>
      <figure>
        <img class="scene-gallery-dialog__image" data-scene-gallery-image src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" alt="">
        <figcaption class="scene-gallery-dialog__caption">
          <span data-scene-gallery-caption></span>
          <span class="scene-gallery-dialog__counter" data-scene-gallery-counter aria-live="polite"></span>
        </figcaption>
      </figure>
      <button class="scene-gallery-dialog__nav" type="button" data-scene-gallery-next aria-label="次の場面">›</button>
    </div>
    <div class="scene-gallery-dialog__dots" data-scene-gallery-dots role="tablist" aria-label="場面を選択"></div>
  </div>
</dialog>
<script type="application/json" id="scene-gallery-data">${escapeInlineJson(galleries)}</script>
<script>
  (() => {
    const galleries = JSON.parse(document.querySelector('#scene-gallery-data').textContent);
    const dialog = document.querySelector('#scene-gallery-dialog');
    const title = dialog.querySelector('[data-scene-gallery-title]');
    const image = dialog.querySelector('[data-scene-gallery-image]');
    const caption = dialog.querySelector('[data-scene-gallery-caption]');
    const counter = dialog.querySelector('[data-scene-gallery-counter]');
    const dots = dialog.querySelector('[data-scene-gallery-dots]');
    let activeGallery;
    let activeIndex = 0;
    let opener;

    function renderSlide(index, focusDot = false) {
      const slides = activeGallery.slides;
      activeIndex = (index + slides.length) % slides.length;
      const slide = slides[activeIndex];
      image.src = slide.src;
      image.alt = slide.alt;
      caption.textContent = slide.caption;
      counter.textContent = String(activeIndex + 1) + ' / ' + String(slides.length);
      for (const [dotIndex, dot] of [...dots.children].entries()) {
        const selected = dotIndex === activeIndex;
        dot.setAttribute('aria-selected', String(selected));
        dot.tabIndex = selected ? 0 : -1;
        if (selected && focusDot) dot.focus();
      }
    }

    function openGallery(button) {
      activeGallery = galleries[button.dataset.sceneGallery];
      if (!activeGallery) return;
      opener = button;
      title.textContent = activeGallery.title;
      dots.replaceChildren();
      for (const [index, slide] of activeGallery.slides.entries()) {
        const dot = document.createElement('button');
        dot.className = 'scene-gallery-dialog__dot';
        dot.type = 'button';
        dot.setAttribute('role', 'tab');
        dot.setAttribute('aria-label', String(index + 1) + '枚目：' + slide.caption);
        const thumbnail = document.createElement('img');
        thumbnail.src = slide.src;
        thumbnail.alt = '';
        dot.append(thumbnail);
        dot.addEventListener('click', () => renderSlide(index));
        dots.append(dot);
      }
      renderSlide(0);
      dialog.showModal();
    }

    for (const button of document.querySelectorAll('[data-scene-gallery]')) {
      button.addEventListener('click', () => openGallery(button));
    }
    dialog.querySelector('[data-scene-gallery-close]').addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-scene-gallery-previous]').addEventListener('click', () => renderSlide(activeIndex - 1));
    dialog.querySelector('[data-scene-gallery-next]').addEventListener('click', () => renderSlide(activeIndex + 1));
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('keydown', (event) => {
      if (!activeGallery) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        renderSlide(activeIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        renderSlide(activeIndex + 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        renderSlide(0, true);
      } else if (event.key === 'End') {
        event.preventDefault();
        renderSlide(activeGallery.slides.length - 1, true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
      }
    });
    dialog.addEventListener('close', () => opener?.focus());
  })();
</script>
${renderCapabilityLaunchScript()}
${renderSiteFooter('')}
</body>
</html>
`;
}

export function renderSampleIndex(manifest: SiteManifest, work: WorkEntry): string {
  const webDescription = manifest.web.enabled
    ? '<p>Web版には画像・音声・台本を組み込み済みです。Teachable Machine拡張のライブラリ・モデル取得とカメラ利用にはネットワーク接続が必要です。</p>'
    : '';
  const webHash = manifest.web.enabled
    ? `  <p>Web版 SHA-256: <code>${manifest.web.output.sha256}</code></p>\n`
    : '';
  const webCredits = manifest.web.enabled
    ? `  <h2>Web版のクレジット</h2>
  <p>Web版は <a href="https://packager.turbowarp.org/">TurboWarp Packager</a> ${escapeHtml(manifest.web.packager.version)} で生成しています。PackagerはMPL-2.0で提供され、ライセンスと同梱ランタイムのクレジットは<a href="LICENSES.md">ライセンス情報</a>および生成HTML内で確認できます。</p>\n`
    : '';
  const dsl4WebHash = manifest.dsl4Web.enabled
    ? `  <p>DSL 4.0 Web版 SHA-256: <code>${manifest.dsl4Web.output.sha256}</code></p>\n`
    : '';
  const dsl32Sizes = renderArtifactSizes('DSL 3.2成果物のファイルサイズ', [
    {name: 'Web版ファイル', record: manifest.web.enabled ? manifest.web.output : undefined},
    {name: '台本ファイル', record: manifest.script},
    {name: '作品ファイル（SB3）', record: manifest.profiles.player.sb3},
    {name: '作品ファイル（SB3・編集用）', record: manifest.profiles.editor.sb3},
  ]);
  const dsl4Sizes = renderArtifactSizes('DSL 4.0成果物のファイルサイズ', [
    {
      name: 'Web版ファイル',
      record: manifest.dsl4Web.enabled ? manifest.dsl4Web.output : undefined,
    },
    {name: '台本ファイル（YAML）', record: manifest.source.dsl4Script},
    {name: '作品ファイル（SB3）', record: manifest.dsl4Offline},
  ]);
  const assetItems = manifest.assets
    .map(
      (asset) =>
        `      <li><a href="${escapeHtml(asset.path)}"><code>${escapeHtml(asset.path)}</code></a> <small>${asset.size.toLocaleString('ja-JP')} bytes</small></li>`,
    )
    .join('\n');
  const workMedia = renderDetailMediaGallery(work);
  const workFormats = renderDeliveryRows(work, workDelivery(work)!, {urashimaWeb: manifest.web.enabled, urashimaDsl4Web: manifest.dsl4Web.enabled, myUrashimaDsl4Web: false}, (href) => detailRelativeHref(work, href));
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="TurboWarp紙芝居 公式サンプル 浦島太郎">
  <title>浦島太郎 | TurboWarp紙芝居 作品ライブラリ</title>
  <link rel="icon" href="../../favicon.png" type="image/png">
  <link rel="stylesheet" href="../../site-shell.css">
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; --ink: #243247; --muted: #526176; --canvas: #f5f7fa; --accent: #963f2f; }
    body { margin: 0; background: var(--canvas); color: var(--ink); }
    main { max-width: 1320px; margin: auto; padding: 40px 24px 72px; }
    .local-nav { margin-bottom: 32px; }
    a { color: var(--accent); }
    .artifact-groups { display: grid; gap: 18px; margin: 28px 0; }
    .artifact-group { padding: 20px; border: 1px solid #d8e0e8; border-radius: 12px; background: #ffffff; }
    .artifact-group h2 { margin-top: 0; }
    .artifact-group p { line-height: 1.7; }
    .artifact-sizes { margin: 16px 0; padding-left: 1.4rem; color: var(--muted); }
    .artifact-sizes data { color: var(--ink); font-weight: 700; }
    .work-meta { display: grid; gap: .65rem; margin: 1.25rem 0; }
    .work-meta div { display: grid; grid-template-columns: minmax(7.5rem, auto) 1fr; gap: .75rem; }
    .work-meta dt { color: var(--muted); font-weight: 700; }
    .work-meta dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 16px; }
    .button { display: inline-block; padding: 10px 14px; border-radius: 8px; background: var(--accent); color: white; text-decoration: none; font-weight: 700; }
    .button.secondary { border: 1px solid var(--accent); background: white; color: var(--accent); }
    .button:disabled { cursor: not-allowed; opacity: .55; }
${renderCapabilityLaunchStyles()}    li { margin: .45rem 0; }
    small { color: var(--muted); }
    code { overflow-wrap: anywhere; }
${renderDetailMediaStyles()}
  </style>
</head>
<body>
${renderSiteHeader('../../')}
<main id="main-content">
  <nav class="local-nav" aria-label="作品内ナビゲーション"><a href="../../">作品一覧へ戻る</a></nav>
  <h1>浦島太郎</h1>
  <p>DSL 3.2の実行用成果物と、台本・画像・音声・ポーズモデルを組み込んだDSL4.0実行版を区別して公開しています。</p>
  <dl class="work-meta">
    <div><dt>更新日</dt><dd><time datetime="${manifest.updatedAt}">${formatDisplayDate(manifest.updatedAt)}</time></dd></div>
    <div><dt>対応DSL</dt><dd>3.2／4.0</dd></div>
    <div><dt>掲載形態</dt><dd>当サイトで配布</dd></div>
    <div><dt>ライセンス・利用条件</dt><dd><a href="LICENSES.md">MPL-2.0、CC BY-SA 2.0ほか</a></dd></div>
  </dl>
${workMedia}${renderCapabilityNotice(work.capabilities)}${workFormats}
  <p>DSL3.2 TXT台本を別ファイルから読み込む場合：<a class="work-download" href="_urashima.sb3" download>外部TXT台本読込用SB3をダウンロード</a></p>
  <details><summary>ファイルサイズ・生成情報</summary>${dsl32Sizes}${dsl4Sizes}
    <p><a href="manifest.json">manifest</a> ／ <a href="LICENSES.md">ライセンス</a></p>
  </details>
  <p>作品ファイル（SB3）SHA-256: <code>${manifest.profiles.player.sb3.sha256}</code></p>
  <p>作品ファイル（SB3・編集用）SHA-256: <code>${manifest.profiles.editor.sb3.sha256}</code></p>
  <p>DSL4.0 作品ファイル（SB3）SHA-256: <code>${manifest.dsl4Offline.sha256}</code></p>
${dsl4WebHash}${webHash}  <h2>成果物プロファイル</h2>
  <ul>
    <li><code>generic</code>: <code>base/kamishibai.sb3</code> — 台本・物語固有アセット非埋め込みの汎用雛形</li>
    <li><code>editor</code>: <code>_urashima.sb3</code> — 台本非埋め込み・アセット埋め込みの編集用</li>
    <li><code>player</code>: <code>urashima.sb3</code> — 台本・アセット埋め込みの再生用</li>
    <li><code>dsl4-offline</code>: <code>urashima-4.0.sb3</code> — DSL 4.0台本・46アセット・実行基盤埋め込みの作品再生用（ポーズモデル3組は公開サイトから配信）</li>
  </ul>
  <h2>元アセット</h2>
  <p>画像${manifest.assetCounts.images}件、音声${manifest.assetCounts.sounds}件（組み込み対象${manifest.assetCounts.embedded}件）。ファイル名はScratchの <code>md5ext</code> 名です。</p>
  <ul>
${assetItems}
  </ul>
${webCredits}</main>
${renderCapabilityLaunchScript()}
${renderSiteFooter('../../')}
</body>
</html>
`;
}

function renderMyUrashimaWorkshop(manifest: MyUrashimaDsl4Manifest): string {
  if (!manifest.workshopBlocks?.length) return '';
  const links = manifest.workshopBlocks.map(({poseCount, path: file}) => {
    const projectUrl = new URL(`stories/my-urashima/${file}`, publicUrl).href;
    return `        <li>${poseCount}ポーズ： ${renderEditorButton(projectUrl)} <a href="${escapeHtml(file)}" download>SB3をダウンロード</a></li>`;
  }).join('\n');
  return `    <section class="artifact-group" id="block-workshop" aria-labelledby="block-workshop-heading">
      <h2 id="block-workshop-heading">台本ブロックでワークショップを行う場合</h2>
      <p>使用するポーズ数を選ぶと、設定済みのブロック台本SB3を日本語のTurboWarp-Plus-Editorで開けます。
      衣装の参照と乙姫のポーズ列は、選んだ数に合わせて設定済みです。</p>
      <ul class="workshop-pose-choices">
${links}
      </ul>
      <p>拡張の名前と配布元を確認し、「必要」と表示された「サンドボックスなし」を明示的に選んで「OK」を押してください。
      専用定義ブロックの白い書類アイコンからフォームを開き、編集後はファイルメニューからSB3を保存します。</p>
      <p>同梱のCamera Source・Asset Cache・Bubbleは、Editorの実行環境や描画機能へ直接アクセスするため、サンドボックスなしが必要です。
      <a href="https://kubohiroya.github.io/turbowarp-kamishibai-docs/4.0/user-guides/user-guide-4.0/#extension-security">日英の確認画面と各拡張の説明</a>を参照してください。</p>
      <p>各版は「この部分を使う［オン／オフ］」にも対応しています。今回の実習はポーズ数を選んだ設定のまま進められます。</p>
      <h3>ワークショップ資料の読み替え</h3>
      <ul>
        <li>「p1〜p4の行頭の#を外す」操作は不要です。選択数までのasset定義が入っています。</li>
        <li>「Princess.poseの2・3・4ポーズ用候補から1行の#を外す」操作も不要です。
        竜宮城へ到着する場面に、選んだポーズ列を2回繰り返し、各ステップでDrum Funkyを鳴らす命令が入っています。</li>
        <li>Princessスプライトの仮衣装p1〜p4のうち、選んだ数までを自分のポーズ画像に置き換えます。
        衣装名はp1、p2…のままにしてください。仮衣装は元のPrincess画像です。</li>
        <li>Teachable Machineで学習したモデルのラベルをp1、p2…にそろえ、
        asset定義PoseModel2のフォームでsourceのurlを自分のモデルURLへ変更します。</li>
      </ul>
      <p>ポーズ数ごとに別のSB3です。数を変える場合は、編集済みSB3を保存してから別のリンクを開いてください。
      行頭#の操作を体験する実習には、従来のYAML台本と作業用SB3を使用します。</p>
    </section>
`;
}

export function renderMyUrashimaIndex(
  work: WorkEntry,
  dsl4Manifest: MyUrashimaDsl4Manifest,
  dsl32Artifacts: ArtifactsLock,
): string {
  const webHash = dsl4Manifest.web.enabled
    ? `  <p>DSL 4.0 Web版 SHA-256: <code>${dsl4Manifest.web.output.sha256}</code></p>\n`
    : '';
  const dsl32Output = dsl32Artifacts.output as Record<string, {size: number}> | undefined;
  const dsl32Sizes = renderArtifactSizes('DSL 3.2成果物のファイルサイズ', [
    {name: '作品ファイル（SB3）', record: dsl32Output?.sb3},
    {name: '台本ファイル', record: dsl32Output?.script},
  ]);
  const dsl4Sizes = renderArtifactSizes('DSL 4.0成果物のファイルサイズ', [
    {
      name: 'YAMLを開くWeb版ファイル',
      record: dsl4Manifest.web.enabled ? dsl4Manifest.web.output : undefined,
    },
    {
      name: '台本同梱のWeb版ファイル',
      record: dsl4Manifest.blocksWeb?.enabled ? dsl4Manifest.blocksWeb.output : undefined,
    },
    {name: '台本ファイル（YAML）', record: dsl4Manifest.source as {size: number}},
    {name: '作品ファイル（SB3）', record: dsl4Manifest.output},
    {name: 'ブロック台本SB3ファイル', record: dsl4Manifest.blocksOutput},
  ]);
  const workMedia = renderDetailMediaGallery(work);
  const workFormats = renderDeliveryRows(work, workDelivery(work)!, {urashimaWeb: false, urashimaDsl4Web: false, myUrashimaDsl4Web: dsl4Manifest.web.enabled}, (href) => detailRelativeHref(work, href));
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="TurboWarp紙芝居 公式サンプル my-urashima">
  <title>${escapeHtml(work.title)} | TurboWarp紙芝居 作品ライブラリ</title>
  <link rel="icon" href="../../favicon.png" type="image/png">
  <link rel="stylesheet" href="../../site-shell.css">
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; --ink: #243247; --muted: #526176; --canvas: #f5f7fa; --paper: #ffffff; --accent: #963f2f; --line: #d8e0e8; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--canvas); color: var(--ink); }
    main { max-width: 1320px; margin: auto; padding: 40px 24px 72px; }
    .local-nav { margin-bottom: 32px; }
    a { color: var(--accent); }
    code { overflow-wrap: anywhere; }
    .work-meta { display: grid; gap: .65rem; margin: 1.25rem 0; }
    .work-meta div { display: grid; grid-template-columns: minmax(7.5rem, auto) 1fr; gap: .75rem; }
    .work-meta dt { color: var(--muted); font-weight: 700; }
    .work-meta dd { min-width: 0; margin: 0; overflow-wrap: anywhere; }
    .artifact-groups { display: grid; gap: 18px; margin: 28px 0; }
    .artifact-group { padding: 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); }
    .artifact-group h2 { margin-top: 0; }
    .artifact-group p { line-height: 1.7; }
    .artifact-sizes { margin: 16px 0; padding-left: 1.4rem; color: var(--muted); }
    .artifact-sizes data { color: var(--ink); font-weight: 700; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 16px; }
    .button { display: inline-block; padding: 10px 14px; border-radius: 8px; background: var(--accent); color: white; text-decoration: none; font-weight: 700; }
    .button.secondary { border: 1px solid var(--accent); background: white; color: var(--accent); }
    .button:disabled { cursor: not-allowed; opacity: .55; }
${renderCapabilityLaunchStyles()}${renderDetailMediaStyles()}
  </style>
</head>
<body>
${renderSiteHeader('../../')}
<main id="main-content">
  <nav class="local-nav" aria-label="作品内ナビゲーション"><a href="../../">作品一覧へ戻る</a></nav>
  <h1>${escapeHtml(work.title)}</h1>
  <p>${escapeHtml(work.summary.replaceAll('DSL 4.0実行版', 'DSL4.0実行版'))}</p>
  <dl class="work-meta">
    <div><dt>更新日</dt><dd><time datetime="${work.updatedAt}">${formatDisplayDate(work.updatedAt)}</time></dd></div>
    <div><dt>作者</dt><dd>${escapeHtml(work.creator)}</dd></div>
    <div><dt>著作権者</dt><dd>${escapeHtml(work.rightsHolder)}</dd></div>
    <div><dt>対応DSL</dt><dd>${work.dslSeries.map(escapeHtml).join('／')}</dd></div>
    <div><dt>掲載形態</dt><dd>当サイトで配布</dd></div>
    <div><dt>ライセンス・利用条件</dt><dd><a href="../urashima/LICENSES.md">${escapeHtml(work.license.label)}</a></dd></div>
  </dl>
${workMedia}${renderCapabilityNotice(work.capabilities)}${workFormats}
  <p>TurboWarp-Plus-Editorで編集ボタンでは、公開済みのmy-urashimaのブロック台本SB3を日本語で開きます。
  拡張の名前と配布元を確認し、「必要」と表示された「サンドボックスなし」を選んで「OK」を押してください。
  ステージの専用定義ブロックの白い書類アイコンからフォームを開き、編集後はファイルメニューからSB3を保存します。</p>
  <div class="artifact-groups">${renderMyUrashimaWorkshop(dsl4Manifest)}</div>
  <details><summary>ファイルサイズ・生成情報</summary>${dsl32Sizes}${dsl4Sizes}</details>
  <p>DSL 4.0作業用SB3 SHA-256: <code>${dsl4Manifest.output.sha256}</code></p>
${webHash}  <p><a href="README.md">生成・変換の説明を見る</a></p>
</main>
${renderCapabilityLaunchScript()}
${renderSiteFooter('../../')}
</body>
</html>
`;
}

export function renderTutorialIndex(
  work: WorkEntry,
  manifest: TutorialPublicSurfaces,
): string {
  const artifactSizes = renderArtifactSizes('公開成果物のファイルサイズ', [
    {name: 'Web版ファイル', record: manifest.artifacts.web},
    {name: '完成版台本ファイル（YAML）', record: manifest.artifacts.source},
    {name: '完成版SB3ファイル', record: manifest.artifacts.sb3},
    {name: 'スターターファイル', record: manifest.artifacts.starter},
    {name: 'addition kitファイル', record: manifest.artifacts.additionKit},
  ]);
  const workMedia = renderDetailMediaGallery(work);
  const workFormats = renderDeliveryRows(work, workDelivery(work)!, {urashimaWeb: false, urashimaDsl4Web: false, myUrashimaDsl4Web: false}, (href) => detailRelativeHref(work, href));
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(work.title)} | TurboWarp紙芝居 作品ライブラリ</title>
  <link rel="icon" href="../../favicon.png">
  <link rel="stylesheet" href="../../site-shell.css">
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; --ink: #243247; --muted: #526176; --paper: #ffffff; --canvas: #f5f7fa; --accent: #963f2f; --line: #d8e0e8; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--canvas); color: var(--ink); }
    main { max-width: 1320px; margin: auto; padding: 40px 24px 72px; }
    nav { margin-bottom: 32px; }
    article { padding: 24px; border: 1px solid var(--line); border-radius: 14px; background: var(--paper); }
    a { color: var(--accent); }
    .eyebrow { color: var(--muted); font-weight: 800; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 24px 0 32px; }
    .artifact-sizes { margin: 20px 0; padding-left: 1.4rem; color: var(--muted); }
    .artifact-sizes li { margin: .45rem 0; }
    .artifact-sizes data { color: var(--ink); font-weight: 700; }
    .button { display: inline-block; padding: 10px 14px; border-radius: 8px; background: var(--accent); color: white; text-decoration: none; font-weight: 700; }
    .button.secondary { border: 1px solid var(--accent); background: white; color: var(--accent); }
    dl { display: grid; grid-template-columns: minmax(9rem, auto) minmax(0, 1fr); gap: .65rem 1rem; }
    dt { color: var(--muted); font-weight: 800; }
    dd { margin: 0; overflow-wrap: anywhere; }
    @media (max-width: 560px) { dl { grid-template-columns: 1fr; } dt { margin-top: .6rem; } }
${renderDetailMediaStyles()}
  </style>
</head>
<body>
${renderSiteHeader('../../')}
<main id="main-content">
  <nav aria-label="作品内ナビゲーション"><a href="../../">作品一覧へ戻る</a></nav>
  <article>
    <p class="eyebrow">DSL 4.0 チュートリアル</p>
    <h1>${escapeHtml(work.title)}</h1>
    <p>${escapeHtml(work.summary.replaceAll('DSL 4.0実行版', 'DSL4.0実行版'))}</p>
    <p>更新日: <time datetime="${work.updatedAt}">${formatDisplayDate(work.updatedAt)}</time></p>
${workMedia}${renderCapabilityNotice(work.capabilities)}${workFormats}
${artifactSizes}
    <h2>固定情報</h2>
    <dl>
      <dt>version</dt><dd><code>${escapeHtml(manifest.version)}</code></dd>
      <dt>source identity</dt><dd><code>${manifest.sourceIdentity}</code></dd>
      <dt>SB3 SHA-256</dt><dd><code>${manifest.artifacts.sb3.sha256}</code></dd>
      <dt>Web SHA-256</dt><dd><code>${manifest.artifacts.web.sha256}</code></dd>
      <dt>starter SHA-256</dt><dd><code>${manifest.artifacts.starter.sha256}</code></dd>
      <dt>ライセンス</dt><dd><a href="LICENSES.md">MPL-2.0と収録物の説明</a></dd>
    </dl>
  </article>
</main>
${renderCapabilityLaunchScript()}
${renderSiteFooter('../../')}
</body>
</html>`;
}

export function renderRightsIndex() {
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="TurboWarp紙芝居 作品ライブラリの作品、素材、サイトに適用されるライセンスと権利表示を案内します">
  <title>ライセンス・権利表示 | TurboWarp紙芝居 作品ライブラリ</title>
  <link rel="icon" href="../favicon.png" type="image/png">
  <link rel="stylesheet" href="../site-shell.css">
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; --ink: #243247; --muted: #526176; --paper: #ffffff; --canvas: #f5f7fa; --accent: #963f2f; --line: #d8e0e8; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--canvas); color: var(--ink); }
    main { max-width: 880px; margin: auto; padding: 48px 24px 72px; }
    h1 { margin-bottom: .35rem; font-size: clamp(2rem, 5vw, 3.4rem); }
    .lead { margin-top: 0; color: var(--muted); font-size: 1.2rem; line-height: 1.7; }
    section { margin-top: 28px; padding: 22px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); }
    section h2 { margin-top: 0; }
    p, li, dd { line-height: 1.75; }
    dt { margin-top: .8rem; font-weight: 800; }
    dd { margin-left: 0; }
    a { color: var(--accent); }
  </style>
</head>
<body>
${renderSiteHeader('../')}
<main id="main-content">
  <h1>ライセンス・権利表示</h1>
  <p class="lead">作品ライブラリでは、当サイトで配布する作品と、第三者サイトで公開される作品へのリンクを区別しています。作品・素材に個別表示がある場合は、その条件を優先してください。</p>

  <section aria-labelledby="site-license">
    <h2 id="site-license">サイト実装</h2>
    <p>サイト生成コードと個別表示のない本プロジェクトのファイルは、<a href="../LICENSE">Mozilla Public License 2.0（MPL-2.0）</a>で提供します。</p>
  </section>

  <section aria-labelledby="works-license">
    <h2 id="works-license">掲載作品</h2>
    <ul>
      <li><strong>公式サンプル</strong>: 作品カードと作品ディレクトリの個別表示を適用します。「浦島太郎」にはMPL-2.0対象の台本・画像・音声と、CC BY-SA 2.0対象のScratch音声が含まれます。</li>
      <li><strong>コミュニティ作品</strong>: contributorが明示した権利者、再配布可能なライセンス、素材ごとの条件を適用します。</li>
      <li><strong>外部作品</strong>: 権利者のサイトへのリンクだけを掲載し、当サイトでは作品データや画像を再配布しません。</li>
    </ul>
    <p><a href="../WORKS_POLICY.md">作品掲載方針</a>と、<a href="../stories/urashima/LICENSES.md">「浦島太郎」のライセンス情報</a>も参照してください。</p>
  </section>

  <section aria-labelledby="symbol-rights">
    <h2 id="symbol-rights">サイトアイコン</h2>
    <dl>
      <dt>元画像</dt>
      <dd>公式サンプル「浦島太郎」の<code>Urashima-walk-1</code>（権利者: Hiroya Kubo）</dd>
      <dt>派生方法</dt>
      <dd>頭部と上半身を中心とする、背景を透明にした256×256ピクセルの切り抜き</dd>
      <dt>ライセンス</dt>
      <dd><a href="https://www.mozilla.org/MPL/2.0/">Mozilla Public License 2.0</a></dd>
      <dt>出典</dt>
      <dd><a href="../stories/urashima/assets/images/9a8cf053f6169ea9b530a852ab62c5a0.png">作品内の元画像</a></dd>
    </dl>
  </section>
</main>
${renderSiteFooter('../')}
</body>
</html>
`;
}

function profileRecord(
  profile: string,
  build: Sb3BundleResult,
  lock: {manifest: {sha256: string}},
): ProfileRecord {
  const {manifest} = build;
  return {
    profile,
    outputName: manifest.outputName,
    scriptMode: manifest.script.mode,
    assets: 'embedded',
    sb3: {
      path: manifest.outputs.sb3.filename,
      size: manifest.outputs.sb3.size,
      sha256: manifest.outputs.sb3.sha256,
    },
    script: {
      path: manifest.outputs.script.filename,
      size: manifest.outputs.script.size,
      sha256: manifest.outputs.script.sha256,
    },
    builderManifest: {
      path: manifest.outputs.manifest.filename,
      sha256: lock.manifest.sha256,
    },
  };
}

export function verifyConfiguredWebBuild(
  web: {enabled: boolean},
  webConfig: {enabled?: unknown} | undefined,
  artifactLock: unknown,
  description: string,
): void {
  const enabled = webConfig?.enabled === true;
  assert.equal(web.enabled, enabled, `${description} enabled state differs from its configuration.`);
  if (enabled) {
    requireFresh(() => assert.deepEqual(web, artifactLock, `${description} lock is stale.`));
  } else {
    assert.deepEqual(web, {enabled: false}, `${description} disabled result is invalid.`);
  }
}

export function renderLighthouseIndex(work: WorkEntry, appVersion: string): string {
  const playbackUrl = new URL('stories/lighthouse/', publicUrl);
  const editor = renderEditorButton(new URL(lighthousePlaybackFilename, playbackUrl).href, '3言語版をTurboWarp Plus Editorで開く');
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(work.title)} | TurboWarp紙芝居</title><link rel="icon" href="../../favicon.png">
<link rel="stylesheet" href="../../site-shell.css"><style>body{margin:0;font-family:system-ui,sans-serif;background:#f5f7fa;color:#243247}main{max-width:900px;margin:auto;padding:40px 24px}img.scene{max-width:100%;height:auto}li{margin:.5em 0}</style></head><body>
${renderSiteHeader('../../', '/turbowarp-kamishibai-samples/stories/lighthouse/')}
<main><h1>${escapeHtml(work.title)}</h1><p>${escapeHtml(work.summary)}</p>
<section aria-labelledby="playback-sb3">
<h2 id="playback-sb3">再生用SB3</h2>
<p>日・英・仏の台本を1本のSB3に収録しています。作品を開いて緑の旗を押し、作品内の「設定」→「字幕」で、台詞と選択肢の言語を切り替えられます。</p>
<p>${editor} <a href="${lighthousePlaybackFilename}" download>3言語版をダウンロード（SB3）</a></p>
<p><a href="lighthouse-blocks-4.0.sb3" download>日本語ブロック台本SB3をダウンロード</a></p>
<p>生成元はApp ${escapeHtml(appVersion)}です。<a href="playback-manifest.json">生成記録</a></p>
</section>
<img class="scene" src="card-scenes/01.webp" width="480" height="360" alt="港でミオが灯台を指差し、レンが見守る">
${renderArtifactFormats(work, () => true, '', (href) => href.replace('stories/lighthouse/', ''), ['source-yaml', 'sb3-blocks', 'html'])}
<h2>分割した言語稿</h2>
<ul>
  <li>日本語 <a href="tracks/ja.k4.yml">入口</a> ／ <a href="tracks/ja/lines.k4.yml">台詞</a> ／ <a href="tracks/ja/labels.k4.yml">選択肢</a></li>
  <li>英語 <a href="tracks/en.k4.yml">入口</a> ／ <a href="tracks/en/lines.k4.yml">台詞</a> ／ <a href="tracks/en/labels.k4.yml">選択肢</a></li>
  <li>フランス語 <a href="tracks/fr.k4.yml">入口</a> ／ <a href="tracks/fr/lines.k4.yml">台詞</a> ／ <a href="tracks/fr/labels.k4.yml">選択肢</a></li>
</ul>
<p><a href="README.md">生成手順と必要な素材</a> ／ <a href="LICENSES.md">ライセンス</a></p></main>
${renderSiteFooter('../../')}</body></html>`;
}

export async function buildLighthousePage(work: WorkEntry, directory: string) {
  const root = lighthouseSourceRoot;
  const {runtime} = await buildLighthousePlayback(directory);
  await Promise.all([
    ...['README.md', 'LICENSES.md', 'main.k4.yml', 'actors.source.json', 'card-scenes.gif'].map((name) =>
      copyFile(path.join(root, name), path.join(directory, name)),
    ),
    ...['assets', 'art', 'tracks', 'card-scenes'].map((name) =>
      cp(path.join(root, name), path.join(directory, name), {recursive: true}),
    ),
    writeFile(path.join(directory, 'index.html'), renderLighthouseIndex(work, runtime.version), 'utf8'),
  ]);
}

export function renderManjuKowaiIndex(work: WorkEntry, version: string): string {
  const prefix = 'stories/manju-kowai/';
  const resolveHref = (href: string) => href.replace(prefix, '');

  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>まんじゅうこわい | TurboWarp紙芝居</title><link rel="icon" href="../../favicon.png">
<link rel="stylesheet" href="../../site-shell.css"><style>body{margin:0;font-family:system-ui,sans-serif;background:#fbf1dd;color:#243247}main{max-width:900px;margin:auto;padding:40px 24px}a{color:#963f2f}img{max-width:100%;height:auto}</style></head><body>
${renderSiteHeader('../../', '/turbowarp-kamishibai-samples/stories/manju-kowai/')}
<main id="main-content">
<h1>まんじゅうこわい</h1>
<p>${escapeHtml(work.summary)} 上演時間は約3分35秒です。</p>
<img src="card-scenes/03.webp" alt="松つぁんが袖で顔を隠して身をすくめる告白の場面" width="480" height="360">
<p><a href="web-blocks-4.0/">ブロック台本版で再生</a> ／ <a href="manju-kowai-blocks-4.0.sb3" download>ブロック台本版SB3をダウンロード</a></p>
<p><a href="web-4.0/">YAML版で再生</a> ／ <a href="manju-kowai-source.zip" download>編集素材ZIP</a></p>
<p>YAML版は親台本の include で、ブロック台本版は親台本の include ブロックで場面別の台本を読み込みます。親台本とシーン別YAMLは編集素材ZIPに入っています。</p>
<p>字幕は画面下、吹き出し、左縁、活動写真風、字幕なしから選べます。「カメラでポーズ参加」は任意です。参加を選ぶとモデルを読み込み、ポーズ認識中はカメラ映像を半透明でステージ全体に重ねます。ステージ上部の見本と手順をまねます。対象クラスが最上位で、スコアが60%以上の状態が0.3秒続くと上演が続きます。骨格による動作検出も表示します。認識の待ち時間は準備完了から最大45秒です。</p>
${renderArtifactFormats(work, () => true, '', resolveHref)}
<section aria-labelledby="manju-music-heading">
<h2 id="manju-music-heading">音楽</h2>
<p>「<a href="${escapeHtml(manjuMusicCredit.sourceUrl)}">${escapeHtml(manjuMusicCredit.title)}</a>」 by <a href="${escapeHtml(manjuMusicCredit.creatorUrl)}">${escapeHtml(manjuMusicCredit.creator)}</a> via Pixabay</p>
<p><a href="${escapeHtml(manjuMusicCredit.licenseUrl)}">${escapeHtml(manjuMusicCredit.licenseName)}</a></p>
</section>
<p>対応App <a href="https://github.com/kubohiroya/turbowarp-kamishibai-app/releases/tag/v${version}">${version}</a> ／ <a href="build-provenance.json">生成記録</a> ／ <a href="LICENSES.md">ライセンス</a></p>
</main>
${renderSiteFooter('../../')}</body></html>`;
}

export function renderAudioPlaybackIndex(audioWork: WorkEntry, version: string): string {
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>音声再生サンプル | TurboWarp紙芝居</title><link rel="icon" href="../../favicon.png">
<link rel="stylesheet" href="../../site-shell.css"><style>body{margin:0;font-family:system-ui,sans-serif;background:#f5f7fa;color:#243247}main{max-width:900px;margin:auto;padding:40px 24px}li{margin:1em 0}a{color:#963f2f}</style></head><body>
${renderSiteHeader('../../', '/turbowarp-kamishibai-samples/stories/audio-playback/')}
<main><h1>音声再生サンプル</h1><p>DSL 4.0 / ${version}。タイトルを閉じると合成音の再生を開始し、全10操作と音量・フェードを順に実行します。</p>
${renderArtifactFormats(audioWork, () => true, '', (href) => href.replace('stories/audio-playback/', ''))}
<ul><li>DSL4.0 YAML台本： <a href="web-4.0/">Web版でプレイ</a></li><li>DSL4.0 ブロック台本： <a href="web-blocks-4.0/">Web版でプレイ</a></li>
<li><a href="audio-4.0.sb3" download>YAML版SB3</a> / <a href="audio-blocks-4.0.sb3" download>ブロック台本SB3</a></li>
<li>ソース: <a href="main.k4.yml" download>台本</a>・<a href="tone.wav" download>合成音</a>・<a href="instructions.svg" download>背景</a>を同じフォルダーへ保存してください。</li></ul>
<p>音量は既定100で、0は無音、50は半分、200は2倍です。再生時にfadeIn・volume・fadeOut、停止時にfadeOutを指定できます。</p>
<p><a href="https://kubohiroya.github.io/turbowarp-kamishibai-docs/4.0/dsl-author-guides/dsl-4.0-audio-guide/">音声再生ガイド</a> / <a href="README.md">使い方</a> / <a href="LICENSES.md">ライセンス</a></p></main>
${renderSiteFooter('../../')}</body></html>`;
}

export function renderThreeVisitsIndex(narrativeWork: WorkEntry, version: string): string {
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>三人の訪問 | TurboWarp紙芝居</title><link rel="icon" href="../../favicon.png">
<link rel="stylesheet" href="../../site-shell.css"><style>body{margin:0;font-family:system-ui,sans-serif;background:#fbf1dd;color:#243247}main{max-width:900px;margin:auto;padding:40px 24px}li{margin:1em 0}a{color:#963f2f}</style></head><body>
${renderSiteHeader('../../', '/turbowarp-kamishibai-samples/stories/three-visits/')}
<main><h1>三人の訪問 — 同じ展開、ちがう結末</h1><p>DSL 4.0 / ${version}。Standardの物語制御で、共通の訪問を一度だけ書き、各人の親切さから結末を選びます。追加の実験flagは不要です。</p>
<img src="card-scenes.gif" alt="三人の訪問と各人の結末" width="640" style="max-width:100%;height:auto">
<p>タイトルを閉じると「長兄 → 何もなし → 次兄 → 何もなし → 末弟 → 贈り物」の順に再生します。</p>
${renderArtifactFormats(narrativeWork, () => true, '', (href) => href.replace('stories/three-visits/', ''))}
<ul><li>DSL4.0 YAML台本： <a href="web-4.0/">Web版でプレイ</a></li><li>DSL4.0 ブロック台本： <a href="web-blocks-4.0/">Web版でプレイ</a></li>
<li><a href="three-visits-4.0.sb3" download>YAML版SB3</a> / <a href="three-visits-blocks-4.0.sb3" download>ブロック台本SB3</a></li></ul>
<p>TurboWarp-Plus-Editorで一覧の編集アイコンを開き、名前・親切さ・行順を編集して保存し、最初から再生してください。キャンセルは元の値を保ちます。標準Scratchの制御ブロックは台本内では非対応です。</p>
<p>ソース: <a href="main.k4.yml" download>台本</a>・<a href="instructions.svg" download>背景</a>・<a href="narrator.svg" download>語り手</a>。CLI・SB3は同じ公開App版へ揃えてください。生成元は<a href="https://github.com/kubohiroya/turbowarp-kamishibai-app/releases/tag/v${version}">${version}のRelease</a>と<a href="dsl4-artifacts.lock.json">生成記録</a>で確認できます。</p>
<p><a href="https://kubohiroya.github.io/turbowarp-kamishibai-docs/4.0/dsl-author-guides/dsl-4.0-author-guide/">作者ガイド</a> / <a href="README.md">使い方・再生成</a> / <a href="dsl4-artifacts.lock.json">生成記録</a> / <a href="LICENSES.md">ライセンス</a></p></main>
${renderSiteFooter('../../')}</body></html>`;
}

export function renderEditorGuideIndex(version: string): string {
  const start = editorGuideStartUrl().replaceAll('&', '&amp;');
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>エディターたんけん | TurboWarp紙芝居</title><link rel="icon" href="../../favicon.png">
<link rel="stylesheet" href="../../site-shell.css"><style>body{margin:0;font-family:system-ui,sans-serif;background:#eef1ff;color:#243247}main{max-width:900px;margin:auto;padding:40px 24px}li{margin:1em 0}a{color:#4b3a9a}</style></head><body>
${renderSiteHeader('../../', '/turbowarp-kamishibai-samples/stories/editor-guide/')}
<main><h1>エディターたんけん — 紙芝居でEditorの使い方を学ぶ</h1><p>DSL 4.0 / ${version}。ガイド役がTurboWarp Plus Editorの部品を指し示し、操作すると物語が続く2章の教材です。</p>
<ul><li><a href="${start}">第1章をTurboWarp Plus Editorで開く</a>（最後の「次の教材へ」で第2章へ進みます）</li>
<li><a href="editor-guide-01-4.0.sb3" download>第1章のSB3</a> / <a href="editor-guide-02-4.0.sb3" download>第2章のSB3</a></li></ul>
<p>案内はEditorに組み込まれたEditor Guide拡張が表示するため、Web版はありません。拡張機能の確認では「すべて有効にして実行」、続いて緑の旗とタイトルの「紙芝居を始める」を押してください。台詞は8秒で進み、スペースキーで早く進められます。</p>
<p>ソース: <a href="lesson-01.k4.yml" download>第1章の台本</a>・<a href="lesson-02.k4.yml" download>第2章の台本</a>・<a href="guide.svg" download>ガイド役</a>・<a href="practice.svg" download>ほし</a>・<a href="backdrop.svg" download>背景</a>。生成元は<a href="https://github.com/kubohiroya/turbowarp-kamishibai-app/releases/tag/v${version}">${version}のRelease</a>と<a href="dsl4-artifacts.lock.json">生成記録</a>で確認できます。</p>
<p><a href="README.md">使い方・再生成</a> / <a href="LICENSES.md">ライセンス</a></p></main>
${renderSiteFooter('../../')}</body></html>`;
}

export function renderTekonaIndex(tekonaWork: WorkEntry, version: string): string {
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>手児奈 ― 真間の井の求婚者たち | TurboWarp紙芝居</title><link rel="icon" href="../../favicon.png">
<link rel="stylesheet" href="../../site-shell.css"><style>body{margin:0;font-family:system-ui,sans-serif;background:#eef3f7;color:#243247}main{max-width:900px;margin:auto;padding:40px 24px}li{margin:1em 0}a{color:#963f2f}</style></head><body>
${renderSiteHeader('../../', '/turbowarp-kamishibai-samples/stories/tekona/')}
<main><h1>手児奈 ― 真間の井の求婚者たち</h1><p>DSL 4.0 / ${version}。千葉県市川市真間に伝わる「真間の手児奈」を、参加型紙芝居として再話した創作台本です。カメラの前で求婚者になりきってポーズを決めると、ポーズ認識AIがそれを認めて物語が進みます。</p>
<img src="card-scenes.gif" alt="月夜の真間の入江、井で水をくむ手児奈、求婚の決めポーズ、継橋" width="480" style="max-width:100%;height:auto;background:#fff">
<p>これはワークショップ用の<strong>半完成品</strong>です。用意済みの求婚者8人のあとに、参加者がつくった求婚者の場面を加えて完成させます。</p>
${renderArtifactFormats(tekonaWork, () => true, '', (href) => href.replace('stories/tekona/', ''))}
<ul><li>DSL4.0 YAML台本： <a href="web-4.0/">Web版でプレイ</a>（台本・素材・実行基盤をすべて埋め込んだHTML。ポーズ認識のモデルだけは配信元から取得します）</li>
<li><a href="tekona-4.0.sb3" download>YAML版SB3</a> / <a href="tekona-blocks-4.0.sb3" download>ブロック台本SB3</a></li>
<li>ワークショップ用： <a href="tekona-workshop-blocks-4.0.sb3" download>ブロック台本版</a>（参加者の枠を登録済み） / <a href="tekona-workshop-4.0.sb3" download>外部YAML版</a></li></ul>
<p>ポーズ認識モデルは運営側で撮影・学習したものに差し替えて使います。差し替え前は、求婚者の場面がポーズ認識の段階で止まります（Spaceキーでとばせます）。</p>
<p>ソース: <a href="tekona.k4.yml" download>台本</a>・<a href="project-assets-dsl4.yml" download>素材の宣言</a>・<a href="workshop.config.json" download>ワークショップ設定</a>。生成元は<a href="https://github.com/kubohiroya/turbowarp-kamishibai-app/releases/tag/v${version}">${version}のRelease</a>と<a href="dsl4-artifacts.lock.json">生成記録</a>で確認できます。</p>
<p><a href="https://kubohiroya.github.io/turbowarp-kamishibai-docs/4.0/dsl-author-guides/dsl-4.0-author-guide/">作者ガイド</a> / <a href="README.md">使い方・ワークショップの手順</a> / <a href="../../resources/tekona-workshop/README.md">ワークショップ資料</a> / <a href="dsl4-artifacts.lock.json">生成記録</a> / <a href="LICENSES.md">ライセンス</a></p></main>
${renderSiteFooter('../../')}</body></html>`;
}

export async function buildTekonaPage(work: WorkEntry, siteRoot: string) {
  const storyDirectory = path.join(siteRoot, 'stories/tekona');
  const {builder} = await buildTekona({outputDirectory: storyDirectory});
  const workshopDirectory = path.join(siteRoot, 'resources/tekona-workshop');
  await mkdir(path.join(workshopDirectory, 'assistant'), {recursive: true});
  // Publish only reviewed handouts and the offline assistant. Do not sweep local seat submissions
  // or Teachable Machine files into Pages.
  await Promise.all([
    ...['README.md', 'pose-dataset-plan.md', 'research-notes.md', 'research-worksheet.md',
      'tekona-workshop.md', 'tekona-workshop-staff.md', 'assistant/compose.html'].map(async (file) => {
      const source = await readFile(path.join(tekonaWorkshopRoot, file), 'utf8');
      const archive = 'https://github.com/kubohiroya/turbowarp-kamishibai-samples/blob/main/packages/turbowarp-kamishibai-samples-tekona/resources/tekona-workshop/art-versions/README.md';
      await writeFile(path.join(workshopDirectory, file), source.replaceAll('](art-versions/README.md)', `](${archive})`), 'utf8');
    }),
    writeFile(path.join(storyDirectory, 'index.html'), renderTekonaIndex(work, builder.version), 'utf8'),
  ]);
}


export async function buildSite() {
  await refreshChangedStoryArtifacts();
  const [
    worksCatalog,
    images,
    sounds,
    dsl4Config,
    dsl4WebLock,
    myDsl4Config,
    myDsl4WebLock,
    tutorialArtifactLock,
    tutorialConfig,
    tutorialWebLock,
    tutorialPublicSurfaces,
  ] = await Promise.all([
    readWorksCatalog(worksCatalogPath),
    assetRecords(path.join(urashima4Directory, 'assets/images'), 'images'),
    assetRecords(path.join(urashima4Directory, 'assets/sounds'), 'sounds'),
    readDsl4StoryConfig(urashima4Directory),
    readFile(path.join(urashima4Directory, 'dsl4-web-artifacts.lock.json'), 'utf8').then(
      JSON.parse,
    ),
    readDsl4StoryConfig(mySourceDirectory),
    readFile(path.join(mySourceDirectory, 'dsl4-web-artifacts.lock.json'), 'utf8').then(
      JSON.parse,
    ),
    readFile(path.join(tutorialSourceDirectory, 'dsl4-artifacts.lock.json'), 'utf8').then(
      JSON.parse,
    ),
    readTutorialStoryConfig(tutorialSourceDirectory),
    readFile(path.join(tutorialSourceDirectory, 'dsl4-web-artifacts.lock.json'), 'utf8').then(
      JSON.parse,
    ),
    readFile(path.join(tutorialSourceDirectory, 'public-surfaces.json'), 'utf8').then(
      JSON.parse,
    ),
  ]);
  if (images.length !== 26 || sounds.length !== 22) {
    throw new Error(`Unexpected Urashima asset counts: ${images.length} images, ${sounds.length} sounds.`);
  }
  const urashimaWork = worksCatalog.works.find(({id}) => id === 'urashima');
  if (!urashimaWork) throw new Error('urashima is missing from the works catalog.');
  const myUrashimaWork = worksCatalog.works.find(({id}) => id === 'my-urashima');
  if (!myUrashimaWork) throw new Error('my-urashima is missing from the works catalog.');
  const catalogWithTutorial = validateWorksCatalog({
    ...structuredClone(worksCatalog),
    works: [...structuredClone(worksCatalog.works), tutorialConfig.work],
  });
  const publishedWorksCatalog = tutorialConfig.publication.enabled
    ? catalogWithTutorial
    : worksCatalog;

  await rm(outputDirectory, {recursive: true, force: true});
  await rm(tutorialCandidateOutputDirectory, {recursive: true, force: true});
  await mkdir(path.dirname(outputSampleDirectory), {recursive: true});
  await mkdir(tutorialCandidateOutputDirectory, {recursive: true});
  await mkdir(path.join(outputDirectory, 'licenses'), {recursive: true});
  await copyFile(path.join(projectRoot, 'app-release.json'), path.join(outputDirectory, 'app-release.json'));
  await Promise.all([
    copyFile(path.join(siteDirectory, 'favicon.png'), path.join(outputDirectory, 'favicon.png')),
    copyFile(
      path.join(siteDirectory, 'favicon.source.json'),
      path.join(outputDirectory, 'favicon.source.json'),
    ),
    writeFile(
      path.join(outputDirectory, 'site-shell.css'),
      `${await readFile(SITE_SHELL_CSS_URL, 'utf8')}\n${await readFile(path.join(siteDirectory, 'editor-button.css'), 'utf8')}`,
    ),
    copyFile(worksSchemaPath, path.join(outputDirectory, 'works.schema.json')),
    copyFile(
      path.join(siteDirectory, 'CARD_SCENES.md'),
      path.join(outputDirectory, 'CARD_SCENES.md'),
    ),
    copyFile(path.join(projectRoot, 'WORKS_POLICY.md'), path.join(outputDirectory, 'WORKS_POLICY.md')),
  ]);
  await copyUrashimaPublication(outputSampleDirectory);
  await cp(mySourceDirectory, myOutputSampleDirectory, {recursive: true});
  const {artifactsLock, config, results} = await buildUrashima(outputSampleDirectory);
  // verifyArtifacts の既定値が true なので、ロックは必ず読み込まれている。
  assert(artifactsLock?.storyDate, 'The Urashima artifact lock must record a story date.');
  assert(artifactsLock.profiles, 'The Urashima artifact lock must record profile digests.');
  assert(artifactsLock.web, 'The Urashima artifact lock must record its Web artifacts.');
  const myUrashimaBuild = await buildMyUrashima(myOutputSampleDirectory);
  assert(
    myUrashimaBuild.artifactLock.storyDate,
    'The my-urashima artifact lock must record a story date.',
  );
  assert.equal(
    urashimaWork.updatedAt,
    artifactsLock.storyDate.value,
    'The Urashima card update date differs from its story date.',
  );
  assert.equal(
    myUrashimaWork.updatedAt,
    myUrashimaBuild.artifactLock.storyDate.value,
    'The my-urashima card update date differs from its story date.',
  );
  const dsl4Build = await buildUrashimaDsl4({
    publishedOutputPath: path.join(outputSampleDirectory, dsl4Config.output),
    verifyCommittedOutput: false,
  });
  const myDsl4Build = await buildMyUrashimaDsl4({
    publishedOutputPath: path.join(myOutputSampleDirectory, myDsl4Config.output),
    verifyCommittedOutput: false,
  });
  const tutorialBuild = await buildTutorialDsl4({
    publishedOutputDirectory: tutorialCandidateOutputDirectory,
    verifyCommittedOutput: false,
  });
  const [
    sourceScript,
    assetManifest,
    assetManifestRecord,
    sourceScriptRecord,
    dsl4ScriptRecord,
  ] = await Promise.all([
    readFile(path.join(sourceDirectory, config.sourceScript)),
    readFile(path.join(sourceDirectory, config.assetManifest), 'utf8').then(JSON.parse),
    fileRecord(path.join(sourceDirectory, config.assetManifest), config.assetManifest),
    fileRecord(path.join(sourceDirectory, config.sourceScript), config.sourceScript),
    fileRecord(path.join(urashima4Directory, 'urashima.k4.yml'), 'urashima.k4.yml'),
  ]);
  const embeddedPaths = new Set(
    assetManifest.assets.map((asset: {uri: string}) => asset.uri.replace(/^file:/u, '')),
  );
  const player = results.player as Sb3BundleResult;
  const editor = results.editor as Sb3BundleResult;
  const playerSb3Path = player.outputPaths[player.manifest.outputs.sb3.filename] as string;
  const web = await buildPackagedWeb({
    inputSb3Path: playerSb3Path,
    outputSampleDirectory,
    rawWebConfig: config.web,
    expectedInput: artifactsLock.web.input,
    expectedOutput: artifactsLock.web.output,
  });
  const dsl4Web = await buildPackagedWeb({
    inputSb3Path: dsl4Build.outputPath,
    outputSampleDirectory,
    rawWebConfig: dsl4Config.web,
  });
  verifyConfiguredWebBuild(
    dsl4Web,
    dsl4Config.web,
    dsl4WebLock,
    'Urashima DSL 4.0 Web',
  );
  const myDsl4Web = await buildPackagedWeb({
    inputSb3Path: myDsl4Build.outputPath,
    outputSampleDirectory: myOutputSampleDirectory,
    rawWebConfig: myDsl4Config.web,
  });
  verifyConfiguredWebBuild(
    myDsl4Web,
    myDsl4Config.web,
    myDsl4WebLock,
    'my-urashima DSL 4.0 Web',
  );
  const tutorialWeb = await buildPackagedWeb({
    inputSb3Path: tutorialBuild.outputPath,
    outputSampleDirectory: tutorialCandidateOutputDirectory,
    rawWebConfig: tutorialConfig.web,
  });
  verifyConfiguredWebBuild(
    tutorialWeb,
    tutorialConfig.web,
    tutorialWebLock,
    'tutorial DSL 4.0 Web',
  );
  const assets = [...images, ...sounds];
  const manifest = {
    formatVersion: 5,
    sample: 'urashima',
    updatedAt: urashimaWork.updatedAt,
    publicUrl: `${publicUrl}stories/urashima/`,
    license: 'MPL-2.0',
    builder: config.builder,
    baseSb3: {...config.baseSb3, published: true},
    source: {
      script: sourceScriptRecord,
      dsl4Script: dsl4ScriptRecord,
      assetManifest: assetManifestRecord,
    },
    script: {
      path: results.player.manifest.outputs.script.filename,
      size: results.player.manifest.outputs.script.size,
      sha256: results.player.manifest.outputs.script.sha256,
    },
    profiles: {
      editor: profileRecord('editor', editor, artifactsLock.profiles.editor as ProfileLock),
      player: profileRecord('player', player, artifactsLock.profiles.player as ProfileLock),
    },
    dsl4Offline: {
      path: dsl4Build.artifactLock.output.path,
      size: dsl4Build.artifactLock.output.size,
      sha256: dsl4Build.artifactLock.output.sha256,
      sourceAssetCount: dsl4Build.artifactLock.source.assetCount,
      embeddedFileCount: dsl4Build.embeddedFileCount,
      runtimeCommit: dsl4Build.artifactLock.runtime.commit,
      sb3Toolchain: dsl4Build.artifactLock.sb3Toolchain,
    },
    dsl4Web,
    web,
    assetCounts: {images: images.length, sounds: sounds.length, embedded: assetManifest.assets.length},
    unusedSourceAssets: assets
      .filter((asset) => !embeddedPaths.has(asset.path))
      .map((asset) => asset.path),
    assets,
  };
  requireFresh(() =>
    assert.deepEqual(
      createTutorialPublicSurfaces(tutorialConfig, tutorialArtifactLock, tutorialWebLock),
      tutorialPublicSurfaces,
      'Tutorial public-surfaces.json is stale; run pnpm update:tutorial-dsl4.',
    ),
  );
  const myDsl4Manifest = {
    ...myDsl4Build.artifactLock,
    sample: 'my-urashima',
    publicUrl: `${publicUrl}stories/my-urashima/`,
    web: myDsl4Web,
  };
  if (sha256(sourceScript) !== sourceScriptRecord.sha256) {
    throw new Error('Source script changed while building the site.');
  }

  await copyFile(path.join(projectRoot, 'LICENSE'), path.join(outputDirectory, 'LICENSE'));
  await writeFile(path.join(outputDirectory, '.nojekyll'), '');
  await writeFile(
    path.join(outputDirectory, 'works.json'),
    `${JSON.stringify(publishedWorksCatalog, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    path.join(outputDirectory, 'index.html'),
    renderRootIndex(manifest, myDsl4Manifest, publishedWorksCatalog),
    'utf8',
  );
  await writeFile(path.join(outputDirectory, 'licenses/index.html'), renderRightsIndex(), 'utf8');
  await writeFile(
    path.join(outputSampleDirectory, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    path.join(outputSampleDirectory, 'index.html'),
    renderSampleIndex(manifest, urashimaWork),
    'utf8',
  );
  await writeFile(
    path.join(myOutputSampleDirectory, 'dsl4-manifest.json'),
    `${JSON.stringify(myDsl4Manifest, null, 2)}\n`,
    'utf8',
  );
  await writeFile(
    path.join(myOutputSampleDirectory, 'index.html'),
    renderMyUrashimaIndex(myUrashimaWork, myDsl4Manifest, myUrashimaBuild.artifactLock),
    'utf8',
  );

  if (tutorialConfig.publication.enabled) {
    await mkdir(tutorialOutputDirectory, {recursive: true});
    await Promise.all([
      ...[
        'README.md',
        'LICENSES.md',
        'card-scenes.gif',
        tutorialConfig.source,
        tutorialConfig.artifactsLock,
        tutorialConfig.webArtifactsLock,
        tutorialConfig.publicSurfaces,
      ].map((filename) =>
        copyFile(
          path.join(tutorialSourceDirectory, filename),
          path.join(tutorialOutputDirectory, filename),
        ),
      ),
      ...[
        tutorialConfig.output,
        tutorialConfig.blocksOutput,
        tutorialConfig.archives.starter,
        tutorialConfig.archives.additionKit,
      ].map((filename) =>
        copyFile(
          path.join(tutorialCandidateOutputDirectory, filename),
          path.join(tutorialOutputDirectory, filename),
        ),
      ),
      cp(
        path.join(tutorialSourceDirectory, 'card-scenes'),
        path.join(tutorialOutputDirectory, 'card-scenes'),
        {recursive: true},
      ),
      mkdir(path.join(tutorialOutputDirectory, tutorialConfig.web.outputDirectory), {
        recursive: true,
      }).then(() =>
        copyFile(
          path.join(
            tutorialCandidateOutputDirectory,
            tutorialConfig.web.outputDirectory,
            tutorialConfig.web.outputFilename,
          ),
          path.join(
            tutorialOutputDirectory,
            tutorialConfig.web.outputDirectory,
            tutorialConfig.web.outputFilename,
          ),
        ),
      ),
    ]);
    await writeFile(
      path.join(tutorialOutputDirectory, 'index.html'),
      renderTutorialIndex(tutorialConfig.work, tutorialPublicSurfaces),
      'utf8',
    );
  }

  const lighthouseWork = worksCatalog.works.find(({id}) => id === 'lighthouse');
  assert(lighthouseWork, 'lighthouse is missing from the works catalog.');
  await buildLighthousePage(lighthouseWork, path.join(outputDirectory, 'stories/lighthouse'));

  const manjuWork = worksCatalog.works.find(({id}) => id === 'manju-kowai');
  assert(manjuWork, 'manju-kowai is missing from the works catalog.');
  const manjuDirectory = path.join(outputDirectory, 'stories/manju-kowai');
  const manjuVersion = await buildManjuKowai(manjuDirectory);
  await writeFile(path.join(manjuDirectory, 'index.html'), renderManjuKowaiIndex(manjuWork, manjuVersion), 'utf8');

  const audioWork = worksCatalog.works.find(({id}) => id === 'audio-playback');
  assert(audioWork, 'audio-playback is missing from the works catalog.');
  const audioDirectory = path.join(outputDirectory, 'stories/audio-playback');
  const audio = await buildAudioPlayback({outputDirectory: audioDirectory});
  await writeFile(
    path.join(audioDirectory, 'index.html'),
    renderAudioPlaybackIndex(audioWork, audio.builder.version),
    'utf8',
  );

  const narrativeWork = worksCatalog.works.find(({id}) => id === 'three-visits');
  assert(narrativeWork, 'three-visits is missing from the works catalog.');
  const narrativeDirectory = path.join(outputDirectory, 'stories/three-visits');
  const narrative = await buildThreeVisits({outputDirectory: narrativeDirectory});
  await writeFile(
    path.join(narrativeDirectory, 'index.html'),
    renderThreeVisitsIndex(narrativeWork, narrative.builder.version),
    'utf8',
  );

  const editorGuideDirectory = path.join(outputDirectory, 'stories/editor-guide');
  const editorGuide = await buildEditorGuide({outputDirectory: editorGuideDirectory});
  await writeFile(
    path.join(editorGuideDirectory, 'index.html'),
    renderEditorGuideIndex(editorGuide.builder.version),
    'utf8',
  );

  const tekonaWork = worksCatalog.works.find(({id}) => id === 'tekona');
  assert(tekonaWork, 'tekona is missing from the works catalog.');
  await buildTekonaPage(tekonaWork, outputDirectory);

  await verifyTutorialCandidate({
    candidateOutputDirectory: tutorialCandidateOutputDirectory,
    outputDirectory,
    projectRoot,
  });

  const verification = await verifyPublishedSite({
    projectRoot,
    outputDirectory,
  });
  console.log(
    `Built ${verification.fileCount} published files with ${verification.assetCount} source assets in dist/.`,
  );
  return verification;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildSite();
}

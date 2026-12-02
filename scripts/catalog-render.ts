import assert from 'node:assert/strict';

import {renderSiteHeader as renderContractSiteHeader} from '@kubohiroya/turbowarp-kamishibai-site-navigation';
import {editorProjectUrl} from './editor-button.ts';
import {independentWorkHref} from './independent-work-pages.ts';
import {workDelivery, type WorkDelivery} from './work-delivery.ts';
import type {MyUrashimaDsl4Manifest, SiteFeatures, SiteManifest} from './site-manifest.ts';
import type {WorkArtifactFormat, WorkCategory, WorkEntry, WorksCatalog} from './works-catalog.ts';

export const publicUrl = 'https://kubohiroya.github.io/turbowarp-kamishibai-samples/';

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function escapeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

export function formatDisplayDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return `${year}年${month}月${day}日`;
}

export function renderSiteHeader(assetPrefix: string, pathname = '/turbowarp-kamishibai-samples/'): string {
  return renderContractSiteHeader({
    assetBase: assetPrefix,
    site: 'turbowarp-kamishibai-samples',
    pathname,
  });
}

export function renderSiteFooter(assetPrefix: string): string {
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

export function renderCapabilityLaunchStyles(): string {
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
export function renderCapabilityLaunchScript(): string {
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

type WorkCard = WorkEntry & { dsl32?: WorkDelivery };

function renderWorkCardActions(work: WorkCard, features: SiteFeatures): string {
  const availableHref = (format: WorkArtifactFormat | undefined) =>
    format && (!format.requires || features[format.requires] === true) ? format.href : undefined;
  const localPlayHref = work.dsl32
    ? availableHref(work.actions.find(({launch, href}) => launch === 'web' && href === work.dsl32?.web))
    : availableHref(work.artifacts?.html);
  const localProjectHref = work.dsl32?.sb3 ?? availableHref(work.artifacts?.['sb3-blocks']);
  const playHref = localPlayHref && independentWorkHref(localPlayHref);
  const projectHref = localProjectHref && independentWorkHref(localProjectHref);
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
    ? `<a class="work-card__title-link" href="${escapeHtml(independentWorkHref(titleHref))}">${escapeHtml(work.title)}</a>`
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

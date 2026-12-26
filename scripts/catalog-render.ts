import assert from 'node:assert/strict';

import {renderSiteHeader as renderContractSiteHeader} from '@kubohiroya/turbowarp-plus-site-header/kamishibai';
import {editorProjectUrl} from './editor-button.ts';
import {independentWorkDetailHref, independentWorkHref} from './independent-work-pages.ts';
import {workDelivery, type WorkDelivery} from './work-delivery.ts';
import type {WorkArtifactFormat, WorkCategory, WorkEntry, WorksCatalog} from './works-catalog.ts';

const publicUrl = 'https://kubohiroya.github.io/turbowarp-kamishibai-samples/';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatDisplayDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return `${year}年${month}月${day}日`;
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

type WorkCard = WorkEntry & { dsl32?: WorkDelivery; practiceHref?: string };

function renderWorkCardActions(work: WorkCard): string {
  const availableHref = (format: WorkArtifactFormat | undefined) => format?.href;
  const localPlayHref = work.dsl32
    ? work.actions.find(({launch, href}) => launch === 'web' && href === work.dsl32?.web)?.href
    : availableHref(work.artifacts?.html);
  // The editor shows one embedded script as blocks or YAML, so offer the project the work page offers.
  // Works that only distribute the block project keep it.
  const localProjectHref = work.dsl32?.sb3 ?? availableHref(work.artifacts?.['sb3-yaml'])
    ?? availableHref(work.artifacts?.['sb3-blocks']);
  const playHref = localPlayHref && independentWorkHref(localPlayHref);
  const projectHref = localProjectHref && independentWorkHref(localProjectHref);
  const projectFormat = work.dsl32 ? 'DSL3.2 TXT台本入りSB3' : 'SB3';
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

function renderWorkCard(work: WorkCard): string {
  const detailHref = work.detailHref ?? work.actions.find(({external}) => external)?.href;
  const href = detailHref && escapeHtml(independentWorkDetailHref(detailHref));
  const title = href
    ? `<a class="work-card__title-link" href="${href}">${escapeHtml(work.title)}</a>`
    : escapeHtml(work.title);
  const practice = work.practiceHref
    ? `<br>実習用ファイル · <a href="${escapeHtml(work.practiceHref)}">my-urashima</a>`
    : '';
  const imageRights = work.thumbnail && work.thumbnail.rightsHolder !== work.rightsHolder
    ? `／画像：${escapeHtml(work.thumbnail.rightsHolder)}`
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
            ${href ? `<a class="work-card__scene-link" href="${href}" aria-label="${escapeHtml(`${work.title}の作品ページ`)}">${thumbnailImage}</a>` : thumbnailImage}
          </div>
        </figure>
`
    : '';
  return `      <article class="work-card" data-work-id="${escapeHtml(work.id)}" data-distribution="${escapeHtml(work.distribution)}">
${thumbnail}        <h3>${title}</h3>
        <p class="work-card__summary">${escapeHtml(work.summary.replaceAll('DSL 4.0実行版', 'DSL4.0実行版'))}${practice}</p>
        <dl class="work-meta">
          <div><dt>更新日</dt><dd><time datetime="${work.updatedAt}">${formatDisplayDate(work.updatedAt)}</time></dd></div>
          <div><dt>著作権者</dt><dd>${escapeHtml(work.rightsHolder)}${imageRights}</dd></div>
        </dl>
        ${renderWorkCardActions(work)}
      </article>`;
}

function renderWorkCategory(category: WorkCategory, works: readonly WorkCard[]): string {
  const categoryWorks = works.filter((work) => work.category === category.id);
  const contents = categoryWorks.length
    ? `<div class="work-list">\n${categoryWorks.map((work) => renderWorkCard(work)).join('\n')}\n      </div>`
    : `<p class="empty-state">${escapeHtml(category.emptyMessage)}</p>`;
  return `    <section class="work-category" aria-labelledby="category-${escapeHtml(category.id)}">
      <h2 id="category-${escapeHtml(category.id)}">${escapeHtml(category.title)}</h2>
      <p>${escapeHtml(category.description)}</p>
      ${contents}
    </section>`;
}

export function renderRootIndex(worksCatalog: WorksCatalog): string {
  const practice = worksCatalog.works.find(({id}) => id === 'my-urashima');
  const practicePage = practice?.detailHref && independentWorkDetailHref(practice.detailHref);
  const listedWorks = worksCatalog.works
    .filter(({id}) => !['audio-playback', 'three-visits', 'my-urashima'].includes(id))
    .flatMap((work): WorkCard[] => {
      if (work.id !== 'urashima') return [work];
      const dsl32 = workDelivery(work)?.find(({script}) => script.format === 'dsl32-txt');
      assert(dsl32 && work.detailHref, 'Urashima must provide a DSL 3.2 delivery and a detail page.');
      return [
        {...work, practiceHref: practicePage && `${practicePage}#dsl4`, title: `${work.title}（DSL4.0）`, detailHref: `${work.detailHref}#dsl4`,
          summary: 'DSL 4.0の紙芝居です。台本・画像・音声を組み込み、ポーズ認識用のモデルは再生時に読み込みます。'},
        {...work, id: 'urashima-dsl32', practiceHref: practicePage && `${practicePage}#dsl32`, title: `${work.title}（DSL3.2）`, detailHref: `${work.detailHref}#dsl32`,
          summary: 'DSL 3.2のTXT台本で動く紙芝居です。カメラでポーズを取ると物語が進みます。', dsl32},
      ];
    });
  const categories = worksCatalog.categories
    .map((category) => renderWorkCategory(category, listedWorks))
    .join('\n');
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
    .work-card__scene-link { display: block; height: 100%; }
    .work-card__scene picture { display: block; width: 100%; height: 100%; }
    .work-card__scene img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: center 55%; transition: transform .2s ease; }
    .work-card[data-work-id='lighthouse'] .work-card__scene img { object-fit: contain; }
    .work-card__scene-link:hover img { transform: scale(1.015); }
    .work-card__scene-link:focus-visible { position: relative; outline: 4px solid #f2a33a; outline-offset: -4px; }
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
${renderCapabilityLaunchStyles()}    @media (prefers-reduced-motion: reduce) {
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
    <p>作品ごとの対応DSL・掲載形態・ライセンスは、サムネイル画像や作品タイトルから開く作品ページで確認できます。サイト生成コードと個別表示のないファイルには<a href="LICENSE">Mozilla Public License 2.0</a>が適用されます。</p>
  </aside>
</main>
${renderCapabilityLaunchScript()}
${renderSiteFooter('')}
</body>
</html>
`;
}

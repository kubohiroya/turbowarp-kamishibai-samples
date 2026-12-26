import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {test} from 'vitest';
import {SITE_SHELL_CSS_URL} from '@kubohiroya/turbowarp-plus-site-header/kamishibai';
import {fileURLToPath} from 'node:url';
import {renderRootIndex} from '../scripts/catalog-render.ts';
import {independentWorkDetailHref, independentWorkHref} from '../scripts/independent-work-pages.ts';
import {readWorksCatalog} from '../scripts/works-catalog.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

test('the catalog renders both menus inside one static header', async () => {
  const catalog = await readWorksCatalog(path.join(projectRoot, 'site/works.json'));
  const html = renderRootIndex(catalog);
  assert.equal(html.match(/class="twp-header__menu"/gu)?.length, 1);
  assert.equal(html.match(/class="site-nav"/gu)?.length, 1);
  assert.match(html, /<header class="site-header">/u);
  assert(/<footer class="site-footer"(?:\s|>)/u.test(html), "Native catalog footer is missing.");
  assert.doesNotMatch(html, /turbowarp-plus-(?:site-header|header)/u);
  assert.match(html, /data-work-id="lighthouse"/u);
  assert.match(html, /data-work-id="tutorial-earthquake-safety"/u);
});

test('links work titles to their detail pages and their files to latest/', async () => {
  const catalog = await readWorksCatalog(path.join(projectRoot, 'site/works.json'));
  const html = renderRootIndex(catalog);
  const tekonaLatest = 'https://kubohiroya.github.io/turbowarp-kamishibai-samples-tekona/latest/';
  for (const slug of ['urashima', 'my-urashima', 'tekona', 'lighthouse', 'manju-kowai', 'audio-playback', 'three-visits', 'editor-guide']) {
    const path = `stories/${slug}/`;
    const detail = `https://kubohiroya.github.io/turbowarp-kamishibai-samples-${slug}/`;
    assert.equal(independentWorkDetailHref(path), detail);
  }
  for (const [id, slug, fragment] of [
    ['urashima', 'urashima', '#dsl4'],
    ['urashima-dsl32', 'urashima', '#dsl32'],
    ['tekona', 'tekona', ''],
    ['lighthouse', 'lighthouse', ''],
    ['manju-kowai', 'manju-kowai', ''],
    ['tutorial-earthquake-safety', 'earthquake', ''],
  ] as const) {
    const card = html.match(new RegExp(`data-work-id="${id}"[^>]*>([\\s\\S]*?)</article>`, 'u'))?.[1];
    assert(card, id);
    if (slug === 'urashima') {
      assert(card.includes(`href="https://kubohiroya.github.io/turbowarp-kamishibai-samples-my-urashima/${fragment}">my-urashima</a>`));
    }
    const detail = `https://kubohiroya.github.io/turbowarp-kamishibai-samples-${slug}/`;
    assert(card.includes(`class="work-card__scene-link" href="${detail}${fragment}"`), id);
    const play = card.match(/data-work-action="play"[^>]* href="([^"]+)"/u)?.[1];
    const editor = card.match(/data-work-action="edit"[^>]* href="([^"]+)"/u)?.[1];
    const download = card.match(/data-work-action="download"[^>]* href="([^"]+)"/u)?.[1];
    const edition = independentWorkHref(`stories/${slug === 'earthquake' ? 'tutorial' : slug}/`);
    assert(card.includes(`class="work-card__title-link" href="${detail}${fragment}"`), id);
    assert.equal(edition, `${detail}latest/`, id);
    assert(play?.startsWith(edition), id);
    assert(download?.startsWith(edition), id);
    assert(editor, id);
    assert.equal(new URL(editor.replaceAll('&amp;', '&')).searchParams.get('project_url'), download, id);
    const gallery = `https://kubohiroya.github.io/turbowarp-kamishibai-samples-${slug}/latest/gallery/`;
    assert(card.includes(`src="${gallery}card-scenes.gif"`), id);
    assert(card.includes(`srcset="${gallery}card-scenes/01.webp"`), id);
    if (id === 'tekona') {
      assert.equal(play, tekonaLatest + 'web/');
      assert.equal(download, tekonaLatest + 'tekona-4.0.sb3');
    }
    assert(!download?.includes('blocks'), id);
  }
  assert.doesNotMatch(html, /ブロック台本版/u);
  assert.doesNotMatch(html, /scene-gallery-dialog|data-scene-gallery/u);
  assert.equal(independentWorkDetailHref('https://example.org/story'), 'https://example.org/story');
});

test('keeps the Urashima site symbol transparent and free of decorative borders', async () => {
  const css = await readFile(SITE_SHELL_CSS_URL, 'utf8');

  assert.match(
    css,
    /\.site-brand__symbol\s*\{[\s\S]*?border:\s*0;[\s\S]*?border-radius:\s*0;[\s\S]*?background:\s*transparent;/u,
  );
});

test('styles the shared rights footer for narrow screens and print', async () => {
  const css = await readFile(SITE_SHELL_CSS_URL, 'utf8');

  assert.match(css, /\.site-footer\s*\{[\s\S]*?border-top:/u);
  assert.match(css, /\.site-footer__brand\s*\{[\s\S]*?min-height:\s*44px;/u);
  assert.match(css, /\.site-footer__rights\s*\{[\s\S]*?min-height:\s*44px;/u);
  assert.match(
    css,
    /@media \(max-width:\s*760px\)[\s\S]*?\.site-footer__legal\s*\{[\s\S]*?text-align:\s*left;/u,
  );
  assert.match(css, /@media print[\s\S]*?\.site-footer\s*\{[\s\S]*?display:\s*none/u);
});

test('records the source of the Urashima site symbol', async () => {
  const metadata = JSON.parse(
    await readFile(path.join(projectRoot, 'site/favicon.source.json'), 'utf8'),
  );

  assert.equal(metadata.sourceName, 'Urashima-walk-1');
  assert.equal(metadata.sourceRepository, 'kubohiroya/turbowarp-kamishibai-samples');
  assert.equal(
    metadata.sourcePath,
    'stories/urashima/assets/images/9a8cf053f6169ea9b530a852ab62c5a0.png',
  );
  assert.equal(
    metadata.sourceSha256,
    '617bdabd94e214551ce06b32acc67e5fb3eeb77b84e1c56b9a445f79e79f2919',
  );
  assert.equal(metadata.license, 'MPL-2.0');
  assert.equal(metadata.derivedAsset, 'favicon.png');
});

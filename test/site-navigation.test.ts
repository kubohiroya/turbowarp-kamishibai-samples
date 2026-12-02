import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {test} from 'vitest';
import {SITE_SHELL_CSS_URL} from '@kubohiroya/turbowarp-kamishibai-site-navigation';
import {fileURLToPath} from 'node:url';
import {renderRootIndex} from '../scripts/catalog-render.ts';
import {readWorksCatalog} from '../scripts/works-catalog.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

test('the catalog retains native navigation without Plus header injection', async () => {
  const catalog = await readWorksCatalog(path.join(projectRoot, 'site/works.json'));
  const html = renderRootIndex(
    {urashimaWeb: true, urashimaDsl4Web: true, myUrashimaDsl4Web: true},
    catalog,
  );
  assert.match(html, /<header class="site-header">/u);
  assert(/<footer class="site-footer"(?:\s|>)/u.test(html), "Native catalog footer is missing.");
  assert.doesNotMatch(html, /turbowarp-plus-(?:site-header|header)/u);
  assert.match(html, /data-work-id="lighthouse"/u);
  assert.match(html, /data-work-id="tutorial-earthquake-safety"/u);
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

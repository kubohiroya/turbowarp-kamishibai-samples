import assert from 'node:assert/strict';
import {test} from 'vitest';
import {readWorksCatalog} from '../scripts/works-catalog.ts';
import {validateWorkDelivery, workDelivery} from '../scripts/work-delivery.ts';
import {renderRootIndex} from '../scripts/catalog-render.ts';
import {independentWorkHref} from '../scripts/independent-work-pages.ts';

test('links to the work’s independent play, edit and download formats', async () => {
  const catalog = await readWorksCatalog('site/works.json');
  const html = renderRootIndex(catalog);
  for (const id of ['urashima', 'urashima-dsl32', 'my-urashima', 'manju-kowai', 'tutorial-earthquake-safety']) {
    const work = catalog.works.find((entry) => entry.id === (id === 'urashima-dsl32' ? 'urashima' : id))!;
    const row = id === 'urashima-dsl32'
      ? workDelivery(work)?.find(({script}) => script.format === 'dsl32-txt')
      : undefined;
    const card = html.match(new RegExp(`<article[^>]*data-work-id="${id}"[^>]*>[\\s\\S]*?<\\/article>`, 'u'))?.[0];
    assert(card, id);
    const actions = Object.fromEntries([...card.matchAll(
      /<a[^>]*data-work-action="(play|edit|download)"[^>]*href="([^"]+)"/gu,
    )].map(([, action, href]) => [action, href!.replaceAll('&amp;', '&')]));
    const player = row?.web ?? work.artifacts?.html.href;
    const project = row?.sb3 ?? work.artifacts?.['sb3-blocks'].href;
    assert(player && project);
    assert.equal(actions.play, independentWorkHref(player), id);
    assert.equal(actions.download, independentWorkHref(project), id);
    const editor = new URL(actions.edit!);
    assert.equal(editor.searchParams.get('project_url'), actions.download, id);
    assert.equal(editor.searchParams.get('lang'), 'ja');
    assert.equal(editor.searchParams.get('twPlusYamlEditor'), '1');
  }
});

test('lists the workshop block and TXT editions while retaining embedded YAML for Urashima', async () => {
  const catalog = await readWorksCatalog('site/works.json');
  const urashima = catalog.works.find(({id}) => id === 'urashima')!;
  const urashimaYaml = workDelivery(urashima)!.find(({script}) => script.format === 'dsl4-yaml');
  assert.equal(urashimaYaml?.script.mode, 'embedded');
  assert.equal(urashimaYaml?.sb3, 'stories/urashima/urashima-4.0.sb3');
  assert.equal(urashimaYaml?.web, 'stories/urashima/web-4.0/');

  const work = catalog.works.find(({id}) => id === 'my-urashima')!;
  const rows = workDelivery(work)!;
  assert.deepEqual(rows.map(({script}) => script.format), ['dsl4-blocks', 'dsl32-txt']);
  assert.equal(rows[0]?.script.mode, 'embedded');
  assert.equal(rows[0]?.web, work.artifacts?.html.href);
  assert.equal(rows[0]?.web, 'stories/my-urashima/web-blocks-4.0/');
  assert.equal(rows[1]?.source, 'stories/my-urashima/my-urashima.txt');
  for (const name of ['my-urashima.k4.yml', 'my-urashima-4.0.sb3', 'web-4.0/']) {
    assert(!JSON.stringify(work).includes(`stories/my-urashima/${name}`), name);
  }
  const card = renderRootIndex(catalog).match(/<article[^>]*data-work-id="my-urashima"[^>]*>[\s\S]*?<\/article>/u)?.[0];
  assert(card);
  assert.match(card, /DSL 4\.0のブロック台本版と、DSL 3\.2の作業用SB3・TXT台本/u);
});

test('rejects undeclared artifacts, external block scripts, and another configuration Web build', async () => {
  const work = (await readWorksCatalog('site/works.json')).works.find(({id}) => id === 'my-urashima')!;
  const original = workDelivery(work)!;
  const badArtifact = structuredClone(original);
  badArtifact[0]!.sb3 = 'stories/my-urashima/not-built.sb3';
  assert.throws(() => validateWorkDelivery(badArtifact, work), /unknown SB3/u);
  const badScript = structuredClone(original);
  badScript[0]!.script.mode = 'external';
  assert.throws(() => validateWorkDelivery(badScript, work), /Block scripts must be embedded/u);
  const badWeb = structuredClone(original);
  badWeb[1]!.web = original[0]!.web;
  assert.throws(() => validateWorkDelivery(badWeb, work), /each delivery row needs its own Web build/u);
});

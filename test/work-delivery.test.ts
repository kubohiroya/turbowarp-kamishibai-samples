import assert from 'node:assert/strict';
import {test} from 'vitest';
import {readWorksCatalog} from '../scripts/works-catalog.ts';
import {validateWorkDelivery, workDelivery} from '../scripts/work-delivery.ts';
import {renderRootIndex} from '../scripts/catalog-render.ts';
import {independentWorkHref} from '../scripts/independent-work-pages.ts';

test('links to the work’s independent play, edit and download formats', async () => {
  const catalog = await readWorksCatalog('site/works.json');
  const html = renderRootIndex({urashimaWeb: true, urashimaDsl4Web: true, myUrashimaDsl4Web: true}, catalog);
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

test('keeps external workshop YAML distinct from the embedded story Web build', async () => {
  const catalog = await readWorksCatalog('site/works.json');
  for (const id of ['urashima', 'my-urashima']) {
    const work = catalog.works.find((entry) => entry.id === id)!;
    const rows = workDelivery(work)!;
    const yaml = rows.find(({script}) => script.format === 'dsl4-yaml')!;
    const blocks = rows.find(({script}) => script.format === 'dsl4-blocks')!;
    assert.equal(yaml.script.mode, id === 'my-urashima' ? 'external' : 'embedded');
    assert.equal(yaml.sb3, `stories/${id}/${id}-4.0.sb3`);
    assert.equal(yaml.web, `stories/${id}/web-4.0/`);
    assert.equal(blocks.script.mode, 'embedded');
    assert.equal(blocks.web, id === 'my-urashima' ? 'stories/my-urashima/web-blocks-4.0/' : undefined);
    assert.equal(work.artifacts?.html.href, blocks.web ?? yaml.web);
    assert(blocks.assets.length >= 2);
  }
});

test('rejects undeclared artifacts, external block scripts, and another configuration Web build', async () => {
  const work = (await readWorksCatalog('site/works.json')).works.find(({id}) => id === 'my-urashima')!;
  const original = workDelivery(work)!;
  const badArtifact = structuredClone(original);
  badArtifact[0]!.sb3 = 'stories/my-urashima/not-built.sb3';
  assert.throws(() => validateWorkDelivery(badArtifact, work), /unknown SB3/u);
  const badScript = structuredClone(original);
  badScript[1]!.script.mode = 'external';
  assert.throws(() => validateWorkDelivery(badScript, work), /Block scripts must be embedded/u);
  const badWeb = structuredClone(original);
  badWeb[1]!.web = original[0]!.web;
  assert.throws(() => validateWorkDelivery(badWeb, work), /each delivery row needs its own Web build/u);
});

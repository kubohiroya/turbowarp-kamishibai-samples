import {tekonaPackageRoot} from '@kubohiroya/turbowarp-kamishibai-samples-tekona';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {describe, expect, it} from 'vitest';
import {parse} from 'yaml';

const read = (name: string) => readFile(tekonaPackageRoot + name, 'utf8');
const require = createRequire(import.meta.url);
const {layers} = require(tekonaPackageRoot + 'resources/tekona-workshop/art-versions/v4-detailed-acting/generator/ambient.cjs');

describe('Tekona ambient presentation', () => {
  it('uses an evening inlet for the stork while preserving all nine takeoff frames', async () => {
    const story = parse(await read('stories/tekona/tekona.k4.yml'));
    const manifest = parse(await read('stories/tekona/project-assets-dsl4.yml'));
    expect(story.scenes.avant.find((a: any) => a.stage).stage).toBe('AvantDusk');
    const image = await read('stories/tekona/' + manifest.assets.AvantDusk.file);
    expect(image).toBe(require(tekonaPackageRoot + 'resources/tekona-workshop/art-versions/v4-detailed-acting/generator/avant-dusk.cjs').scene());
    expect(image).toBe(await read('resources/tekona-workshop/art-versions/v4-detailed-acting/assets/avant-dusk.svg'));
    expect(image).not.toMatch(/NaN|undefined|Infinity/);
    expect(story.scenes.avant.filter((a: any) => a['Stork.show'] || a['Stork.setSkin'])).toHaveLength(9);
  });

  it('uses a complete dedicated family scene for the defender history and retains the proposal at the well', async () => {
    const story = parse(await read('stories/tekona/tekona.k4.yml'));
    const manifest = parse(await read('stories/tekona/project-assets-dsl4.yml'));
    const actions = story.scenes.sakimori.actions;
    // The proposal at the well happens at dusk before departure: the well scene under the farewell sky.
    expect(actions.filter((a: any) => a.stage).map((a: any) => a.stage)).toEqual(['SakimoriDeparture', 'MamaWellDusk']);
    const dusk = await read('stories/tekona/' + manifest.assets.MamaWellDusk.file);
    expect(dusk).not.toMatch(/NaN|undefined|Infinity/);
    expect(dusk).toBe(await read('resources/tekona-workshop/art-versions/v4-detailed-acting/assets/ambient/mama-well-dusk-still.svg'));
    for (const color of ['#272e43', '#4c465f', '#7e5e69', '#8c716a']) expect(dusk).toContain(color);
    expect(story.scenes.miyako.actions.filter((a: any) => a.stage).map((a: any) => a.stage)).toContain('MamaWell');
    // The reeds in front of the dusk well are dusk-coloured too; the other suitors keep the daytime reeds.
    const reeds = actions.find((a: any) => a['Reeds1.loop'])['Reeds1.loop'].steps.map((a: any) => a.skin);
    expect(reeds).toEqual(Array.from({length: 16}, (_, i) => `mama-well-dusk-reeds-${String(i + 1).padStart(2, '0')}`));
    for (const skin of reeds) expect(await read('stories/tekona/' + manifest.assets[skin].file)).toBe(
      await read('resources/tekona-workshop/art-versions/v4-detailed-acting/assets/' + manifest.assets[skin].file.replace('assets/', '')));
    expect(JSON.stringify(story.scenes.miyako.actions)).toContain('mama-well-reeds-01');
    const svg = await read('stories/tekona/' + manifest.assets.SakimoriDeparture.file);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(svg).toContain('<title>sakimori-departure</title>');
    expect(svg).toContain('data-character-face="elder"');
    const module = require(tekonaPackageRoot + 'resources/tekona-workshop/art-versions/v4-detailed-acting/generator/sakimori-departure.cjs');
    expect(svg).toBe(module.scene());
    expect(svg).toBe(await read('resources/tekona-workshop/art-versions/v4-detailed-acting/assets/sakimori-departure.svg'));
    const text = actions.filter((a: any) => a['Narration.setText']).map((a: any) => a['Narration.setText'].text).join('\n');
    expect(text).toContain('原則として三年');
    expect(text).toContain('この三年に含まれませんでした');
    expect(text).toContain('難波まで');
    const loop = actions.find((a: any) => a['Farewell.loop'])['Farewell.loop'].steps;
    expect(loop).toHaveLength(16);
    const frames = await Promise.all(loop.map((a: any) => read('stories/tekona/'+manifest.assets[a.skin].file)));
    expect(new Set(frames).size).toBe(16);
    for (const frame of frames) expect(frame).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('shows only Tekona and the fisherman on the beach in the fisherman scene', async () => {
    const story = parse(await read('stories/tekona/tekona.k4.yml'));
    const manifest = parse(await read('stories/tekona/project-assets-dsl4.yml'));
    const stages = (scene: string) => story.scenes[scene].actions.filter((a: any) => a.stage).map((a: any) => a.stage);
    expect(stages('ryoshi')).toEqual(['HamaEmpty']);
    expect(JSON.stringify(story.scenes)).toContain('"stage":"Hama"');
    const empty = await read('stories/tekona/' + manifest.assets.HamaEmpty.file);
    const full = await read('stories/tekona/' + manifest.assets.Hama.file);
    expect(empty).toBe(await read('resources/tekona-workshop/art-versions/v4-detailed-acting/assets/ambient/hama-empty-still.svg'));
    // The full beach has five people; the empty one keeps the scenery and drops every figure.
    const figures = (svg: string) => (svg.match(/translate\(-120 -334\)/g) ?? []).length;
    expect(figures(full)).toBe(5);
    expect(figures(empty)).toBe(0);
  });

  it('extracts complete nested layers without taking their neighbouring scenery', () => {
    const svg = '<g><path/><g data-ambient="reeds" data-pivot-x="20" data-pivot-y="360"><g><path/></g></g><circle/></g>';
    const result = layers(svg);
    expect(result).toHaveLength(1);
    expect(result[0].pivot).toEqual([20, 360]);
    expect(result[0].svg).toBe('<g data-ambient="reeds" data-pivot-x="20" data-pivot-y="360"><g><path/></g></g>');
    expect(() => layers('<g>')).toThrow('Unclosed');
  });

  it('starts seamless native reed loops and clears both layers at each stage change', async () => {
    const story = parse(await read('stories/tekona/tekona.k4.yml'));
    const manifest = parse(await read('stories/tekona/project-assets-dsl4.yml'));
    const index = JSON.parse(await read('stories/tekona/assets/ambient/index.json'));
    const aliases: Record<string, string> = {Aki:'aki', Hama:'hama', Haru:'haru', InletSunset:'inlet-sunset', Kame:'kame', MamaWell:'mama-well', Natsu:'natsu', Ryo:'ryo', TitleCardWind:'title-card', Tsugihashi:'tsugihashi', Uma:'uma', Yoake:'yoake', Yugure:'yugure'};
    for (const scene of Object.values(story.scenes) as any[]) {
      const actions: any[] = Array.isArray(scene) ? scene : scene.actions;
      for (let i = 0; i < actions.length; i++) if (actions[i].stage) {
        const prefix = actions.slice(Math.max(0, i - 12), i);
        for (const actor of ['Reeds1', 'Storm', 'Farewell']) {
          expect(prefix.some(a => a[actor+'.show']?.skin === ({Storm:'StormBlank', Reeds1:'WindBlank', Farewell:'FarewellBlank'} as Record<string,string>)[actor])).toBe(true);
          expect(prefix.some(a => a[actor+'.hide'])).toBe(true);
        }
        const nextStage = actions.findIndex((a, j) => j > i && a.stage);
        const segment = actions.slice(i, nextStage < 0 ? undefined : nextStage);
        const name = aliases[actions[i].stage];
        if (name && index[name].reeds.length) {
          const loop = segment.find(a => a['Reeds1.loop'])?.['Reeds1.loop'];
          expect(loop?.steps).toHaveLength(16);
          for (const step of loop.steps) {
            const asset = manifest.assets[step.skin];
            expect(asset.target).toBe('Reeds1');
            const svg = await read('stories/tekona/'+asset.file);
            expect(svg).toContain('skewX(');
            expect(svg).not.toContain('<animate');
          }
        }
        if (name && index[name].birds) {
          const tracks = segment.flatMap(a => a['AmbientBirds.animate'] ? [a['AmbientBirds.animate']] : []);
          expect(tracks.some(a => a.to.x === 18 && a.easing === 'easeInOut')).toBe(true);
          expect(tracks.some(a => a.to.y === 6 && a.easing === 'easeInOut')).toBe(true);
          expect(await read('stories/tekona/'+manifest.assets[actions[i].stage].file)).not.toContain('data-ambient="birds"');
        }
      }
    }
    const storm = story.scenes.quarrel.find((a: any) => a['Storm.loop'])['Storm.loop'].steps;
    expect(storm).toHaveLength(16);
    const frames = await Promise.all(storm.map((s: any) => read('stories/tekona/'+manifest.assets[s.skin].file)));
    expect(new Set(frames).size).toBe(16);
    expect(frames.filter(s => s.includes('M350 46'))).toHaveLength(2);
  });
});

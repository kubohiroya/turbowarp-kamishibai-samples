import {tekonaStoryRoot} from 'turbowarp-kamishibai-samples-tekona';
import {readFile} from 'node:fs/promises';

import {describe, expect, it} from 'vitest';
import {parse} from 'yaml';

import {tekonaSourceModules} from 'turbowarp-kamishibai-samples-tekona/source-modules';
import {composeSlots, placeholderModelUrl} from 'turbowarp-kamishibai-samples-tekona/compose-participants';

const source = await readFile(tekonaStoryRoot + 'tekona.k4.yml', 'utf8');

const isAssetModule = (filename: string) => filename.startsWith('assets-');

describe('Tekona internal asset and scene documents', () => {
  for (const slots of [0, 20]) {
    it(`retains scene order, false pose guards and definitions with ${slots} participant slots`, () => {
      const input = slots ? composeSlots(source, slots, {modelUrl: placeholderModelUrl}) : source;
      const original = parse(input);
      const files = tekonaSourceModules(input, undefined, {}, {splitAssets: true});
      const root = parse(files['tekona.k4.yml']);
      const assetFiles = root.include.filter(isAssetModule);
      const sceneFiles = root.include.filter((file: string) => !isAssetModule(file));
      expect(root.assets).toBeUndefined();
      expect(root.scenes).toBeUndefined();
      expect(root.invalidate).toBeUndefined();
      expect(root.include).toEqual([...assetFiles, ...sceneFiles]);
      expect(sceneFiles).toEqual(Object.keys(original.scenes).map((scene) => `${scene}.k4.yml`));
      // The published App can load up to 64 source documents, including the root.
      expect(Object.keys(files).length).toBeLessThanOrEqual(64);
      const assetEntries = assetFiles.flatMap((file: string) => {
        const module = parse(files[file]);
        expect(Object.keys(module)).toEqual(['assets']);
        return Object.entries(module.assets);
      });
      expect(assetEntries).toHaveLength(Object.keys(original.assets).length);
      const assets = Object.fromEntries(assetEntries);
      expect(assets).toEqual(original.assets);
      const scenes = Object.fromEntries(sceneFiles.flatMap((file: string) => {
        const module = parse(files[file]);
        expect(Object.keys(module)).toEqual(['scenes']);
        expect(Object.keys(module.scenes)).toHaveLength(1);
        return Object.entries(module.scenes);
      }));
      const {include: _, ...definitions} = root;
      expect({...definitions, assets, scenes}).toEqual(original);
      expect(scenes.sato).toEqual(original.scenes.sato);
      expect((scenes.sato as any).actions.filter((a: any) => a.invalidate).map((a: any) => a.invalidate.condition))
        .toEqual([false, false]);
    });
  }

  it('keeps asset references and numbered costume families in separate named modules', () => {
    const files = tekonaSourceModules(source, undefined, {}, {splitAssets: true});
    expect(parse(files['assets-images.k4.yml']).assets.DialogueNextA.file).toBe('assets/dialogue/next-a.svg');
    expect(parse(files['assets-backdrops.k4.yml']).assets.TitleCard).toBe('backdrop');
    const {assets} = parse(files['assets-motion-mama-well-reeds.k4.yml']);
    expect(Object.keys(assets)).toEqual(Array.from({length: 16}, (_, index) =>
      `mama-well-reeds-${String(index + 1).padStart(2, '0')}`));
    expect(parse(files['assets-motion-mama-well-dusk-reeds.k4.yml']).assets['mama-well-dusk-reeds-01'])
      .toBe('costume:Reeds1');
    expect(parse(files['assets-recognition-models.k4.yml']).assets.SatoPose.kind).toBe('recognitionModel');
  });

  it('keeps the original asset definitions in the YAML player entry by default', () => {
    const files = tekonaSourceModules(source);
    expect(Object.keys(files).some(isAssetModule)).toBe(false);
    expect(parse(files['tekona.k4.yml']).assets).toEqual(parse(source).assets);
  });
});

const config = JSON.parse(
  await readFile(tekonaStoryRoot + 'workshop.config.json', 'utf8'),
) as {sceneSwitches: Record<string, string>};

describe('Tekona suitors switched by story constants', () => {
  it('keeps each switched scene behind an invalidate on its constant, placed after the scene before it', () => {
    const original = parse(source);
    const files = tekonaSourceModules(source, 'tekona.k4.yml', config.sceneSwitches, {splitAssets: true});
    const root = parse(files['tekona.k4.yml']);
    const order = Object.keys(original.scenes);
    const switched = Object.keys(config.sceneSwitches);
    expect(root.include.filter((file: string) => !isAssetModule(file))).toEqual(
      order.filter((scene) => !switched.includes(scene)).map((scene) => `${scene}.k4.yml`),
    );
    expect(root.invalidate).toEqual(
      switched
        .sort((a, b) => order.indexOf(a) - order.indexOf(b))
        .map((scene) => {
          const before = order.slice(0, order.indexOf(scene)).filter((s) => !switched.includes(s)).at(-1);
          return {
            condition: {constant: config.sceneSwitches[scene]},
            after: `${before}.k4.yml`,
            then: {include: [`${scene}.k4.yml`]},
          };
        }),
    );
    for (const [scene, constant] of Object.entries(config.sceneSwitches)) {
      expect(original.constants[constant]).toBe(false);
      expect(Object.keys(files)).toContain(`${scene}.k4.yml`);
      const guards = JSON.stringify(original.scenes[scene]);
      expect(guards.split(`{"constant":"${constant}"}`).length - 1).toBe(2);
    }
  });
});

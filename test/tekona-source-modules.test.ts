import {tekonaStoryRoot} from '@kubohiroya/turbowarp-kamishibai-samples-tekona';
import {readFile} from 'node:fs/promises';

import {describe, expect, it} from 'vitest';
import {parse} from 'yaml';

import {tekonaSourceModules} from '@kubohiroya/turbowarp-kamishibai-samples-tekona/source-modules';
import {composeSlots, placeholderModelUrl} from '@kubohiroya/turbowarp-kamishibai-samples-tekona/compose-participants';

const source = await readFile(tekonaStoryRoot + 'tekona.k4.yml', 'utf8');

describe('Tekona internal scene documents', () => {
  for (const slots of [0, 20]) {
    it(`retains scene order, false pose guards and definitions with ${slots} participant slots`, () => {
      const input = slots ? composeSlots(source, slots, {modelUrl: placeholderModelUrl}) : source;
      const original = parse(input);
      const files = tekonaSourceModules(input);
      const root = parse(files['tekona.k4.yml']);
      expect(Object.keys(files)).toHaveLength(23 + slots);
      expect(root.scenes).toBeUndefined();
      expect(root.include).toEqual(Object.keys(original.scenes).map((scene) => `${scene}.k4.yml`));
      expect(root.invalidate).toBeUndefined();
      const scenes = Object.fromEntries(root.include.flatMap((file: string) => {
        const module = parse(files[file]);
        expect(Object.keys(module)).toEqual(['scenes']);
        expect(Object.keys(module.scenes)).toHaveLength(1);
        return Object.entries(module.scenes);
      }));
      const {include: _, ...definitions} = root;
      expect({...definitions, scenes}).toEqual(original);
      expect(scenes.sato).toEqual(original.scenes.sato);
      expect((scenes.sato as any).actions.filter((a: any) => a.invalidate).map((a: any) => a.invalidate.condition))
        .toEqual([false, false]);
    });
  }
});

const config = JSON.parse(
  await readFile(tekonaStoryRoot + 'workshop.config.json', 'utf8'),
) as {sceneSwitches: Record<string, string>};

describe('Tekona suitors switched by story constants', () => {
  it('keeps each switched scene behind an invalidate on its constant, placed after the scene before it', () => {
    const original = parse(source);
    const files = tekonaSourceModules(source, 'tekona.k4.yml', config.sceneSwitches);
    const root = parse(files['tekona.k4.yml']);
    const order = Object.keys(original.scenes);
    const switched = Object.keys(config.sceneSwitches);
    expect(root.include).toEqual(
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

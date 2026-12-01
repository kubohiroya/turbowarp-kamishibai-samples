import assert from 'node:assert/strict';
import {parse, stringify} from 'yaml';

import type {Dsl4Story} from './dsl4.ts';

export const workshopPoseCounts = [2, 3, 4] as const;
export type WorkshopPoseCount = (typeof workshopPoseCounts)[number];
export const myUrashimaDialogueFrames = ['next-a.svg', 'next-b.svg'] as const;

/** Add image-backed cues to the bundled editions derived from the single-file workshop source. */
export function createMyUrashimaDialogueSource(source: string): string {
  const story = parse(source) as Dsl4Story;
  assert(story.assets && story.scenes);
  const frames = ['DialogueNextA', 'DialogueNextB'];
  for (const [index, id] of frames.entries()) {
    story.assets[id] = {kind: 'image', file: myUrashimaDialogueFrames[index]};
  }
  story.bubbleStyles = {
    Dialogue: {
      textStyle: 'default',
      visualStyle: 'NORMAL',
      textLocale: 'ja',
      reveal: {unit: 'CHARACTER', layout: 'RESERVED', intervalSeconds: 0.035},
      continueIndicator: {frames, frameIntervalSeconds: 0.24},
    },
    Thought: {styles: ['Dialogue'], visualStyle: 'THINKING'},
  };
  function apply(value: unknown) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (child && typeof child === 'object' && /\.(?:say|think)$/u.test(key)) {
        const speech = child as {text?: unknown; styles?: string[]; waitFor?: string};
        if (speech.text) {
          speech.styles = [key.endsWith('.think') ? 'Thought' : 'Dialogue'];
          speech.waitFor = 'advance';
        }
      } else {
        apply(child);
      }
    }
  }
  apply(story.scenes);
  return stringify(story, {lineWidth: 0});
}

/** Enable one existing workshop choice without introducing a second script template. */
export function createMyUrashimaPoseVariant(source: string, poseCount: WorkshopPoseCount): string {
  assert(workshopPoseCounts.includes(poseCount), 'The workshop supports 2, 3, or 4 poses.');
  const candidates = source.match(/^#      - Princess\.pose:.*$/gmu) ?? [];
  assert.equal(candidates.length, 3, 'Exactly three workshop pose candidates are required.');
  const lines = [
    ...Array.from({length: poseCount}, (_, i) => `#  p${i + 1}: costume:Princess`),
    candidates[poseCount - 2]!,
  ];
  let variant = source;
  for (const line of lines) {
    const parts = variant.split(line);
    assert.equal(parts.length, 2, `Workshop candidate must occur exactly once: ${line}`);
    variant = parts[0] + line.slice(1) + parts[1];
  }
  assert.equal((variant.match(/^  p[1-4]: costume:Princess$/gmu) ?? []).length, poseCount);
  assert.equal((variant.match(/^      - Princess\.pose:/gmu) ?? []).length, 1);
  return variant;
}

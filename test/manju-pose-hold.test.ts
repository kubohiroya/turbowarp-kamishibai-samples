import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {test} from 'vitest';

const {createPoseHold} = createRequire(import.meta.url)('../stories/manju-kowai/source/pose/gestures.mjs') as {
  createPoseHold(expected: string): (predictions: {className: string; probability: number}[], now: number) => boolean;
};

const prediction = (target: number, other: number) => [
  {className: 'Matsu', probability: target},
  {className: 'Other', probability: other},
];

test('holds an above-threshold target for 300 ms before passing', () => {
  const hold = createPoseHold('Matsu');
  assert.equal(hold(prediction(.60, .40), 0), false);
  assert.equal(hold(prediction(.90, .10), 299), false);
  assert.equal(hold(prediction(.60, .40), 300), true);
});

test('resets when the score drops or a different class leads', () => {
  const hold = createPoseHold('Matsu');
  assert.equal(hold(prediction(.92, .08), 0), false);
  assert.equal(hold(prediction(.59, .41), 299), false);
  assert.equal(hold(prediction(.68, .32), 300), false);
  assert.equal(hold(prediction(.18, .82), 599), false);
  assert.equal(hold(prediction(.75, .25), 600), false);
  assert.equal(hold(prediction(.75, .25), 899), false);
  assert.equal(hold(prediction(.75, .25), 900), true);
});

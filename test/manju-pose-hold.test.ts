import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {test} from 'vitest';

type Prediction = {className: string; probability: number};
type Pose = {keypoints: {part: string; score: number; position: {x: number; y: number}}[]};

const {createGestureRecognizer, createPoseAttempt, createPoseHold} =
  createRequire(import.meta.url)('../stories/manju-kowai/source/pose/gestures.mjs') as {
    createGestureRecognizer(actor: string): (pose: Pose, now: number) => boolean;
    createPoseAttempt(expected: string): (predictions: Prediction[], motionDetected: boolean, now: number) =>
      {recognized: boolean; motionDetected: boolean};
    createPoseHold(expected: string): (predictions: Prediction[], now: number) => boolean;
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

test('keeps a recently completed motion as feedback while classifier confidence changes', () => {
  const attempt = createPoseAttempt('Matsu');
  assert.deepEqual(attempt(prediction(.68, .32), true, 0), {recognized: false, motionDetected: true});
  assert.deepEqual(attempt(prediction(.71, .29), false, 300), {recognized: true, motionDetected: true});
  assert.deepEqual(attempt(prediction(.39, .61), false, 400), {recognized: false, motionDetected: true});
  assert.deepEqual(attempt(prediction(.75, .25), false, 1201), {recognized: false, motionDetected: false});
  assert.deepEqual(attempt(prediction(.75, .25), false, 1501), {recognized: true, motionDetected: false});
});

test('recognizes a held class when the skeleton never confirms motion', () => {
  const attempt = createPoseAttempt('Matsu');
  assert.deepEqual(attempt(prediction(.60, .40), false, 0), {recognized: false, motionDetected: false});
  assert.deepEqual(attempt(prediction(.60, .40), false, 299), {recognized: false, motionDetected: false});
  assert.deepEqual(attempt(prediction(.60, .40), false, 300), {recognized: true, motionDetected: false});
});

function pose(points: Record<string, [number, number]>): Pose {
  return {
    keypoints: Object.entries({
      leftShoulder: [160, 200],
      rightShoulder: [240, 200],
      ...points,
    }).map(([part, [x, y]]) => ({part, score: .98, position: {x, y}})),
  };
}

test('accepts a level forearm covering the mouth', () => {
  const recognize = createGestureRecognizer('Matsu');
  const covered = pose({nose: [200, 150], rightWrist: [209, 161], rightElbow: [248, 161]});
  assert.equal(recognize(covered, 0), false);
  assert.equal(recognize(covered, 300), true);
});

test('catches a quick overhead sweep from the frame the other hand reaches the neck', () => {
  const recognize = createGestureRecognizer('Hachi');
  const frame = (x: number) => pose({leftEye: [191, 145], leftWrist: [197, 174], rightWrist: [x, 114]});
  assert.equal(recognize(frame(209), 0), false);
  assert.equal(recognize(frame(221), 90), false);
  assert.equal(recognize(frame(235), 185), true);
});

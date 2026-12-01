import {readFileSync} from 'node:fs';

export const imaginationCuts = JSON.parse(readFileSync(new URL('./imagination-cuts.json', import.meta.url), 'utf8'));
export const imaginationBackdrop = {
  actor: 'ImagineBackdrop',
  name: 'ImagineGradient',
  file: 'assets/imagination/gradient.jpg',
};
export const imaginationActor = 'ImagineFigure';
export const imaginationFrameName = (subject, frame) => `Imagine${subject[0].toUpperCase()}${subject.slice(1)}${frame}`;
export const imaginationFrames = Object.entries(imaginationCuts).flatMap(([subject, sequence]) =>
  [...new Set(sequence.map(([frame]) => frame))].map(frame => ({
    actor: imaginationActor,
    name: imaginationFrameName(subject, frame),
    file: `assets/imagination/${subject}-${frame}.png`,
  })),
);

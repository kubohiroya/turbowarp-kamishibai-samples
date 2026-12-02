import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import musicCredit from './music-credit.json' with {type: 'json'};

const inputs = process.argv.slice(2);
if (inputs.length !== musicCredit.tracks.length) {
  throw new Error('Usage: node prepare-music.mjs NATURE.mp3 SOUNDSCAPE.mp3');
}
for (const [index, track] of musicCredit.tracks.entries()) {
  const input = inputs[index];
  const sha256 = createHash('sha256').update(readFileSync(input)).digest('hex');
  if (sha256 !== track.sourceSha256) throw new Error(`The input for ${track.title} does not match the recorded Pixabay download.`);
  const output = path.join(import.meta.dirname, track.file);
  mkdirSync(path.dirname(output), {recursive: true});
  execFileSync('ffmpeg', [
    '-nostdin', '-y', '-v', 'error', '-ss', String(track.start), '-i', input,
    '-t', String(track.seconds), '-map', '0:a:0', '-map_metadata', '-1',
    '-af', `afade=t=in:d=0.05,afade=t=out:st=${track.seconds - 0.12}:d=0.12`,
    '-c:a', 'libmp3lame', '-b:a', '128k', output,
  ], {stdio: 'inherit'});
}

import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import musicCredit from './music-credit.json' with {type: 'json'};

const [input] = process.argv.slice(2);
if (!input) throw new Error('Usage: node prepare-music.mjs ORIGINAL.mp3');

const sha256 = createHash('sha256').update(readFileSync(input)).digest('hex');
if (sha256 !== musicCredit.sourceSha256) {
  throw new Error('The audio file does not match the Pixabay download recorded in music-credit.json.');
}

const {file, start, seconds} = musicCredit.loop;
const output = path.join(import.meta.dirname, file);
mkdirSync(path.dirname(output), {recursive: true});
execFileSync('ffmpeg', [
  '-nostdin', '-y', '-v', 'error', '-ss', String(start), '-i', input,
  '-t', String(seconds), '-map', '0:a:0', '-map_metadata', '-1',
  '-af', `afade=t=in:d=0.05,afade=t=out:st=${seconds - 0.12}:d=0.12`,
  '-c:a', 'libmp3lame', '-b:a', '128k', output,
], {stdio: 'inherit'});

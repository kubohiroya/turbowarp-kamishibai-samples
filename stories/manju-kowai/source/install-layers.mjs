import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';
import {imaginationBackdrop, imaginationFrames} from './imagination-assets.mjs';
import {installPoseSupport} from './pose/install.mjs';
import {wallShadowLayer} from './wall-shadows.mjs';
import {installLoopedMusic} from './install-looped-music.mjs';
import musicCredit from './music-credit.json' with {type: 'json'};

const root = import.meta.dirname;

export const layerBackdropName = scene => scene.asset + 'Layered';
export const layerCostumeName = (scene, actor) => actor + scene.asset;

export function pngSize(bytes) {
  if (bytes.length < 26 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a') {
    throw new TypeError('Expected a PNG layer');
  }
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function setCostume(archive, target, name, file, dataFormat, dimensions) {
  const bytes = readFileSync(path.join(root, file));
  const [width, height] = dimensions ?? pngSize(bytes);
  const assetId = createHash('md5').update(bytes).digest('hex');
  const md5ext = assetId + '.' + dataFormat;
  archive[md5ext] = bytes;
  const costume = {name, assetId, md5ext, dataFormat, bitmapResolution: 2,
    rotationCenterX: width / 2, rotationCenterY: height / 2};
  const index = target.costumes.findIndex(existing => existing.name === name);
  if (index === -1) target.costumes.push(costume);
  else target.costumes[index] = costume;
}

export function installLayers(archive, project) {
  installPoseSupport(project);
  installLoopedMusic(archive, project, [{
    actor: 'ManjuMusic', title: musicCredit.title, file: path.join(root, musicCredit.loop.file),
    duration: musicCredit.loop.seconds, volume: 26, start: 'manjuMusicStart',
    stops: [{event: 'manjuMusicFinish', seconds: 0.8, stopAll: true}],
  }]);
  const scenes = JSON.parse(readFileSync(path.join(root, 'story-text.json'), 'utf8'));
  const layout = JSON.parse(readFileSync(path.join(root, 'layer-layout.json'), 'utf8'));
  const stage = project.targets.find(target => target.isStage);
  const actors = new Map(project.targets.filter(target => !target.isStage).map(target => [target.name, target]));
  const overlays = [{actor: 'TransitionOverlay', name: 'FadeBlack', file: 'assets/subtitles/blackout.png'},
    imaginationBackdrop, ...imaginationFrames,
    ...scenes.flatMap(scene => {
      const shadow = wallShadowLayer(scene, layout[scene.id].folder);
      return shadow ? [{...shadow, name: layerCostumeName(scene, shadow.actor)}] : [];
    })];
  for (const artwork of overlays) {
    let actor = actors.get(artwork.actor);
    if (!actor) {
      const template = actors.get('Voice');
      if (!template) throw new Error('Missing blank TurboWarp sprite: Voice');
      const layerOrder = Math.max(...project.targets.map(target => target.layerOrder ?? 0)) + 1;
      actor = {...structuredClone(template), name: artwork.actor, visible: false, layerOrder};
      project.targets.push(actor);
      actors.set(artwork.actor, actor);
    }
    const format = artwork.file.endsWith('.jpg') ? 'jpg' : 'png';
    setCostume(archive, actor, artwork.name, artwork.file, format, format === 'jpg' ? [960, 720] : undefined);
  }
  for (const scene of scenes) {
    const layer = layout[scene.id];
    setCostume(archive, stage, layerBackdropName(scene),
      'assets/layers/' + layer.folder + '/background.jpg', 'jpg', [960, 720]);
    for (const {actor, file} of layer.layers) {
      const target = actors.get(actor);
      if (!target) throw new Error('Missing TurboWarp sprite: ' + actor);
      setCostume(archive, target, layerCostumeName(scene, actor), file, 'png');
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output || path.resolve(input) === path.resolve(output)) {
    throw new Error('Usage: node install-layers.mjs INPUT.sb3 NEW-OUTPUT.sb3');
  }
  const archive = unzipSync(readFileSync(input));
  const project = JSON.parse(strFromU8(archive['project.json']));
  installLayers(archive, project);
  archive['project.json'] = strToU8(JSON.stringify(project));
  writeFileSync(output, zipSync(archive, {mtime: new Date(1980, 0, 1)}));
}

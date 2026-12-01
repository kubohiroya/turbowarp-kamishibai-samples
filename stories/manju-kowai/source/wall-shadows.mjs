import {execFileSync} from 'node:child_process';
import path from 'node:path';

export const wallShadowActor = 'WallShadows';

const layouts = {
  frights: {
    wall: '0,0 480,0 480,242 246,222 0,241',
    projections: {Kichi:[10,63,123,186,-10], Hachi:[110,31,108,209,-8],
      Kuma:[238,61,109,174,7], Matsu:[354,45,122,202,11]},
  },
  confession: {
    wall: '0,0 355,0 355,147 480,147 480,273 235,258 0,287',
    projections: {Kichi:[0,90,114,177,-11], Hachi:[66,42,108,211,-8],
      Kuma:[155,89,121,164,-6], Matsu:[356,104,115,177,9]},
  },
  prank: {
    wall: '234,0 480,0 480,214 234,202',
    projections: {Hachi:[221,26,67,167,-11], Kuma:[278,59,78,142,-8],
      Kichi:[351,41,105,165,-6], Matsu:[244,137,149,68,-4]},
  },
  discovery: {
    wall: '181,0 480,0 480,251 181,238',
    projections: {Hachi:[173,28,80,176,-9], Kuma:[232,76,85,149,-7],
      Kichi:[286,87,81,143,-7], Matsu:[329,34,133,206,-6]},
  },
  tea: {
    wall: '117,80 480,88 480,277 222,268 117,281',
    projections: {Kichi:[106,115,94,150,-10], Hachi:[144,83,97,184,-8],
      Matsu:[224,110,129,154,7], Kuma:[365,101,119,176,10]},
  },
};

export function wallShadowLayer(scene, folder) {
  return Object.hasOwn(layouts, scene.id)
    ? {actor: wallShadowActor, file: `assets/layers/${folder}/wall-shadows.png`, box: [0,0,480,360]}
    : null;
}

export function renderWallShadows(root, scene, layers, output) {
  const {wall, projections} = layouts[scene.id];
  // Coordinates are authored at the stage's 480 × 360 scale.
  const offset = value => value < 0 ? String(value) : '+' + value;
  const polygon = wall.split(' ').map(point => point.split(',').map(value => Number(value) * 2).join(',')).join(' ');
  const composite = ['-size','960x720','xc:none'];
  for (const [actor, [x,y,width,height,shear]] of Object.entries(projections)) {
    const image = layers.find(layer => layer.actor === actor);
    if (!image) throw new Error(`Missing shadow caster ${actor} in ${scene.id}`);
    composite.push('(', path.join(root, image.file), '-resize', `${width*2}x${height*2}!`,
      '-background','none','-shear',`${shear}x0`,'+repage',
      '-channel','RGB','-fill','black','-colorize','100','+channel',
      '-channel','A','-blur','0x4','-evaluate','multiply','0.22','+channel',')',
      '-geometry',offset(x*2)+offset(y*2),'-compose','over','-composite');
  }
  execFileSync('magick', [...composite,
    '(', '-size','960x720','xc:none','-fill','white','-draw','polygon '+polygon,')',
    '+geometry','-compose','DstIn','-composite',
    '-define','png:color-type=6','-strip',path.join(root, output)]);
}

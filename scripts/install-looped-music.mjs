import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const number = value => [1, [4, String(value)]];
const rate = 44100;

/** Install ordinary Scratch sound scripts that keep playing between DSL scenes. */
export function installLoopedMusic(archive, project, tracks) {
  const stage = project.targets.find(target => target.isStage);
  const template = project.targets.find(target => !target.isStage && target.costumes.length);
  if (!stage || !template) throw new Error('A stage and sprite are needed to install the soundtrack.');
  const broadcast = name => {
    const id = Object.keys(stage.broadcasts).find(key => stage.broadcasts[key] === name) ?? name + 'Broadcast';
    stage.broadcasts[id] = name;
    return id;
  };
  for (const track of tracks) {
    const bytes = readFileSync(track.file);
    const assetId = createHash('md5').update(bytes).digest('hex');
    const md5ext = assetId + '.mp3';
    archive[md5ext] = bytes;
    const blocks = {};
    let next = 0;
    const block = (opcode, inputs = {}, fields = {}, options = {}) => {
      const id = track.actor + 'Block' + ++next;
      blocks[id] = {opcode, inputs, fields, next: null, parent: null, shadow: false, topLevel: false, ...options};
      return id;
    };
    const chain = (parent, children) => {
      for (const child of children) {
        blocks[parent].next = child;
        blocks[child].parent = parent;
        parent = child;
      }
    };
    const nest = (container, key, children) => {
      blocks[container].inputs[key] = [2, children[0]];
      blocks[children[0]].parent = container;
      chain(children[0], children.slice(1));
    };
    let hatIndex = 0;
    const on = (name, children) => {
      const hat = block('event_whenbroadcastreceived', {}, {BROADCAST_OPTION: [name, broadcast(name)]},
        {topLevel: true, x: 35, y: (hatIndex++) * 160 + 35});
      chain(hat, children);
    };
    const volume = value => block('sound_setvolumeto', {VOLUME: number(value)});
    const fade = (from, to, seconds) => {
      const steps = Math.ceil(seconds * 10);
      const repeat = block('control_repeat', {TIMES: number(steps)});
      nest(repeat, 'SUBSTACK', [
        block('sound_changevolumeby', {VOLUME: number((to - from) / steps)}),
        block('control_wait', {DURATION: number(seconds / steps)}),
      ]);
      return [repeat, volume(to)];
    };
    const loopName = track.actor + 'Loop';
    const play = block('sound_playuntildone');
    const menu = block('sound_sounds_menu', {}, {SOUND_MENU: [track.title, null]}, {shadow: true, parent: play});
    blocks[play].inputs.SOUND_MENU = [1, menu];
    const forever = block('control_forever');
    nest(forever, 'SUBSTACK', [play]);
    on(loopName, [forever]);
    const startVolume = track.fadeIn ? 0 : track.volume;
    on(track.start, [
      volume(startVolume),
      block('event_broadcast', {BROADCAST_INPUT: [1, [11, loopName, broadcast(loopName)]]}),
      ...(track.fadeIn ? fade(0, track.volume, track.fadeIn) : []),
    ]);
    for (const {event, seconds, stopAll} of track.stops) {
      on(event, [
        ...fade(track.volume, 0, seconds),
        block('control_stop', {}, {STOP_OPTION: ['other scripts in sprite', null]},
          {mutation: {tagName: 'mutation', children: [], hasnext: 'true'}}),
        ...(stopAll ? [block('sound_stopallsounds')] : []),
      ]);
    }
    const soundtrack = {
      ...template, name: track.actor, blocks, variables: {}, lists: {}, broadcasts: {}, comments: {},
      costumes: [template.costumes[0]], currentCostume: 0, visible: false, volume: track.volume,
      sounds: [{assetId, md5ext, name: track.title, dataFormat: 'mp3', format: '',
        rate, sampleCount: Math.round(track.duration * rate)}],
      layerOrder: Math.max(...project.targets.map(target => target.layerOrder ?? 0)) + 1,
    };
    project.targets = project.targets.filter(target => target.name !== track.actor);
    project.targets.push(soundtrack);
  }
}

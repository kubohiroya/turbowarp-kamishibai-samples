import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {stringify} from 'yaml';
import musicCredit from './music-credit.json' with {type: 'json'};
import {layerBackdropName, layerCostumeName, pngSize} from './install-layers.mjs';
import {renderWallShadows, wallShadowActor, wallShadowLayer} from './wall-shadows.mjs';
import {imaginationActor, imaginationBackdrop, imaginationCuts, imaginationFrames, imaginationFrameName} from './imagination-assets.mjs';

const root = import.meta.dirname;
const assetsDir = path.join(root, 'assets');
const generated = path.join(assetsDir, 'subtitles');
mkdirSync(generated, {recursive: true});
const scenes = JSON.parse(readFileSync(path.join(root, 'story-text.json'), 'utf8'));
const layerLayout = JSON.parse(readFileSync(path.join(root, 'layer-layout.json'), 'utf8'));
const font = process.env.KAMISHIBAI_JAPANESE_FONT ??
  '/System/Library/Fonts/ヒラギノ丸ゴ ProN W4.ttc';
const dark = '#251b17';
const ivory = '#fff2dd';
const captionArtwork = {
  Bottom: {width: 784, height: 588, gravity: 'North', x: 0, y: 33},
  Left: {width: 768, height: 576, gravity: 'East', x: 48, y: 0},
};
const fearMotions = {
  Kichi: [{dx: 7, dy: 1, magnify: 1.028, seconds: 0.16}],
  Hachi: [{dy: 7, magnify: 1.025, seconds: 0.18}],
  Kuma: [{dx: 7, seconds: 0.22}, {dy: 5, magnify: 1.026, seconds: 0.22, delaySeconds: 0.11}],
  Matsu: [{dx: -5, seconds: 0.135}, {dy: -4, magnify: 0.975, seconds: 0.17, delaySeconds: 0.07}],
};
const modes = [
  ['Bottom', '画面下の字幕', '1', 73],
  ['Bubble', '吹き出し', '2', 27],
  ['Left', '左縁の縦字幕', '3', -19],
  ['Intertitle', '活動写真風', '4', -65],
  ['Hidden', '字幕なし', '5', -111],
];

function magick(...args) {
  execFileSync('magick', args, {stdio: ['ignore', 'ignore', 'inherit']});
}

function annotate(x, y, size, text, color = ivory) {
  return ['-font', font, '-pointsize', String(size), '-stroke', 'none', '-fill', color, '-annotate', `+${x}+${y}`, text];
}

function backdrop(file) {
  return {kind: 'backdrop', file, bitmapResolution: 2};
}

function costume(target, file, bitmapResolution) {
  return {kind: 'costume', target, file, ...(bitmapResolution ? {bitmapResolution} : {})};
}

function verticalCaption(text, file) {
  const punctuation = {'「':'﹁','」':'﹂','、':'︑','。':'︒','…':'︙','ー':'︱'};
  const columns = text.split('\n').map(line => Array.from(line));
  const longest = Math.max(...columns.map(column => column.length));
  const step = Math.min(29, Math.floor(644 / longest));
  const size = Math.min(28, step);
  const args = ['-size','184x720','xc:none','-gravity','NorthWest'];
  for (const [index, column] of columns.entries()) {
    const x = Math.round(92 - size / 2 + (columns.length / 2 - .5 - index) * 49);
    const top = Math.round((720 - longest * step) / 2);
    for (const [row, glyph] of column.entries()) {
      if (glyph.trim()) args.push(...annotate(x, top + row * step, size, punctuation[glyph] ?? glyph));
    }
  }
  magick(...args, '-define','png:color-type=6','-strip', file);
}

function prepareStaticImages() {
  magick('-size','960x720','xc:black','-strip',path.join(generated,'blackout.png'));
  magick('-size','960x720','xc:white','-strip',path.join(generated,'whiteout.png'));
  magick('-size','960x720','xc:#241914',
    '(',path.join(assetsDir,'cover.jpg'),'-resize','402x302',')',
    '-geometry','+42+209','-composite','-gravity','NorthWest',
    ...annotate(42, 115, 24, '古典落語の紙芝居', '#d6ab79'),
    ...annotate(499, 59, 38, '字幕の表示'),
    ...annotate(500, 108, 21, 'クリック・タップまたは数字で選択', '#dbba94'),
    '-quality','92',path.join(generated,'settings.jpg'));
  magick('-size','960x720','xc:#262321',
    '-fill','none','-stroke','#d8be91','-strokewidth','2',
    '-draw','rectangle 49,48 911,672',
    '-stroke','#9f865f','-strokewidth','1','-draw','rectangle 58,57 902,663',
    '-quality','93',path.join(generated,'intertitle.jpg'));
  for (const [id, label, detail] of modes) {
    const featured = id === 'Bottom';
    magick('-size','411x71','xc:none','-fill', featured ? '#e2b57c' : '#4b3227',
      '-stroke',featured ? '#efc792' : '#8d674f','-strokewidth','2',
      '-draw','roundrectangle 1,1 409,69 12,12','-gravity','NorthWest',
      ...annotate(17, 19, 27, label, featured ? '#2c1c15' : ivory),
      ...annotate(359, 24, 18, detail, featured ? '#54321d' : '#e6c7a1'),
      '-define','png:color-type=6','-strip',path.join(generated,`mode-${id.toLowerCase()}.png`));
  }
}

const stage = backdrop => ({stage: backdrop});
const wait = seconds => ({wait: seconds});
const show = (actor, skin, x, y, scale = 100) => ({[`${actor}.show`]: {skin, x, y, scale}});
const bringToFront = actor => ({[`${actor}.setLayer`]: 'front'});
const hide = actor => ({[`${actor}.hide`]: {}});
const setText = (text, style) => ({'Caption.setText': {text, style}});
const condition = (mode, then, otherwise) => ({
  if: {
    condition: {compare: {left: {variable: 'captionMode'}, operator: '==', right: mode}},
    then, ...(otherwise ? {else: otherwise} : {}),
  }
});
const overlayActor = 'TransitionOverlay';
const transparency = value => ({[`${overlayActor}.setTransparency`]: value});
const showOverlay = (skin, initialTransparency) => [
  transparency(initialTransparency), show(overlayActor, skin, 0, 0), bringToFront(overlayActor),
];
const fadeOverlay = (from, to, seconds) => transparency({from, to, seconds});

const styles = {
  narration: {background: '#251B17', color: '#FFF1D8', font: 'sans-serif', size: 115, align: 'center'},
  dialogue: {background: '#251B17', color: '#FFFBF3', font: 'sans-serif', size: 115, align: 'center'},
  bubble: {color: '#251B17', font: 'sans-serif', size: 95, align: 'center'},
  intertitle: {background: '#00000000', color: '#FFF1D8', font: 'serif', size: 135, align: 'center'},
  credits: {background: '#00000000', color: '#FFF1D8', font: 'sans-serif', size: 108, align: 'center'},
};

const speakerIds = {松: 'Matsu', 吉: 'Kichi', 八: 'Hachi', 熊: 'Kuma'};
const voiceStyleName = (scene, speaker) => scene.id + speakerIds[speaker];
const bubbleStyles = {
  Dialogue: {
    textStyle: 'bubble', textLocale: 'ja',
    reveal: {unit: 'CHARACTER', layout: 'RESERVED', intervalSeconds: 0.035},
    continueIndicator: {frames: ['DialogueNextA', 'DialogueNextB'], frameIntervalSeconds: 0.24},
  },
  ...Object.fromEntries(
    scenes.flatMap(scene => Object.entries(scene.voices).map(([speaker, voice]) => {
      const {placement, distance, tailLength, maxWidth, offset} = voice;
      return [voiceStyleName(scene, speaker), {
        styles: ['Dialogue'], placement, distance, tailLength, maxWidth,
        ...(offset ? {offset} : {}),
      }];
    })),
  ),
};

function speechActions(scene, cue, motion) {
  if (cue.kind === 'narration') {
    return [show('Caption','CaptionBlank',0,130),bringToFront('Caption'),setText(cue.text,'narration'),
      ...motion,wait(cue.seconds),hide('Caption')];
  }
  const lines = [];
  for (const line of cue.text.split('\n')) {
    const speaker = /^([松吉八熊])「(.*)$/.exec(line);
    if (speaker) lines.push({name: speaker[1], text: speaker[2]});
    else lines.at(-1).text += '\n' + line;
  }
  return lines.flatMap(line => {
    // Authored anchors use the illustration's top-left as the origin.
    const [x, y] = scene.voices[line.name].anchor;
    return [show('Voice','VoiceBlank',x-240,180-y),
      ...(speakerIds[line.name] === cue.reaction ? motion : []),
      {'Voice.say': {text: line.text.replaceAll('\n','').replace(/」$/u,''), seconds:cue.seconds / lines.length,
        styles:[voiceStyleName(scene, line.name)], waitFor: 'advance'}},
      hide('Voice')];
  });
}

prepareStaticImages();
const assets = {
  Cover: backdrop('assets/cover.jpg'),
  SubtitleSettings: backdrop('assets/subtitles/settings.jpg'),
  PoseClassifier: {
    kind: 'recognitionModel',
    delivery: 'remote',
    loading: 'lazy',
    retention: 'story',
    source: {url: 'https://teachablemachine.withgoogle.com/models/j-sxs6FA-/'},
  },
  Intertitle: backdrop('assets/subtitles/intertitle.jpg'),
  Blackout: backdrop('assets/subtitles/blackout.png'),
  FadeBlack: costume(overlayActor, 'assets/subtitles/blackout.png', 2),
  FadeWhite: costume(overlayActor, 'assets/subtitles/whiteout.png', 2),
  CaptionBlank: costume('Caption','assets/caption.svg'),
  VoiceBlank: costume('Voice','assets/caption.svg'),
  DialogueNextA: {kind: 'image', file: 'assets/dialogue/next-a.svg'},
  DialogueNextB: {kind: 'image', file: 'assets/dialogue/next-b.svg'},
};
for (const [id, {file}] of Object.entries(musicCredit.excerpts)) {
  assets[id] = {kind: 'sound', file};
}
const actors = {Caption:'CaptionBlank', Voice:'VoiceBlank', [overlayActor]:'FadeBlack'};
const sections = {settings: [stage('SubtitleSettings')]};

for (const {actor, name} of [imaginationBackdrop, ...imaginationFrames]) {
  assets[name] = {kind: 'costume', target: actor, name, bitmapResolution: 2};
  actors[actor] ??= name;
}

function imaginationActions(subject) {
  const sequence = imaginationCuts[subject];
  if (!sequence) throw new Error(`Unknown imagination cut: ${subject}`);
  const start = [show(imaginationBackdrop.actor, imaginationBackdrop.name, 0, 0), bringToFront(imaginationBackdrop.actor)];
  const frames = sequence.flatMap(([frame, seconds], index) => [
    show(imaginationActor, imaginationFrameName(subject, frame), 0, 0),
    ...(index === 0 ? [bringToFront(imaginationActor)] : []),
    wait(seconds),
  ]);
  return [...start, ...frames, hide(imaginationActor), hide(imaginationBackdrop.actor), wait(0.24)];
}


function prepareLayers(scene) {
  const {folder, layers, initialPoses = {}} = layerLayout[scene.id];
  const initialFiles = new Map(Object.entries(initialPoses));
  const shadow = wallShadowLayer(scene, folder);
  if (shadow) {
    renderWallShadows(root, scene, layers, shadow.file);
    if (initialFiles.size) {
      const initialShadow = `assets/layers/${folder}/wall-shadows-initial.png`;
      renderWallShadows(root, scene, layers.map(layer => ({
        ...layer, file: initialFiles.get(layer.actor) ?? layer.file,
      })), initialShadow);
      initialFiles.set(wallShadowActor, initialShadow);
    }
  }
  return (shadow ? [shadow, ...layers] : layers).map(({actor, file, box}) => {
    const [x, y, width, height] = box;
    const [pixelWidth, pixelHeight] = pngSize(readFileSync(path.join(root, file)));
    const ratio = Math.min(width / pixelWidth, height / pixelHeight);
    const skin = layerCostumeName(scene, actor);
    assets[skin] = {kind: 'costume', target: actor, name: skin, bitmapResolution: 2};
    actors[actor] ??= skin;
    const placement = {actor, file, skin, x: x + width / 2 - 240,
      y: 180 - y - height + pixelHeight * ratio / 2, scale: ratio * 200};
    const initialFile = initialFiles.get(actor);
    if (initialFile) {
      const initialSkin = skin + 'Initial';
      assets[initialSkin] = costume(actor, initialFile, 2);
      // Poses of the same actor share the seated baseline and display scale.
      placement.initialPose = {...placement, file: initialFile, skin: initialSkin};
    }
    return placement;
  });
}

function artworkPose(layer, mode) {
  const frame = captionArtwork[mode];
  if (!frame) return layer;
  const ratio = frame.width / 960;
  return {...layer, x: layer.x * ratio + frame.x, y: layer.y * ratio + frame.y, scale: layer.scale * ratio};
}

function showLayer(layer, mode) {
  const {actor, skin, x, y, scale} = artworkPose(layer, mode);
  const actions = [show(actor, skin, x, y, scale), bringToFront(actor)];
  if (actor === wallShadowActor) {
    actions.push({[`${actor}.setTransparency`]: 0}, {
      [`${actor}.animate`]: {
        to: {x: x + 1.4, y: y + .6, transparency: 22},
        seconds: 3.2, easing: 'easeInOut', repeat: 20, alternate: true, background: true,
      },
    });
  }
  return actions;
}

function layerActions(background, layers, mode) {
  return [stage(background), ...layers.flatMap(layer => showLayer(layer, mode))];
}

function prepareClosingPicture(scene, backgroundFile, layers) {
  const layeredPicture = `crossfade-${scene.file}`;
  const composite = [];
  for (const {file, x, y, scale} of layers) {
    const layerFile = path.join(root, file);
    const [width, height] = pngSize(readFileSync(layerFile))
      .map(pixels => Math.round(pixels * scale / 100));
    const left = Math.round(480 + x * 2 - width / 2);
    const top = Math.round(360 - y * 2 - height / 2);
    const offset = value => value >= 0 ? '+' + value : String(value);
    composite.push('(', layerFile, '-resize', `${width}x${height}!`, ')',
      '-geometry', offset(left) + offset(top), '-compose', 'over', '-composite');
  }
  magick(path.join(root, backgroundFile), ...composite, '-sampling-factor', '4:4:4', '-quality', '94',
    '-strip', path.join(generated, layeredPicture));
  const full = 'assets/subtitles/' + layeredPicture;
  const pictures = {Bubble: full, Intertitle: full, Hidden: full};
  for (const [mode, frame] of Object.entries(captionArtwork)) {
    const file = mode.toLowerCase() + '-' + layeredPicture;
    fitCaptionArtwork(path.join(root, full), frame, file);
    pictures[mode] = 'assets/subtitles/' + file;
  }
  return pictures;
}

function showClosingPicture(scene, pictures) {
  return modes.reduceRight((otherwise, [mode]) => {
    const skin = scene.asset + 'Outgoing' + mode;
    assets[skin] = costume(overlayActor, pictures[mode], 2);
    const actions = showOverlay(skin, 0);
    return otherwise.length ? [condition(mode, actions, otherwise)] : actions;
  }, []);
}

function reactionActions(cue, layers, mode) {
  const actors = cue.sandalHop ? ['Matsu', 'Sandal', 'HeldSandal'] : [cue.reaction].filter(Boolean);
  const ratio = (captionArtwork[mode]?.width ?? 960) / 960;
  // Independent axes with a short phase offset produce an oval; alternating tracks finish at rest.
  return actors.flatMap(actor => {
    const layer = layers.find(layer => layer.actor === actor);
    const tracks = cue.sandalHop ? [{dy: 6, seconds: 0.16, repeat: 3}] : fearMotions[actor];
    if (!layer || !tracks) throw new Error(`Unknown reaction actor: ${actor}`);
    const {x, y, scale} = artworkPose(layer, mode);
    return tracks.map(({dx, dy, magnify, seconds, delaySeconds, repeat = 5}) => ({
      [`${actor}.animate`]: {
        to: {
          ...(dx === undefined ? {} : {x: x + dx * ratio}),
          ...(dy === undefined ? {} : {y: y + dy * ratio}),
          ...(magnify === undefined ? {} : {scale: scale * magnify}),
        },
        seconds, easing: 'easeInOut', repeat, alternate: true, background: true,
        ...(delaySeconds === undefined ? {} : {delaySeconds}),
      },
    }));
  });
}

for (const [mode,,,y] of modes) {
  const actor = 'Mode' + mode;
  const skin = actor + 'Skin';
  assets[skin] = costume(actor, `assets/subtitles/mode-${mode.toLowerCase()}.png`, 2);
  actors[actor] = skin;
  sections.settings.push(show(actor,skin,123,y));
}
sections.settings.push(
  {broadcastMessageAndWait:'manjuPoseOffer'},
  {broadcastMessageAndWait:'manjuSubtitleSettings'},
  {broadcastMessageAndWait:'manjuPoseCloseOffer'},
  {goto:'opening'},
);
sections.opening = [stage('Cover'),wait(3),{goto:scenes[0].id}];

function fitCaptionArtwork(input, {width, height, gravity}, filename) {
  magick(input,'-resize',`${width}x${height}`,'-gravity',gravity,'-background',dark,'-extent','960x720',
    '-sampling-factor','4:4:4','-quality','89','-strip',path.join(generated,filename));
}

let outgoingPictures;
for (const [index, scene] of scenes.entries()) {
  const original = scene.asset;
  const bottom = original + 'Bottom';
  const left = original + 'Left';
  const layers = prepareLayers(scene);
  const hiddenProps = new Set(scene.cues.map(cue => cue.revealProp).filter(Boolean));
  let useInitialPoses = layers.some(layer => layer.initialPose);
  const visibleLayers = () => layers
    .filter(layer => !hiddenProps.has(layer.actor))
    .map(layer => (useInitialPoses && layer.initialPose) || layer);
  const layered = hiddenProps.size > 0 || layers.some(layer => layer.actor === wallShadowActor) ||
    scene.cues.some(cue => cue.reaction || cue.sandalHop);
  const background = layerBackdropName(scene);
  const backgroundFile = `assets/layers/${layerLayout[scene.id].folder}/background.jpg`;
  assets[background] = {kind: 'backdrop', name: background, bitmapResolution: 2};
  if (!layered) assets[original] = backdrop('assets/'+scene.file);
  const fitInput = path.join(root, layered ? backgroundFile : 'assets/'+scene.file);
  for (const [mode, asset] of [['Bottom', bottom], ['Left', left]]) {
    const file = `${mode.toLowerCase()}-${scene.file}`;
    fitCaptionArtwork(fitInput, captionArtwork[mode], file);
    assets[asset] = backdrop('assets/subtitles/'+file);
  }
  const fullArtwork = () => layerActions(background, visibleLayers());
  const defaultArtwork = () => layered ? fullArtwork() : [stage(original)];
  const sceneActions = [
    condition('Bottom', layered ? layerActions(bottom, visibleLayers(), 'Bottom') : [stage(bottom)], [
      condition('Left', layered ? layerActions(left, visibleLayers(), 'Left') : [stage(left)],
        layered ? fullArtwork() : [condition('Bubble', fullArtwork(), defaultArtwork())]),
    ]),
  ];
  if (scene.openingBlackout) {
    const {holdSeconds, fadeToWhiteSeconds, fadeInSeconds} = scene.openingBlackout;
    sceneActions.unshift(
      stage('Blackout'), wait(holdSeconds),
      ...showOverlay('FadeWhite', 100), fadeOverlay(100, 0, fadeToWhiteSeconds),
    );
    sceneActions.push(bringToFront(overlayActor), fadeOverlay(0, 100, fadeInSeconds), hide(overlayActor));
  }
  if (scene.entryCrossfadeSeconds !== undefined) {
    sceneActions.unshift(...showClosingPicture(scenes[index - 1], outgoingPictures));
    sceneActions.push(bringToFront(overlayActor), fadeOverlay(0, 100, scene.entryCrossfadeSeconds), hide(overlayActor));
  }
  for (const [cueIndex, cue] of scene.cues.entries()) {
    if (!cue.text) {
      sceneActions.push(wait(cue.seconds));
      continue;
    }
    const caption = `Vertical${index+1}Line${cueIndex+1}`;
    const image = `line-${index+1}-${cueIndex+1}.png`;
    verticalCaption(cue.text, path.join(generated,image));
    assets[caption] = costume('Caption', 'assets/subtitles/'+image,2);
    const cardHold = Math.min(cue.seconds - 1.25, cue.text.length <= 25 ? 2.4 : 3.4);
    if (cue.revealProp) {
      const prop = layers.find(layer => layer.actor === cue.revealProp);
      if (!prop) throw new Error(`Unknown revealed prop: ${cue.revealProp}`);
      hiddenProps.delete(prop.actor);
      sceneActions.push(
        condition('Bottom', showLayer(prop, 'Bottom'), [
          condition('Left', showLayer(prop, 'Left'), showLayer(prop)),
        ]),
        // Let the revealed artwork get a frame before the line or text card.
        wait(0.2),
      );
    }
    if (cue.revealPoses) {
      useInitialPoses = false;
      for (const layer of layers) {
        if (layer.initialPose) sceneActions.push({[`${layer.actor}.setSkin`]: layer.skin});
      }
      // Render the new pose before an intertitle or on-screen line covers the visual beat.
      sceneActions.push(wait(0.2));
    }
    if (cue.music) {
      sceneActions.push(
        {audio: {id: 'Music', asset: cue.music}},
        {audioControl: {id: 'Music', operation: 'play', volume: 32, fadeIn: 0.35, fadeOut: 0.9}},
      );
    }
    const fullMotion = reactionActions(cue, layers);
    const bottomCue = [show('Caption','CaptionBlank',0,-146), setText(cue.text,cue.kind),
      ...reactionActions(cue, layers, 'Bottom'), wait(cue.seconds), hide('Caption')];
    const leftCue = [show('Caption',caption,-192,0),
      ...reactionActions(cue, layers, 'Left'), wait(cue.seconds), hide('Caption')];
    const cardCue = [
      ...(layered ? visibleLayers().map(({actor}) => hide(actor)) : []),
      stage('Intertitle'), show('Caption','CaptionBlank',0,0),
      setText(cue.text,'intertitle'), wait(cardHold), hide('Caption'),
      ...defaultArtwork(), ...fullMotion, wait(cue.seconds-cardHold),
    ];
    sceneActions.push(
      condition('Bottom',bottomCue,[
        condition('Bubble',speechActions(scene, cue, fullMotion),[
          condition('Left',leftCue,[
            condition('Intertitle', cardCue, [...fullMotion, wait(cue.seconds)])
          ])
        ])
      ])
    );
    if (cue.music) sceneActions.push({audioControl: {id: 'Music', operation: 'stop', fadeOut: 0}});
    if (cue.reaction) sceneActions.push({broadcastMessageAndWait:'manjuPose'+cue.reaction});
    if (cue.imagination) sceneActions.push(...imaginationActions(cue.imagination));
  }

  const nextScene = scenes[index + 1];
  if (nextScene?.openingBlackout) {
    sceneActions.push(...showOverlay('FadeBlack', 100),
      fadeOverlay(100, 0, nextScene.openingBlackout.fadeOutSeconds), stage('Blackout'));
  }
  if (nextScene?.entryCrossfadeSeconds !== undefined) {
    outgoingPictures = prepareClosingPicture(scene, backgroundFile, visibleLayers());
  }
  if (!nextScene) {
    sceneActions.push(
      {broadcastMessageAndWait: 'manjuPoseFinish'},
      ...visibleLayers().map(({actor}) => hide(actor)),
      stage('Intertitle'),
      show('Caption', 'CaptionBlank', 0, 0),
      setText(`音楽\n${musicCredit.title}\nby ${musicCredit.creator} via Pixabay`, 'credits'),
      wait(4),
      hide('Caption'),
    );
  }
  sections[scene.id] = sceneActions;
}
const story = {
  kamishibai:'4.0',
  titleScreen:{title:'まんじゅうこわい'},
  controls:{keymaps:{production:{Space:'navigation.nextAction',ArrowRight:'navigation.nextAction'}}},
  assets, actors, cover:{backdrop:'Cover'},
  variables: {
    captionMode: 'Bottom',
    poseClassKichi: 'Kichi',
    poseClassHachi: 'Hachi',
    poseClassKuma: 'Kuma',
    poseClassMatsu: 'Matsu',
    poseClassOther: 'Other',
  },
  textStyles:styles,
  bubbleStyles,
  include: Object.keys(sections).map(id => `scene-${id}.k4.yml`),
};
const generatedHeader = '# Generated from story-text.json by prepare.mjs.\n';
const yamlOptions = {lineWidth:0,aliasDuplicateObjects:false};
for (const [id, actions] of Object.entries(sections)) {
  const module = {scenes:{[id]:actions}};
  writeFileSync(path.join(root,'scene-'+id+'.k4.yml'),generatedHeader + stringify(module,yamlOptions));
}
writeFileSync(path.join(root,'manju-kowai.k4.yml'),generatedHeader + stringify(story,yamlOptions));

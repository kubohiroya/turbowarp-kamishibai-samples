import {existsSync, readFileSync} from 'node:fs';
import {parse} from 'yaml';
import {prompts} from './gestures.mjs';

const id = 'manjupose';

export function installPoseSupport(project) {
  project.extensionURLs ??= {};
  project.extensions ??= [];
  const bundledCode = new URL('./extension.bundle.js', import.meta.url);
  if (existsSync(bundledCode)) {
    const bundle = readFileSync(bundledCode);
    project.extensionURLs[id] = 'data:text/javascript;base64,' + bundle.toString('base64');
  }
  if (!project.extensionURLs[id]) {
    throw new Error('Use the supplied story SB3 or run node pose/build.mjs first.');
  }
  if (!project.extensions.includes(id)) project.extensions.push(id);

  const story = parse(readFileSync(new URL('../manju-kowai.k4.yml', import.meta.url), 'utf8'));
  const modelUrl = new URL(story.assets.PoseClassifier.source.url);
  if (modelUrl.protocol !== 'https:' || modelUrl.username || modelUrl.password ||
      modelUrl.search || modelUrl.hash || !modelUrl.pathname.endsWith('/')) {
    throw new Error('PoseClassifier needs a public HTTPS model directory URL ending in a slash.');
  }
  const actors = Object.keys(prompts);
  const classes = [...actors, 'Other'].map(actor => story.variables['poseClass' + actor]);
  if (new Set(classes).size !== 5 || classes.some(label => typeof label !== 'string' || !label.trim())) {
    throw new Error('Expected four distinct pose classes and a fifth fallback class.');
  }
  const stage = project.targets.find(target => target.isStage);
  const textInput = value => [1, [10, value]];
  const actions = [
    ['Offer', 'offer', {MODEL_URL: textInput(modelUrl.href), CLASSES: textInput(JSON.stringify(classes))}],
    ['CloseOffer', 'hideOffer', {}],
    ...actors.map(actor => [actor, 'gate', {ACTOR: textInput(actor)}]),
    ['Finish', 'stop', {}],
  ];
  for (const [index, [key, opcode, inputs]] of actions.entries()) {
    const broadcast = 'manjuPose' + key;
    const broadcastId = broadcast + 'Broadcast';
    const hat = broadcast + 'Hat';
    const action = broadcast + 'Action';
    stage.broadcasts[broadcastId] = broadcast;
    stage.blocks[hat] = {
      opcode: 'event_whenbroadcastreceived', parent: null, next: action,
      inputs: {}, fields: {BROADCAST_OPTION: [broadcast, broadcastId]},
      shadow: false, topLevel: true, x: 1050, y: 150 * index,
    };
    stage.blocks[action] = {
      opcode: id + '_' + opcode, parent: hat, next: null,
      inputs, fields: {},
      shadow: false, topLevel: false,
    };
  }
}

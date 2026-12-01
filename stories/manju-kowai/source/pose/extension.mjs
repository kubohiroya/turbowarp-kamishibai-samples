import * as tf from '@tensorflow/tfjs';
import {MobileNet, PoseNet} from '@tensorflow-models/posenet';
import {CustomPoseNet} from '@teachablemachine/pose';
import {bestPosePrediction, createGestureRecognizer, createPoseAttempt, poseHoldMs, poseKeypointConfidence, poseScoreThreshold, prompts} from './gestures.mjs';

const modelAssets = __MANJU_POSENET_ASSETS__;
const guideImages = __MANJU_POSE_GUIDE_IMAGES__;
const size = 257;
const previewOpacity = 0.2;
const poseTimeoutMs = 45_000;

async function fetchModelAsset(asset, signal) {
  const response = await fetch(asset.url, {signal, credentials: 'omit'});
  if (!response.ok) throw new Error(`Could not fetch PoseNet asset: ${asset.path}`);
  const data = await response.arrayBuffer();
  if (data.byteLength !== asset.size) throw new Error(`Unexpected PoseNet asset size: ${asset.path}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const sha256 = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if (sha256 !== asset.sha256) throw new Error(`PoseNet asset checksum mismatch: ${asset.path}`);
  return [asset.path, data];
}

async function loadPoseNet(signal) {
  const files = new Map(await Promise.all(modelAssets.map(asset => fetchModelAsset(asset, signal))));
  const graph = JSON.parse(new TextDecoder().decode(files.get('model-stride16.json')));
  const parts = graph.weightsManifest.flatMap(group => group.paths.map(name => new Uint8Array(files.get(name))));
  await tf.ready();
  if (signal.aborted) throw signal.reason;
  const packed = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    packed.set(part, offset);
    offset += part.byteLength;
  }
  const model = await tf.loadGraphModel({load: async () => ({
    modelTopology: graph.modelTopology,
    weightSpecs: graph.weightsManifest.flatMap(group => group.weights),
    weightData: packed.buffer,
    format: graph.format,
    generatedBy: graph.generatedBy,
    convertedBy: graph.convertedBy,
  })});
  if (signal.aborted) {
    model.dispose();
    throw signal.reason;
  }
  return new PoseNet(new MobileNet(model, 16), [size, size]);
}

async function loadClassifier({url, classes}, signal) {
  const requestInit = {signal, credentials: 'omit'};
  const response = await fetch(new URL('metadata.json', url), requestInit);
  if (!response.ok) throw new Error('Could not fetch the trained pose labels.');
  const metadata = await response.json();
  const settings = metadata.modelSettings?.posenet;
  if (settings?.architecture !== 'MobileNetV1' || settings.multiplier !== 0.75 ||
      settings.outputStride !== 16 || settings.inputResolution !== size) {
    throw new Error('The trained classifier requires a different PoseNet configuration.');
  }
  if (!Array.isArray(metadata.labels) || metadata.labels.length !== classes.length ||
      !classes.every(label => metadata.labels.includes(label))) {
    throw new Error('The trained pose model does not supply the five classes declared in the story.');
  }
  const backbone = await loadPoseNet(signal);
  let classifier;
  try {
    classifier = await tf.loadLayersModel(new URL('model.json', url).href, {requestInit});
    if (signal.aborted) throw signal.reason;
    if (classifier.outputs[0]?.shape.at(-1) !== classes.length) {
      throw new Error('The trained pose model output does not match its labels.');
    }
    return new CustomPoseNet(classifier, backbone, metadata);
  } catch (error) {
    classifier?.dispose();
    backbone.dispose();
    throw error;
  }
}

function element(tag, text, style) {
  const node = document.createElement(tag);
  node.textContent = text;
  node.style.cssText = style;
  return node;
}
const controlStyle = 'border:1px solid #c5a67e;border-radius:.42em;padding:.46em .65em;cursor:pointer;color:#241914;background:#f3d4a6;font:inherit;font-weight:700;';
function button(text) {
  const node = element('button', text, controlStyle);
  node.type = 'button';
  return node;
}

const subtitleButtons = new Set(['ModeBottom', 'ModeBubble', 'ModeLeft', 'ModeIntertitle', 'ModeHidden']);

function trackSubtitleHover(renderer, runtime) {
  const canvas = renderer?.canvas;
  if (!canvas || typeof renderer.pick !== 'function') return;
  const originalCursor = canvas.style.cursor;
  const restoreCursor = () => { canvas.style.cursor = originalCursor; };
  const updateCursor = event => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) * canvas.clientWidth / rect.width;
    const y = (event.clientY - rect.top) * canvas.clientHeight / rect.height;
    const hit = renderer.pick(x, y);
    const isChoice = runtime.targets.some(target => target.visible &&
      target.drawableID === hit && subtitleButtons.has(target.getName()));
    canvas.style.cursor = isChoice ? 'pointer' : originalCursor;
  };
  canvas.addEventListener('pointermove', updateCursor);
  canvas.addEventListener('pointerleave', restoreCursor);
  return () => {
    canvas.removeEventListener('pointermove', updateCursor);
    canvas.removeEventListener('pointerleave', restoreCursor);
    restoreCursor();
  };
}

function createCameraToggle() {
  const control = button('');
  control.style.cssText += 'display:flex;align-items:center;gap:.48em;max-width:100%;min-height:44px;padding:.38em .58em;text-align:left;line-height:1.15;';
  control.setAttribute('aria-label', 'カメラでポーズ参加');
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.style.cssText = 'width:1.72em;height:1.72em;flex:none;';
  const outline = document.createElementNS(ns, 'path');
  outline.setAttribute('d', 'M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v2l5-3v12l-5-3v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z');
  const slash = document.createElementNS(ns, 'path');
  slash.setAttribute('d', 'M3 3 21 21');
  slash.dataset.manjuCameraOffMark = 'true';
  for (const path of [outline, slash]) {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  icon.append(outline, slash);
  const labels = element('span', '', 'display:grid;gap:.18em;min-width:0;');
  const title = element('span', 'カメラでポーズ参加', 'overflow-wrap:anywhere;');
  const label = element('strong', '', 'font-size:.8em;');
  labels.append(title, label);
  control.append(icon, labels);

  const update = state => {
    const on = state === 'on';
    control.dataset.manjuCameraState = state;
    control.setAttribute('aria-pressed', String(on));
    control.setAttribute('aria-busy', String(state === 'starting'));
    control.style.background = on ? '#b9e8c0' : '#f3d4a6';
    control.style.color = on ? '#154b30' : '#402c25';
    slash.style.display = on ? 'none' : '';
    label.textContent = on ? 'オン' : state === 'starting' ? '準備中…' : 'オフ';
  };
  update('off');
  return {control, update};
}

const scoreLabels = ['吉', '八', '熊', '松つぁん', 'どれでもない'];
const scoreCheckLabel = `対象 ${poseScoreThreshold * 100}%`;
const checkStyle = 'border:1px solid;padding:.22em .58em;border-radius:.45em;white-space:nowrap;font-weight:700;';
const stateColors = {
  waiting: {color:'#fff1dd', background:'#493d33', borderColor:'#bca485'},
  pending: {color:'#392101', background:'#ffd36b', borderColor:'#ffe6a2'},
  wrong: {color:'#fff', background:'#b8213b', borderColor:'#ffafbc'},
  pass: {color:'#082d19', background:'#87f3a9', borderColor:'#c4ffcf'},
};

function createPoseFeedback(classes) {
  const result = element('div', '', 'border:1px solid;border-radius:.35em;padding:.24em .5em;font-weight:800;font-size:clamp(11px,3.1cqi,19px);');
  result.setAttribute('role', 'status');
  result.dataset.manjuPoseResult = 'true';
  const checks = element('div', '', 'display:flex;flex-wrap:wrap;gap:.3em;font-size:clamp(10px,2.8cqi,16px);');
  const scoreCheck = element('span', '', checkStyle);
  scoreCheck.dataset.manjuPoseCheck = 'score';
  const motionCheck = element('span', '', checkStyle);
  motionCheck.dataset.manjuPoseCheck = 'motion';
  checks.append(scoreCheck, motionCheck);

  const scores = element('div', '', 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) minmax(0,1.28fr);gap:clamp(3px,1vw,8px);font-size:clamp(9px,2.25vw,16px);');
  scores.setAttribute('role', 'group');
  scores.setAttribute('aria-label', '5クラスの認識スコア');
  const cards = classes.map((label, index) => {
    const card = element('div', '', 'display:grid;grid-template-rows:1fr auto auto;gap:.18em;min-width:0;padding:.34em .38em;border:1px solid;border-radius:.45em;text-align:center;');
    card.dataset.manjuPoseScore = label;
    card.title = label;
    const name = element('span', scoreLabels[index], 'line-height:1.1;');
    const value = element('strong', '—', 'font-size:1.12em;line-height:1.18;font-variant-numeric:tabular-nums;');
    const track = element('span', '', 'position:relative;height:.28em;min-height:3px;overflow:hidden;border-radius:999px;background:#6d584a;');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span', '', 'position:absolute;inset:0;background:#b89d85;transform:scaleX(0);transform-origin:left;');
    const marker = element('span', '', `position:absolute;top:0;bottom:0;left:${poseScoreThreshold * 100}%;width:1px;background:#fff1dd;display:none;`);
    track.append(fill, marker);
    card.append(name, value, track);
    scores.append(card);
    return {label, name: scoreLabels[index], card, value, fill, marker};
  });
  return {result, checks, scores, scoreCheck, motionCheck, cards};
}

function updateCheck(node, text, state) {
  if (node.textContent === text && node.dataset.state === state) return;
  node.textContent = text;
  node.dataset.state = state;
  Object.assign(node.style, stateColors[state]);
}

const previewSurface = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1);';
const poseBones = [
  ['leftEar', 'leftEye'], ['leftEye', 'nose'], ['nose', 'rightEye'], ['rightEye', 'rightEar'],
  ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
  ...['left', 'right'].flatMap(side => [
    ['Shoulder', 'Elbow'], ['Elbow', 'Wrist'], ['Shoulder', 'Hip'], ['Hip', 'Knee'], ['Knee', 'Ankle'],
  ].map(parts => parts.map(part => side + part))),
];

function drawPoseBones(canvas, video, pose) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const {videoWidth, videoHeight} = video;
  if (videoWidth && videoHeight && (canvas.width !== videoWidth || canvas.height !== videoHeight)) {
    // The canvas and video use the same crop and mirror. PoseNet returns
    // source-pixel coordinates when estimatePose is called without flipping.
    canvas.width = videoWidth;
    canvas.height = videoHeight;
  }
  context.clearRect(0, 0, canvas.width, canvas.height);
  const points = new Map((pose?.keypoints ?? [])
    .filter(({score, position}) => score >= poseKeypointConfidence &&
      Number.isFinite(position.x) && Number.isFinite(position.y))
    .map(({part, position}) => [part, position]));
  if (!points.size) return;

  const weight = Math.max(2, canvas.height / 165);
  context.lineWidth = weight;
  context.lineCap = 'round';
  context.strokeStyle = '#72ffe3';
  context.fillStyle = '#fff8dc';
  context.shadowColor = '#15261f';
  context.shadowBlur = weight * 1.5;
  context.beginPath();
  for (const [start, end] of poseBones) {
    const a = points.get(start);
    const b = points.get(end);
    if (!a || !b) continue;
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
  }
  context.stroke();
  for (const {x, y} of points.values()) {
    context.beginPath();
    context.arc(x, y, weight * 1.35, 0, 2 * Math.PI);
    context.fill();
  }
}

function updatePoseFeedback(feedback, target, predictions, {recognized = false, motionDetected} = {}) {
  const probabilities = new Map(predictions?.map(({className, probability}) => [className, probability]));
  const best = predictions && bestPosePrediction(predictions);
  const targetScore = probabilities.get(target);
  const scorePassed = targetScore >= poseScoreThreshold;
  const wrong = best && best.className !== target && best.probability >= poseScoreThreshold;
  const targetLeading = scorePassed && best?.className === target;
  const seconds = poseHoldMs / 1000;
  if (recognized) {
    updateCheck(feedback.result, '✓ 判定成功', 'pass');
  } else if (targetLeading) {
    updateCheck(feedback.result, `◉ 対象ポーズ · ${seconds}秒キープ`, 'pending');
  } else if (wrong) {
    const name = feedback.cards.find(card => card.label === best.className)?.name ?? best.className;
    updateCheck(feedback.result, `△ 別のポーズを認識 · ${name}`, 'wrong');
  } else if (best) {
    updateCheck(feedback.result, '◉ 見本のポーズに合わせる', 'pending');
  } else {
    updateCheck(feedback.result, 'カメラ・認識を準備中', 'waiting');
  }
  updateCheck(feedback.scoreCheck,
    `${scoreCheckLabel} ${targetScore === undefined ? '待機' : recognized ? '✓ 保持' : targetLeading ? '保持中' : '未達'}`,
    targetScore === undefined ? 'waiting' : recognized ? 'pass' : 'pending');
  updateCheck(feedback.motionCheck,
    `動作（骨格） ${motionDetected === undefined ? '待機' : motionDetected ? '✓ 検出' : '未検出'}`,
    motionDetected ? 'pass' : 'waiting');

  for (const {label, card, value, fill, marker} of feedback.cards) {
    const isTarget = label === target;
    const isWrong = wrong && label === best.className;
    const score = probabilities.get(label);
    const text = score === undefined ? '—' : `${Math.floor(score * 100)}%`;
    if (value.textContent !== text) value.textContent = text;
    const color = isWrong ? stateColors.wrong : isTarget && recognized ? stateColors.pass : null;
    fill.style.transform = `scaleX(${score ?? 0})`;
    fill.style.background = color?.borderColor ?? (isTarget ? '#ffe097' : '#b89d85');
    marker.style.display = isTarget ? 'block' : 'none';
    card.toggleAttribute('data-manju-pose-target', isTarget);
    card.style.borderColor = color?.borderColor ?? (isTarget ? '#ffe097' : '#806551');
    card.style.background = color?.background ?? '#402d24';
    card.style.color = color?.color ?? '#fff1dd';
  }
}

function waitForCameraFrames(video, signal) {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    let callback;
    let poll;
    let frames = 0;
    const initialTime = video.currentTime;
    const finish = ready => {
      if (callback !== undefined) video.cancelVideoFrameCallback?.(callback);
      clearTimeout(poll);
      signal.removeEventListener('abort', cancel);
      resolve(ready);
    };
    const cancel = () => finish(false);
    const onFrame = () => {
      if (++frames === 2) finish(true);
      else callback = video.requestVideoFrameCallback(onFrame);
    };
    const checkPlayback = () => {
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime - initialTime >= 0.07) {
        finish(true);
      } else {
        poll = setTimeout(checkPlayback, 40);
      }
    };
    signal.addEventListener('abort', cancel, {once: true});
    if (typeof video.requestVideoFrameCallback === 'function') {
      callback = video.requestVideoFrameCallback(onFrame);
    }
    // An invisible video may advance without compositor frame callbacks.
    checkPlayback();
  });
}

class ManjuPose {
  constructor(Scratch) {
    this.Scratch = Scratch;
    this.runtime = Scratch.vm.runtime;
    this.runtime.on('PROJECT_STOP_ALL', () => this.stop());
    window.addEventListener('pagehide', () => this.stop());
    this.requestId = 0;
  }

  getInfo() {
    const {BlockType, ArgumentType} = this.Scratch;
    return {
      id: 'manjupose',
      name: 'まんじゅうこわい ポーズ',
      blocks: [
        {opcode: 'offer', blockType: BlockType.COMMAND, text: 'ポーズ参加の設定を表示 モデル [MODEL_URL] クラス [CLASSES]',
          arguments: {MODEL_URL: {type: ArgumentType.STRING}, CLASSES: {type: ArgumentType.STRING}}},
        {opcode: 'hideOffer', blockType: BlockType.COMMAND, text: 'ポーズ参加の設定を閉じる'},
        {opcode: 'stop', blockType: BlockType.COMMAND, text: 'ポーズ参加を終了する'},
        {opcode: 'gate', blockType: BlockType.COMMAND, text: '[ACTOR] のポーズを待つ',
          arguments: {ACTOR: {type: ArgumentType.STRING, defaultValue: 'Hachi'}}},
      ],
    };
  }

  mount() {
    const canvas = this.runtime.renderer?.canvas ?? document.querySelector('canvas');
    const parent = canvas?.parentElement;
    if (!parent) return null;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    return parent;
  }

  createPreview(parent) {
    const panel = element('div', '', 'position:absolute;inset:0;z-index:6;overflow:hidden;pointer-events:none;');
    panel.dataset.manjuPosePanel = 'true';
    const video = document.createElement('video');
    video.dataset.manjuPosePreview = 'true';
    video.setAttribute('aria-hidden', 'true');
    video.muted = true;
    video.playsInline = true;
    video.style.cssText = previewSurface;
    const bones = document.createElement('canvas');
    bones.dataset.manjuPoseBones = 'true';
    bones.setAttribute('aria-hidden', 'true');
    bones.style.cssText = previewSurface;

    const guide = element('div', '', 'position:absolute;top:3%;left:50%;transform:translateX(-50%);width:min(94%,620px);max-height:70%;box-sizing:border-box;container-type:inline-size;display:grid;gap:.28em;overflow:auto;overscroll-behavior:contain;pointer-events:auto;padding:.38em .6em;color:#fff1dd;background:rgba(34,23,17,.83);border:1px solid #c5a67e;border-radius:.6em;font:500 clamp(12px,2vw,19px) system-ui,sans-serif;');
    guide.dataset.manjuPoseGuide = 'true';
    const example = element('div', '', 'display:flex;align-items:center;gap:.55em;');
    const picture = document.createElement('img');
    picture.dataset.manjuPoseExample = 'true';
    picture.style.cssText = 'width:clamp(48px,14cqi,92px);height:clamp(53px,15cqi,92px);object-fit:contain;flex:none;border-radius:.35em;background:#ffdfaa;';
    const instructions = element('div', '', 'flex:1;min-width:0;');
    const title = element('strong', '', 'font-size:clamp(12px,3.3cqi,21px);');
    const steps = element('ol', '', 'margin:.17em 0 0;padding-left:1.35em;font-size:clamp(11px,2.7cqi,17px);line-height:1.25;font-weight:650;');
    instructions.append(title, steps);
    example.append(picture, instructions);
    const skip = button('次へ');
    skip.style.cssText += 'font-size:clamp(11px,2.7cqi,16px);min-height:28px;white-space:nowrap;';
    skip.addEventListener('click', () => this.waiting?.abort());
    const feedback = createPoseFeedback(this.classifier.classes);
    const controls = element('div', '', 'display:flex;align-items:center;justify-content:space-between;gap:.5em;');
    controls.append(feedback.checks, skip);
    guide.append(example, feedback.result, controls, feedback.scores);
    panel.append(video, bones, guide);
    this.preview = {panel, video, bones, picture, title, steps, feedback};
    this.showPreviewPanel(false);
    parent.append(panel);
    return video;
  }

  showPreviewPanel(visible) {
    if (!this.preview) return;
    const {panel, video, bones} = this.preview;
    // Keep the muted video attached and playing while the prompt is hidden.
    panel.style.opacity = visible ? '1' : '0';
    panel.inert = !visible;
    if (!visible) {
      video.style.opacity = '0';
      drawPoseBones(bones, video);
      delete panel.dataset.manjuPoseGate;
      delete panel.dataset.manjuPoseRecognized;
    }
  }

  releaseCamera() {
    this.waiting?.abort();
    this.waiting = null;
    this.requestId++;
    if (this.modelRequest) {
      this.modelRequest.abort();
      this.modelRequest = null;
      this.model = null;
    }
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    if (this.preview) {
      const {panel, video} = this.preview;
      video.pause();
      video.srcObject = null;
      panel.remove();
      this.preview = null;
    }
    this.ready = null;
  }

  stop() {
    this.hideOffer();
    this.releaseCamera();
  }

  async requestCamera() {
    const parent = this.mount();
    if (!parent) throw new Error('The pose preview cannot be mounted.');
    const id = ++this.requestId;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {width: {ideal: 480}, height: {ideal: 480}, facingMode: 'user'},
    });
    if (id !== this.requestId) {
      stream.getTracks().forEach(track => track.stop());
      return false;
    }
    this.stream = stream;
    const video = this.createPreview(parent);
    video.srcObject = stream;
    await video.play();
    return id === this.requestId;
  }

  poseModel() {
    if (this.model) return this.model;
    const request = new AbortController();
    this.modelRequest = request;
    this.model = loadClassifier(this.classifier, request.signal).catch(error => {
      request.abort();
      if (this.modelRequest === request) this.model = null;
      throw error;
    }).finally(() => {
      if (this.modelRequest === request) this.modelRequest = null;
    });
    return this.model;
  }

  offer({MODEL_URL, CLASSES}) {
    this.stop();
    this.classifier = {url: MODEL_URL, classes: JSON.parse(CLASSES)};
    const parent = this.mount();
    if (!parent) return;
    const wrapper = element('div', '', 'position:absolute;left:5%;bottom:5%;z-index:5;max-width:42%;font:600 clamp(11px,2.35vw,21px) system-ui,sans-serif;color:#fff1dd;');
    wrapper.dataset.manjuPoseOffer = 'true';
    const {control, update} = createCameraToggle();
    const status = element('div', '', 'margin-top:.4em;');
    status.setAttribute('role', 'status');
    wrapper.append(control, status);
    parent.append(wrapper);
    this.offerPanel = wrapper;
    this.stopSubtitleHover = trackSubtitleHover(this.runtime.renderer, this.runtime);
    control.addEventListener('click', () => {
      // Give the existing stage number shortcuts the keyboard again.
      control.blur();
      if (this.ready) {
        this.releaseCamera();
        update('off');
        status.textContent = '';
        return;
      }
      update('starting');
      const operation = this.requestCamera();
      this.ready = operation;
      operation.then(accepted => {
        if (this.ready !== operation || !accepted) return;
        update('on');
        void this.poseModel().catch(() => {});
      }).catch(() => {
        if (this.ready !== operation) return;
        this.releaseCamera();
        update('off');
        status.textContent = 'カメラなしで上演できます。';
      });
    });
  }

  hideOffer() {
    this.stopSubtitleHover?.();
    this.stopSubtitleHover = null;
    this.offerPanel?.remove();
    this.offerPanel = null;
  }

  async gate({ACTOR: actor}) {
    const prompt = prompts[actor];
    if (!this.ready || !prompt) return;
    const expectedClass = this.classifier.classes[Object.keys(prompts).indexOf(actor)];
    this.waiting?.abort();
    const abort = new AbortController();
    this.waiting = abort;
    const {signal} = abort;
    let preview;
    const stopped = new Promise(resolve => signal.addEventListener('abort', () => resolve(null), {once: true}));
    let timer;
    let previewReady = false;
    const startupDeadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Pose camera startup timed out.')), 4200);
    });
    const duringStartup = pending => Promise.race([pending, stopped, startupDeadline]);
    const tryGesture = createGestureRecognizer(actor);
    const poseAttempt = createPoseAttempt(expectedClass);
    const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
    try {
      if (!await duringStartup(this.ready) || signal.aborted) return;
      preview = this.preview;
      if (!preview) return;
      const {panel, video, bones, picture, title, steps, feedback} = preview;
      panel.dataset.manjuPoseGate = actor;
      title.textContent = prompt.title;
      picture.src = guideImages[actor];
      picture.alt = prompt.title + 'の見本';
      steps.replaceChildren(...prompt.steps.map(step => element('li', step, '')));
      updatePoseFeedback(feedback, expectedClass);
      this.showPreviewPanel(true);
      if (!this.stream?.getVideoTracks().some(track => track.readyState === 'live')) {
        throw new Error('The pose camera stream ended.');
      }
      if (!await duringStartup(waitForCameraFrames(video, signal))) return;
      previewReady = true;
      video.style.opacity = String(previewOpacity);

      const model = await duringStartup(this.poseModel());
      if (!model || signal.aborted) return;
      clearTimeout(timer);
      timer = setTimeout(() => abort.abort(), poseTimeoutMs);
      while (!signal.aborted) {
        const frame = await Promise.race([model.estimatePose(video, false), stopped]);
        if (!frame || signal.aborted) break;
        drawPoseBones(bones, video, frame.pose);
        const now = performance.now();
        const detectedMotion = tryGesture(frame.pose, now);
        const predictions = await Promise.race([model.predict(frame.posenetOutput), stopped]);
        if (!predictions || signal.aborted) break;
        const attempt = poseAttempt(predictions, detectedMotion, now);
        updatePoseFeedback(feedback, expectedClass, predictions, attempt);
        if (attempt.recognized) {
          panel.dataset.manjuPoseRecognized = 'true';
          await Promise.race([wait(450), stopped]);
          break;
        }
        await Promise.race([wait(65), stopped]);
      }
    } catch {
      if (!signal.aborted && preview) {
        updatePoseFeedback(preview.feedback, expectedClass);
        updateCheck(preview.feedback.result, previewReady
          ? 'ポーズ認識を開始できないため先へ進みます。'
          : 'カメラ映像を表示できないため先へ進みます。', 'wrong');
        await Promise.race([wait(650), stopped]);
      }
    } finally {
      clearTimeout(timer);
      abort.abort();
      if (this.waiting === abort) {
        this.waiting = null;
        this.showPreviewPanel(false);
      }
    }
  }
}

if (!Scratch.extensions.unsandboxed) throw new Error('Manju pose requires TurboWarp stage access.');
Scratch.extensions.register(new ManjuPose(Scratch));

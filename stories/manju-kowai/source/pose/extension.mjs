import * as tf from '@tensorflow/tfjs';
import {MobileNet, PoseNet} from '@tensorflow-models/posenet';
import {CustomPoseNet} from '@teachablemachine/pose';
import {createGestureRecognizer, matchesPoseClass, poseScoreThreshold, prompts} from './gestures.mjs';

const modelAssets = __MANJU_POSENET_ASSETS__;
const size = 257;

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

const scoreLabels = ['吉', '八', '熊', '松つぁん', 'どれでもない'];
const scoreCheckLabel = `対象 ${poseScoreThreshold * 100}%`;
const checkStyle = 'border:1px solid;padding:.22em .58em;border-radius:.45em;white-space:nowrap;font-weight:700;';

function createPoseFeedback(classes) {
  const checks = element('div', '', 'display:flex;flex-wrap:wrap;gap:.3em;font-size:clamp(10px,1.85vw,16px);');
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
    return {label, card, value, fill, marker};
  });
  return {checks, scores, scoreCheck, motionCheck, cards};
}

function updateCheck(node, text, state) {
  if (node.textContent === text) return;
  node.textContent = text;
  node.dataset.state = state;
  const passed = state === 'pass';
  node.style.color = passed ? '#c7f2ce' : '#ffe4c7';
  node.style.background = passed ? '#234332' : '#4d3428';
  node.style.borderColor = passed ? '#91c898' : '#9c785b';
}

function updatePoseFeedback(feedback, target, predictions, motion) {
  const probabilities = new Map(predictions?.map(({className, probability}) => [className, probability]));
  const targetScore = probabilities.get(target);
  const scorePassed = targetScore >= poseScoreThreshold;
  updateCheck(feedback.scoreCheck,
    `${scoreCheckLabel} ${targetScore === undefined ? '待機' : scorePassed ? '✓ 達成' : '未達'}`,
    targetScore === undefined ? 'waiting' : scorePassed ? 'pass' : 'pending');
  updateCheck(feedback.motionCheck,
    `動作 ${motion === undefined ? '待機' : motion ? '✓ 成立' : '未成立'}`,
    motion === undefined ? 'waiting' : motion ? 'pass' : 'pending');

  for (const {label, card, value, fill, marker} of feedback.cards) {
    const isTarget = label === target;
    const score = probabilities.get(label);
    const text = score === undefined ? '—' : `${Math.floor(score * 100)}%`;
    if (value.textContent !== text) value.textContent = text;
    fill.style.transform = `scaleX(${score ?? 0})`;
    fill.style.background = isTarget ? (scorePassed ? '#a5dca7' : '#e8b971') : '#b89d85';
    marker.style.display = isTarget ? 'block' : 'none';
    card.toggleAttribute('data-manju-pose-target', isTarget);
    card.style.borderColor = isTarget ? (scorePassed ? '#91c898' : '#e8b971') : '#806551';
    card.style.background = isTarget && scorePassed ? '#234332' : '#402d24';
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

const packedPoseLayout = `
  [data-manju-pose-layout] {
    box-sizing: border-box;
    display: grid !important;
    grid-template-columns: minmax(0, 1fr) clamp(285px, 30vw, 420px);
    grid-template-rows: minmax(0, 1fr);
    gap: clamp(8px, 1.5vw, 22px);
    padding: clamp(8px, 1.5vw, 22px);
  }
  [data-manju-pose-layout] > .sc-root {
    min-height: 0;
    min-width: 0;
  }
  [data-manju-pose-layout] > [data-manju-pose-panel] {
    position: relative !important;
    inset: auto !important;
    align-self: center;
    min-height: 0;
    max-height: 100%;
    font-size: clamp(14px, 1.7vw, 23px);
  }
  [data-manju-pose-layout] [data-manju-pose-main] {
    display: grid !important;
  }
  [data-manju-pose-layout] video[data-manju-pose-preview] {
    width: 100% !important;
    max-width: min(205px, 32vh) !important;
    justify-self: center;
  }
  @media (max-width: 760px) and (min-height: 460px) {
    [data-manju-pose-layout] {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(0, min(75vw, 52vh)) auto;
      align-content: center;
    }
    [data-manju-pose-layout] > [data-manju-pose-panel] {
      max-height: min(44vh, 290px);
    }
    [data-manju-pose-layout] [data-manju-pose-main] {
      display: flex !important;
    }
    [data-manju-pose-layout] video[data-manju-pose-preview] {
      width: 34% !important;
      max-width: 145px !important;
    }
  }
`;

function mountPosePanel(panel, stage, runtime) {
  const player = window.scaffolding;
  const root = stage.closest('.sc-root');
  const shell = root?.parentElement;
  if (shell && player?.vm?.runtime === runtime && typeof player.relayout === 'function') {
    const rules = element('style', packedPoseLayout, '');
    shell.append(rules, panel);
    const resize = new ResizeObserver(() => player.relayout());
    return {
      show(visible) {
        shell.toggleAttribute('data-manju-pose-layout', visible);
        if (visible) resize.observe(root);
        else resize.disconnect();
        player.relayout();
      },
      dispose() {
        this.show(false);
        rules.remove();
      },
    };
  }

  // In the editor, dock to the space beside or below the current stage.
  (document.fullscreenElement ?? document.body).append(panel);
  panel.style.position = 'fixed';
  panel.style.inset = 'auto';
  panel.style.zIndex = '100';
  let restoreStage;
  const resetStage = () => {
    restoreStage?.();
    restoreStage = undefined;
  };
  const place = () => {
    resetStage();
    const box = stage.getBoundingClientRect();
    const gap = 12;
    const leftWidth = box.left - gap * 2;
    const rightWidth = window.innerWidth - box.right - gap * 2;
    const useRight = rightWidth >= leftWidth;
    const sideWidth = Math.max(leftWidth, rightWidth);
    const below = window.innerHeight - box.bottom - gap * 2;
    const above = box.top - gap * 2;
    const useSide = sideWidth >= 250;
    if (!useSide && below < 170 && above < 170 && box.height > 0) {
      const savedScale = stage.style.scale;
      const savedOrigin = stage.style.transformOrigin;
      restoreStage = () => {
        stage.style.scale = savedScale;
        stage.style.transformOrigin = savedOrigin;
      };
      const room = Math.max(64, window.innerHeight - box.top - Math.min(280, window.innerHeight * .45) - gap * 3);
      stage.style.transformOrigin = 'top left';
      stage.style.scale = String(Math.min(1, room / box.height));
      const scaled = stage.getBoundingClientRect();
      panel.style.width = `${Math.min(410, window.innerWidth - 2 * gap)}px`;
      panel.style.left = `${gap}px`;
      panel.style.top = `${scaled.bottom + gap}px`;
      panel.style.maxHeight = `${Math.max(1, window.innerHeight - scaled.bottom - 2 * gap)}px`;
      return;
    }
    const width = Math.max(1, Math.min(410, useSide ? sideWidth : window.innerWidth - 2 * gap));
    panel.style.width = `${width}px`;
    panel.style.left = `${useSide ? (useRight ? box.right + gap : box.left - gap - width) : gap}px`;
    panel.style.maxHeight = `${Math.max(1, useSide ? window.innerHeight - gap * 2 : Math.max(below, above))}px`;
    panel.style.top = `${useSide ? gap : below >= above ? box.bottom + gap : Math.max(gap, box.top - gap - panel.offsetHeight)}px`;
  };
  const resize = new ResizeObserver(place);
  return {
    show(visible) {
      if (visible) {
        place();
        window.addEventListener('resize', place);
        resize.observe(stage);
      } else {
        window.removeEventListener('resize', place);
        resize.disconnect();
        resetStage();
      }
    },
    dispose() { this.show(false); },
  };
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
    const panel = element('div', '', 'position:absolute;inset:5% 4% auto;z-index:6;box-sizing:border-box;display:grid;gap:.55em;max-height:90%;overflow:auto;overscroll-behavior:contain;padding:clamp(15px,min(3vw,4.5vh),25.5px);color:#fff1dd;background:rgba(34,23,17,.95);border:2px solid #c5a67e;border-radius:.6em;font:500 clamp(14px,min(3.2vw,4.7vh),27px) system-ui,sans-serif;');
    panel.dataset.manjuPosePanel = 'true';
    const video = document.createElement('video');
    video.dataset.manjuPosePreview = 'true';
    video.muted = true;
    video.playsInline = true;
    video.style.cssText = 'flex:none;width:36%;max-width:clamp(120px,min(24vw,36vh),204px);aspect-ratio:1;object-fit:cover;transform:scaleX(-1);border-radius:.35em;';
    const main = element('div', '', 'display:flex;align-items:center;gap:.65em;');
    main.dataset.manjuPoseMain = 'true';
    const text = element('div', '', 'flex:1;min-width:0;');
    const title = element('strong', '', 'display:block;margin-bottom:.25em;font-size:1.12em;');
    const status = element('div', '', 'line-height:1.45;');
    status.setAttribute('role', 'status');
    const skip = button('次へ');
    skip.style.cssText += 'font-size:clamp(11px,1.9vw,17px);min-height:32px;white-space:nowrap;';
    skip.addEventListener('click', () => this.waiting?.abort());
    const feedback = createPoseFeedback(this.classifier.classes);
    const controls = element('div', '', 'display:flex;align-items:center;justify-content:space-between;gap:.5em;');
    controls.append(feedback.checks, skip);
    text.append(title, status);
    main.append(video, text);
    panel.append(main, controls, feedback.scores);
    const layout = mountPosePanel(panel, parent, this.runtime);
    this.preview = {panel, video, title, status, feedback, layout};
    this.showPreviewPanel(false);
    return video;
  }

  showPreviewPanel(visible) {
    if (!this.preview) return;
    const {panel, video, layout} = this.preview;
    layout.show(visible);
    // Keep the muted video attached and playing while the prompt is hidden.
    panel.style.opacity = visible ? '1' : '0';
    panel.style.pointerEvents = visible ? 'auto' : 'none';
    panel.inert = !visible;
    if (!visible) {
      video.style.opacity = '0';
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
      const {panel, video, layout} = this.preview;
      layout.dispose();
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
    const wrapper = element('div', '', 'position:absolute;left:5%;bottom:8%;z-index:5;max-width:43%;font:600 clamp(9px,2vw,17px) system-ui,sans-serif;color:#fff1dd;');
    wrapper.dataset.manjuPoseOffer = 'true';
    const control = button('カメラでポーズ参加　オフ');
    control.setAttribute('aria-pressed', 'false');
    const status = element('div', '', 'margin-top:.4em;');
    status.setAttribute('role', 'status');
    wrapper.append(control, status);
    parent.append(wrapper);
    this.offerPanel = wrapper;
    control.addEventListener('click', () => {
      // Give the existing stage number shortcuts the keyboard again.
      control.blur();
      if (this.ready) {
        this.releaseCamera();
        control.textContent = 'カメラでポーズ参加　オフ';
        control.setAttribute('aria-pressed', 'false');
        status.textContent = '';
        return;
      }
      control.textContent = 'カメラを準備中…';
      const operation = this.requestCamera();
      this.ready = operation;
      operation.then(accepted => {
        if (this.ready !== operation || !accepted) return;
        control.textContent = 'カメラでポーズ参加　オン';
        control.setAttribute('aria-pressed', 'true');
        void this.poseModel().catch(() => {});
      }).catch(() => {
        if (this.ready !== operation) return;
        this.releaseCamera();
        control.textContent = 'カメラでポーズ参加　オフ';
        status.textContent = 'カメラなしで上演できます。';
      });
    });
  }

  hideOffer() {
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
    const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
    try {
      if (!await duringStartup(this.ready) || signal.aborted) return;
      preview = this.preview;
      if (!preview) return;
      const {panel, video, title, status, feedback} = preview;
      panel.dataset.manjuPoseGate = actor;
      title.textContent = prompt.title;
      status.textContent = prompt.instruction;
      updatePoseFeedback(feedback, expectedClass, undefined, undefined);
      this.showPreviewPanel(true);
      if (!this.stream?.getVideoTracks().some(track => track.readyState === 'live')) {
        throw new Error('The pose camera stream ended.');
      }
      if (!await duringStartup(waitForCameraFrames(video, signal))) return;
      previewReady = true;
      video.style.opacity = '1';

      const model = await duringStartup(this.poseModel());
      if (!model || signal.aborted) return;
      clearTimeout(timer);
      timer = setTimeout(() => abort.abort(), 15000);
      while (!signal.aborted) {
        const frame = await Promise.race([model.estimatePose(video, false), stopped]);
        if (!frame || signal.aborted) break;
        const motion = tryGesture(frame.pose, performance.now());
        const predictions = await Promise.race([model.predict(frame.posenetOutput), stopped]);
        if (!predictions || signal.aborted) break;
        updatePoseFeedback(feedback, expectedClass, predictions, motion);
        if (motion && matchesPoseClass(predictions, expectedClass)) {
          panel.dataset.manjuPoseRecognized = 'true';
          status.textContent = 'ポーズができました！';
          await Promise.race([wait(450), stopped]);
          break;
        }
        await Promise.race([wait(65), stopped]);
      }
    } catch {
      if (!signal.aborted && preview) {
        updatePoseFeedback(preview.feedback, expectedClass, undefined, undefined);
        preview.status.textContent = previewReady
          ? 'ポーズ認識を開始できないため先へ進みます。'
          : 'カメラ映像を表示できないため先へ進みます。';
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

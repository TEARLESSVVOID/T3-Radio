// T3-Radio NUI 音频链路
// 优先 AMBE 2+（需要 NUI 支持 WebAssembly）；不可用时自动降级 ADPCM。
// 上行：麦克风 -> 3.4kHz 限带 -> 8kHz -> 静噪 -> 编码 -> 包 -> NUI 回调 -> Node
// 下行：Node -> NUI -> 抖动缓冲 -> 解码 -> 无线电滤波 -> 距离增益 -> 声像 -> 输出

import {
  AdpcmEncoder,
  AdpcmDecoder,
  ADPCM_FRAME_BYTES,
  ADPCM_FRAME_SAMPLES,
} from './cl_adpcm.js';
import {
  AmbeTxPipeline,
  AmbeRxPipeline,
} from '../../server/voice_processing/ambe-pipeline.js';
import { SoundBank } from '../ui/cl_sounds.js';

const FALLBACK_RESOURCE = 't3-radio';
const FMT_AMBE = 0;
const FMT_ADPCM = 1;
const AMBE_FRAME_BYTES = 7;
const AMBE_FRAMES_PER_PACKET = 4;
const ADPCM_FRAMES_PER_PACKET = 2;
const VOICE_RATE = 8000;
const ADPCM_GAIN = 0.6;
const JITTER_MAX_HOLD = 6;        // 最多缓存 6 个包（4 帧/包 = 480ms）

const RESOURCE = (() => {
  try {
    return typeof GetParentResourceName === 'function' ? GetParentResourceName() : FALLBACK_RESOURCE;
  } catch {
    return FALLBACK_RESOURCE;
  }
})();

let audioPromise = null;
let ctx = null;
let capture = null;
let playback = null;
let sfx = null;

let micStream = null;
let micActive = false;
let micStarting = false;
let micFailed = false;

let ambe = null;
let ambeTried = false;
let ambeReady = false;
let channelAmbe = false;

let carry = new Float32Array(0);
let carryPos = 0;

let seq = 0;
let txFormat = FMT_ADPCM;
let pendingFrames = [];

let adpcmEncoder = new AdpcmEncoder();
const adpcmDecoder = new AdpcmDecoder();
let adpcmSamples = new Float32Array(0);
let adpcmFrames = [];

// 音频节点链
let masterGain = null;
let voiceGain = null;
let sfxBus = null;
let rxGain = null;
let panner = null;
let rxFilter = null;
let noiseGate = 0.008;
let volume = { voice: 0.85, sfx: 0.9 };

// 抖动缓冲：按 seq 排序，缺口超过阈值就丢弃重排
let jitterNext = -1;
const jitterQueue = new Map();
let jitterLost = 0;
let jitterReordered = 0;

function post(name, body) {
  return fetch(`https://${RESOURCE}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(body || {}),
  }).catch(() => null);
}

function log(text) {
  post('uiLog', { text });
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromBase64(text) {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ---------------------------------------------------------------- 初始化

function buildChain(context) {
  masterGain = context.createGain();
  masterGain.gain.value = 1;
  masterGain.connect(context.destination);

  voiceGain = context.createGain();
  voiceGain.gain.value = volume.voice;

  panner = context.createStereoPanner ? context.createStereoPanner() : null;
  rxGain = context.createGain();
  rxGain.gain.value = 1;

  // 无线电滤波：300Hz 以下、3kHz 以上全部削掉，1.8kHz 稍微提一点
  const highpass = context.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 280;
  highpass.Q.value = 0.7;

  const lowpass = context.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 3050;
  lowpass.Q.value = 0.7;

  const presence = context.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 1750;
  presence.gain.value = 3.5;
  presence.Q.value = 1.1;

  highpass.connect(lowpass);
  lowpass.connect(presence);
  presence.connect(rxGain);
  if (panner) {
    rxGain.connect(panner);
    panner.connect(voiceGain);
  } else {
    rxGain.connect(voiceGain);
  }
  voiceGain.connect(masterGain);

  sfxBus = context.createGain();
  sfxBus.gain.value = volume.sfx;
  sfxBus.connect(masterGain);

  rxFilter = highpass;
}

async function initAudio() {
  ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  if (ctx.state === 'suspended') {
    try { await ctx.resume(); } catch { /* 等下一次交互再恢复 */ }
  }

  buildChain(ctx);

  await ctx.audioWorklet.addModule('../audio/cl_capture-worklet.js');
  await ctx.audioWorklet.addModule('../audio/cl_playback-worklet.js');

  playback = new AudioWorkletNode(ctx, 't3-playback', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
  playback.connect(rxFilter);

  sfx = new SoundBank();
  sfx.load(ctx, sfxBus).then((result) => {
    if (result.failed.length > 0) {
      log(`音效加载失败: ${result.failed.join(', ')}`);
    }
  }).catch((err) => {
    log(`音效初始化失败: ${err && err.message ? err.message : err}`);
  });
}

function ensureAudio() {
  if (!audioPromise) {
    audioPromise = initAudio().catch((err) => {
      audioPromise = null;
      throw err;
    });
  }
  return audioPromise;
}

function playSfx(name) {
  ensureAudio().then(() => {
    if (sfx) sfx.play(name);
  }).catch(() => {});
}

// CEF 里 AudioContext 需要一次用户交互才能出声
function unlock() {
  ensureAudio().then(() => {
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }).catch(() => {});
}
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });

// ---------------------------------------------------------------- 声码器探测

function wasmAvailable() {
  try {
    return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  } catch {
    return false;
  }
}

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} 超时 ${ms}ms`)), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); });
  });
}

async function tryInitAmbe() {
  if (ambeTried) return ambeReady;
  ambeTried = true;

  if (!wasmAvailable()) {
    ambeReady = false;
    post('codecCap', { ambe: false });
    log('NUI 不支持 WebAssembly，使用 ADPCM');
    return false;
  }

  try {
    const pair = await withTimeout((async () => {
      const tx = await AmbeTxPipeline.create();
      const rx = await AmbeRxPipeline.create();
      return { tx, rx };
    })(), 10000, 'AMBE 初始化');

    ambe = pair;
    ambeReady = true;
    post('codecCap', { ambe: true });
    log('AMBE 2+ 声码器已就绪');
  } catch (err) {
    ambe = null;
    ambeReady = false;
    post('codecCap', { ambe: false });
    log(`AMBE 不可用，使用 ADPCM：${err && err.message ? err.message : err}`);
  }
  return ambeReady;
}

function useAmbe() {
  return ambeReady && channelAmbe && ambe !== null;
}

// ---------------------------------------------------------------- 采集

// 静噪：低于门限的底噪压到 15%，不做硬切（硬切会让 AMBE 静音判定抽风）
function gate(pcm) {
  if (noiseGate <= 0) return pcm;
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
  const rms = Math.sqrt(sum / Math.max(1, pcm.length));
  if (rms >= noiseGate) return pcm;
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] * 0.15;
  return out;
}

async function startMic() {
  if (micActive || micStarting) return;
  micStarting = true;
  try {
    await ensureAudio();
    if (ctx.state === 'suspended') await ctx.resume();

    if (!micStream) {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      const source = ctx.createMediaStreamSource(micStream);
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 310;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 3400;

      capture = new AudioWorkletNode(ctx, 't3-capture');
      capture.port.onmessage = (event) => {
        const data = event.data;
        if (data && data.type === 'pcm') onMicPcm(data.data);
      };

      source.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(capture);
      // 不接 destination，避免自己的声音回放
    }

    carry = new Float32Array(0);
    carryPos = 0;
    pendingFrames = [];
    adpcmFrames = [];
    adpcmSamples = new Float32Array(0);
    adpcmEncoder = new AdpcmEncoder();
    txFormat = useAmbe() ? FMT_AMBE : FMT_ADPCM;

    capture.port.postMessage({ type: 'active', active: true });
    micActive = true;
    micFailed = false;
  } catch (err) {
    const name = err && err.name ? err.name : '';
    let reason = err && err.message ? err.message : String(err);
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      reason = '麦克风权限被拒绝，请在 FiveM 设置里允许 NUI 使用麦克风';
    } else if (name === 'NotFoundError') {
      reason = '找不到麦克风设备';
    } else if (name === 'NotReadableError') {
      reason = '麦克风被其他程序占用';
    }
    micFailed = true;
    log(`麦克风启动失败：${reason}`);
    post('radioAction', { action: '__micFailed', value: reason });
  } finally {
    micStarting = false;
  }
}

function stopMic(flush) {
  micActive = false;
  if (capture) capture.port.postMessage({ type: 'active', active: false });

  if (flush !== false) {
    flushAmbe(true);
    flushAdpcm(true);
  } else {
    pendingFrames = [];
    adpcmFrames = [];
    adpcmSamples = new Float32Array(0);
  }
}

// 任意采样率 -> 8kHz，线性插值；输入前已做 3.4kHz 低通
function resampleTo8k(input) {
  const step = ctx.sampleRate / VOICE_RATE;
  const merged = new Float32Array(carry.length + input.length);
  merged.set(carry, 0);
  merged.set(input, carry.length);

  const out = new Float32Array(Math.ceil(merged.length / step) + 1);
  let n = 0;
  let pos = carryPos;
  while (pos + 1 < merged.length) {
    const i = Math.floor(pos);
    const frac = pos - i;
    out[n++] = merged[i] + (merged[i + 1] - merged[i]) * frac;
    pos += step;
  }

  const keep = Math.floor(pos);
  carry = merged.slice(keep);
  carryPos = pos - keep;
  return out.subarray(0, n);
}

function onMicPcm(pcm) {
  if (!micActive) return;
  const pcm8k = resampleTo8k(gate(pcm));
  if (micFailed) return;
  if (txFormat === FMT_AMBE && ambe) feedAmbe(pcm8k);
  else feedAdpcm(pcm8k);
}

function feedAmbe(pcm8k) {
  const frames = ambe.tx.push(pcm8k);
  for (const frame of frames) {
    pendingFrames.push(frame);
    if (pendingFrames.length >= AMBE_FRAMES_PER_PACKET) flushAmbe(false);
  }
}

function flushAmbe(force) {
  if (pendingFrames.length === 0) return;
  if (!force && pendingFrames.length < AMBE_FRAMES_PER_PACKET) return;
  sendPacket(FMT_AMBE, pendingFrames);
  pendingFrames = [];
}

function feedAdpcm(pcm8k) {
  const merged = new Float32Array(adpcmSamples.length + pcm8k.length);
  merged.set(adpcmSamples, 0);
  merged.set(pcm8k, adpcmSamples.length);

  let offset = 0;
  while (merged.length - offset >= ADPCM_FRAME_SAMPLES) {
    const pcm = new Int16Array(ADPCM_FRAME_SAMPLES);
    for (let i = 0; i < ADPCM_FRAME_SAMPLES; i++) {
      const v = Math.max(-1, Math.min(1, merged[offset + i])) * 32767;
      pcm[i] = Math.max(-32768, Math.min(32767, Math.round(v)));
    }
    const frame = new Uint8Array(ADPCM_FRAME_BYTES);
    adpcmEncoder.encode(pcm, frame);
    adpcmFrames.push(frame);
    offset += ADPCM_FRAME_SAMPLES;
    if (adpcmFrames.length >= ADPCM_FRAMES_PER_PACKET) flushAdpcm(false);
  }

  adpcmSamples = merged.slice(offset);
}

function flushAdpcm(force) {
  if (adpcmFrames.length === 0) return;
  if (!force && adpcmFrames.length < ADPCM_FRAMES_PER_PACKET) return;
  sendPacket(FMT_ADPCM, adpcmFrames);
  adpcmFrames = [];
}

function sendPacket(format, frames) {
  let size = 1;
  for (const frame of frames) size += frame.length;
  const packet = new Uint8Array(size);
  packet[0] = format;
  let offset = 1;
  for (const frame of frames) {
    packet.set(frame, offset);
    offset += frame.length;
  }
  seq += 1;
  post('voicePacket', { payload: toBase64(packet), seq });
}

// ---------------------------------------------------------------- 抖动缓冲

/**
 * 按 seq 排序投递：乱序的包先缓存，等缺口补上再连续吐出；
 * 缓存超过 JITTER_MAX_HOLD 就放弃缺口，从最小可用 seq 继续，避免延迟越积越大。
 */
function jitterPush(packetSeq, packet) {
  if (!Number.isFinite(packetSeq) || packetSeq <= 0) return [packet];
  if (jitterNext < 0) jitterNext = packetSeq;

  if (packetSeq < jitterNext) {
    jitterLost += 1; // 迟到的包直接丢
    return [];
  }

  if (packetSeq > jitterNext) jitterReordered += 1;

  jitterQueue.set(packetSeq, packet);
  if (jitterQueue.size > JITTER_MAX_HOLD) {
    let min = Infinity;
    for (const key of jitterQueue.keys()) if (key < min) min = key;
    jitterNext = min;
    jitterLost += 1;
  }

  const out = [];
  while (jitterQueue.has(jitterNext)) {
    out.push(jitterQueue.get(jitterNext));
    jitterQueue.delete(jitterNext);
    jitterNext += 1;
  }
  return out;
}

// ---------------------------------------------------------------- 解码

function decodeAmbe(body) {
  if (!ambe || !playback) return;
  for (let offset = 0; offset + AMBE_FRAME_BYTES <= body.length; offset += AMBE_FRAME_BYTES) {
    const pcm = ambe.rx.pushFrame(body.subarray(offset, offset + AMBE_FRAME_BYTES));
    playback.port.postMessage({ type: 'push', data: pcm });
  }
}

function decodeAdpcm(body) {
  if (!playback) return;
  for (let offset = 0; offset + ADPCM_FRAME_BYTES <= body.length; offset += ADPCM_FRAME_BYTES) {
    const pcm = new Int16Array(ADPCM_FRAME_SAMPLES);
    adpcmDecoder.decode(body.subarray(offset, offset + ADPCM_FRAME_BYTES), pcm);
    const f32 = new Float32Array(ADPCM_FRAME_SAMPLES);
    for (let i = 0; i < ADPCM_FRAME_SAMPLES; i++) {
      f32[i] = (pcm[i] / 32767) * ADPCM_GAIN;
    }
    playback.port.postMessage({ type: 'push', data: f32 });
  }
}

function applySpatial(pan, gain) {
  if (!ctx) return;
  const at = ctx.currentTime;
  if (panner && Number.isFinite(pan)) {
    panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), at, 0.08);
  }
  if (rxGain && Number.isFinite(gain)) {
    rxGain.gain.setTargetAtTime(Math.max(0.05, Math.min(1, gain)), at, 0.12);
  }
}

function onRx(payload, from, packetSeq, pan, gain) {
  if (typeof payload !== 'string' || !payload) return;
  ensureAudio().then(() => {
    const bytes = fromBase64(payload);
    if (bytes.length < 2) return;

    applySpatial(pan, gain);

    const body = bytes.subarray(1);
    const ordered = jitterPush(packetSeq, { format: bytes[0], body });
    for (const pkt of ordered) {
      if (pkt.format === FMT_AMBE) decodeAmbe(pkt.body);
      else if (pkt.format === FMT_ADPCM) decodeAdpcm(pkt.body);
    }
  }).catch((err) => {
    log(`播放初始化失败：${err && err.message ? err.message : err}`);
  });
}

// ---------------------------------------------------------------- 消息

window.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') return;

  if (data.type === 'ptt') {
    playSfx(data.down === true ? 'permit' : 'release');
    if (data.down === true) startMic();
    else stopMic(true);
  } else if (data.type === 'power') {
    playSfx('power');
    if (data.value !== true) stopMic(false);
  } else if (data.type === 'rx') {
    onRx(data.payload, data.from, Number(data.seq) || 0, Number(data.pan), Number(data.gain));
  } else if (data.type === 'txDenied') {
    stopMic(false);
    jitterQueue.clear();
    jitterNext = -1;
  } else if (data.type === 'config') {
    channelAmbe = data.ambe === true;
  } else if (data.type === 'joined') {
    channelAmbe = false;
    jitterQueue.clear();
    jitterNext = -1;
    jitterLost = 0;
    jitterReordered = 0;
  } else if (data.type === 'talker') {
    if (data.active !== true && playback) {
      playback.port.postMessage({ type: 'flush' });
      jitterQueue.clear();
      jitterNext = -1;
    }
  } else if (data.type === 'volume') {
    const v = Number(data.voice);
    const s = Number(data.sfx);
    if (Number.isFinite(v)) volume.voice = Math.max(0, Math.min(1, v));
    if (Number.isFinite(s)) volume.sfx = Math.max(0, Math.min(1, s));
    const gate = Number(data.noiseGate);
    if (Number.isFinite(gate)) noiseGate = Math.max(0, Math.min(0.3, gate));
    if (ctx && voiceGain) voiceGain.gain.setTargetAtTime(volume.voice, ctx.currentTime, 0.05);
    if (ctx && sfxBus) sfxBus.gain.setTargetAtTime(volume.sfx, ctx.currentTime, 0.05);
  } else if (data.type === 'sound' && typeof data.name === 'string') {
    playSfx(data.name);
  } else if (data.type === 'noiseGate') {
    const value = Number(data.value);
    if (Number.isFinite(value)) noiseGate = Math.max(0, value);
  }
});

tryInitAmbe();

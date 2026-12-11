// T3-Radio NUI 音频链路
// 优先 AMBE 2+（需要 NUI 支持 WebAssembly）；不可用时自动降级 ADPCM。
// 上行：麦克风 -> 8kHz -> 编码 -> 包 -> NUI 回调 -> Node 后端
// 下行：Node 后端 -> 客户端事件 -> NUI -> 解码 -> 播放 Worklet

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
let powerOn = false;
let bootTimer = null;

let micStream = null;
let micActive = false;
let micStarting = false;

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

function post(name, body) {
  return fetch(`https://${RESOURCE}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(body || {}),
  }).catch(() => null);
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

async function initAudio() {
  ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  if (ctx.state === 'suspended') {
    try { await ctx.resume(); } catch { /* 等下一次按键再恢复 */ }
  }

  await ctx.audioWorklet.addModule('../audio/cl_capture-worklet.js');
  await ctx.audioWorklet.addModule('../audio/cl_playback-worklet.js');

  playback = new AudioWorkletNode(ctx, 't3-playback', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
  playback.connect(ctx.destination);

  sfx = new SoundBank();
  sfx.load(ctx, ctx.destination).then((result) => {
    if (result.failed.length > 0) {
      post('uiLog', { text: `音效加载失败: ${result.failed.join(', ')}` });
    }
  }).catch((err) => {
    post('uiLog', { text: `音效初始化失败: ${err && err.message ? err.message : err}` });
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

async function tryInitAmbe() {
  if (ambeTried) return ambeReady;
  ambeTried = true;
  try {
    const tx = await AmbeTxPipeline.create();
    const rx = await AmbeRxPipeline.create();
    ambe = { tx, rx };
    ambeReady = true;
    post('codecCap', { ambe: true });
    post('uiLog', { text: 'AMBE 2+ 声码器已就绪' });
  } catch (err) {
    ambeReady = false;
    post('codecCap', { ambe: false });
    post('uiLog', {
      text: `AMBE 不可用，使用 ADPCM：${err && err.message ? err.message : err}`,
    });
  }
  return ambeReady;
}

function useAmbe() {
  return ambeReady && channelAmbe && ambe !== null;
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
  } catch (err) {
    post('uiLog', { text: `麦克风启动失败：${err && err.message ? err.message : err}` });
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
  const pcm8k = resampleTo8k(pcm);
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

function onRx(payload) {
  if (typeof payload !== 'string' || !payload) return;
  ensureAudio().then(() => {
    const bytes = fromBase64(payload);
    if (bytes.length < 2) return;

    const body = bytes.subarray(1);
    if (bytes[0] === FMT_AMBE) decodeAmbe(body);
    else if (bytes[0] === FMT_ADPCM) decodeAdpcm(body);
  }).catch((err) => {
    post('uiLog', { text: `播放初始化失败：${err && err.message ? err.message : err}` });
  });
}

window.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') return;

  if (data.type === 'ptt') {
    playSfx(data.down === true ? 'permit' : 'release');
    if (data.down === true) startMic();
    else stopMic(true);
  } else if (data.type === 'power') {
    playSfx('power');
    powerOn = data.value === true;
    clearTimeout(bootTimer);
    if (powerOn) {
      bootTimer = setTimeout(() => post('booted', {}), 2600);
    }
  } else if (data.type === 'rx') {
    onRx(data.payload);
  } else if (data.type === 'txDenied') {
    stopMic(false);
  } else if (data.type === 'config') {
    channelAmbe = data.ambe === true;
  } else if (data.type === 'joined') {
    channelAmbe = false;
  } else if (data.type === 'talker') {
    if (data.active !== true && playback) {
      playback.port.postMessage({ type: 'flush' });
    }
  } else if (data.type === 'sound' && typeof data.name === 'string') {
    playSfx(data.name);
  }
});

tryInitAmbe();
post('uiReady', {});

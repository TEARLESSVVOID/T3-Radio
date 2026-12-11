'use strict';

const crypto = require('crypto');

// T3-Radio 服务端语音中继（Node 22）
// - 玩家用 /radiochannel <频道> 加入频道；默认不加入任何频道
// - 半双工：同一频道同时只允许一个人发射
// - 语音包首字节标记编码：0=AMBE，1=ADPCM
// - 只有频道内所有人都支持 AMBE 时，才允许传输 AMBE 包；否则统一走 ADPCM
// 所有原生调用都发生在 onNet/on 的事件线程里，避免 Node 回调的线程亲和性问题。

const FMT_AMBE = 0;
const FMT_ADPCM = 1;
const AMBE_FRAME_BYTES = 7;
const ADPCM_FRAME_BYTES = 83;
const AMBE_MAX_FRAMES = 4;      // 4 帧 = 80ms
const ADPCM_MAX_FRAMES = 2;     // 2 帧 = 40ms
const MAX_PAYLOAD_CHARS = 512;
const MAX_PACKETS_PER_SECOND = 40;
const TALKER_TIMEOUT_MS = 2500;

// RID：沿用 DMR/P25 常见的 7 位数字格式，随机分配，在线期间不重复
const RID_MIN = 1;
const RID_MAX = 9999999;

/** @type {Map<number, string>} 玩家 -> RID */
const rids = new Map();
/** @type {Set<string>} 已占用的 RID */
const usedRids = new Set();

/** @type {Map<number, string>} 玩家 -> 频道 */
const members = new Map();
/** @type {Map<string, Set<number>>} 频道 -> 玩家集合 */
const channels = new Map();
/** @type {Map<string, {src: number, at: number}>} 频道 -> 当前发射者 */
const talkers = new Map();
/** @type {Map<number, boolean>} 玩家 -> 是否支持 AMBE 解码 */
const caps = new Map();
/** @type {Map<number, {start: number, count: number}>} 玩家 -> 限流窗口 */
const rates = new Map();

function now() {
  return Date.now();
}

// FiveM 在事件回调里把触发者挂在 source 上；Node 里通常通过 global.source 访问
function playerSource() {
  if (typeof source !== 'undefined' && source !== null) return Number(source);
  return playerSource();
}

function normalizeChannel(value) {
  if (typeof value !== 'string') return null;
  const channel = value.trim();
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(channel)) return null;
  return channel;
}

function assignRid(src) {
  const existing = rids.get(src);
  if (existing) {
    emitNet('t3-radio:rid:assigned', src, existing);
    return existing;
  }

  let rid;
  do {
    rid = String(crypto.randomInt(RID_MIN, RID_MAX + 1)).padStart(7, '0');
  } while (usedRids.has(rid));

  usedRids.add(rid);
  rids.set(src, rid);
  emitNet('t3-radio:rid:assigned', src, rid);
  return rid;
}

function releaseRid(src) {
  const rid = rids.get(src);
  if (!rid) return;
  rids.delete(src);
  usedRids.delete(rid);
}

function channelAmbe(channel) {
  const set = channels.get(channel);
  if (!set || set.size === 0) return false;
  for (const src of set) {
    if (caps.get(src) !== true) return false;
  }
  return true;
}

function pushConfig(channel) {
  const set = channels.get(channel);
  if (!set) return;
  const ambe = channelAmbe(channel);
  for (const dst of set) {
    emitNet('t3-radio:voice:config', dst, { ambe });
  }
}

function broadcast(channel, except, event, ...args) {
  const set = channels.get(channel);
  if (!set) return;
  for (const dst of set) {
    if (dst !== except) emitNet(event, dst, ...args);
  }
}

function leave(src) {
  const channel = members.get(src);
  members.delete(src);
  rates.delete(src);
  caps.delete(src);
  if (!channel) return;

  const set = channels.get(channel);
  if (set) {
    set.delete(src);
    if (set.size === 0) channels.delete(channel);
  }

  const talker = talkers.get(channel);
  if (talker && talker.src === src) {
    talkers.delete(channel);
    broadcast(channel, src, 't3-radio:voice:talker', src, false);
  }

  if (channels.has(channel)) pushConfig(channel);
}

function join(src, channel) {
  leave(src);
  members.set(src, channel);
  if (!caps.has(src)) caps.set(src, false);

  let set = channels.get(channel);
  if (!set) {
    set = new Set();
    channels.set(channel, set);
  }
  set.add(src);

  emitNet('t3-radio:voice:joined', src, channel);
  pushConfig(channel);
}

function rateOk(src) {
  const t = now();
  let window = rates.get(src);
  if (!window || t - window.start >= 1000) {
    window = { start: t, count: 0 };
    rates.set(src, window);
  }
  window.count += 1;
  return window.count <= MAX_PACKETS_PER_SECOND;
}

// 返回编码格式（0/1），非法包返回 -1
function packetFormat(payload) {
  if (typeof payload !== 'string' || payload.length === 0 || payload.length > MAX_PAYLOAD_CHARS) {
    return -1;
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return -1;

  let bytes;
  try {
    bytes = Buffer.from(payload, 'base64');
  } catch {
    return -1;
  }
  if (bytes.length < 2) return -1;

  const format = bytes[0];
  const body = bytes.length - 1;
  if (format === FMT_AMBE) {
    const frames = body / AMBE_FRAME_BYTES;
    return Number.isInteger(frames) && frames >= 1 && frames <= AMBE_MAX_FRAMES ? format : -1;
  }
  if (format === FMT_ADPCM) {
    const frames = body / ADPCM_FRAME_BYTES;
    return Number.isInteger(frames) && frames >= 1 && frames <= ADPCM_MAX_FRAMES ? format : -1;
  }
  return -1;
}

onNet('t3-radio:voice:join', (channel) => {
  const src = playerSource();
  if (!src) return;
  const normalized = normalizeChannel(channel);
  if (!normalized) return;
  join(src, normalized);
});

onNet('t3-radio:voice:cap', (ambe) => {
  const src = playerSource();
  const channel = members.get(src);
  if (!channel) return;
  caps.set(src, ambe === true);
  pushConfig(channel);
});

onNet('t3-radio:voice:tx', (payload, seq) => {
  const src = playerSource();
  const channel = members.get(src);
  if (!channel || !rateOk(src)) return;

  const format = packetFormat(payload);
  if (format < 0) return;

  const t = now();
  let talker = talkers.get(channel);
  if (talker && talker.src !== src && t - talker.at < TALKER_TIMEOUT_MS) {
    return; // 频道里已经有人在发射
  }
  if (!talker || talker.src !== src) {
    talker = { src, at: t };
    talkers.set(channel, talker);
    broadcast(channel, src, 't3-radio:voice:talker', src, true);
  }
  talker.at = t;

  const set = channels.get(channel);
  if (!set) return;
  for (const dst of set) {
    if (dst === src) continue;
    // AMBE 包只发给能解码的客户端
    if (format === FMT_AMBE && caps.get(dst) !== true) continue;
    emitNet('t3-radio:voice:rx', dst, payload, src, Number(seq) || 0);
  }
});

onNet('t3-radio:voice:ptt', (down) => {
  const src = playerSource();
  const channel = members.get(src);
  if (!channel) return;

  const talker = talkers.get(channel);
  if (down === true) {
    if (talker && talker.src !== src && now() - talker.at < TALKER_TIMEOUT_MS) {
      emitNet('t3-radio:voice:denied', src, 'busy');
      return;
    }
    talkers.set(channel, { src, at: now() });
    broadcast(channel, src, 't3-radio:voice:talker', src, true);
  } else if (talker && talker.src === src) {
    talkers.delete(channel);
    broadcast(channel, src, 't3-radio:voice:talker', src, false);
  }
});

onNet('t3-radio:rid:request', () => {
  const src = playerSource();
  if (src) assignRid(src);
});

on('playerDropped', () => {
  const src = playerSource();
  leave(src);
  releaseRid(src);
});

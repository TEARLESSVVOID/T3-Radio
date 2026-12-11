(function () {
'use strict';

// T3-Radio 服务端语音中继（FXServer Node 22）
// 职责：
//   1. 频道成员表 / 半双工仲裁 / 繁忙与紧急抢占
//   2. RID 分配与持久化（按玩家 license 存档）
//   3. 编码能力协商：全员 AMBE 才走 AMBE；混编时服务端把 AMBE 转成 ADPCM 发给不支持的客户端
//   4. 限流与负载校验；所有原生调用都在事件线程里，避免 Node 回调的线程亲和性问题
//
// 入频道只能由服务端 Lua（sv_auth.lua）桥接过来，客户端无法直接加入：
//   Lua 校验权限后 TriggerEvent('t3-radio:bridge:join', src, channel)

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
// FiveM 的入口脚本里没有 __dirname / module 这些 CommonJS 包装变量；
// 全局有就用全局，没有再从核心模块取，保证两种环境都能跑。
const timers = typeof setInterval === 'function'
	? { setInterval, clearInterval }
	: require('timers');
const NodeBuffer = typeof Buffer !== 'undefined' ? Buffer : require('buffer').Buffer;
// FXServer 通过资源根目录的 dummy.js 加载本文件，相对路径会解析到资源根，
// 所以这里必须用资源绝对路径去找同目录的模块。
function moduleDir() {
	const candidates = [];
	try {
		const res = GetResourcePath(GetCurrentResourceName());
		if (typeof res === 'string' && res.length > 0) {
			candidates.push(path.join(res, 'server', 'voice_processing'));
		}
	} catch { /* 不在 FXServer 里（例如自检脚本） */ }
	// 自检脚本（真正的 Node）里 __dirname 是模块目录；FiveM 里这个变量不存在
	if (typeof __dirname === 'string' && __dirname.length > 0) {
		candidates.push(__dirname, path.join(__dirname, 'server', 'voice_processing'));
	}

	for (const dir of candidates) {
		try {
			if (fs.existsSync(path.join(dir, 'sv_transcode.js'))) return dir;
		} catch { /* 继续下一个 */ }
	}
	return candidates.length > 0 ? candidates[0] : '.';
}

const MODULE_DIR = moduleDir();
const transcode = require(path.join(MODULE_DIR, 'sv_transcode.js'));

const FMT_AMBE = 0;
const FMT_ADPCM = 1;
const AMBE_FRAME_BYTES = 7;
const ADPCM_FRAME_BYTES = 83;
const AMBE_MAX_FRAMES = 4;      // 4 帧 = 80ms
const ADPCM_MAX_FRAMES = 2;     // 2 帧 = 40ms
const MAX_PAYLOAD_CHARS = 512;
const MAX_PACKETS_PER_SECOND = 40;
const TALKER_TIMEOUT_MS = 2500;
const RID_MIN = 1;
const RID_MAX = 9999999;
const PERSIST_FLUSH_MS = 5000;

/** @type {Map<number, string>} 玩家 -> RID */
const rids = new Map();
/** @type {Set<string>} 本局已占用的 RID */
const usedRids = new Set();
/** @type {Map<number, string>} 玩家 -> 频道 */
const members = new Map();
/** @type {Map<string, Set<number>>} 频道 -> 玩家集合 */
const channels = new Map();
/** @type {Map<string, {src:number, at:number, emergency:boolean}>} 频道 -> 当前发射者 */
const talkers = new Map();
/** @type {Map<number, boolean>} 玩家 -> 是否支持 AMBE */
const caps = new Map();
/** @type {Map<number, {start:number, count:number, dropped:number}>} 玩家 -> 限流窗口 */
const rates = new Map();
/** @type {Map<string, import('./sv_transcode.js').TranscodeStream>} 频道 -> 转码流 */
const streams = new Map();
/** @type {Map<number, {rx:number, tx:number, lost:number, lastSeq:number}>} 玩家 -> 统计 */
const stats = new Map();
/** @type {Map<string, {zone:string, alias:string, frequency:number, type:string, rid:string}>} 频道 -> 展示信息 */
const meta = new Map();
/** @type {Set<string>} 服务端允许的频道白名单（来自 Lua 的 Config.Zones） */
let allowed = null;
let ridsFile = null;
let persistTimer = null;
let dirty = false;

// ---------------------------------------------------------------- 基础工具

function now() {
	return Date.now();
}

// FiveM 在事件回调里把触发的玩家挂在全局 source 上。
// 这里必须只读 global.source，任何递归兜底都会直接栈溢出。
function srcOf() {
	const raw = typeof global !== 'undefined' ? global.source : undefined;
	const n = Number(raw);
	return Number.isFinite(n) && n > 0 ? n : 0;
}

function logger(level, ...args) {
	if (level > 3) return; // 与 Config.logLevel 默认值对齐，预留
	try {
		if (typeof console !== 'undefined' && console.log) console.log('[t3-radio]', ...args);
	} catch { /* 忽略日志异常 */ }
}

function normalizeChannel(value) {
	if (typeof value !== 'string') return null;
	const channel = value.trim();
	if (!/^[A-Za-z0-9_-]{1,32}$/.test(channel)) return null;
	return channel;
}

function channelAllowed(channel) {
	if (!allowed) return false;
	return allowed.has(channel);
}

function setAllowed(list) {
	if (!Array.isArray(list)) return;
	allowed = new Set(list.filter((v) => typeof v === 'string'));
}

// ---------------------------------------------------------------- RID

function resourceDirOrDot() {
	try {
		const res = GetResourcePath(GetCurrentResourceName());
		if (typeof res === 'string' && res.length > 0) return res;
	} catch { /* 不在 FXServer 里 */ }
	try {
		if (typeof process !== 'undefined' && typeof process.cwd === 'function') return process.cwd();
	} catch { /* 忽略 */ }
	return '.';
}

function ridFilePath() {
	if (ridsFile) return ridsFile;
	try {
		const resourcePath = GetResourcePath(GetCurrentResourceName());
		ridsFile = path.join(resourcePath, 'data', 'rids.json');
	} catch {
		ridsFile = path.join(resourceDirOrDot(), 'data', 'rids.json');
	}
	return ridsFile;
}

/** @type {Record<string, string>} */
let ridStore = {};

function loadRidStore() {
	try {
		const file = ridFilePath();
		if (fs.existsSync(file)) {
			ridStore = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
		}
	} catch (err) {
		ridStore = {};
		logger(1, 'RID 存档读取失败，改用内存模式:', err && err.message ? err.message : err);
	}

	for (const rid of Object.values(ridStore)) {
		if (typeof rid === 'string') usedRids.add(rid);
	}
	startFlushTimer();
}

function persistRid() {
	dirty = true;
}

function startFlushTimer() {
	if (persistTimer) return;
	persistTimer = timers.setInterval(() => {
		if (!dirty) return;
		dirty = false;
		try {
			const file = ridFilePath();
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, JSON.stringify(ridStore, null, 2));
		} catch (err) {
			logger(1, 'RID 存档写入失败:', err && err.message ? err.message : err);
		}
	}, PERSIST_FLUSH_MS);
	if (persistTimer && typeof persistTimer.unref === 'function') persistTimer.unref();
}

function identifierOf(src) {
	for (const prefix of ['license:', 'license2:', 'discord:', 'steam:']) {
		try {
			const value = GetPlayerIdentifierByType(src, prefix.slice(0, -1));
			if (typeof value === 'string' && value.length > 0) return value;
		} catch { /* 该原生不可用时继续尝试下一种 */ }
	}
	try {
		const list = GetPlayerIdentifiers(src);
		if (Array.isArray(list) && list.length > 0) return String(list[0]);
	} catch { /* 忽略 */ }
	return `src:${src}`;
}

function assignRid(src) {
	const key = identifierOf(src);
	const saved = ridStore[key];
	const existing = rids.get(src) || (saved && !usedRids.has(saved) ? saved : null);

	if (existing) {
		usedRids.add(existing);
		rids.set(src, existing);
		emitNet('t3-radio:rid:assigned', src, existing, saved === existing);
		return existing;
	}

	let rid;
	do {
		rid = String(crypto.randomInt(RID_MIN, RID_MAX + 1)).padStart(7, '0');
	} while (usedRids.has(rid));

	usedRids.add(rid);
	rids.set(src, rid);
	ridStore[key] = rid;
	persistRid();
	emitNet('t3-radio:rid:assigned', src, rid, false);
	return rid;
}

function releaseRid(src) {
	// 只释放占用，不删除存档：下次进服 RID 还是这个
	const rid = rids.get(src);
	rids.delete(src);
	if (rid) usedRids.delete(rid);
}

// ---------------------------------------------------------------- 成员与能力

function roster(channel) {
	return channels.get(channel) || null;
}

function channelCodec(channel, except) {
	const set = roster(channel);
	if (!set || set.size === 0) return { ambe: false, mixed: false };

	let all = true;
	let any = false;
	for (const src of set) {
		if (src === except) continue;
		any = true;
		if (caps.get(src) !== true) all = false;
	}
	if (!any) return { ambe: caps.get(except) === true, mixed: false };
	return { ambe: all, mixed: !all };
}

function pushConfig(channel) {
	const set = roster(channel);
	if (!set) return;
	const info = meta.get(channel) || null;
	for (const dst of set) {
		// 每个接收者看到的是“除我之外”的编码能力，决定他要不要服务端转码
		const codec = channelCodec(channel, dst);
		emitNet('t3-radio:voice:config', dst, {
			ambe: codec.ambe,
			mixed: codec.mixed,
			transcode: transcode.isReady(),
			meta: info,
		});
	}
}

function broadcast(channel, except, event, ...args) {
	const set = roster(channel);
	if (!set) return;
	for (const dst of set) {
		if (dst !== except) emitNet(event, dst, ...args);
	}
}

function dropStream(channel) {
	streams.delete(channel);
}

function leave(src, silent) {
	const channel = members.get(src);
	members.delete(src);
	rates.delete(src);
	if (!channel) return;

	const set = channels.get(channel);
	if (set) {
		set.delete(src);
		if (set.size === 0) {
			channels.delete(channel);
			dropStream(channel);
		}
	}

	const talker = talkers.get(channel);
	if (talker && talker.src === src) {
		talkers.delete(channel);
		dropStream(channel);
		broadcast(channel, src, 't3-radio:voice:talker', src, false, rids.get(src) || '');
	}

	if (channels.has(channel)) pushConfig(channel);
	if (!silent) emitNet('t3-radio:voice:leave', src, channel);
}

function join(src, channel, info) {
	if (!channelAllowed(channel)) {
		emitNet('t3-radio:voice:denied', src, 'nochannel');
		return false;
	}

	leave(src, true);
	members.set(src, channel);
	if (!caps.has(src)) caps.set(src, false);
	if (info && typeof info === 'object') meta.set(channel, info);

	let set = channels.get(channel);
	if (!set) {
		set = new Set();
		channels.set(channel, set);
	}
	set.add(src);

	emitNet('t3-radio:voice:joined', src, channel, info || null);
	if (!rids.has(src)) assignRid(src);
	pushConfig(channel);
	return true;
}

// ---------------------------------------------------------------- 限流与校验

function rateOk(src) {
	const t = now();
	let window = rates.get(src);
	if (!window || t - window.start >= 1000) {
		window = { start: t, count: 0, dropped: 0 };
		rates.set(src, window);
	}
	window.count += 1;
	if (window.count <= MAX_PACKETS_PER_SECOND) return true;
	window.dropped += 1;
	return false;
}

/** 返回编码格式（0/1），非法包返回 -1 */
function packetFormat(bytes) {
	if (!bytes || bytes.length < 2) return -1;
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

function decodePayload(payload) {
	if (typeof payload !== 'string' || payload.length === 0 || payload.length > MAX_PAYLOAD_CHARS) return null;
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
	try {
		return NodeBuffer.from(payload, 'base64');
	} catch {
		return null;
	}
}

function statOf(src) {
	let s = stats.get(src);
	if (!s) {
		s = { rx: 0, tx: 0, lost: 0, lastSeq: -1 };
		stats.set(src, s);
	}
	return s;
}

// ---------------------------------------------------------------- 发射路径

function claimTalker(src, channel, emergency) {
	const t = now();
	const talker = talkers.get(channel);
	if (talker && talker.src !== src && t - talker.at < TALKER_TIMEOUT_MS) {
		if (!emergency) return { ok: false, reason: 'busy' };
		// 紧急呼叫可以抢占普通发射
		if (talker.emergency) return { ok: false, reason: 'emergency' };
	}

	if (!talker || talker.src !== src || talker.emergency !== emergency) {
		const fresh = { src, at: t, emergency };
		talkers.set(channel, fresh);
		dropStream(channel);
		broadcast(channel, src, 't3-radio:voice:talker', src, true, rids.get(src) || '', emergency);
		return { ok: true, fresh: true };
	}

	talker.at = t;
	return { ok: true, fresh: false };
}

function transmit(src, channel, bytes, seqNo) {
	const format = bytes[0];
	const body = bytes.subarray(1);
	const set = roster(channel);
	if (!set) return;

	const talkerRid = rids.get(src) || '';
	const streamKey = channel;
	let transcoded = null;
	let delivered = 0;

	for (const dst of set) {
		if (dst === src) continue;
		const capable = caps.get(dst) === true;

		if (format === FMT_AMBE && !capable) {
			// 接收方没有 wasm：服务端转码；wasm 也不可用时这一路只能丢弃
			if (!transcode.isReady()) continue;
			if (!transcoded) {
				let stream = streams.get(streamKey);
				if (!stream) {
					stream = new transcode.TranscodeStream();
					streams.set(streamKey, stream);
				}
				transcoded = stream.push(body);
			}
			for (const pkt of transcoded) {
				emitNet('t3-radio:voice:rx', dst, pkt.toString('base64'), src, seqNo, talkerRid);
				delivered += 1;
				statOf(dst).rx += 1;
			}
			continue;
		}

		emitNet('t3-radio:voice:rx', dst, bytes.toString('base64'), src, seqNo, talkerRid);
		delivered += 1;
		statOf(dst).rx += 1;
	}

	return delivered;
}

// ---------------------------------------------------------------- 事件绑定

on('t3-radio:bridge:config', (payload) => {
	if (!payload || typeof payload !== 'object') return;
	setAllowed(payload.channels);
	if (payload.meta && typeof payload.meta === 'object') {
		meta.clear();
		for (const [channel, info] of Object.entries(payload.meta)) {
			meta.set(channel, info);
		}
	}
	logger(3, `频道白名单已同步：${allowed ? allowed.size : 0} 个`);
});

on('t3-radio:bridge:join', (src, channel, info) => {
	const player = Number(src);
	const normalized = normalizeChannel(channel);
	if (!player || !normalized) return;
	join(player, normalized, info);
});

on('t3-radio:bridge:leave', (src) => {
	const player = Number(src);
	if (!player) return;
	leave(player, false);
});

onNet('t3-radio:voice:cap', (ambe) => {
	const src = srcOf();
	const channel = members.get(src);
	if (!channel) return;
	caps.set(src, ambe === true);
	pushConfig(channel);
});

onNet('t3-radio:voice:tx', (payload, seq) => {
	const src = srcOf();
	const channel = members.get(src);
	if (!channel || !rateOk(src)) return;

	const bytes = decodePayload(payload);
	if (!bytes) return;
	if (packetFormat(bytes) < 0) return;

	const seqNo = Number(seq) || 0;
	const claimed = claimTalker(src, channel, false);
	if (!claimed.ok) {
		emitNet('t3-radio:voice:denied', src, claimed.reason);
		return;
	}

	// 编码不匹配不拒绝整包：transmit 里逐路决定直发还是服务端转码
	const s = statOf(src);
	s.tx += 1;
	transmit(src, channel, bytes, seqNo);
});

onNet('t3-radio:voice:ptt', (down) => {
	const src = srcOf();
	const channel = members.get(src);
	if (!channel) return;

	if (down === true) {
		const claimed = claimTalker(src, channel, false);
		if (!claimed.ok) {
			emitNet('t3-radio:voice:denied', src, claimed.reason);
		}
		return;
	}

	const talker = talkers.get(channel);
	if (talker && talker.src === src) {
		talkers.delete(channel);
		dropStream(channel);
		broadcast(channel, src, 't3-radio:voice:talker', src, false, rids.get(src) || '');
	}
});

onNet('t3-radio:voice:emergency', (on_) => {
	const src = srcOf();
	const channel = members.get(src);
	if (!channel) return;
	const active = on_ === true;

	if (active) {
		const claimed = claimTalker(src, channel, true);
		if (!claimed.ok) {
			emitNet('t3-radio:voice:denied', src, claimed.reason);
			return;
		}
		broadcast(channel, src, 't3-radio:voice:emergency', src, true, rids.get(src) || '');
		emitNet('t3-radio:voice:emergency', src, src, true, rids.get(src) || '');
		return;
	}

	const talker = talkers.get(channel);
	if (talker && talker.src === src && talker.emergency) {
		talkers.delete(channel);
		dropStream(channel);
	}
	broadcast(channel, src, 't3-radio:voice:emergency', src, false, rids.get(src) || '');
	emitNet('t3-radio:voice:emergency', src, src, false, rids.get(src) || '');
});

onNet('t3-radio:voice:stats', () => {
	const src = srcOf();
	if (!src) return;
	const s = statOf(src);
	emitNet('t3-radio:voice:metrics', src, {
		rx: s.rx,
		tx: s.tx,
		lost: s.lost,
		transcode: transcode.isReady(),
		peers: (roster(members.get(src)) || new Set()).size,
	});
});

onNet('t3-radio:rid:request', () => {
	const src = srcOf();
	if (src) assignRid(src);
});

on('playerDropped', () => {
	const src = srcOf();
	if (!src) return;
	leave(src, true);
	releaseRid(src);
	stats.delete(src);
});

on('onResourceStop', (resource) => {
	try {
		if (resource !== GetCurrentResourceName()) return;
	} catch { /* 忽略 */ }
	if (dirty) {
		try {
			const file = ridFilePath();
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, JSON.stringify(ridStore, null, 2));
		} catch { /* 忽略 */ }
	}
	if (persistTimer) timers.clearInterval(persistTimer);
	persistTimer = null;
});

// ---------------------------------------------------------------- 启动

loadRidStore();
transcode.init().catch((err) => {
	logger(2, '服务端转码不可用，仅转发:', err && err.message ? err.message : err);
});
logger(3, `后端已加载，RID 存档：${ridFilePath()}`);

// FXServer 把所有 server_scripts 塞进同一作用域，这里只在被 require 时才导出
if (typeof module !== 'undefined' && module.exports) {
	module.exports = { join, leave, assignRid };
}

})();

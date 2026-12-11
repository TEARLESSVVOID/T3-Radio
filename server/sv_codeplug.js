(function () {
'use strict';

// T3-Radio 编组存档（codeplug）
// CPS 界面是参考项目原版，codeplug 的结构也沿用它的页面结构：
//   codeplug = { [pageId]: { [fieldKey]: value } }
//   zones    = [{ index, alias, enabled, channels: [{ alias, key }] }]
// 这里不解释字段含义，只做白名单清洗与落盘，具体哪个字段生效由客户端决定。

const fs = require('fs');
const path = require('path');
const timers = typeof setInterval === 'function'
	? { setInterval, clearInterval }
	: require('timers');
const NodeBuffer = typeof Buffer !== 'undefined' ? Buffer : require('buffer').Buffer;

const MAX_BYTES = 64 * 1024;
const MAX_PAGES = 60;
const MAX_FIELDS = 40;
const MAX_ZONES = 24;
const MAX_CHANNELS_PER_ZONE = 120;
const FLUSH_MS = 3000;

const PAGE_ID = /^[A-Za-z][A-Za-z0-9_]{0,23}$/;
const FIELD_ID = /^[A-Za-z0-9_]{1,32}$/;
const ZONE_ALIAS_MAX = 14;

let cache = null;
let dirty = false;
let timer = null;
let filePath = null;

function resourceDir() {
	try {
		return GetResourcePath(GetCurrentResourceName());
	} catch { /* 不在 FXServer 里 */ }
	try {
		if (typeof process !== 'undefined' && typeof process.cwd === 'function') return process.cwd();
	} catch { /* 忽略 */ }
	return '.';
}

function dataFile() {
	if (!filePath) filePath = path.join(resourceDir(), 'data', 'codeplugs.json');
	return filePath;
}

function loadCache() {
	if (cache) return cache;
	try {
		const file = dataFile();
		if (fs.existsSync(file)) {
			const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
			cache = parsed && typeof parsed === 'object' ? parsed : {};
		} else {
			cache = {};
		}
	} catch {
		cache = {};
	}
	return cache;
}

function flush() {
	if (!dirty) return;
	dirty = false;
	try {
		const file = dataFile();
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, JSON.stringify(loadCache(), null, 2));
	} catch (err) {
		console.log('[t3-radio] codeplug 落盘失败:', err && err.message ? err.message : err);
	}
}

function startTimer() {
	if (timer) return;
	timer = timers.setInterval(flush, FLUSH_MS);
	if (timer && typeof timer.unref === 'function') timer.unref();
}

function playerKey(src) {
	for (const type of ['license', 'license2', 'discord', 'steam']) {
		try {
			const value = GetPlayerIdentifierByType(src, type);
			if (typeof value === 'string' && value.length > 0) return value;
		} catch { /* 依次尝试 */ }
	}
	try {
		const list = GetPlayerIdentifiers(src);
		if (Array.isArray(list) && list.length > 0) return String(list[0]);
	} catch { /* 忽略 */ }
	return `src:${src}`;
}

function sourceOf() {
	const raw = typeof global !== 'undefined' ? global.source : undefined;
	const n = Number(raw);
	return Number.isFinite(n) && n > 0 ? n : 0;
}

// ---------------------------------------------------------------- 清洗

function cleanText(value, max) {
	if (typeof value !== 'string') return '';
	// 去掉控制字符，避免把 NUI/日志搞坏
	return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);
}

function cleanValue(value) {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) return 0;
		return Math.max(-1000000, Math.min(1000000, value));
	}
	if (typeof value === 'string') return cleanText(value, 200);
	return null;
}

function sanitizeCodeplug(raw) {
	const out = {};
	if (!raw || typeof raw !== 'object') return out;

	let fields = 0;
	for (const pageId of Object.keys(raw).slice(0, MAX_PAGES)) {
		if (!PAGE_ID.test(pageId)) continue;
		const page = raw[pageId];
		if (!page || typeof page !== 'object' || Array.isArray(page)) continue;

		const cleanPage = {};
		for (const key of Object.keys(page).slice(0, MAX_FIELDS)) {
			if (!FIELD_ID.test(key)) continue;
			const value = cleanValue(page[key]);
			if (value === null) continue;
			cleanPage[key] = value;
			fields += 1;
			if (fields > MAX_PAGES * MAX_FIELDS) break;
		}
		if (Object.keys(cleanPage).length > 0) out[pageId] = cleanPage;
	}
	return out;
}

function sanitizeZones(raw) {
	if (!Array.isArray(raw)) return [];
	const out = [];

	for (const zone of raw.slice(0, MAX_ZONES)) {
		if (!zone || typeof zone !== 'object') continue;
		const channels = [];
		if (Array.isArray(zone.channels)) {
			for (const channel of zone.channels.slice(0, MAX_CHANNELS_PER_ZONE)) {
				if (!channel || typeof channel !== 'object') continue;
				channels.push({
					alias: cleanText(channel.alias, 32),
					key: cleanText(channel.key, 32),
				});
			}
		}
		out.push({
			index: Math.max(1, Math.min(99, Math.round(Number(zone.index) || out.length + 1))),
			alias: cleanText(zone.alias, ZONE_ALIAS_MAX),
			enabled: zone.enabled !== false,
			channels,
		});
	}
	return out;
}

function sanitize(raw) {
	const codeplug = sanitizeCodeplug(raw && raw.codeplug);
	const zones = sanitizeZones(raw && raw.zones);
	const packed = { version: 2, codeplug, zones };
	const size = NodeBuffer.byteLength(JSON.stringify(packed), 'utf8');
	if (size > MAX_BYTES) return null;
	return packed;
}

// ---------------------------------------------------------------- 事件

onNet('t3-radio:codeplug:load', () => {
	const src = sourceOf();
	if (!src) return;
	const stored = loadCache()[playerKey(src)];
	const payload = stored && stored.codeplug
		? { codeplug: stored.codeplug, zones: stored.zones || [] }
		: { codeplug: {}, zones: [] };
	emitNet('t3-radio:codeplug:data', src, payload);
});

onNet('t3-radio:codeplug:save', (raw) => {
	const src = sourceOf();
	if (!src) return;

	const clean = sanitize(raw);
	if (!clean) {
		emitNet('t3-radio:codeplug:error', src, '编组超过 64KB，已被拒绝');
		return;
	}

	loadCache()[playerKey(src)] = { ...clean, updated: Date.now() };
	dirty = true;
	startTimer();

	emitNet('t3-radio:codeplug:data', src, { codeplug: clean.codeplug, zones: clean.zones });
	emitNet('t3-radio:codeplug:saved', src);
});

on('onResourceStop', (resource) => {
	try {
		if (resource !== GetCurrentResourceName()) return;
	} catch { /* 忽略 */ }
	flush();
	if (timer) timers.clearInterval(timer);
	timer = null;
});

startTimer();
console.log(`[t3-radio] codeplug 存档已就绪：${dataFile()}`);

})();

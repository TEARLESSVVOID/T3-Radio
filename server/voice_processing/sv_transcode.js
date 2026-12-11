'use strict';

// 服务端 AMBE 2+ -> ADPCM 转码
// 频道里出现不支持 WebAssembly 的客户端时，Node 把 AMBE 帧解码成 PCM，
// 再用同一套 ADPCM 编码器重打包发给这些客户端。wasm 不可用时整个模块
// 自动降级为“只转发不转码”，不影响原有链路。

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
function selfDir() {
	const candidates = [];
	try {
		if (typeof __dirname === 'string') candidates.push(__dirname);
	} catch { /* 忽略 */ }
	try {
		const res = GetResourcePath(GetCurrentResourceName());
		if (typeof res === 'string' && res.length > 0) {
			candidates.push(path.join(res, 'server', 'voice_processing'));
		}
	} catch { /* 非 FXServer 环境 */ }
	if (typeof __dirname === 'string') candidates.push(path.join(__dirname, 'server', 'voice_processing'));

	for (const dir of candidates) {
		try {
			if (fs.existsSync(path.join(dir, 'ambe.wasm'))) return dir;
		} catch { /* 继续下一个 */ }
	}
	return __dirname;
}

const DIR = selfDir();
const { AdpcmEncoder, FRAME_SAMPLES, FRAME_BYTES } = require(path.join(DIR, 'sv_adpcm.js'));

const AMBE_FRAME_BYTES = 7;
const FRAMES_PER_ADPCM_PACKET = 2;

let state = null; // { mod, pPcm, pFrm }

function log(...args) {
	try {
		if (typeof console !== 'undefined' && console.log) console.log('[t3-radio]', ...args);
	} catch { /* 忽略 */ }
}

async function init() {
	if (state) return state;
	if (typeof WebAssembly !== 'object') throw new Error('当前运行时没有 WebAssembly');

	const wasmPath = path.join(DIR, 'ambe.wasm');
	const jsPath = path.join(DIR, 'ambe.js');
	const wasmBytes = fs.readFileSync(wasmPath);

	const factory = (await import(pathToFileURL(jsPath).href)).default;
	const mod = await factory({
		instantiateWasm(imports, success) {
			WebAssembly.instantiate(wasmBytes, imports).then((out) => success(out.instance, out.module));
			return {};
		},
		print() {},
		printErr() {},
	});

	mod._ambe_init();
	state = { mod, pPcm: mod._malloc(FRAME_SAMPLES * 2), pFrm: mod._malloc(AMBE_FRAME_BYTES + 1) };
	log('声码器 wasm 已在服务端加载，启用 AMBE→ADPCM 转码');
	return state;
}

function isReady() {
	return state !== null;
}

// 一条语音流（频道 + 发射者）对应一个连续编码器，保证 ADPCM 预测器不断链
class TranscodeStream {
	constructor() {
		this.encoder = new AdpcmEncoder();
		this.broken = false;
	}

	/**
	 * @param {Buffer} body AMBE 帧数据（N * 7 字节）
	 * @returns {Buffer[]} 可直接 emitNet 的 ADPCM 包（首字节 1，1~2 帧）
	 */
	push(body) {
		if (!state || this.broken || !body || body.length === 0) return [];
		const out = [];
		let pending = [];

		for (let offset = 0; offset + AMBE_FRAME_BYTES <= body.length; offset += AMBE_FRAME_BYTES) {
			const frame = this.decodeFrame(body, offset);
			if (!frame) { this.broken = true; break; }

			const bytes = new Uint8Array(FRAME_BYTES);
			this.encoder.encode(frame, bytes);

			pending.push(bytes);
			if (pending.length >= FRAMES_PER_ADPCM_PACKET) {
				out.push(pack(pending));
				pending = [];
			}
		}

		// 落单的一帧也立即发出去（客户端接受 1 帧的包），不攒延迟
		if (pending.length > 0) out.push(pack(pending));
		return out;
	}

	decodeFrame(body, offset) {
		const { mod, pPcm, pFrm } = state;
		const heap = new Uint8Array(mod.HEAPU8.buffer, pFrm, AMBE_FRAME_BYTES);
		heap.set(body.subarray(offset, offset + AMBE_FRAME_BYTES));
		try {
			mod._ambe_decode_frame(pFrm, pPcm);
		} catch {
			return null;
		}
		return new Int16Array(mod.HEAP16.buffer, pPcm, FRAME_SAMPLES).slice();
	}
}

function pack(frames) {
	let size = 1;
	for (const f of frames) size += f.length;
	const buf = Buffer.allocUnsafe(size);
	buf[0] = 1; // FMT_ADPCM
	let offset = 1;
	for (const f of frames) {
		buf.set(f, offset);
		offset += f.length;
	}
	return buf;
}

module.exports = {
	init,
	isReady,
	TranscodeStream,
	AMBE_FRAME_BYTES,
};

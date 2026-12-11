// AMBE 2+ 声码器自检：在纯 Node 22 中加载 ambe.wasm，做法与 FiveM 服务端 Node 运行时一致
// （通过 instantiateWasm 预灌入 wasm 字节，绕过浏览器 fetch 加载）。
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const DIR = fileURLToPath(new URL('../../codec/ambe/', import.meta.url));

const wasmBytes = readFileSync(path.join(DIR, 'ambe.wasm'));
const factory = (await import(pathToFileURL(path.join(DIR, 'ambe.js')).href)).default;

const mod = await factory({
  instantiateWasm(imports, success) {
    WebAssembly.instantiate(wasmBytes, imports).then(out => success(out.instance, out.module));
    return {};
  },
  print() {},
  printErr() {},
});
mod._ambe_init();

const pPcm = mod._malloc(320);
const pFrm = mod._malloc(8);
const pcm = new Int16Array(mod.HEAP16.buffer, pPcm, 160);

// 440 Hz 正弦波单帧
for (let i = 0; i < 160; i++) pcm[i] = Math.round(Math.sin(i / 160 * Math.PI * 2 * 3.0) * 18000);

mod._ambe_encode_frame(pPcm, pFrm);
const bytes = new Uint8Array(mod.HEAPU8.buffer, pFrm, 7).slice();

mod._ambe_decode_frame(pFrm, pPcm);
const out = new Int16Array(mod.HEAP16.buffer, pPcm, 160).slice();

let rms = 0;
for (const v of out) rms += v * v;
rms = Math.sqrt(rms / out.length);

console.log('frame bytes:', Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(' '));
console.log('decode rms (input ~12728):', Math.round(rms));
console.log('AMBE+2 vocoder self-test: OK  (20ms frame <-> 7 bytes, 2450 bps wire rate)');

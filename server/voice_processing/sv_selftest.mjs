// T3-Radio 服务端后端自检（纯 Node 22，不需要 FXServer）
// 用最小桩件模拟 FiveM 的 on / onNet / emitNet / 原生，验证：
//   1. sv_backend.js 能加载（历史上 playerSource 递归会直接栈溢出）
//   2. 频道白名单、拒绝未授权频道
//   3. 半双工仲裁与 busy
//   4. AMBE -> ADPCM 服务端转码（wasm 可用时）
//   5. RID 落盘与复用
//   6. 限流
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const DIR = fileURLToPath(new URL('./', import.meta.url));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 't3radio-'));

const handlers = new Map();   // 服务端内部事件
const netHandlers = new Map(); // 客户端 -> 服务端事件
const outgoing = [];           // emitNet 记录

global.on = (name, cb) => handlers.set(name, cb);
global.onNet = (name, cb) => netHandlers.set(name, cb);
global.emitNet = (name, target, ...args) => outgoing.push({ name, target, args });
global.GetCurrentResourceName = () => 't3-radio';
global.GetResourcePath = () => TMP;
global.GetPlayerIdentifierByType = (src, type) => `license:test-${src}`;
global.GetPlayerIdentifiers = (src) => [`license:test-${src}`];

function fire(name, src, ...args) {
	global.source = src;
	const cb = netHandlers.get(name);
	if (!cb) throw new Error(`未注册的 net 事件：${name}`);
	cb(...args);
	global.source = undefined;
}

function fireInternal(name, ...args) {
	const cb = handlers.get(name);
	if (!cb) throw new Error(`未注册的内部事件：${name}`);
	cb(...args);
}

function drain() {
	const list = outgoing.splice(0, outgoing.length);
	return list;
}

function find(list, name, target) {
	return list.filter((e) => e.name === name && (target === undefined || e.target === target));
}

let failures = 0;
function check(label, ok, extra = '') {
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
	if (!ok) failures += 1;
}

// ---------------------------------------------------------------- 1. 加载
const backend = require(path.join(DIR, 'sv_backend.js'));
check('sv_backend.js 在 Node 22 下加载成功', typeof backend.join === 'function',
	`node ${process.versions.node}`);

// ---------------------------------------------------------------- 2. 白名单
fireInternal('t3-radio:bridge:config', {
	channels: ['DISP', 'OPS-1'],
	meta: { DISP: { zone: 'Statewide', alias: 'DISP', frequency: 154.755, type: 'conventional' } },
});
fireInternal('t3-radio:bridge:join', 1, 'ZZZ', null);
let list = drain();
let denied = find(list, 't3-radio:voice:denied', 1);
check('未授权频道返回 nochannel', denied.length === 1 && denied[0].args[0] === 'nochannel',
	JSON.stringify(denied[0] && denied[0].args));
drain();

// ---------------------------------------------------------------- 3. 入频道
fireInternal('t3-radio:bridge:join', 1, 'DISP', { zone: 'Statewide', alias: 'DISP' });
fireInternal('t3-radio:bridge:join', 2, 'DISP', { zone: 'Statewide', alias: 'DISP' });
list = drain();
const joined = find(list, 't3-radio:voice:joined', 1);
const ridA = find(list, 't3-radio:rid:assigned', 1);
check('玩家 1 加入 DISP 成功', joined.length === 1, JSON.stringify(joined[0] && joined[0].args));
check('玩家 1 拿到 RID', ridA.length === 1 && /^\d{7}$/.test(ridA[0].args[0]), ridA[0] && ridA[0].args[0]);

// 能力：1 支持 AMBE，2 不支持
fire('t3-radio:voice:cap', 1, true);
fire('t3-radio:voice:cap', 2, false);
drain();

// ---------------------------------------------------------------- 4. 半双工
fire('t3-radio:voice:ptt', 1, true);
fire('t3-radio:voice:ptt', 2, true);
list = drain();
const busy = find(list, 't3-radio:voice:denied', 2);
check('半双工：第二个人被繁忙拒绝', busy.length >= 1 && busy[busy.length - 1].args[0] === 'busy',
	busy.length ? busy[busy.length - 1].args[0] : '无拒绝事件');

// ---------------------------------------------------------------- 5. 服务端转码
await new Promise((r) => setTimeout(r, 1200));
const ambeFrame = Buffer.alloc(1 + 7 * 4);
ambeFrame[0] = 0; // AMBE
for (let i = 1; i < ambeFrame.length; i++) ambeFrame[i] = (i * 17) & 0xff;
fire('t3-radio:voice:tx', 1, ambeFrame.toString('base64'), 1);
list = drain();
const toB = find(list, 't3-radio:voice:rx', 2);
const toA = find(list, 't3-radio:voice:rx', 1);
check('发射者自己不收到回环', toA.length === 0);
if (toB.length > 0) {
	const bytes = Buffer.from(toB[0].args[0], 'base64');
	check('不支持 AMBE 的接收者收到 ADPCM 转码包', bytes[0] === 1,
		`format=${bytes[0]} len=${bytes.length}`);
	check('转码包帧长合法', (bytes.length - 1) % 83 === 0, `body=${bytes.length - 1}`);
} else {
	check('不支持 AMBE 的接收者收到 ADPCM 转码包', false, '未收到任何包（wasm 转码未就绪）');
}

// ---------------------------------------------------------------- 6. 限流
drain();
let sent = 0;
for (let i = 0; i < 60; i++) {
	fire('t3-radio:voice:tx', 1, ambeFrame.toString('base64'), i + 2);
	sent += 1;
}
list = drain();
const rxToB = find(list, 't3-radio:voice:rx', 2);
const seqs = new Set(rxToB.map((e) => e.args[2]));
check('限流生效（每个发射者 40 包/秒）', seqs.size <= 40,
	`放行 ${seqs.size} 包 / 发送 ${sent} 包，转码后投递 ${rxToB.length} 包`);

// ---------------------------------------------------------------- 7. RID 持久化
const ridBefore = ridA[0].args[0];
fireInternal('t3-radio:bridge:leave', 1);
drain();
fire('t3-radio:rid:request', 1);
list = drain();
const ridAfter = find(list, 't3-radio:rid:assigned', 1);
check('掉线后重连 RID 不变', ridAfter.length === 1 && ridAfter[0].args[0] === ridBefore,
	`${ridBefore} -> ${ridAfter[0] && ridAfter[0].args[0]}`);

await new Promise((r) => setTimeout(r, 5600));
const ridFile = path.join(TMP, 'data', 'rids.json');
const saved = fs.existsSync(ridFile) ? JSON.parse(fs.readFileSync(ridFile, 'utf8')) : null;
check('RID 已落盘 data/rids.json', !!saved && saved['license:test-1'] === ridBefore,
	saved ? JSON.stringify(saved) : '文件不存在');

// ---------------------------------------------------------------- 8. 统计
fire('t3-radio:voice:stats', 2);
list = drain();
const metrics = find(list, 't3-radio:voice:metrics', 2);
check('统计事件可用', metrics.length === 1, JSON.stringify(metrics[0] && metrics[0].args));

if (handlers.has('onResourceStop')) fireInternal('onResourceStop', 't3-radio');
fs.rmSync(TMP, { recursive: true, force: true });

console.log(`\n${failures === 0 ? '全部通过' : failures + ' 项失败'}`);
process.exit(failures === 0 ? 0 : 1);

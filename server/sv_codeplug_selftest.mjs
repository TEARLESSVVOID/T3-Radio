// T3-Radio 编组存档自检（纯 Node 22，不需要 FXServer）
// 结构沿用参考 CPS：codeplug 是按页面分组的字段，zones 是区域数组。
// 用法：node server/sv_codeplug_selftest.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const DIR = fileURLToPath(new URL('./', import.meta.url));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 't3cp-'));

const net = new Map();
const out = [];
global.onNet = (name, cb) => net.set(name, cb);
global.on = () => {};
global.emitNet = (name, target, ...args) => out.push({ name, target, args });
global.GetPlayerIdentifierByType = (src) => `license:p${src}`;
global.GetPlayerIdentifiers = (src) => [`license:p${src}`];
global.GetCurrentResourceName = () => 't3-radio';
global.GetResourcePath = () => TMP;

require(path.join(DIR, 'sv_codeplug.js'));

function fire(name, src, ...args) {
	global.source = src;
	net.get(name)(...args);
	global.source = undefined;
}

function find(name, src) {
	return out.filter((e) => e.name === name && (src === undefined || e.target === src)).pop();
}

let pass = 0;
let fail = 0;
function check(label, ok, extra = '') {
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
	if (ok) pass += 1; else fail += 1;
}

// 1. 空存档
fire('t3-radio:codeplug:load', 1);
let data = find('t3-radio:codeplug:data', 1);
check('无存档返回空页面与空区域', !!data && Object.keys(data.args[0].codeplug).length === 0
	&& Array.isArray(data.args[0].zones), JSON.stringify(data && data.args[0]));

// 2. 正常写入并读回（结构照参考 CPS）
const payload = {
	codeplug: {
		radioWide: { timeOutTimer: 45, txInhibit: true, powerUpZone: 2, powerUpChannel: 3 },
		display: { showRid: true, backlightTimer: '15' },
		t3Audio: { voice: 70, sfx: 80, radio3d: 30, noiseGate: 2 },
		t3Keys: { soft1: 'Power', soft2: 'Channel Up', soft3: 'Menu' },
		t3Radio: { skin: 'APX6500', scanDwell: 1200 },
	},
	zones: [
		{ index: 1, alias: 'Statewide', enabled: true, channels: [{ alias: 'DISP', key: '154.755' }] },
		{ index: 2, alias: 'Blaine', enabled: false, channels: [] },
	],
};
out.length = 0;
fire('t3-radio:codeplug:save', 2, payload);
data = find('t3-radio:codeplug:data', 2);
const saved = data && data.args[0];
check('写入后可读回编组', !!saved && saved.codeplug.radioWide.timeOutTimer === 45);
check('布尔与字符串字段保留',
	saved.codeplug.radioWide.txInhibit === true && saved.codeplug.display.backlightTimer === '15',
	JSON.stringify(saved && saved.codeplug.display));
check('区域数组保留启用状态', saved.zones.length === 2 && saved.zones[1].enabled === false,
	JSON.stringify(saved && saved.zones));
check('区域别名截断到 14 字', saved.zones[1].alias.length <= 14, saved.zones[1].alias);

// 3. 脏数据清洗
out.length = 0;
fire('t3-radio:codeplug:save', 3, {
	codeplug: {
		'../evil': { a: 1 },
		radioWide: { timeOutTimer: 1e12, txInhibit: 'yes', note: 'x'.repeat(500) },
		bad__page: { ok: 1 },
	},
	zones: 'not-an-array',
});
data = find('t3-radio:codeplug:data', 3);
const clean = data && data.args[0];
check('非法页面名被丢弃', !!clean && clean.codeplug['../evil'] === undefined);
check('合法页面名保留', !!clean && !!(clean.codeplug.bad__page && clean.codeplug.bad__page.ok === 1));
check('超范围数值被夹住', clean.codeplug.radioWide.timeOutTimer === 1000000,
	String(clean.codeplug.radioWide.timeOutTimer));
check('类型不做推断，字符串原样保留', clean.codeplug.radioWide.txInhibit === 'yes',
	String(clean.codeplug.radioWide.txInhibit));
check('超长字符串被截到 200', clean.codeplug.radioWide.note.length === 200);
check('zones 非数组时返回空数组', Array.isArray(clean.zones) && clean.zones.length === 0);

// 4. 落盘与读回
await new Promise((r) => setTimeout(r, 3400));
const file = path.join(TMP, 'data', 'codeplugs.json');
const disk = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
check('已落盘 data/codeplugs.json', !!disk && !!disk['license:p2']);
check('落盘内容保留区域数据', !!disk && disk['license:p2'].zones.length === 2);

out.length = 0;
fire('t3-radio:codeplug:load', 2);
data = find('t3-radio:codeplug:data', 2);
check('再次读取拿到自己的编组',
	!!data && data.args[0].codeplug.t3Radio.skin === 'APX6500',
	JSON.stringify(data && data.args[0].codeplug.t3Radio));

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${fail === 0 ? '全部通过' : fail + ' 项失败'}（${pass} 通过）`);
process.exit(fail === 0 ? 0 : 1);

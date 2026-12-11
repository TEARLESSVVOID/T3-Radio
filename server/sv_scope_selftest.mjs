// T3-Radio 服务端作用域自检
// FXServer 把 fxmanifest 里所有 server_scripts（JS）塞进同一个模块作用域，
// 顶层同名 const/let/function 会直接 SyntaxError：Identifier 'fs' has already been declared。
// 这里把入口脚本按同样方式拼起来编译一遍，复现并防止回归。
// 用法：node server/sv_scope_selftest.mjs

import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)));

// 只列 fxmanifest 的 server_scripts 入口；被 require 的模块自己有独立作用域，不参与
const ENTRIES = [
	'server/sv_codeplug.js',
	'server/voice_processing/sv_backend.js',
];

const parts = ENTRIES.map((rel) => {
	const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
	return `/* ---- ${rel} ---- */\n${code}`;
});

let failures = 0;

try {
	new vm.Script(parts.join('\n;\n'), { filename: 'combined-server-scripts.js' });
	console.log(`PASS  入口脚本合并后可以编译（${ENTRIES.length} 个文件共用作用域）`);
} catch (err) {
	failures += 1;
	console.log(`FAIL  入口脚本合并编译失败：${err.message}`);
}

// 每个入口脚本单独也要能编译
for (const rel of ENTRIES) {
	try {
		new vm.Script(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { filename: rel });
		console.log(`PASS  ${rel} 单独编译`);
	} catch (err) {
		failures += 1;
		console.log(`FAIL  ${rel} 单独编译失败：${err.message}`);
	}
}

// 真正执行一遍：FiveM 把脚本拼进资源根的 dummy.js 里跑，
// __dirname 是资源根、require 也以资源根为基准，这正是之前
// "Cannot find module './sv_transcode.js'" 的成因。
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 't3scope-'));
const requireFromRoot = createRequire(path.join(ROOT, 'dummy.js'));

const sandbox = {
	require: requireFromRoot,
	__dirname: ROOT,
	__filename: path.join(ROOT, 'dummy.js'),
	module: { exports: {} },
	exports: {},
	// 捕获脚本日志，用来确认异步加载的 wasm 也起来了
	console: null,
	process,
	Buffer,
	setTimeout,
	setInterval,
	clearTimeout,
	clearInterval,
	URL,
	TextDecoder,
	WebAssembly,
	GetCurrentResourceName: () => 't3-radio',
	GetResourcePath: () => HOME,
	on: () => {},
	onNet: () => {},
	emitNet: () => {},
	GetPlayerIdentifierByType: (src) => `license:smoke${src}`,
	GetPlayerIdentifiers: (src) => [`license:smoke${src}`],
};
const logs = [];
sandbox.console = {
	log: (...args) => logs.push(args.map(String).join(' ')),
	warn: (...args) => logs.push(args.map(String).join(' ')),
	error: (...args) => logs.push(args.map(String).join(' ')),
};
sandbox.global = sandbox;
vm.createContext(sandbox);

try {
	new vm.Script(parts.join('\n;\n'), { filename: 'dummy.js' }).runInContext(sandbox, { timeout: 5000 });
	console.log('PASS  按 FiveM 的 dummy.js 方式实际执行成功（含跨目录 require）');

	await new Promise((r) => setTimeout(r, 1500));
	const joined = logs.join('\n');
	if (joined.includes('后端已加载')) {
		console.log('PASS  后端加载日志正常');
	} else {
		failures += 1;
		console.log('FAIL  没有出现“后端已加载”日志');
	}

	// sv_transcode 是被 require 的独立模块，日志走真实 console，这里直接问它状态
	const transcode = requireFromRoot(path.join(ROOT, 'server/voice_processing/sv_transcode.js'));
	if (transcode && transcode.isReady()) {
		console.log('PASS  服务端 AMBE→ADPCM 转码已就绪（wasm 加载成功）');
	} else {
		failures += 1;
		console.log('FAIL  服务端转码没就绪，wasm 没加载起来');
	}
} catch (err) {
	failures += 1;
	console.log(`FAIL  按 FiveM 方式执行失败：${err && err.message}`);
}

fs.rmSync(HOME, { recursive: true, force: true });
console.log(`\n${failures === 0 ? '全部通过' : failures + ' 项失败'}`);
process.exit(failures === 0 ? 0 : 1);

// T3-Radio 服务端作用域自检
// FXServer 把 fxmanifest 里所有 server_scripts（JS）塞进同一个模块作用域，
// 顶层同名 const/let/function 会直接 SyntaxError：Identifier 'fs' has already been declared。
// 这里把入口脚本按同样方式拼起来编译一遍，复现并防止回归。
// 用法：node server/sv_scope_selftest.mjs

import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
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

console.log(`\n${failures === 0 ? '全部通过' : failures + ' 项失败'}`);
process.exit(failures === 0 ? 0 : 1);

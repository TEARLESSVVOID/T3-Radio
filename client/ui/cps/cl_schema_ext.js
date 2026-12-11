// T3-Radio CPS 扩展页
// CPS 本体（cps.js / cps.css / schema.js）是从参考项目原样搬来的，这里一行不改。
// 本文件只往它的 PAGES / TREE 里追加我们自己的页面，字段名与 client/cl_main.lua
// 的 applyCodeplug 一一对应。

import { PAGES, TREE } from './schema.js';

const H = (title, body, notes) => ({ title, body, notes: notes || [] });

// 皮肤名必须与 client/ui/models/index.json 一致
const SKINS = ['APX6500', 'XTL2500', 'APX8000T', 'APX8000XE', 'APX8500', 'MOTOXE'];

// 软键可分配的功能；值在 cl_main.lua 的 SOFT_KEY_ACTIONS 里有对应表
export const SOFT_KEYS = [
	'Power', 'Channel Up', 'Channel Down', 'Zone Up', 'Zone Down',
	'Scan Toggle', 'Menu', 'Emergency', 'Volume Up', 'Volume Down', 'None',
];

PAGES.t3Audio = {
	id: 't3Audio',
	label: 'T3 Radio Audio',
	tabs: ['General'],
	sections: [
		{
			tab: 'General',
			title: 'Levels',
			fields: [
				{ key: 'voice', label: 'Voice Volume (%)', type: 'number', def: 85, min: 0, max: 100,
					help: H('Voice Volume', '接收语音的总音量，作用在 NUI 的语音总线上。') },
				{ key: 'sfx', label: 'Alert / SFX Volume (%)', type: 'number', def: 90, min: 0, max: 100,
					help: H('Alert / SFX Volume', '提示音、按键音、繁忙音的音量。') },
				{ key: 'radio3d', label: '3D Attenuation (%)', type: 'number', def: 45, min: 0, max: 100,
					help: H('3D Attenuation',
						'按说话人距离衰减的强度。0 表示不衰减，100 表示最远 22 米内衰减到几乎听不见。') },
			],
		},
		{
			tab: 'General',
			title: 'Squelch',
			fields: [
				{ key: 'noiseGate', label: 'Noise Gate (0-20)', type: 'number', def: 1, min: 0, max: 20,
					help: H('Noise Gate',
						'静噪门限，低于门限的底噪压到 15%。数值越大越不容易被底噪打开，太大也会吃掉轻声。') },
			],
		},
	],
};

PAGES.t3Keys = {
	id: 't3Keys',
	label: 'T3 Softkeys',
	tabs: ['General'],
	sections: [
		{
			tab: 'General',
			title: 'Softkey Assignment',
			fields: [1, 2, 3, 4, 5].map((i) => ({
				key: `soft${i}`,
				label: `Softkey ${i} (${'ZXCVB'[i - 1]})`,
				type: 'select',
				options: SOFT_KEYS,
				def: i === 1 ? 'Power' : 'None',
				help: H(`Softkey ${i}`,
					`第 ${i} 个软键的功能。键盘上固定的按键是 ${'ZXCVB'[i - 1]}，`,
					['菜单打开时软键会临时切成 SEL / UP / DN / BACK / EXIT']),
			})),
		},
	],
};

PAGES.t3Radio = {
	id: 't3Radio',
	label: 'T3 Radio Hardware',
	tabs: ['General'],
	sections: [
		{
			tab: 'General',
			title: 'Chassis',
			fields: [
				{ key: 'skin', label: 'Radio Skin', type: 'select', options: SKINS, def: 'MOTOXE',
					help: H('Radio Skin',
						'电台外壳与屏幕几何来自 client/ui/models/<皮肤>/skin.json。',
						['换皮肤会立刻重绘，不需要重启']) },
				{ key: 'scanDwell', label: 'Scan Dwell (ms)', type: 'number', def: 1600,
					min: 400, max: 5000,
					help: H('Scan Dwell', '扫描时每个频道停留的时间，400~5000 毫秒。') },
			],
		},
	],
};

TREE.push({
	id: 't3Config',
	label: 'T3-Radio Configuration',
	children: [
		{ id: 't3Radio', label: 'Radio Hardware' },
		{ id: 't3Audio', label: 'T3 Radio Audio' },
		{ id: 't3Keys', label: 'T3 Softkeys' },
	],
});

// 参考项目默认不显示 RID，我们的界面一直显示，这里把默认值改掉
const displaySection = PAGES.display && PAGES.display.sections && PAGES.display.sections[0];
if (displaySection) {
	const showRid = displaySection.fields.find((f) => f.key === 'showRid');
	if (showRid) showRid.def = true;
}

// T3-Radio 电台界面
// 按皮肤 skin.json 的 rect / screen(lines, icons, keys) / hotspots / boot 渲染，
// 菜单层级、扫描、音量与状态都由 cl_main.lua 推送。

const RESOURCE = (() => {
	try {
		return typeof GetParentResourceName === 'function' ? GetParentResourceName() : 't3-radio';
	} catch {
		return 't3-radio';
	}
})();

const root = document.getElementById('radio');
const shell = document.getElementById('radioShell');
const image = document.getElementById('radioImage');
const canvas = document.getElementById('radioScreen');
const softkeys = document.getElementById('softkeys');
const hotspots = document.getElementById('hotspots');
const toastBox = document.getElementById('toast');

const state = {
	on: false,
	booting: false,
	visible: true,
	focus: false,
	rid: '',
	zone: '',
	alias: 'NO CH',
	channel: '',
	frequency: 0,
	scan: false,
	tx: false,
	rx: false,
	emergency: false,
	battery: 100,
	rssi: 0,
	tower: 0,
	volume: { voice: 0.85, sfx: 0.9, radio3d: 0.45 },
	metrics: { rx: 0, tx: 0, lost: 0, peers: 0, transcode: false },
	menu: { open: false },
};

const DEFAULT_SOFT = [
	{ label: 'PWR', action: 'power' },
	{ label: 'CH-', action: 'channelDown' },
	{ label: 'CH+', action: 'channelUp' },
	{ label: 'SCAN', action: 'scan' },
	{ label: 'MENU', action: 'menu' },
];

const ACTION_LABEL = {
	power: 'PWR', channelUp: 'CH+', channelDown: 'CH-', zoneUp: 'Z+', zoneDown: 'Z-',
	scan: 'SCAN', menu: 'MENU', back: 'BACK', up: 'UP', down: 'DN', left: 'V-',
	right: 'V+', sel: 'SEL', volUp: 'V+', volDown: 'V-', emerg: 'EMRG', close: 'OFF',
	noop: '--',
};

const MENU_SOFT = [
	{ label: 'SEL', action: 'sel' },
	{ label: 'UP', action: 'up' },
	{ label: 'DN', action: 'down' },
	{ label: 'BACK', action: 'back' },
	{ label: 'EXIT', action: 'closeMenu' },
];

// 热点键名 -> 动作（滚轮再加一档）
const HOTSPOT_ACTIONS = {
	powerknob: 'power',
	power: 'power',
	chanknob: 'channelUp',
	channelknob: 'channelUp',
	volknob: 'volUp',
	volume: 'volUp',
	emergency: 'emerg',
	home: 'menu',
	up: 'up',
	down: 'down',
	left: 'left',
	right: 'right',
	'1': 'sel', '2': 'up', '3': 'down', '4': 'back', '5': 'closeMenu', '6': 'scan',
	sk1: 'soft1', sk2: 'soft2', sk3: 'soft3', sk4: 'soft4', sk5: 'soft5',
};

const HOTSPOT_WHEEL = {
	volknob: ['volUp', 'volDown'],
	volume: ['volUp', 'volDown'],
	chanknob: ['channelUp', 'channelDown'],
	channelknob: ['channelUp', 'channelDown'],
	zoneknob: ['zoneUp', 'zoneDown'],
};

let skin = null;
let skinName = 'MOTOXE';
let customSoft = null;
let prefs = { boot: true, showRid: true };
let icons = {};
let iconLevels = {};
let softSpec = [];
let bootTimer = null;
let bootStart = 0;
let toastTimer = null;
let indexCache = null;
let fontsInjected = null;

function post(name, body) {
	return fetch(`https://${RESOURCE}/${name}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=UTF-8' },
		body: JSON.stringify(body || {}),
	}).catch(() => null);
}

function action(name, value) {
	post('radioAction', { action: name, value });
}

async function loadIndex() {
	if (indexCache) return indexCache;
	indexCache = await fetch('./models/index.json').then((res) => res.json());
	return indexCache;
}

// ---------------------------------------------------------------- 皮肤几何

function applyRect(skinData) {
	const r = skinData.rect || { left: 21.408, top: 24.724, width: 30.34, height: 39.089 };
	canvas.style.left = `${r.left}%`;
	canvas.style.top = `${r.top}%`;
	canvas.style.width = `${r.width}%`;
	canvas.style.height = `${r.height}%`;
	const radius = Number(skinData.screenRadius || 4);
	canvas.style.borderRadius = `${radius}px`;
	canvas.style.boxShadow = skinData.transparentScreen ? 'none' : '0 0 6px rgba(0,255,90,0.35)';
}

function applyKeyRect(skinData) {
	const keyRect = skinData.keyRect;
	if (!keyRect) {
		softkeys.style.left = '21%';
		softkeys.style.right = '21%';
		softkeys.style.bottom = '4%';
		return;
	}
	softkeys.style.left = `${keyRect.left}%`;
	softkeys.style.width = `${keyRect.width}%`;
	softkeys.style.right = 'auto';
	softkeys.style.bottom = 'auto';
	softkeys.style.top = `${keyRect.top}%`;
}

function injectFonts(skinData) {
	if (fontsInjected === skinName) return;
	fontsInjected = skinName;
	const list = skinData.fonts || [];
	if (list.length === 0) return;
	let style = document.getElementById('skinfonts');
	if (!style) {
		style = document.createElement('style');
		style.id = 'skinfonts';
		document.head.appendChild(style);
	}
	style.textContent = list.map((f) =>
		`@font-face{font-family:'${f.family}';src:url('./models/${skinName}/${f.src}');font-display:block;}`).join('\n');
}

function fontOf(size, weight = 700) {
	const family = skin && skin.fonts && skin.fonts[0] ? `'${skin.fonts[0].family}',` : '';
	return `${weight} ${size}px ${family} Consolas, monospace`;
}

// ---------------------------------------------------------------- 图标

function loadIcon(key, src) {
	return new Promise((resolve) => {
		const img = new Image();
		img.onload = () => resolve([key, img]);
		img.onerror = () => resolve([key, null]);
		img.src = `./models/${skinName}/${src}`;
	});
}

async function loadIcons() {
	icons = {};
	iconLevels = { rssi: {}, battery: {} };
	if (!skin || !skin.iconSet) return;

	const jobs = [];
	for (const [name, src] of Object.entries(skin.iconSet)) {
		if (name === 'rssiTx') { jobs.push(loadIcon('tx', src)); continue; }
		if (name === 'rssiRx') { jobs.push(loadIcon('rx', src)); continue; }
		const level = name.match(/^(rssi|battery)(\d|Low)$/);
		if (level) {
			const kind = level[1];
			const idx = level[2] === 'Low' ? 0 : Number(level[2]);
			jobs.push(loadIcon(name, src).then(([key, img]) => {
				if (img) iconLevels[kind][idx] = img;
				return [key, img];
			}));
			continue;
		}
		jobs.push(loadIcon(name, src));
	}

	const loaded = await Promise.all(jobs);
	for (const [key, img] of loaded) {
		if (img) icons[key] = img;
	}
}

function drawBars(g, x, y, w, h, level, max, color) {
	const gap = 1;
	const bw = (w - gap * (max - 1)) / max;
	for (let i = 0; i < max; i++) {
		const filled = i < level;
		g.fillStyle = filled ? color : 'rgba(255,255,255,0.18)';
		const bh = h * (0.45 + (i / max) * 0.55);
		g.fillRect(x + i * (bw + gap), y + (h - bh), bw, bh);
	}
}

function drawRssi(g, x, y, w, h) {
	const level = Math.max(0, Math.min(5, Math.round(state.rssi)));
	const img = iconLevels.rssi[level] || null;
	if (img) {
		g.drawImage(img, x, y, w, h);
		return;
	}
	drawBars(g, x, y, w, h, level, 5, state.emergency ? '#ff6a6a' : inkColor());
}

function drawBattery(g, x, y, w, h) {
	const pct = Math.max(0, Math.min(100, state.battery));
	const level = Math.max(0, Math.min(4, Math.round(pct / 25)));
	const img = iconLevels.battery[level] || null;
	if (img) {
		g.drawImage(img, x, y, w, h);
		return;
	}
	drawBars(g, x, y, w, h, level + 1, 5, pct <= 20 ? '#ff6a6a' : inkColor());
}

// ---------------------------------------------------------------- 画布

function palette() {
	const p = (skin && skin.palette) || {};
	return {
		bg: p.bg || '#0c140c',
		ink: p.ink || '#b6ffb6',
		dim: p.dim || '#7dff8a',
		rule: p.rule || 'rgba(125,255,138,0.25)',
		sel: p.sel || 'rgba(182,255,182,0.22)',
		glow: p.glow || '#d8ffd8',
	};
}

function inkColor() {
	return palette().ink;
}

function resizeCanvas() {
	const w = (skin && skin.screen && skin.screen.width) || 300;
	const h = (skin && skin.screen && skin.screen.height) || 110;
	const dpr = 2;
	canvas.width = Math.round(w * dpr);
	canvas.height = Math.round(h * dpr);
	const g = canvas.getContext('2d');
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	return { g, w, h };
}

function text(g, value, x, y, size, color, align = 'left', baseline = 'middle', weight = 700) {
	g.font = fontOf(size, weight);
	g.fillStyle = color;
	g.textAlign = align;
	g.textBaseline = baseline;
	g.fillText(value, x, y);
}

function fitText(g, value, maxWidth, size, weight = 700) {
	let px = size;
	do {
		g.font = fontOf(px, weight);
		if (g.measureText(value).width <= maxWidth) return px;
		px -= 1;
	} while (px > 6);
	return px;
}

function drawBoot(g, w, h, elapsed) {
	const p = palette();
	g.fillStyle = p.bg;
	g.fillRect(0, 0, w, h);

	const boot = (skin && skin.boot) || {};
	const title = boot.title || boot.text || skin.label || 'MOTOROLA';
	const subtitle = boot.subtitle || '';
	const total = Number(boot.ms || 2600);
	const progress = Math.min(1, elapsed / total);

	g.globalAlpha = Math.min(1, progress * 3);
	text(g, title, w / 2, h * 0.44, Math.min(26, w * 0.09), p.ink, 'center', 'middle', 700);
	if (subtitle) text(g, subtitle, w / 2, h * 0.6, Math.min(11, w * 0.04), p.dim, 'center');

	g.globalAlpha = 1;
	const barW = w * 0.5;
	const barX = (w - barW) / 2;
	const barY = h * 0.78;
	g.fillStyle = p.rule;
	g.fillRect(barX, barY, barW, 2);
	g.fillStyle = p.ink;
	g.fillRect(barX, barY, barW * progress, 2);
}

function drawStatusBar(g, w, h) {
	const p = palette();
	const y = Math.max(8, h * 0.06);
	if (prefs.showRid) {
		const ridText = state.rid ? `RID ${state.rid}` : 'RID ----';
		text(g, ridText, 6, y, 8, p.dim);
	}

	if (state.zone) {
		text(g, state.zone, w / 2, y, 8, p.dim, 'center');
	}
	if (state.scan) text(g, 'SCAN', w * 0.62, y, 8, p.glow, 'center');

	drawRssi(g, w - 62, y - 6, 22, 12);
	drawBattery(g, w - 30, y - 6, 22, 12);
}

function drawChannel(g, w, h) {
	const p = palette();
	const alias = (state.alias || 'NO CH').toUpperCase();
	const size = fitText(g, alias, w - 16, Math.min(30, h * 0.42));
	text(g, alias, w / 2, h * 0.5, size, p.ink, 'center');

	if (state.frequency > 0) {
		text(g, `${state.frequency.toFixed(4)} MHz`, w / 2, h * 0.76, Math.min(9, h * 0.1), p.dim, 'center');
	}

	if (state.emergency) {
		text(g, 'EMERGENCY', w / 2, h * 0.88, Math.min(9, h * 0.1), '#ff6a6a', 'center');
	} else if (state.tx) {
		text(g, 'TX', 6, h - 8, Math.min(12, h * 0.12), '#ff6a6a');
		if (icons.tx) g.drawImage(icons.tx, w - 26, h - 20, 18, 12);
	} else if (state.rx) {
		text(g, 'RX', 6, h - 8, Math.min(12, h * 0.12), p.ink);
		if (icons.rx) g.drawImage(icons.rx, w - 26, h - 20, 18, 12);
	} else if (state.volume && state.volume.voice !== undefined) {
		text(g, `VOL ${Math.round(state.volume.voice * 100)}%`, 6, h - 8, Math.min(8, h * 0.09), p.dim);
	}
}

function drawMenu(g, w, h) {
	const p = palette();
	const menu = state.menu || {};
	if (!menu.open) return;

	g.fillStyle = 'rgba(0,0,0,0.55)';
	g.fillRect(0, 0, w, h);
	g.fillStyle = p.bg;
	g.fillRect(2, 2, w - 4, h - 4);

	text(g, menu.title || 'MENU', w / 2, 10, 9, p.glow, 'center');
	g.fillStyle = p.rule;
	g.fillRect(4, 16, w - 8, 1);

	const items = menu.items || [];
	const rowH = Math.max(11, Math.min(16, (h - 34) / Math.max(1, Math.min(5, items.length))));
	const cursor = Math.max(0, (menu.cursor || 1) - 1);
	const visible = Math.max(1, Math.min(5, items.length));
	const first = Math.max(0, Math.min(cursor - 1, Math.max(0, items.length - visible)));

	for (let i = 0; i < visible; i++) {
		const item = items[first + i];
		if (!item) break;
		const y = 20 + i * rowH;
		if (first + i === cursor) {
			g.fillStyle = p.sel;
			g.fillRect(4, y - 1, w - 8, rowH - 1);
		}
		const selectedMark = item.selected ? '•' : ' ';
		text(g, `${selectedMark}${item.label}`, 8, y + rowH / 2 - 1, Math.min(9, rowH * 0.62),
			first + i === cursor ? p.glow : p.ink);
		if (item.value !== undefined && item.value !== '') {
			text(g, String(item.value), w - 8, y + rowH / 2 - 1, Math.min(8, rowH * 0.55), p.dim, 'right');
		}
	}

	if (menu.depth > 1) {
		text(g, '‹ BACK', w - 6, h - 5, 7, p.dim, 'right');
	}
}

function draw() {
	if (!skin) return;
	const { g, w, h } = resizeCanvas();
	const p = palette();

	if (!state.on) {
		g.fillStyle = p.bg;
		g.fillRect(0, 0, w, h);
		g.fillStyle = 'rgba(255,255,255,0.05)';
		g.fillRect(0, 0, w, h);
		return;
	}

	if (state.booting) {
		drawBoot(g, w, h, Date.now() - bootStart);
		return;
	}

	g.fillStyle = p.bg;
	g.fillRect(0, 0, w, h);

	drawStatusBar(g, w, h);
	drawChannel(g, w, h);
	drawMenu(g, w, h);
}

function bootLoop() {
	if (!state.booting) return;
	draw();
	const total = Number((skin && skin.boot && skin.boot.ms) || 2600);
	if (Date.now() - bootStart < total) requestAnimationFrame(bootLoop);
}

// ---------------------------------------------------------------- 软键与热点

function skinSoftCount() {
	if (skin && Array.isArray(skin.softkeys) && skin.softkeys.length > 0) return skin.softkeys.length;
	return Math.max(0, Math.min(5, Number((skin && skin.softKeyCount) || 4)));
}

function softSpecFor() {
	if (state.menu && state.menu.open) return MENU_SOFT.slice(0, skinSoftCount());

	if (customSoft) {
		const count = skinSoftCount();
		const out = [];
		for (let i = 1; i <= count; i++) {
			const action = customSoft[`soft${i}`] || 'noop';
			out.push({ label: ACTION_LABEL[action] || action.toUpperCase().slice(0, 4), action });
		}
		if (out.length > 0) return out;
	}

	const declared = skin && Array.isArray(skin.softkeys) ? skin.softkeys : null;
	if (declared && declared.length > 0) {
		return declared.map((item) => ({ label: item.label, action: item.action || 'noop', key: item.key }));
	}

	return DEFAULT_SOFT.slice(0, Math.max(1, skinSoftCount()));
}

function buildSoftkeys() {
	softSpec = softSpecFor();
	softkeys.innerHTML = '';
	softSpec.forEach((item, index) => {
		const button = document.createElement('div');
		button.className = 'softkey';
		button.dataset.index = String(index + 1);
		button.textContent = item.label;
		button.addEventListener('click', (event) => {
			event.stopPropagation();
			press(index + 1);
			action(item.action);
		});
		softkeys.appendChild(button);
	});
}

function press(index) {
	const button = softkeys.children[index - 1];
	if (!button) return;
	button.classList.add('pressed');
	setTimeout(() => button.classList.remove('pressed'), 140);
}

function buildHotspots() {
	hotspots.innerHTML = '';
	if (!skin || !Array.isArray(skin.hotspots)) return;

	for (const spot of skin.hotspots) {
		if (!spot || !spot.key) continue;
		const el = document.createElement('div');
		el.className = 'hotspot';
		el.style.left = `${spot.left}%`;
		el.style.top = `${spot.top}%`;
		el.style.width = `${spot.width}%`;
		el.style.height = `${spot.height}%`;
		if (spot.shape === 'knob') el.classList.add('knob');

		el.addEventListener('mousedown', (event) => {
			event.stopPropagation();
			const mapped = HOTSPOT_ACTIONS[spot.key];
			if (!mapped) return;
			if (mapped.startsWith('soft')) {
				press(Number(mapped.slice(4)));
				const spec = softSpec[Number(mapped.slice(4)) - 1];
				if (spec) action(spec.action);
				return;
			}
			action(mapped);
		});

		el.addEventListener('wheel', (event) => {
			const pair = HOTSPOT_WHEEL[spot.key];
			if (!pair) return;
			event.preventDefault();
			event.stopPropagation();
			action(event.deltaY < 0 ? pair[0] : pair[1]);
		}, { passive: false });

		hotspots.appendChild(el);
	}
}

// ---------------------------------------------------------------- 提示条

function toast(text, kind) {
	if (!toastBox) return;
	toastBox.textContent = text;
	toastBox.className = `show ${kind || 'info'}`;
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => { toastBox.className = ''; }, 2600);
}

// ---------------------------------------------------------------- 皮肤加载

async function loadSkin(name) {
	const index = await loadIndex();
	const target = index.skins.includes(name) ? name : (index.skins.includes('MOTOXE') ? 'MOTOXE' : index.skins[0]);
	skinName = target;
	skin = await fetch(`./models/${skinName}/skin.json`).then((res) => res.json());

	image.src = `./models/${skinName}/${skin.image}`;
	shell.style.aspectRatio = String(skin.aspect || (skin.nativeWidth / skin.nativeHeight) || 3);
	injectFonts(skin);
	applyRect(skin);
	applyKeyRect(skin);
	await loadIcons();
	buildSoftkeys();
	buildHotspots();
	try { localStorage.setItem('t3-radio.skin', skinName); } catch {}
	draw();
}

// ---------------------------------------------------------------- 状态合并

function mergeState(data) {
	if (data.on !== undefined) state.on = data.on === true;
	if (data.visible !== undefined) state.visible = data.visible === true;
	if (data.focus !== undefined) state.focus = data.focus === true;
	if (data.rid !== undefined) state.rid = String(data.rid || '');
	if (data.alias !== undefined) state.alias = String(data.alias || 'NO CH');
	if (data.zone !== undefined) state.zone = String(data.zone || '');
	if (data.channel !== undefined) state.channel = String(data.channel || '');
	if (data.frequency !== undefined) state.frequency = Number(data.frequency) || 0;
	if (data.scan !== undefined) state.scan = data.scan === true;
	if (data.tx !== undefined) state.tx = data.tx === true;
	if (data.rx !== undefined) state.rx = data.rx === true;
	if (data.emergency !== undefined) state.emergency = data.emergency === true;
	if (data.battery !== undefined) state.battery = Number(data.battery) || 0;
	if (data.rssi !== undefined) state.rssi = Number(data.rssi) || 0;
	if (data.tower !== undefined) state.tower = Number(data.tower) || 0;
	if (data.volume) state.volume = { ...state.volume, ...data.volume };
	if (data.metrics) state.metrics = { ...state.metrics, ...data.metrics };
	if (data.menu) state.menu = data.menu;

	root.classList.toggle('visible', state.visible);
	root.classList.toggle('focused', state.focus);
	root.classList.toggle('off', !state.on);

	const before = softSpec.map((s) => s.label).join('|');
	if (before !== softSpecFor().map((s) => s.label).join('|')) buildSoftkeys();
	draw();
}

window.addEventListener('message', (event) => {
	const data = event.data;
	if (!data || typeof data.type !== 'string') return;

	if (data.type === 'state') {
		mergeState(data);
	} else if (data.type === 'power') {
		state.on = data.value === true;
		clearTimeout(bootTimer);
		if (state.on && prefs.boot) {
			state.booting = true;
			bootStart = Date.now();
			requestAnimationFrame(bootLoop);
			const total = Number((skin && skin.boot && skin.boot.ms) || 2600);
			bootTimer = setTimeout(() => {
				state.booting = false;
				draw();
			}, total);
		} else if (state.on) {
			state.booting = false;
			draw();
		} else {
			state.booting = false;
			state.menu = { open: false };
			draw();
		}
	} else if (data.type === 'ptt') {
		state.tx = data.down === true;
		draw();
	} else if (data.type === 'talker') {
		state.rx = data.active === true;
		draw();
	} else if (data.type === 'visible') {
		state.visible = data.value === true;
		root.classList.toggle('visible', state.visible);
	} else if (data.type === 'focus') {
		state.focus = data.value === true;
		root.classList.toggle('focused', state.focus);
	} else if (data.type === 'rid') {
		state.rid = String(data.rid || '');
		draw();
	} else if (data.type === 'joined') {
		state.channel = String(data.channel || '');
		if (data.meta && data.meta.alias) state.alias = data.meta.alias;
		if (data.meta && data.meta.zone) state.zone = data.meta.zone;
		if (data.meta && data.meta.frequency) state.frequency = Number(data.meta.frequency) || 0;
		draw();
	} else if (data.type === 'softPress') {
		press(Number(data.index) || 1);
	} else if (data.type === 'toast') {
		toast(data.text, data.kind);
	} else if (data.type === 'softkeys') {
		customSoft = data.keys || null;
		if (data.prefs) prefs = { ...prefs, ...data.prefs };
		buildSoftkeys();
		draw();
	} else if (data.type === 'skin') {
		loadSkin(data.name);
	} else if (data.type === 'emergency') {
		state.emergency = data.active === true;
		draw();
	}
});

// ESC 退出鼠标操作模式，把焦点还给游戏
window.addEventListener('keydown', (event) => {
	if (event.key === 'Escape' && state.focus) {
		post('setFocus', { value: false });
	}
});

let savedSkin = 'MOTOXE';
try { savedSkin = localStorage.getItem('t3-radio.skin') || 'MOTOXE'; } catch {}
loadSkin(savedSkin)
	.catch(() => {})
	.finally(() => post('uiReady', {}));

setInterval(() => {
	if (state.booting) draw();
}, 80);

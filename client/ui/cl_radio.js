// T3-Radio 电台界面
// 用 skin.json + models 里的图片渲染屏幕、软键，并处理开关机 / PTT / RID / 频道。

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

const state = {
  on: false,
  booting: false,
  visible: false,
  channel: '',
  rid: '',
  tx: false,
  rx: false,
  scan: false,
  menu: false,
};

let skin = null;
let skinName = 'MOTOXE';
let icons = {};
let bootTimer = null;
let indexCache = null;

const SOFT_ACTIONS_4 = [
  { label: 'PWR', action: 'power' },
  { label: 'CH-', action: 'channelDown' },
  { label: 'CH+', action: 'channelUp' },
  { label: 'SCAN', action: 'scan' },
];
const SOFT_ACTIONS_5 = [...SOFT_ACTIONS_4, { label: 'MENU', action: 'menu' }];

function post(name, body) {
  return fetch(`https://${RESOURCE}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(body || {}),
  }).catch(() => null);
}

async function loadIndex() {
  if (indexCache) return indexCache;
  indexCache = await fetch('./models/index.json').then((res) => res.json());
  return indexCache;
}

function applyRect(rect) {
  const r = rect || { left: 21.408, top: 24.724, width: 30.34, height: 39.089 };
  canvas.style.left = `${r.left}%`;
  canvas.style.top = `${r.top}%`;
  canvas.style.width = `${r.width}%`;
  canvas.style.height = `${r.height}%`;
}

function resizeCanvas() {
  const w = (skin && skin.screen && skin.screen.width) || 300;
  const h = (skin && skin.screen && skin.screen.height) || 130;
  const dpr = 2;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}

function loadIcon(name, src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve([name, img]);
    img.onerror = () => resolve([name, null]);
    img.src = src;
  });
}

async function loadIcons() {
  icons = {};
  if (!skin || !skin.iconSet) return;
  const jobs = Object.entries(skin.iconSet).map(([name, src]) => {
    if (!['rssi', 'battery', 'tx', 'rx', 'rssiTx', 'rssiRx'].includes(name)) return null;
    const key = name === 'rssiTx' ? 'tx' : (name === 'rssiRx' ? 'rx' : name);
    return loadIcon(key, `./models/${skinName}/${src}`);
  }).filter(Boolean);
  const loaded = await Promise.all(jobs);
  for (const [name, img] of loaded) {
    if (img) icons[name] = img;
  }
}

function drawText(g, text, x, y, size, color, align = 'left') {
  g.font = `700 ${size}px Consolas, monospace`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

function draw() {
  if (!skin) return;
  const { g, w, h } = resizeCanvas();
  g.clearRect(0, 0, w, h);

  if (!state.on) {
    g.fillStyle = '#050505';
    g.fillRect(0, 0, w, h);
    return;
  }

  if (state.booting) {
    g.fillStyle = '#050505';
    g.fillRect(0, 0, w, h);
    const boot = skin.boot || {};
    const title = boot.title || boot.text || skin.label || 'MOTOROLA';
    const subtitle = boot.subtitle || '';
    drawText(g, title, w / 2, h * 0.46, Math.min(26, h * 0.24), '#d8ffd8', 'center');
    if (subtitle) drawText(g, subtitle, w / 2, h * 0.64, 10, '#8fd88f', 'center');
    return;
  }

  g.fillStyle = skin.palette && skin.palette.bg ? skin.palette.bg : '#0c140c';
  g.fillRect(0, 0, w, h);

  drawText(g, state.rid ? `RID ${state.rid}` : 'RID ----', 8, 10, 9, '#7dff8a');
  if (state.scan) drawText(g, 'SCAN', w - 8, 10, 9, '#7dff8a', 'right');
  if (icons.rssi) g.drawImage(icons.rssi, w - 78, 4, 20, 13);
  if (icons.battery) g.drawImage(icons.battery, w - 26, 3, 20, 14);

  drawText(g, state.channel !== '' ? state.channel : 'NO CH', w / 2, h * 0.55, 26, '#b6ffb6', 'center');

  if (state.tx) {
    drawText(g, 'TX', 8, h - 12, 13, '#ff5a5a');
    if (icons.tx) g.drawImage(icons.tx, w - 26, h - 20, 18, 12);
  } else if (state.rx) {
    drawText(g, 'RX', 8, h - 12, 13, '#5aff8a');
    if (icons.rx) g.drawImage(icons.rx, w - 26, h - 20, 18, 12);
  }

  if (state.menu) {
    g.fillStyle = 'rgba(0,0,0,0.72)';
    g.fillRect(0, 0, w, h);
    drawText(g, 'MENU', w / 2, h * 0.28, 18, '#b6ffb6', 'center');
    drawText(g, 'CHANNEL', w / 2, h * 0.5, 13, '#7dff8a', 'center');
    drawText(g, 'SCAN', w / 2, h * 0.68, 13, '#7dff8a', 'center');
    drawText(g, 'POWER', w / 2, h * 0.86, 13, '#7dff8a', 'center');
  }
}

function buildSoftkeys(count) {
  softkeys.innerHTML = '';
  const actions = count >= 5 ? SOFT_ACTIONS_5 : SOFT_ACTIONS_4;
  actions.forEach((item, index) => {
    const button = document.createElement('div');
    button.className = 'softkey';
    button.textContent = item.label;
    button.addEventListener('click', () => {
      button.classList.add('pressed');
      setTimeout(() => button.classList.remove('pressed'), 140);
      post('radioAction', { action: item.action });
    });
    softkeys.appendChild(button);
  });
}

async function loadSkin(name) {
  const index = await loadIndex();
  skinName = index.skins.includes(name) ? name : (index.skins.includes('MOTOXE') ? 'MOTOXE' : index.skins[0]);
  skin = await fetch(`./models/${skinName}/skin.json`).then((res) => res.json());

  image.src = `./models/${skinName}/${skin.image}`;
  shell.style.aspectRatio = String(skin.aspect || (skin.nativeWidth / skin.nativeHeight) || 3);
  applyRect(skin.rect);
  buildSoftkeys(skin.softKeyCount || 4);
  await loadIcons();
  try { localStorage.setItem('t3-radio.skin', skinName); } catch {}
  draw();
}

window.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') return;

  if (data.type === 'state') {
    state.on = data.on === true;
    state.channel = typeof data.channel === 'string' ? data.channel : '';
    state.rid = typeof data.rid === 'string' ? data.rid : '';
    state.scan = data.scan === true;
    draw();
  } else if (data.type === 'power') {
    state.on = data.value === true;
    clearTimeout(bootTimer);
    if (state.on) {
      state.booting = true;
      draw();
      bootTimer = setTimeout(() => {
        state.booting = false;
        draw();
      }, 2600);
    } else {
      state.booting = false;
      state.menu = false;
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
  } else if (data.type === 'joined') {
    state.channel = typeof data.channel === 'string' ? data.channel : '';
    draw();
  } else if (data.type === 'rid') {
    state.rid = typeof data.rid === 'string' ? data.rid : '';
    draw();
  } else if (data.type === 'menu') {
    state.menu = !state.menu;
    draw();
  } else if (data.type === 'softPress') {
    const button = softkeys.children[Number(data.index) - 1];
    if (button) {
      button.classList.add('pressed');
      setTimeout(() => button.classList.remove('pressed'), 140);
    }
  } else if (data.type === 'skin') {
    loadSkin(data.name);
  }
});

let savedSkin = 'MOTOXE';
try { savedSkin = localStorage.getItem('t3-radio.skin') || 'MOTOXE'; } catch {}
loadSkin(savedSkin)
  .catch(() => {})
  .finally(() => post('uiReady', {}));

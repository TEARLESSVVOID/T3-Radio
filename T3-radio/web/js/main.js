import { post } from './nui.js';
import { audio } from './audio/engine.js';

const el = {
  app: document.getElementById('app'),
  powerLabel: document.getElementById('power-label'),
  chName: document.getElementById('ch-name'),
  chFreq: document.getElementById('ch-freq'),
  chLabel: document.getElementById('ch-label'),
  volume: document.getElementById('volume'),
  tx: document.getElementById('tx'),
  rx: document.getElementById('rx'),
  rosterCount: document.getElementById('roster-count'),
  notice: document.getElementById('notice'),
  btnPower: document.getElementById('btn-power'),
  btnDown: document.getElementById('btn-down'),
  btnUp: document.getElementById('btn-up'),
  btnVolDown: document.getElementById('btn-vol-down'),
  btnVolUp: document.getElementById('btn-vol-up'),
  btnClose: document.getElementById('btn-close'),
};

const state = {
  powered: false,
  channel: 1,
  volume: 6,
  tx: false,
  talker: null,
  roster: [],
  channelInfo: null,
  totalChannels: 1,
};

let noticeTimer = null;

function render() {
  const info = state.channelInfo || {};

  el.app.dataset.power = state.powered ? 'on' : 'off';
  el.powerLabel.textContent = state.powered ? 'ON' : 'OFF';
  el.chName.textContent = info.name || `CH ${String(state.channel).padStart(2, '0')}`;
  el.chFreq.textContent = info.freq || '---.---';
  el.chLabel.textContent = info.label || '未调谐';
  el.volume.textContent = `VOL ${state.volume}`;
  el.tx.classList.toggle('on', state.tx);
  el.rx.classList.toggle('on', Boolean(state.talker));
  el.rosterCount.textContent = String(state.roster.length || 0);
}

function apply(next) {
  if (!next) return;
  Object.assign(state, next);
  audio.setVolume(state.volume);
  render();
}

function setOpen(open) {
  document.body.classList.toggle('open', open === true);
}

function showNotice(text, kind) {
  if (!text) return;
  el.notice.textContent = text;
  el.notice.dataset.kind = kind || 'info';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    el.notice.textContent = '';
  }, 2200);
}

function tune(delta) {
  const total = Math.max(1, state.totalChannels || 1);
  let next = state.channel + delta;
  if (next < 1) next = total;
  if (next > total) next = 1;
  control('channel', next);
}

async function control(action, value) {
  const result = await post('control', { action, value });
  if (result && result.state) apply(result.state);
}

function closePanel() {
  setOpen(false);
  control('close');
}

el.btnPower.addEventListener('click', () => control('power', !state.powered));
el.btnDown.addEventListener('click', () => tune(-1));
el.btnUp.addEventListener('click', () => tune(1));
el.btnVolDown.addEventListener('click', () => control('volume', state.volume - 1));
el.btnVolUp.addEventListener('click', () => control('volume', state.volume + 1));
el.btnClose.addEventListener('click', closePanel);

window.addEventListener('message', (event) => {
  const message = event.data || {};
  const data = message.data;

  switch (message.type) {
    case 'sync':
      apply(data);
      break;
    case 'open':
      apply(data);
      setOpen(true);
      break;
    case 'power':
      state.powered = Boolean(data && data.on);
      render();
      break;
    case 'volume':
      state.volume = data ? data.volume : state.volume;
      audio.setVolume(state.volume);
      render();
      break;
    case 'tx':
      state.tx = Boolean(data && data.active);
      audio.setTx(state.tx);
      render();
      break;
    case 'talker':
      state.talker = data || null;
      render();
      break;
    case 'roster':
      state.roster = (data && data.roster) || [];
      render();
      break;
    case 'notice':
      showNotice(data && data.text, data && data.kind);
      break;
    case 'audio':
      if (data) audio.push(data.from, data.data);
      break;
    default:
      break;
  }
});

window.addEventListener('keydown', (event) => {
  if (!document.body.classList.contains('open')) return;

  if (event.key === 'Escape') {
    closePanel();
  } else if (event.key === 'ArrowUp') {
    tune(1);
  } else if (event.key === 'ArrowDown') {
    tune(-1);
  } else if (event.key === 'ArrowLeft') {
    control('volume', state.volume - 1);
  } else if (event.key === 'ArrowRight') {
    control('volume', state.volume + 1);
  }
});

async function boot() {
  await audio.init();
  const result = await post('ready');
  if (result && result.state) apply(result.state);
}

boot();

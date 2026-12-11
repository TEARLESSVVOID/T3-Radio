// T3-Radio NUI 音效库
// 参考 VT-Radio 的 SoundBank 结构，但只保留我们自己的 WAV 音效与常用接口。
const FILES = {
  press: './sounds/click.wav',
  deny: './sounds/deny.wav',
  knob: './sounds/knob.wav',

  permit: './sounds/mic_click_on.wav',
  release: './sounds/ptt_release_click.wav',
  bonk: './sounds/bonk.wav',
  power: './sounds/power.wav',
  emerg: './sounds/panic_button.wav',
  priority: './sounds/priority.wav',
  norange: './sounds/norange.wav',
  busy: './sounds/busy.wav',
  extender: './sounds/extender.wav',
  vmclick: './sounds/vm_click.wav',

  bgSiren: './sounds/bg_siren.wav',
  bgHeli: './sounds/bg_heli.wav',
  bgShot: './sounds/bg_shot.wav',

  sirenWail: './sounds/bg_siren.wav',
  sirenYelp: './sounds/bg_siren_yelp.wav',
  radioClick: './sounds/radio_click.wav',
  marker: './sounds/RadioMarker.wav',
  tone2: './sounds/tone_priority2.wav',
  tone3: './sounds/tone_priority3.wav',
  unprogrammed: './sounds/unprogammed.wav',
};

const GAIN = {
  press: 0.9,
  deny: 0.7,
  knob: 0.5,
  permit: 1.0,
  release: 0.8,
  bonk: 0.9,
  power: 0.7,
  emerg: 0.9,
  priority: 0.9,
  norange: 0.8,
  busy: 1.0,
  extender: 1.0,
  vmclick: 1.0,
  bgSiren: 1.0,
  bgHeli: 1.0,
  bgShot: 1.0,
  sirenWail: 1.0,
  sirenYelp: 1.0,
  radioClick: 0.9,
  marker: 0.9,
  tone2: 0.9,
  tone3: 0.9,
  unprogrammed: 0.9,
};

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.dest = null;
    this.buffers = new Map();
    this.tagged = new Map();
    this.failed = [];
    this.loaded = false;
  }

  async load(ctx, dest) {
    this.ctx = ctx;
    this.dest = dest;
    const cache = new Map();

    await Promise.all(Object.entries(FILES).map(async ([name, url]) => {
      try {
        if (!cache.has(url)) {
          cache.set(url, fetch(url).then((res) => {
            if (!res.ok) throw new Error(`${res.status}`);
            return res.arrayBuffer();
          }).then((bytes) => ctx.decodeAudioData(bytes)));
        }
        this.buffers.set(name, await cache.get(url));
      } catch (err) {
        this.failed.push(`${name} (${err && err.message ? err.message : err})`);
      }
    }));

    this.loaded = true;
    return { loaded: this.buffers.size, failed: this.failed };
  }

  play(name, gainMul = 1, opts = {}) {
    const buffer = this.buffers.get(name);
    if (!buffer || !this.ctx || !this.dest) return false;

    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    if (opts.rate) src.playbackRate.value = opts.rate;
    gain.gain.value = (GAIN[name] ?? 0.7) * gainMul;
    src.connect(gain);
    gain.connect(opts.dest || this.dest);
    src.start(this.ctx.currentTime + (opts.delay || 0));

    if (opts.tag) {
      this.stopTag(opts.tag);
      this.tagged.set(opts.tag, { src, gain });
      src.onended = () => {
        const held = this.tagged.get(opts.tag);
        if (held && held.src === src) this.tagged.delete(opts.tag);
      };
    }
    return true;
  }

  stopTag(tag) {
    const held = this.tagged.get(tag);
    if (!held) return false;
    this.tagged.delete(tag);
    const now = this.ctx.currentTime;
    try {
      held.gain.cancelScheduledValues(now);
      held.gain.setTargetAtTime(0, now, 0.03);
      held.src.stop(now + 0.18);
    } catch {}
    return true;
  }

  loop(name, dest, gainValue = 0.3) {
    const buffer = this.buffers.get(name);
    if (!buffer || !this.ctx) return null;

    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(dest || this.dest);
    src.start();

    const now = this.ctx.currentTime;
    gain.gain.setTargetAtTime(gainValue, now, 0.08);
    return {
      setGain: (value) => gain.gain.setTargetAtTime(value, this.ctx.currentTime, 0.08),
      stop: () => {
        const t = this.ctx.currentTime;
        gain.gain.setTargetAtTime(0, t, 0.1);
        try { src.stop(t + 0.5); } catch {}
      },
    };
  }

  buffer(name) {
    return this.buffers.get(name) || null;
  }

  has(name) {
    return this.buffers.has(name);
  }
}

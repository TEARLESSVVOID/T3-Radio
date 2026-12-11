// 8kHz AMBE 解码输出 -> 设备采样率，线性插值 + 120ms 预缓冲
class T3Playback extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(1 << 16);
    this.mask = this.ring.length - 1;
    this.w = 0;
    this.r = 0;
    this.frac = 0;
    this.playing = false;
    this.prefill = 960; // 160 样本/帧 * 6 帧 = 120ms
    this.step = 8000 / sampleRate;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;
      if (data.type === 'push' && data.data) {
        const samples = data.data;
        for (let i = 0; i < samples.length; i++) {
          this.ring[this.w] = samples[i];
          this.w = (this.w + 1) & this.mask;
        }
      } else if (data.type === 'flush') {
        this.r = this.w;
        this.frac = 0;
        this.playing = false;
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;

    if (!this.playing) {
      const available = (this.w - this.r + this.ring.length) & this.mask;
      if (available >= this.prefill) this.playing = true;
      else {
        out.fill(0);
        return true;
      }
    }

    for (let i = 0; i < out.length; i++) {
      const available = (this.w - this.r + this.ring.length) & this.mask;
      if (available < 2) {
        out.fill(0, i);
        this.playing = false;
        return true;
      }
      const a = this.ring[this.r];
      const b = this.ring[(this.r + 1) & this.mask];
      out[i] = a + (b - a) * this.frac;
      this.frac += this.step;
      while (this.frac >= 1) {
        this.frac -= 1;
        this.r = (this.r + 1) & this.mask;
      }
    }
    return true;
  }
}

registerProcessor('t3-playback', T3Playback);

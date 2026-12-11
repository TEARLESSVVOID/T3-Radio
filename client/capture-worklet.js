// 麦克风采集：仅在 active 时把 48kHz Float32 分块送回主线程
class T3Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
    this.active = false;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === 'active') this.active = data.active === true;
    };
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || !this.active) return true;

    let offset = 0;
    while (offset < channel.length) {
      const take = Math.min(channel.length - offset, this.buf.length - this.n);
      this.buf.set(channel.subarray(offset, offset + take), this.n);
      this.n += take;
      offset += take;

      if (this.n === this.buf.length) {
        this.port.postMessage({ type: 'pcm', data: this.buf.slice(0, this.n) });
        this.n = 0;
      }
    }
    return true;
  }
}

registerProcessor('t3-capture', T3Capture);

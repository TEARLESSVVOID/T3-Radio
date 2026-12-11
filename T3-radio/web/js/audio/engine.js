// 自研音频引擎（里程碑 2 实现）
// 约束：不接 Mumble / FiveM 语音；采集、编码、抖动缓冲与电台音效都在本页完成

export class AudioEngine {
  constructor() {
    this.tx = false;
    this.volume = 0.7;
    this.started = false;
  }

  async init() {
    // 里程碑 2：创建 AudioContext、加载采集/播放 worklet、申请麦克风
    this.started = true;
  }

  setTx(active) {
    this.tx = active === true;
    // 里程碑 2：开/关采集 worklet 的发送闸门
  }

  setVolume(step) {
    this.volume = Math.max(0, Math.min(1, Number(step || 0) / 10));
    // 里程碑 2：写入输出增益节点
  }

  push(from, packet) {
    // 里程碑 2：base64 -> Uint8Array -> ADPCM 解码 -> DSP -> 抖动缓冲 -> 播放
  }
}

export const audio = new AudioEngine();

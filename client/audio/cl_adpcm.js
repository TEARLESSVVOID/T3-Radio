// 轻量 ADPCM（4bit，160 样本/帧 -> 83 字节），纯 JS，不依赖 WebAssembly。
// AMBE 的 wasm 在部分 FiveM CEF 环境不可用，此时语音链路自动降级到这里。
export const ADPCM_FRAME_SAMPLES = 160;
export const ADPCM_FRAME_BYTES = 83;

const STEP_TABLE = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
  50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230,
  253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
  1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
  3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442,
  11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794,
  32767,
];

const INDEX_TABLE = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];

function clamp(value, lo, hi) {
  return value < lo ? lo : (value > hi ? hi : value);
}

export class AdpcmEncoder {
  constructor() {
    this.pred = 0;
    this.index = 0;
  }

  encode(pcm, out) {
    let pred = this.pred;
    let index = this.index;
    out[0] = pred & 0xff;
    out[1] = (pred >> 8) & 0xff;
    out[2] = index & 0xff;

    let offset = 3;
    let byte = 0;
    for (let i = 0; i < ADPCM_FRAME_SAMPLES; i++) {
      const step = STEP_TABLE[index];
      let diff = pcm[i] - pred;
      let code = 0;
      if (diff < 0) {
        code = 8;
        diff = -diff;
      }
      let delta = step >> 3;
      if (diff >= step) { code |= 4; diff -= step; delta += step; }
      if (diff >= (step >> 1)) { code |= 2; diff -= step >> 1; delta += step >> 1; }
      if (diff >= (step >> 2)) { code |= 1; delta += step >> 2; }
      pred = clamp((code & 8) ? pred - delta : pred + delta, -32768, 32767);
      index = clamp(index + INDEX_TABLE[code], 0, 88);
      if (i & 1) out[offset++] = byte | (code << 4);
      else byte = code;
    }

    this.pred = pred;
    this.index = index;
    return ADPCM_FRAME_BYTES;
  }

  reset() {
    this.pred = 0;
    this.index = 0;
  }
}

export class AdpcmDecoder {
  decode(bytes, pcm) {
    let pred = bytes[0] | (bytes[1] << 8);
    if (pred > 32767) pred -= 65536;
    let index = clamp(bytes[2], 0, 88);

    let offset = 3;
    let byte = 0;
    for (let i = 0; i < ADPCM_FRAME_SAMPLES; i++) {
      let code;
      if (i & 1) {
        code = (byte >> 4) & 0x0f;
      } else {
        byte = bytes[offset++];
        code = byte & 0x0f;
      }
      const step = STEP_TABLE[index];
      let delta = step >> 3;
      if (code & 4) delta += step;
      if (code & 2) delta += step >> 1;
      if (code & 1) delta += step >> 2;
      pred = clamp((code & 8) ? pred - delta : pred + delta, -32768, 32767);
      index = clamp(index + INDEX_TABLE[code], 0, 88);
      pcm[i] = pred;
    }
    return ADPCM_FRAME_SAMPLES;
  }
}

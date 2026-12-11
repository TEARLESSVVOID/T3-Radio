// ambe-pipeline.js - TX/RX vocoder pipeline for the AMBE 2+ codec.
//
// Structure mirrors adpcm+imbe/pipeline.js naming so it slots into the
// existing client the same way: 8 kHz vocoder rate, 20 ms frames,
// 4-frame packets, frame bytes via the codec layer.
//
//   IMBE (adpcm+imbe): 160 samples <-> 11 bytes  | packet = 4 x 11 = 44 B
//   AMBE 2+ (this)   : 160 samples <-> 7 bytes   | packet = 4 x 7  = 28 B
import { AmbeCodec, FRAME_SAMPLES, FRAME_BYTES, PACKET_BYTES, FRAMES_PER_PACKET } from './ambe-codec.js';

export const BUILD = '0.1.0';
export const VOCODER_RATE = 8000;

export { FRAME_SAMPLES, FRAME_BYTES, PACKET_BYTES, FRAMES_PER_PACKET };

// P25 Phase 2 air-interface feel: 300 Hz highpass, 3 kHz band limit, the
// characteristic AMBE unvoiced noise sits in 1.8-2.6 kHz, keep it honest.
export const AIR_MIC_CHAIN = {
  highpassHz: 310,
  bandLimitHz: 3400,
  presence: [[420, 1.0, -5.0], [850, 1.0, -2.0],
             [1750, 0.9, 3.5], [2850, 1.0, 5.0]],
  drive: 3.8,
  ceiling: 0.92,
};

export class AmbeTxPipeline {
  // create() is async - the wasm module loads once per client
  static async create() {
    const p = new AmbeTxPipeline();
    p.codec = await AmbeCodec.create();
    p.frame = new Int16Array(FRAME_SAMPLES);
    p.acc = new Float32Array(FRAME_SAMPLES * 2);
    p.accLen = 0;
    p.out = new Uint8Array(FRAME_BYTES);
    return p;
  }

  // feed any number of float samples (8 kHz); returns array of frame
  // Uint8Array(7) for every complete 160-sample frame, [] otherwise
  push(samples) {
    const out = [];
    let buf;
    if (this.accLen > 0) {
      buf = new Float32Array(this.accLen + samples.length);
      buf.set(this.acc.subarray(0, this.accLen));
      buf.set(samples, this.accLen);
    } else buf = samples;
    let off = 0;
    while (buf.length - off >= FRAME_SAMPLES) {
      for (let i = 0; i < FRAME_SAMPLES; i++) {
        const v = Math.max(-1, Math.min(1, buf[off + i])) * 32767;
        this.frame[i] = Math.max(-32768, Math.min(32767, Math.round(v)));
      }
      off += FRAME_SAMPLES;
      this.codec.encode(this.frame, this.out);
      out.push(new Uint8Array(this.out));
    }
    this.acc = new Float32Array(buf.length - off);
    this.acc.set(buf.subarray(off));
    this.accLen = buf.length - off;
    return out;
  }
}

export class AmbeRxPipeline {
  static async create() {
    const p = new AmbeRxPipeline();
    p.codec = await AmbeCodec.create();
    p.pcm = new Int16Array(FRAME_SAMPLES);
    return p;
  }

  // decode one 7-byte frame; returns Float32Array(160) at 8 kHz
  // (the returned view is reused - copy if you queue more than one frame)
  pushFrame(bytes) {
    const pcm = this.codec.decode(bytes, this.pcm);
    const f32 = new Float32Array(FRAME_SAMPLES);
    for (let i = 0; i < FRAME_SAMPLES; i++) {
      f32[i] = Math.max(-1, Math.min(1, (pcm[i] / 32767) * 0.6));
    }
    return f32;
  }
}

// Packet builder, same cadence as the IMBE pipeline (4 frames / 80 ms).
export class PacketPacker {
  constructor() { this.buf = new Uint8Array(PACKET_BYTES); this.n = 0; }
  // returns Uint8Array(28) when 4 frames collected, else null
  push(frameBytes) {
    this.buf.set(frameBytes, this.n * FRAME_BYTES);
    if (++this.n === FRAMES_PER_PACKET) {
      this.n = 0;
      const out = new Uint8Array(this.buf);
      return out;
    }
    return null;
  }
}

export class PacketUnpacker {
  constructor() { this.frames = []; this.buf = new Uint8Array(FRAME_BYTES); }
  // returns array of Uint8Array(7) frames carried in one 28-byte packet
  push(packet) {
    const out = [];
    for (let i = 0; i < FRAMES_PER_PACKET; i++) {
      const f = new Uint8Array(FRAME_BYTES);
      f.set(packet.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES));
      out.push(f);
    }
    return out;
  }
}

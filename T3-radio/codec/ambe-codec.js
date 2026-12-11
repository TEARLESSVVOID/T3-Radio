// AMBE 2+ codec wrapper - mirrors adpcm+imbe/imbe-codec.js API 1:1.
//
// Frame: 160 samples (20 ms @ 8 kHz) <-> 49 raw AMBE bits packed MSB-first
// into 7 bytes (zero padded). Wire rate 2450 bps; packetize 4 frames/packet
// (80 ms) exactly like the IMBE pipeline does.

const FRAME_SAMPLES = 160;
const FRAME_BITS = 49;
const FRAME_BYTES = 7;
const FRAMES_PER_PACKET = 4;
const PACKET_BYTES = FRAME_BYTES * FRAMES_PER_PACKET; // 28

// No unlock dance here - this build is our own, nothing is wrapped.
export class AmbeCodec {
  static async create(wasmUrl = null, jsUrl = './ambe.js') {
    const factory = await import(jsUrl).then((m) => m.default);
    const mod = await factory({
      // default: the glue resolves ambe.wasm next to its own module url
      ...(wasmUrl ? { locateFile: () => wasmUrl } : {}),
      print() {},
      printErr() {},
    });
    mod._ambe_init();
    return new AmbeCodec(mod);
  }

  constructor(mod) {
    this.m = mod;
    this.pPcm = mod._malloc(FRAME_SAMPLES * 2);
    this.pFrm = mod._malloc(FRAME_BYTES);
    this.pDec = mod._malloc(FRAME_SAMPLES * 2);
    this.pcmView = new Int16Array(FRAME_SAMPLES);
    this.decView = new Int16Array(FRAME_SAMPLES);
  }

  // pcm160: Int16Array(160) -> outBytes: Uint8Array(7)
  encode(pcm160, outBytes) {
    this.m.HEAP16.set(pcm160, this.pPcm >> 1);
    this.m._ambe_encode_frame(this.pPcm, this.pFrm);
    outBytes.set(this.m.HEAPU8.subarray(this.pFrm, this.pFrm + FRAME_BYTES));
  }

  // inBytes: Uint8Array(7) -> returns Int16Array(160) (valid until next call)
  decode(inBytes, pcm160) {
    this.m.HEAPU8.set(inBytes, this.pFrm);
    this.m._ambe_decode_frame(this.pFrm, this.pDec);
    if (pcm160) {
      pcm160.set(this.m.HEAP16.subarray(this.pDec >> 1, (this.pDec >> 1) + FRAME_SAMPLES));
      return pcm160;
    }
    this.decView.set(this.m.HEAP16.subarray(this.pDec >> 1, (this.pDec >> 1) + FRAME_SAMPLES));
    return this.decView;
  }

  setGain(g) { this.m._ambe_set_gain(g); }

  // stepped (zero-order hold) synthesis vs mbelib's smoothed ramp
  setSteps(v) { if (this.m._ambe_set_steps) this.m._ambe_set_steps(v ? 1 : 0); }
}

// pack 49 bits (0/1 array) MSB-first into 7 bytes - same layout op25 uses
export function packBits(bits, out) {
  out.fill(0);
  for (let i = 0; i < FRAME_BITS; i++) {
    if (bits[i]) out[i >> 3] |= 0x80 >> (i & 7);
  }
  return out;
}

// unpack 7 bytes into b[0..8] AMBE parameter words (for inspection)
export function unpackParams(bytes) {
  const bits = new Uint8Array(FRAME_BITS);
  for (let i = 0; i < FRAME_BITS; i++) bits[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
  const b = new Uint16Array(9);
  b[0] = (bits[0] << 6) | (bits[1] << 5) | (bits[2] << 4) | (bits[3] << 3)
       | (bits[37] << 2) | (bits[38] << 1) | bits[39];
  b[1] = (bits[4] << 4) | (bits[5] << 3) | (bits[6] << 2) | (bits[7] << 1) | bits[35];
  b[2] = (bits[8] << 4) | (bits[9] << 3) | (bits[10] << 2) | (bits[11] << 1) | bits[36];
  b[3] = (bits[12] << 8) | (bits[13] << 7) | (bits[14] << 6) | (bits[15] << 5)
       | (bits[16] << 4) | (bits[17] << 3) | (bits[18] << 2) | (bits[19] << 1) | bits[40];
  b[4] = (bits[20] << 6) | (bits[21] << 5) | (bits[22] << 4) | (bits[23] << 3)
       | (bits[41] << 2) | (bits[42] << 1) | bits[43];
  b[5] = (bits[24] << 4) | (bits[25] << 3) | (bits[26] << 2) | (bits[27] << 1) | bits[44];
  b[6] = (bits[28] << 3) | (bits[29] << 2) | (bits[30] << 1) | bits[45];
  b[7] = (bits[31] << 3) | (bits[32] << 2) | (bits[33] << 1) | bits[46];
  b[8] = (bits[34] << 2) | (bits[47] << 1) | bits[48];
  return b;
}

export { FRAME_SAMPLES, FRAME_BITS, FRAME_BYTES, FRAMES_PER_PACKET, PACKET_BYTES };

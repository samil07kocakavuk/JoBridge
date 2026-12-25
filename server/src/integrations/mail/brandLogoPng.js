import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function sdUpperArc(x, y, cx, cy, radius, halfStroke) {
  if (y <= cy) {
    return Math.abs(Math.hypot(x - cx, y - cy) - radius) - halfStroke;
  }
  const dLeft = Math.hypot(x - (cx - radius), y - cy);
  const dRight = Math.hypot(x - (cx + radius), y - cy);
  return Math.min(dLeft, dRight) - halfStroke;
}

function sdCircle(x, y, cx, cy, radius) {
  return Math.hypot(x - cx, y - cy) - radius;
}

function buildBrandLogoPng({ size = 64, rgb = [37, 99, 235] } = {}) {
  const samples = 6;
  const subStep = 1 / samples;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const [red, green, blue] = rgb;
  const yShiftUp = 1.1; // Shift artwork slightly upward to optically center within 24x24 viewBox

  for (let py = 0; py < size; py += 1) {
    const rowStart = py * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0

    for (let px = 0; px < size; px += 1) {
      let alphaSum = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        const y = ((py + (sy + 0.5) * subStep) / size) * 24 + yShiftUp;
        for (let sx = 0; sx < samples; sx += 1) {
          const x = ((px + (sx + 0.5) * subStep) / size) * 24;

          const outerHit = sdUpperArc(x, y, 12, 16, 8, 1.1) <= 0;
          const dotHit =
            sdCircle(x, y, 4, 17.5, 2) <= 0 || sdCircle(x, y, 20, 17.5, 2) <= 0;
          const innerHit = sdUpperArc(x, y, 12, 16, 4.5, 1.0) <= 0;

          if (outerHit || dotHit) {
            alphaSum += 1;
          } else if (innerHit) {
            alphaSum += 0.72;
          }
        }
      }

      const alpha = Math.round((alphaSum / (samples * samples)) * 255);
      const offset = rowStart + 1 + px * 4;
      if (alpha > 0) {
        raw[offset] = red;
        raw[offset + 1] = green;
        raw[offset + 2] = blue;
        raw[offset + 3] = alpha;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

export const BRAND_LOGO_CID = 'jobridge-logo@jobridge.app';
export const BRAND_LOGO_PNG = buildBrandLogoPng({ size: 64, rgb: [37, 99, 235] });

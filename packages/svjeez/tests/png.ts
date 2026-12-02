import { inflateSync } from "node:zlib";

/** Where a PNG (8-bit, not interlaced) has dark ink, and how much: the box around its dark pixels, and their darkness summed. */
export const inkOf = (png: Buffer) => {
  const idat: Array<Buffer> = [];
  let [at, width, height, channels] = [8, 0, 0, 4];

  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const data = png.subarray(at + 8, at + 8 + length);

    switch (png.toString("latin1", at + 4, at + 8)) {
      case "IHDR": {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
        channels = data[9] === 6 ? 4 : 3;
        break;
      }
      case "IDAT": {
        idat.push(data);
        break;
      }
    }
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;

    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? (rows[y * stride + x - channels] ?? 0) : 0;
      const up = y > 0 ? (rows[(y - 1) * stride + x] ?? 0) : 0;
      const corner = x >= channels && y > 0 ? (rows[(y - 1) * stride + x - channels] ?? 0) : 0;
      const [pa, pb, pc] = [
        Math.abs(up - corner),
        Math.abs(left - corner),
        Math.abs(left + up - 2 * corner),
      ];
      const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
      const predicted = [0, left, up, (left + up) >> 1, paeth][filter] ?? 0;

      rows[y * stride + x] = ((raw[y * (stride + 1) + 1 + x] ?? 0) + predicted) & 255;
    }
  }
  const ink = { left: width, right: -1, top: height, bottom: -1, total: 0 };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dark = 255 - (rows[y * stride + x * channels] ?? 255);

      if (dark > 0) {
        ink.left = Math.min(ink.left, x);
        ink.right = Math.max(ink.right, x);
        ink.top = Math.min(ink.top, y);
        ink.bottom = Math.max(ink.bottom, y);
        ink.total += dark;
      }
    }
  }

  return ink;
};

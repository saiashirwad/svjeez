/** Big-endian bytes for the tables a subset writes. */
export class Writer {
  readonly bytes: Array<number> = [];
  u16(v: number) {
    this.bytes.push((v >> 8) & 255, v & 255);

    return this;
  }
  i16(v: number) {
    return this.u16(v & 0xff_ff);
  }
  u32(v: number) {
    this.bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);

    return this;
  }
  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

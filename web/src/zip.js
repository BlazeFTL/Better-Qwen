(() => {
  const BQ = (globalThis.BQ = globalThis.BQ || {});
  const td = new TextDecoder("utf-8");

  async function inflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function list(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        e = i;
        break;
      }
    }
    if (e < 0) throw new Error("Not a valid ZIP file.");
    const count = dv.getUint16(e + 10, true);
    let off = dv.getUint32(e + 16, true);
    const out = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const flags = dv.getUint16(off + 8, true);
      const method = dv.getUint16(off + 10, true);
      const csize = dv.getUint32(off + 20, true);
      const usize = dv.getUint32(off + 24, true);
      const nl = dv.getUint16(off + 28, true);
      const xl = dv.getUint16(off + 30, true);
      const cl = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true);
      const name = td.decode(u8.subarray(off + 46, off + 46 + nl));
      out.push({ name, method, csize, usize, lho, dir: name.endsWith("/"), enc: (flags & 1) === 1 });
      off += 46 + nl + xl + cl;
    }
    return out;
  }

  async function read(u8, ent) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const nl = dv.getUint16(ent.lho + 26, true);
    const xl = dv.getUint16(ent.lho + 28, true);
    const start = ent.lho + 30 + nl + xl;
    const raw = u8.subarray(start, start + ent.csize);
    if (ent.method === 0) return raw;
    if (ent.method === 8) return inflate(raw);
    throw new Error("Unsupported ZIP compression.");
  }

  BQ.zip = { list, read };
})();

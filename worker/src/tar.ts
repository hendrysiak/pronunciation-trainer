// A minimal reader for the tar archives GitHub serves (ustar, with pax headers).
// https://www.gnu.org/software/tar/manual/html_node/Standard.html

export interface TarEntry {
  path: string;
  data: Uint8Array;
}

const BLOCK = 512;

/** The regular files in an uncompressed tar archive, in archive order. */
export function untar(archive: Uint8Array): TarEntry[] {
  const entries: TarEntry[] = [];
  const decoder = new TextDecoder();
  let paxPath: string | null = null;
  let offset = 0;
  while (offset + BLOCK <= archive.length) {
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every((b) => b === 0)) break; // end of archive
    const size = parseInt(field(header, 124, 12, decoder).trim() || "0", 8);
    if (!Number.isFinite(size) || size < 0) throw new Error("tar: bad entry size");
    const type = String.fromCharCode(header[156] ?? 0);
    const start = offset + BLOCK;
    const data = archive.subarray(start, start + size);
    if (data.length < size) throw new Error("tar: archive is cut short");
    offset = start + Math.ceil(size / BLOCK) * BLOCK;

    if (type === "x") {
      // A pax header for the next entry: only its path matters here.
      paxPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(decoder.decode(data))?.[1] ?? null;
      continue;
    }
    if (type === "0" || type === "\0") {
      const prefix = field(header, 345, 155, decoder);
      const name = field(header, 0, 100, decoder);
      entries.push({ path: paxPath ?? (prefix ? `${prefix}/${name}` : name), data });
    }
    paxPath = null;
  }
  return entries;
}

function field(header: Uint8Array, start: number, length: number, decoder: TextDecoder): string {
  const bytes = header.subarray(start, start + length);
  const end = bytes.indexOf(0);
  return decoder.decode(end === -1 ? bytes : bytes.subarray(0, end));
}

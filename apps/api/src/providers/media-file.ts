// Node runtime only (uses the file system): keeps uploaded photos on disk so they survive restarts.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { MediaStore } from "./media.js";

const TYPE: Record<string, string> = {
  webp: "image/webp",
  jpg: "image/jpeg",
  png: "image/png",
  avif: "image/avif",
};

export class FileMedia implements MediaStore {
  private root: string;
  constructor(dir: string) {
    this.root = resolve(dir);
  }
  private path(key: string) {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error("Invalid media key");
    return p;
  }
  async put(key: string, body: ArrayBuffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, new Uint8Array(body));
  }
  async get(key: string) {
    const p = this.path(key);
    try {
      const [s, buf] = await Promise.all([stat(p), readFile(p)]);
      const ext = key.split(".").pop() ?? "";
      return {
        body: new Blob([buf]).stream(),
        contentType: TYPE[ext] ?? "application/octet-stream",
        etag: `"${s.size.toString(36)}-${s.mtimeMs.toString(36)}"`,
      };
    } catch {
      return null;
    }
  }
}

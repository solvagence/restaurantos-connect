export interface MediaStore {
  put(key: string, body: ArrayBuffer, contentType: string): Promise<void>;
  get(key: string): Promise<{
    body: ReadableStream;
    contentType: string;
    etag: string;
  } | null>;
}
/** Cloudflare R2 bucket binding. */
export class R2Media implements MediaStore {
  constructor(private bucket: R2Bucket) {}
  async put(key: string, body: ArrayBuffer, contentType: string) {
    await this.bucket.put(key, body, {
      httpMetadata: {
        contentType,
        cacheControl: "public, max-age=31536000, immutable",
      },
    });
  }
  async get(key: string) {
    const o = await this.bucket.get(key);
    if (!o) return null;
    return {
      body: o.body,
      contentType: o.httpMetadata?.contentType ?? "application/octet-stream",
      etag: o.httpEtag,
    };
  }
}
/** In-memory store for tests and the Node runtime without object storage. */
export class MemoryMedia implements MediaStore {
  private m = new Map<string, { body: ArrayBuffer; contentType: string }>();
  async put(key: string, body: ArrayBuffer, contentType: string) {
    this.m.set(key, { body, contentType });
  }
  async get(key: string) {
    const o = this.m.get(key);
    if (!o) return null;
    return {
      body: new Blob([o.body]).stream(),
      contentType: o.contentType,
      etag: `"${key}"`,
    };
  }
}

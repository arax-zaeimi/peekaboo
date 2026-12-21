// Where the family songs (MP3 files) are kept: a private S3 bucket in production, the data folder
// in development and tests. The server is the only reader and writer: devices never get a bucket
// address, and every read is checked against the family first (see routes-songs.ts).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { Config } from './config.js';

export interface SongFiles {
  put(key: string, data: Buffer): Promise<void>;
  /** The bytes from `start` to `end` (both included), or all of them. */
  read(key: string, range?: { start: number; end: number }): Promise<Readable>;
  remove(key: string): Promise<void>;
}

/** Keys are made by the server (`<family>/<song>`); anything else never reaches the disk or the bucket. */
const KEY = /^[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}$/;
const checked = (key: string): string => {
  if (!KEY.test(key)) throw new Error('Bad song key.');
  return key;
};

export class LocalSongFiles implements SongFiles {
  constructor(private dir: string) {}

  private file(key: string): string { return path.join(this.dir, ...checked(key).split('/')); }

  async put(key: string, data: Buffer): Promise<void> {
    const file = this.file(key);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, data, { mode: 0o600 });
  }

  async read(key: string, range?: { start: number; end: number }): Promise<Readable> {
    return fs.createReadStream(this.file(key), range);
  }

  async remove(key: string): Promise<void> {
    await fsp.rm(this.file(key), { force: true });
  }
}

export class S3SongFiles implements SongFiles {
  private s3: S3Client;

  constructor(private bucket: string, region: string, accessKeyId: string, secretAccessKey: string) {
    // Without explicit keys the SDK looks for its usual sources (an instance role, for example).
    this.s3 = new S3Client({ region, ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}) });
  }

  async put(key: string, data: Buffer): Promise<void> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: checked(key), Body: data, ContentType: 'audio/mpeg', ServerSideEncryption: 'AES256' }));
  }

  async read(key: string, range?: { start: number; end: number }): Promise<Readable> {
    const r = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: checked(key), ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}) }));
    return r.Body as Readable;
  }

  async remove(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: checked(key) }));
  }
}

export function songFiles(cfg: Config): SongFiles {
  const s = cfg.songs;
  return s.bucket ? new S3SongFiles(s.bucket, s.region, s.accessKeyId, s.secretAccessKey) : new LocalSongFiles(path.join(cfg.dataDir, 'songs'));
}

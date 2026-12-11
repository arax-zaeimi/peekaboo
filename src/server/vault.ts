// Encryption at rest for family records (baby profiles, tracker entries, AI notes,
// two-step secrets). AES-256-GCM with a random 96-bit nonce per value. The
// "context" (table and row id) is bound as associated data, so a value copied
// into another row or table fails to decrypt instead of being misread.
//
// The key comes from DATA_KEY (64 hex characters). It must not be stored next to
// the database: a stolen disk or backup then reveals nothing about any baby.
import crypto from 'node:crypto';

const VERSION = 'v1';

export class Vault {
  private key: Buffer;

  constructor(hexKey: string) {
    if (!/^[0-9a-f]{64}$/i.test(hexKey)) throw new Error('DATA_KEY must be 64 hexadecimal characters (32 bytes). Generate one with: openssl rand -hex 32');
    this.key = Buffer.from(hexKey, 'hex');
  }

  seal(context: string, value: unknown): string {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(context));
    const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
    return [VERSION, iv.toString('base64url'), body.toString('base64url'), c.getAuthTag().toString('base64url')].join('.');
  }

  open<T>(context: string, sealed: string): T {
    const [v, iv, body, tag] = sealed.split('.');
    if (v !== VERSION || !iv || body === undefined || !tag) throw new Error('Unreadable record');
    const t = Buffer.from(tag, 'base64url');
    if (t.length !== 16) throw new Error('Unreadable record'); // a short GCM tag would be guessable
    const d = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
    d.setAAD(Buffer.from(context));
    d.setAuthTag(t);
    const text = Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
    return JSON.parse(text) as T;
  }
}

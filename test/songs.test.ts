import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { looksLikeMp3, parseRange } from '../src/server/routes-songs.js';
import { base, newParent, pair, srv, useServer, type Client } from './helpers.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'peekaboo-songs-'));
useServer({ dataDir: dir, songs: { bucket: null, region: 'x', accessKeyId: '', secretAccessKey: '', maxBytes: 4096, familyBytes: 6000, maxCount: 3 } });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A small file that starts like an MP3 with an ID3 tag. */
const mp3 = (n = 1000) => Buffer.concat([Buffer.from('ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000'), Buffer.alloc(n, 7)]);

const upload = (c: Client, title: string, body: Buffer) =>
  fetch(`${base}/api/songs/upload?title=${encodeURIComponent(title)}`, { method: 'PUT', headers: { origin: base, cookie: c.cookie, 'content-type': 'audio/mpeg' }, body });

const audio = (c: Client, id: string, range?: string) =>
  fetch(`${base}/api/songs/audio?id=${id}`, { headers: { cookie: c.cookie, ...(range ? { range } : {}) } });

describe('song library', () => {
  it('lets a parent upload a song and play it on the family baby screen, and no one else', async () => {
    const { parent, familyId } = await newParent();
    const { dev: babyScreen } = await pair(parent, familyId, 'baby');
    const file = mp3();

    const up = await upload(parent, 'Twinkle Twinkle', file);
    expect(up.status).toBe(200);
    const { song } = await up.json() as { song: { id: string; title: string; size: number } };
    expect(song).toMatchObject({ title: 'Twinkle Twinkle', size: file.length });

    const lib = (await parent.req('GET', '/api/songs')).data;
    expect(lib.songs).toHaveLength(1);
    expect(lib.usedBytes).toBe(file.length);
    // The title is sealed in the database.
    expect((srv.store.db.prepare('SELECT title FROM songs WHERE id = ?').get(song.id) as { title: string }).title).not.toContain('Twinkle');

    // The family's baby screen gets the whole file, or a part of it.
    const whole = await audio(babyScreen, song.id);
    expect(whole.status).toBe(200);
    expect(whole.headers.get('content-type')).toBe('audio/mpeg');
    expect(Buffer.from(await whole.arrayBuffer()).equals(file)).toBe(true);
    const part = await audio(babyScreen, song.id, 'bytes=10-19');
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 10-19/${file.length}`);
    expect(Buffer.from(await part.arrayBuffer()).equals(file.subarray(10, 20))).toBe(true);
    expect((await audio(babyScreen, song.id, 'bytes=99999-')).status).toBe(416);

    // Another family cannot hear it, list it or delete it; a baby screen cannot list or upload.
    const other = (await newParent()).parent;
    expect((await audio(other, song.id)).status).toBe(404);
    expect((await other.req('GET', '/api/songs')).data.songs).toHaveLength(0);
    expect((await other.req('POST', '/api/songs/delete', { id: song.id })).status).toBe(404);
    expect((await babyScreen.req('GET', '/api/songs')).status).toBe(403);
    expect((await upload(babyScreen, 'Sneaky', file)).status).toBe(403);
    expect((await audio(new (parent.constructor as new () => Client)(), song.id)).status).toBe(401);
  });

  it('renames and removes a song, file and all', async () => {
    const { parent, familyId } = await newParent();
    const { song } = await (await upload(parent, 'Old name', mp3())).json() as { song: { id: string } };
    const file = path.join(dir, 'songs', familyId, song.id);
    expect(fs.existsSync(file)).toBe(true);
    expect((await parent.req('POST', '/api/songs/rename', { id: song.id, title: 'New name' })).status).toBe(200);
    expect((await parent.req('GET', '/api/songs')).data.songs[0].title).toBe('New name');
    expect((await parent.req('POST', '/api/songs/rename', { id: song.id, title: '<b>x</b>' })).status).toBe(400);
    expect((await parent.req('POST', '/api/songs/delete', { id: song.id })).status).toBe(200);
    expect(fs.existsSync(file)).toBe(false);
    expect((await parent.req('GET', '/api/songs')).data.songs).toHaveLength(0);
  });

  it('refuses what is not an MP3, what is too big, and a full library', async () => {
    const { parent } = await newParent();
    expect((await upload(parent, 'Photo', Buffer.from('\x89PNG\r\n\x1a\n and more bytes'))).status).toBe(415);
    expect((await upload(parent, 'Huge', mp3(5000))).status).toBe(413);
    expect((await upload(parent, '<script>', mp3())).status).toBe(400);
    expect((await upload(parent, 'One', mp3(3000))).status).toBe(200);
    expect((await upload(parent, 'Two', mp3(3000))).status).toBe(409); // 6000-byte family limit
    expect((await upload(parent, 'Three', mp3(1000))).status).toBe(200);
    expect((await upload(parent, 'Four', mp3(100))).status).toBe(200);
    expect((await upload(parent, 'Five', mp3(100))).status).toBe(409); // three songs at most
  });

  it('removes the files of a family that is deleted', async () => {
    const { parent, familyId } = await newParent();
    const { song } = await (await upload(parent, 'Gone soon', mp3())).json() as { song: { id: string } };
    expect((await parent.req('POST', '/api/family/delete', {})).status).toBe(200);
    expect(srv.store.takeOrphanSongs()).toContain(`${familyId}/${song.id}`);
  });
});

describe('song helpers', () => {
  it('recognises MP3 data', () => {
    expect(looksLikeMp3(Buffer.from('ID3....'))).toBe(true);
    expect(looksLikeMp3(Buffer.from([0xff, 0xfb, 0x90, 0x00]))).toBe(true);
    expect(looksLikeMp3(Buffer.from('<html>'))).toBe(false);
    expect(looksLikeMp3(Buffer.from([0xff]))).toBe(false);
  });

  it('reads byte ranges', () => {
    expect(parseRange(undefined, 100)).toBeNull();
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=100-', 100)).toBe('bad');
    expect(parseRange('bytes=9-2', 100)).toBe('bad');
    expect(parseRange('bytes=-', 100)).toBe('bad');
    expect(parseRange('items=1-2', 100)).toBe('bad');
  });
});

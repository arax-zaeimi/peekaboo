// The family song library: MP3 files that parents upload and play on the baby screen.
// Only the family's own approved devices can list, hear or change them. The file itself stays in the
// server's song storage (songs.ts); a device never gets a link to it.
import { randomId } from '../shared/crypto.js';
import type { SongLibrary } from '../shared/protocol.js';
import { HANDLED, HttpError, parse, type Ctx, type Deps, type Routes } from './http.js';
import * as S from './schemas.js';

/** An MP3 starts with an ID3 tag or with an MPEG audio frame header (eleven set bits). */
export function looksLikeMp3(b: Buffer): boolean {
  if (b.length < 4) return false;
  if (b.subarray(0, 3).toString('latin1') === 'ID3') return true;
  return b[0] === 0xff && (b[1]! & 0xe0) === 0xe0;
}

/** The first range of a `Range: bytes=...` header: null for none, 'bad' when it cannot be served. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | null | 'bad' {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'bad';
  let start: number, end: number;
  if (m[1] === '') { // the last N bytes
    const n = Number(m[2]);
    if (n === 0) return 'bad';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return 'bad';
  return { start, end };
}

export function songRoutes(d: Deps): Routes {
  const { store, hub, cfg, songs, limits } = d;
  const fam = (ctx: Ctx) => ctx.device!.family_id;
  /** Parents always; a guest only when its link allows songs; a baby screen only to play. */
  const mayUse = (ctx: Ctx, play: boolean): void => {
    const d = ctx.device!;
    const ok = d.approved === 1 && (d.role === 'parent' || (d.role === 'baby' && play)
      || (d.role === 'guest' && (JSON.parse(store.shareByDevice(d.id)?.allow ?? '[]') as string[]).includes('songs')));
    if (!ok) throw new HttpError(403, 'You do not have access to the songs.');
  };
  const changed = (ctx: Ctx) => hub.notifyFamily(fam(ctx), { t: 'songs-changed' });
  const library = (familyId: string): SongLibrary => ({
    songs: store.songs(familyId),
    usedBytes: store.songTotals(familyId).bytes,
    maxBytes: cfg.songs.familyBytes,
    maxSongs: cfg.songs.maxCount,
    maxSongBytes: cfg.songs.maxBytes,
  });

  return {
    // These three are open to guests ('viewer'); mayUse decides who may really use them.
    'GET /api/songs': { auth: 'viewer', handler: (ctx) => { mayUse(ctx, false); return library(fam(ctx)); } },

    // The body is the MP3 itself (not JSON). The title comes in the address.
    'PUT /api/songs/upload': {
      auth: 'viewer',
      async handler(ctx) {
        mayUse(ctx, false);
        if (!limits.upload.take(ctx.device!.id)) throw new HttpError(429, 'That is a lot of songs at once. Please wait a few minutes.');
        const title = S.SongTitle.safeParse(ctx.query.get('title') ?? '');
        if (!title.success) throw new HttpError(400, 'Please give the song a name.');
        const declared = Number(ctx.req.headers['content-length']);
        if (!Number.isFinite(declared) || declared <= 0) throw new HttpError(411, 'Please choose an MP3 file.');
        if (declared > cfg.songs.maxBytes) throw new HttpError(413, `That song is too big. The most is ${Math.round(cfg.songs.maxBytes / 1048576)} MB.`);
        const totals = store.songTotals(fam(ctx));
        if (totals.count >= cfg.songs.maxCount) throw new HttpError(409, `Your family has ${cfg.songs.maxCount} songs, the most there is room for. Remove one first.`);
        if (totals.bytes + declared > cfg.songs.familyBytes) throw new HttpError(409, 'Your family has no room for this song. Remove one first.');

        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of ctx.req) {
          size += (chunk as Buffer).length;
          if (size > cfg.songs.maxBytes) throw new HttpError(413, 'That song is too big.');
          chunks.push(chunk as Buffer);
        }
        const data = Buffer.concat(chunks);
        if (!looksLikeMp3(data)) throw new HttpError(415, 'That file is not an MP3 song.');

        const id = randomId(16);
        const key = `${fam(ctx)}/${id}`;
        await songs.put(key, data);
        try {
          store.addSong(fam(ctx), { id, title: title.data, size: data.length, createdAt: Date.now() });
        } catch (e) {
          await songs.remove(key).catch(() => {});
          throw e;
        }
        changed(ctx);
        return { song: store.song(fam(ctx), id) };
      },
    },

    'POST /api/songs/rename': {
      auth: 'parent',
      handler(ctx) {
        const b = parse(S.RenameSong, ctx.body);
        if (!store.renameSong(fam(ctx), b.id, b.title)) throw new HttpError(404, 'That song is not in your family.');
        changed(ctx);
        return { ok: true };
      },
    },

    'POST /api/songs/delete': {
      auth: 'parent',
      async handler(ctx) {
        const b = parse(S.SongRef, ctx.body);
        if (!store.deleteSong(fam(ctx), b.id)) throw new HttpError(404, 'That song is not in your family.');
        await songs.remove(`${fam(ctx)}/${b.id}`).catch(() => console.error('Could not remove a song file.'));
        changed(ctx);
        return { ok: true };
      },
    },

    // Played by the family's baby screens and parents. Supports ranges, so the player can skip around.
    'GET /api/songs/audio': {
      auth: 'viewer',
      async handler(ctx) {
        mayUse(ctx, true);
        const song = store.song(fam(ctx), ctx.query.get('id') ?? '');
        if (!song) throw new HttpError(404, 'That song is not in your family.');
        const range = parseRange(ctx.req.headers.range, song.size);
        if (range === 'bad') {
          ctx.res.writeHead(416, { 'Content-Range': `bytes */${song.size}`, 'Cache-Control': 'no-store' });
          ctx.res.end();
          return HANDLED;
        }
        const body = await songs.read(`${fam(ctx)}/${song.id}`, range ?? undefined).catch(() => { throw new HttpError(404, 'That song could not be found.'); });
        const length = range ? range.end - range.start + 1 : song.size;
        ctx.res.writeHead(range ? 206 : 200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': length,
          'Accept-Ranges': 'bytes',
          ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${song.size}` } : {}),
          // A song never changes once it is saved, and only this family may keep it.
          'Cache-Control': 'private, max-age=86400',
        });
        ctx.res.on('close', () => body.destroy());
        body.on('error', () => ctx.res.destroy());
        body.pipe(ctx.res);
        return HANDLED;
      },
    },
  };
}

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { z } from 'zod';
import type { Ai } from './ai.js';
import type { Tickets } from './auth.js';
import type { Config } from './config.js';
import type { DeviceRow, Store } from './db.js';
import type { Hub } from './hub.js';
import type { Push } from './push.js';
import type { SongFiles } from './songs.js';
import type { RateLimiter } from './security.js';
import type { Vault } from './vault.js';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  ip: string;
  body: unknown;
  query: URLSearchParams;
  device?: DeviceRow;
}

/**
 * Who may call a route:
 * - none: anyone (sign-in, pairing, guest links)
 * - viewer: any device with a valid token, including guests and devices waiting for approval
 * - pending: a family device (not a guest), even one waiting for approval
 * - device: an approved family device (parent or baby screen), never a guest
 * - parent: an approved parent device
 * - admin: an approved parent device whose account may run this server (see routes-admin.ts)
 */
export type Auth = 'none' | 'viewer' | 'pending' | 'device' | 'parent' | 'admin';

/** A handler that wrote the response itself (a download) returns this, so the server adds no JSON. */
export const HANDLED = Symbol('handled');

export interface Route { auth: Auth; handler: (ctx: Ctx) => Promise<unknown> | unknown }
export type Routes = Record<string, Route>;

export interface Deps {
  store: Store;
  hub: Hub;
  cfg: Config;
  vault: Vault;
  tickets: Tickets;
  ai: Ai;
  songs: SongFiles;
  push: Push;
  limits: { family: RateLimiter; invite: RateLimiter; api: RateLimiter; auth: RateLimiter; ai: RateLimiter; upload: RateLimiter; push: RateLimiter };
}

export function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const r = schema.safeParse(body);
  if (!r.success) throw new HttpError(400, 'That request was not valid.');
  return r.data;
}

export const DAY_MS = 86_400_000;

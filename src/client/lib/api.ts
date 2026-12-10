import type { IceResponse, MeResponse, OpenInviteResponse, PendingClaim, Role, RosterEntry } from '../../shared/protocol.js';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: method === 'POST' ? { 'content-type': 'application/json' } : {},
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No connection. Check the internet and try again.');
  }
  const data = await r.json().catch(() => ({})) as { error?: string };
  if (!r.ok) throw new ApiError(r.status, data.error ?? 'Something went wrong. Please try again.');
  return data as T;
}

export const api = {
  me: () => call<MeResponse>('GET', '/api/me'),
  ice: () => call<IceResponse>('GET', '/api/ice'),
  createFamily: (b: { pub: string; name: string; role: Role }) => call<{ id: string; familyId: string }>('POST', '/api/family', b),
  createInvite: (b: { lookupId: string; role: Role; roster: RosterEntry[]; rosterMac: string; ttl: 'short' | 'long' }) => call<{ expiresAt: number }>('POST', '/api/invites', b),
  cancelInvite: (lookupId: string) => call('POST', '/api/invites/cancel', { lookupId }),
  adopt: (lookupId: string) => call('POST', '/api/invites/adopt', { lookupId }),
  openInvite: (lookupId: string) => call<OpenInviteResponse>('POST', '/api/invites/open', { lookupId }),
  claimInvite: (b: { lookupId: string; pub: string; name: string; joinMac: string }) => call<{ id: string; familyId: string; role: Role }>('POST', '/api/invites/claim', b),
  pending: () => call<{ claims: PendingClaim[] }>('GET', '/api/invites/pending'),
  endorse: (deviceId: string, sig: string) => call('POST', '/api/endorse', { deviceId, sig }),
  rename: (deviceId: string, name: string) => call('POST', '/api/devices/rename', { deviceId, name }),
  remove: (deviceId: string) => call('POST', '/api/devices/remove', { deviceId }),
  deleteFamily: () => call('POST', '/api/family/delete', {}),
};

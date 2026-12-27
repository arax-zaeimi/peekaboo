import type { Baby, BabyProfile, Entry, EntryData, Insight } from '../../shared/care.js';
import type { Plan, PlanData } from '../../shared/pets.js';
import { platform } from './platform.js';
import type {
  AccountInfo, FamilySettings, GuestOpenResponse, GuestPermission, IceResponse, MeResponse, OpenInviteResponse, PendingClaim, Role, RosterEntry,
  ServerFeatures, ShareInfo, Song, SongLibrary, AdminAccount, AdminAiInfo, AdminOverview, AdminSession, AiSettings, AuditRow,
} from '../../shared/protocol.js';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const server = platform().server;
  let r: Response;
  try {
    r = await fetch(server.url + path, {
      method,
      credentials: 'same-origin',
      headers: { ...server.headers(), ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) },
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No connection. Check the internet and try again.');
  }
  const data = await r.json().catch(() => ({})) as { error?: string; token?: string; ticket?: string };
  if (!r.ok) throw new ApiError(r.status, data.error ?? 'Something went wrong. Please try again.');
  if (data.token || data.ticket) server.granted({ token: data.token, ticket: data.ticket });
  return data as T;
}

const q = (o: Record<string, string | number | undefined>) =>
  '?' + Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');

export interface Ticket { name: string; email: string; hasFamily: boolean; twoStep: boolean }
export interface FamilyAccount { id: string; name: string; email: string; createdAt: number }

export const api = {
  me: () => call<MeResponse>('GET', '/api/me'),
  features: () => call<ServerFeatures>('GET', '/api/features'),
  ice: () => call<IceResponse>('GET', '/api/ice'),
  createFamily: (b: { pub: string; name: string; role: Role }) => call<{ id: string; familyId: string }>('POST', '/api/family', b),
  createInvite: (b: { lookupId: string; role: Role; roster: RosterEntry[]; rosterMac: string; ttl: 'short' | 'long' }) => call<{ expiresAt: number }>('POST', '/api/invites', b),
  cancelInvite: (lookupId: string) => call('POST', '/api/invites/cancel', { lookupId }),
  vouch: (lookupId: string, joinMac: string) => call('POST', '/api/invites/vouch', { lookupId, joinMac }),
  adopt: (lookupId: string) => call('POST', '/api/invites/adopt', { lookupId }),
  openInvite: (lookupId: string) => call<OpenInviteResponse>('POST', '/api/invites/open', { lookupId }),
  claimInvite: (b: { lookupId: string; pub: string; name: string; joinMac: string }) => call<{ id: string; familyId: string; role: Role }>('POST', '/api/invites/claim', b),
  /** A parent of another family moves into the family of this invite (finished when a parent there approves). */
  moveToFamily: (b: { lookupId: string; pub: string; name: string; joinMac: string }) => call<{ id: string; familyId: string; role: Role }>('POST', '/api/invites/move', b),
  leavePreview: () => call<{ alone: boolean; babies: string[]; screens: string[] }>('GET', '/api/family/leave-preview'),
  pending: () => call<{ claims: PendingClaim[] }>('GET', '/api/invites/pending'),
  endorse: (deviceId: string, sig: string) => call('POST', '/api/endorse', { deviceId, sig }),
  rename: (deviceId: string, name: string) => call('POST', '/api/devices/rename', { deviceId, name }),
  remove: (deviceId: string) => call('POST', '/api/devices/remove', { deviceId }),
  deleteFamily: () => call('POST', '/api/family/delete', {}),

  // ---------- signing in ----------
  signup: (b: { email: string; name: string; password: string }) => call<{ recoveryCode: string }>('POST', '/api/auth/signup', b),
  login: (b: { email: string; password: string }) => call<{ twoStep: boolean }>('POST', '/api/auth/login', b),
  twoStep: (code: string) => call('POST', '/api/auth/two-step', { code }),
  recover: (b: { email: string; recoveryCode: string; password: string }) => call<{ recoveryCode: string }>('POST', '/api/auth/recover', b),
  ticket: () => call<Ticket>('GET', '/api/auth/ticket'),
  complete: (b: { pub: string; name: string; baby?: BabyProfile }) => call<{ familyId: string; newDevice: boolean }>('POST', '/api/auth/complete', b),
  logout: () => call('POST', '/api/auth/logout', {}),

  // ---------- account ----------
  account: () => call<{ account: AccountInfo; family: FamilyAccount[] }>('GET', '/api/account'),
  updateAccount: (name: string) => call('POST', '/api/account/update', { name }),
  changePassword: (b: { current?: string; password: string }) => call<{ recoveryCode: string | null }>('POST', '/api/account/password', b),
  twoStepStart: () => call<{ secret: string; uri: string }>('POST', '/api/account/two-step/start', {}),
  twoStepConfirm: (code: string) => call('POST', '/api/account/two-step/confirm', { code }),
  twoStepDisable: (code: string) => call('POST', '/api/account/two-step/disable', { code }),
  newRecoveryCode: (b: { password?: string; code?: string }) => call<{ recoveryCode: string }>('POST', '/api/account/recovery-code', b),
  unlinkGoogle: () => call('POST', '/api/account/google/unlink', {}),
  deleteAccount: (b: { email: string; password?: string }) => call('POST', '/api/account/delete', b),

  // ---------- family, sessions and guests ----------
  saveSettings: (s: FamilySettings) => call<{ settings: FamilySettings }>('POST', '/api/settings', s),
  signOutDevice: (deviceId: string) => call('POST', '/api/devices/sign-out', { deviceId }),
  endOthers: () => call<{ ended: number }>('POST', '/api/sessions/end-others', {}),
  createShare: (b: { lookupId: string; pub: string; sig: string; label: string; minutes: number; expiresAt: number; roster: RosterEntry[]; rosterMac: string; allow: GuestPermission[] }) =>
    call<{ deviceId: string; expiresAt: number }>('POST', '/api/shares', b),
  shares: () => call<{ shares: ShareInfo[] }>('GET', '/api/shares'),
  revokeShare: (deviceId: string) => call('POST', '/api/shares/revoke', { deviceId }),
  openGuest: (lookupId: string) => call<GuestOpenResponse>('POST', '/api/guest/open', { lookupId }),

  // ---------- babies and records ----------
  babies: () => call<{ babies: Baby[] }>('GET', '/api/babies'),
  addBaby: (profile: BabyProfile) => call<{ id: string }>('POST', '/api/babies', { profile }),
  updateBaby: (id: string, profile: BabyProfile) => call('POST', '/api/babies/update', { id, profile }),
  deleteBaby: (id: string) => call('POST', '/api/babies/delete', { id }),
  entries: (baby: string, from: number, to: number, types?: string[]) =>
    call<{ entries: Entry[] }>('GET', '/api/entries' + q({ baby, from, to, types: types?.join(',') })),
  allEntries: (baby: string, types: string[]) => call<{ entries: Entry[] }>('GET', '/api/entries' + q({ baby, all: 1, types: types.join(',') })),
  addEntry: (b: { babyId: string; at: number; end: number | null; data: EntryData }) => call<{ entry: Entry }>('POST', '/api/entries', b),
  updateEntry: (b: { id: string; at: number; end: number | null; data: EntryData }) => call<{ entry: Entry }>('POST', '/api/entries/update', b),
  deleteEntry: (id: string) => call('POST', '/api/entries/delete', { id }),

  // ---------- repeating care (pets) ----------
  plans: (baby: string) => call<{ plans: Plan[] }>('GET', '/api/plans' + q({ baby })),
  addPlan: (babyId: string, data: PlanData) => call<{ plan: Plan }>('POST', '/api/plans', { babyId, data }),
  updatePlan: (id: string, data: PlanData) => call<{ plan: Plan }>('POST', '/api/plans/update', { id, data }),
  deletePlan: (id: string) => call('POST', '/api/plans/delete', { id }),

  // ---------- songs ----------
  songs: () => call<SongLibrary>('GET', '/api/songs'),
  renameSong: (id: string, title: string) => call('POST', '/api/songs/rename', { id, title }),
  deleteSong: (id: string) => call('POST', '/api/songs/delete', { id }),
  /** The MP3 file itself goes in the body. */
  async uploadSong(file: Blob, title: string): Promise<Song> {
    const server = platform().server;
    let r: Response;
    try {
      r = await fetch(`${server.url}/api/songs/upload${q({ title })}`, {
        method: 'PUT', credentials: 'same-origin', headers: { ...server.headers(), 'content-type': 'audio/mpeg' }, body: file,
      });
    } catch {
      throw new ApiError(0, 'No connection. Check the internet and try again.');
    }
    const data = await r.json().catch(() => ({})) as { error?: string; song?: Song };
    if (!r.ok || !data.song) throw new ApiError(r.status, data.error ?? 'Something went wrong. Please try again.');
    return data.song;
  },

  // ---------- alerts while the app is closed ----------
  pushRegister: (token: string, lang: 'en' | 'fa') => call('POST', '/api/push/register', { token, lang }),
  pushListening: (on: boolean) => call('POST', '/api/push/listening', { on }),
  /** From a baby screen: alerts the parents' phones. `sent` is how many phones it went out to. */
  pushAlert: () => call<{ sent: number }>('POST', '/api/push/alert', {}),

  // ---------- admin ----------
  adminMe: () => call<{ admin: boolean; listed: boolean; needsProtection: boolean }>('GET', '/api/admin/me'),
  adminOverview: () => call<AdminOverview>('GET', '/api/admin/overview'),
  adminAccounts: (query: string) => call<{ accounts: AdminAccount[]; you: string | null }>('GET', '/api/admin/accounts' + q({ q: query })),
  adminBlock: (id: string, blocked: boolean) => call('POST', '/api/admin/accounts/block', { id, blocked }),
  adminSignOut: (id: string) => call('POST', '/api/admin/accounts/sign-out', { id }),
  adminSessions: () => call<{ sessions: AdminSession[]; online: number; current: string }>('GET', '/api/admin/sessions'),
  adminEndSession: (deviceId: string) => call('POST', '/api/admin/sessions/end', { deviceId }),
  adminLogs: (before?: number, event?: string) => call<{ logs: AuditRow[]; events: string[] }>('GET', '/api/admin/logs' + q({ before, event: event || undefined })),
  adminAi: () => call<AdminAiInfo>('GET', '/api/admin/ai'),
  adminSaveAi: (s: AiSettings) => call('POST', '/api/admin/ai/settings', s),

  // ---------- smart insights ----------
  insight: (baby: string) => call<{ insight: Insight | null; fresh: boolean }>('GET', '/api/insights' + q({ baby })),
  makeInsight: (babyId: string, lang: 'en' | 'fa', refresh = false) => call<{ insight: Insight }>('POST', '/api/insights', { babyId, lang, refresh }),
  ask: (babyId: string, lang: 'en' | 'fa', question: string) => call<{ answer: string; urgent: boolean }>('POST', '/api/ask', { babyId, lang, question }),
};

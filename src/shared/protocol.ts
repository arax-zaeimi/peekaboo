// Message and API shapes shared by the server and the browser.

/** guest: a view-only device opened from a parent's share link. It expires, and the baby screen checks that too. */
export type Role = 'parent' | 'baby' | 'guest';

export interface RosterEntry { id: string; pub: string; role: Role }

/**
 * What a guest may do besides watching, chosen by the parent who shares the link:
 * screen: change the baby screen (play, rest or sleep, pictures, sounds, volume, night light);
 * talk: talk to the baby (tap on, tap off); photo: take photos;
 * show: Show me, their camera and voice full screen on the baby screen.
 */
export type GuestPermission = 'screen' | 'talk' | 'photo' | 'show' | 'songs';
export const GUEST_PERMISSIONS: readonly GuestPermission[] = ['screen', 'talk', 'show', 'photo', 'songs'];

/** The baby screen commands each guest permission allows. A guest never changes the age or the camera. */
export function guestMaySend(allow: readonly GuestPermission[], cmd: { type: string }): boolean {
  if (cmd.type === 'photo') return allow.includes('photo');
  if (cmd.type === 'song') return allow.includes('songs');
  if (cmd.type === 'show-parent') return allow.includes('show');
  if (cmd.type === 'talk') return allow.includes('talk') || allow.includes('show');
  return allow.includes('screen') && ['mode', 'scene', 'auto', 'extend', 'ambient', 'volume', 'light'].includes(cmd.type);
}

export interface DeviceInfo {
  id: string;
  role: Role;
  name: string;
  pub: string;
  /** Approved by a parent (server bookkeeping; devices still verify signatures themselves). */
  approved: boolean;
  createdAt: number;
  lastSeen: number | null;
  endorsements: { signer: string; sig: string }[];
  /** When this device's sign-in ends (parents and guests). Null: until removed (baby screens). */
  expiresAt: number | null;
  /** Browser and system, e.g. "Chrome on Android". */
  agent: string | null;
  /** Name of the parent account signed in on this device, if any. */
  accountName: string | null;
  /** Guests only: what the parent allowed besides watching (covered by the parent's signature). */
  allow?: GuestPermission[];
}

export interface AccountInfo {
  id: string;
  email: string;
  name: string;
  hasPassword: boolean;
  google: boolean;
  twoStep: boolean;
  /** May open the admin page. */
  admin?: boolean;
}

export type SessionDays = 1 | 7 | 30 | 90;
export type GuestMinutes = 15 | 60 | 480 | 1440;

/** Family-wide rules that parents set in Family & security. */
export interface FamilySettings {
  /** A parent's sign-in ends after this many days without use. */
  sessionDays: SessionDays;
  /** How long a new guest link works, unless chosen otherwise when sharing. */
  guestMinutes: GuestMinutes;
  /** Smart insights from an AI provider (off until a parent turns them on). */
  ai: boolean;
}

/** One MP3 in the family's song library. */
export interface Song { id: string; title: string; size: number; createdAt: number }

/** What the song library holds, with the family's limits. */
export interface SongLibrary { songs: Song[]; usedBytes: number; maxBytes: number; maxSongs: number; maxSongBytes: number }

// ---------- admin page ----------
export interface AuditRow { id: number; at: number; event: string; detail: string | null; email: string | null }
export interface AdminAccount { id: string; email: string; name: string; createdAt: number; disabled: boolean; twoStep: boolean; google: boolean; devices: number; lastSeen: number | null }
export interface AdminSession { id: string; role: Role; agent: string | null; createdAt: number; lastSeen: number | null; expiresAt: number | null; approved: boolean; family: string; email: string | null }
export interface AdminCounts { accounts: number; disabled: number; newThisWeek: number; families: number; parentDevices: number; babyScreens: number; guests: number; activeToday: number; songs: number; songBytes: number }
export interface AiTotals { calls: number; input: number; output: number }
/** `budgetUsd` 0 means no limit. Prices are US dollars per million tokens, set by the operator. */
export interface AiSettings { enabled: boolean; budgetUsd: number; inPerMillion: number; outPerMillion: number }
export interface AdminOverview {
  counts: AdminCounts;
  online: number;
  ai: { paused: boolean; why: 'off' | 'budget' | null; calls: number; spentUsd: number; budgetUsd: number; configured: boolean };
}
export interface AdminAiInfo {
  settings: AiSettings;
  paused: boolean;
  why: 'off' | 'budget' | null;
  configured: boolean;
  provider: 'anthropic' | 'openai' | null;
  model: string | null;
  perDay: number;
  month: AiTotals & { costUsd: number };
  days: (AiTotals & { day: string; costUsd: number })[];
  kinds: (AiTotals & { kind: string; costUsd: number })[];
}

/** What this server offers, for the sign-in and settings screens. */
export interface ServerFeatures { google: boolean; ai: boolean; aiProvider: 'anthropic' | 'openai' | null; /** Alerts to parents' phones while the app is closed. */ push: boolean }

/** A share link for a guest: view-only, until it expires or is revoked. */
export interface ShareInfo {
  deviceId: string;
  label: string;
  createdAt: number;
  expiresAt: number;
  createdBy: string | null;
  babyIds: string[];
  allow: GuestPermission[];
}

export interface GuestOpenResponse {
  familyId: string;
  label: string;
  expiresAt: number;
  roster: RosterEntry[];
  rosterMac: string;
  /** The guest key's private part travels in the link; its public part is confirmed here. */
  guest: { id: string; pub: string };
  /** What the parent allowed besides watching. The baby screens check this against the parent's signature. */
  allow: GuestPermission[];
}

export interface MeResponse {
  device: { id: string; role: Role; name: string; familyId: string; approved: boolean; expiresAt: number | null };
  devices: DeviceInfo[];
  /** The parent account signed in on this device (parents only). */
  account: AccountInfo | null;
  /** Family rules (parents only). */
  settings: FamilySettings | null;
}

export interface OpenInviteResponse {
  familyId: string;
  role: Role;
  /** Role of the device that made the code. */
  inviterRole: Role;
  inviterName: string;
  roster: RosterEntry[];
  rosterMac: string;
  expiresAt: number;
}

export interface PendingClaim {
  lookupId: string;
  device: { id: string; pub: string; role: Role; name: string };
  joinMac: string;
}

export interface IceResponse { iceServers: { urls: string[]; username?: string; credential?: string }[] }

// ---------- WebSocket ----------
export type ServerMessage =
  | { t: 'hello'; you: string; familyId: string }
  | { t: 'presence'; online: string[] }
  | { t: 'signal'; from: string; data: SignalData }
  | { t: 'devices-changed' }
  | { t: 'invite-claimed'; lookupId: string }
  /** A parent of another family scanned this baby screen's code and offers to bring it into their family. */
  | { t: 'adopt-offer'; lookupId: string }
  /** Tracker records changed (another parent logged something). */
  | { t: 'care-changed'; babyId: string | null }
  /** A parent added, renamed or removed a song. */
  | { t: 'songs-changed' }
  /** Someone signed in to a parent account on a new device; trusted parents may let it watch. */
  | { t: 'new-sign-in'; deviceId: string };

export type ClientMessage = { t: 'signal'; to: string; data: SignalData };

/** Peer-to-peer signaling. Offers and answers are signed by the sending device's key. */
export type SignalData =
  | { k: 'offer' | 'answer'; session: string; sdp: string; ts: number; sig: string }
  | { k: 'ice'; session: string; c: RTCIceCandidateInit }
  /** `stopped`: a parent turned the camera off from afar; do not call again until someone asks. */
  | { k: 'busy'; session: string; reason: 'not-started' | 'declined' | 'stopped' }
  | { k: 'hangup'; session: string };

// ---------- encrypted data channel between parent and baby screen ----------
export type Mode = 'play' | 'rest' | 'sleep';
export type Ambient = 'noise' | 'heart' | 'lullaby';

export type BabyCommand =
  | { type: 'mode'; mode: Mode }
  | { type: 'scene'; scene: string }
  | { type: 'auto'; on: boolean }
  | { type: 'age'; months: number }
  | { type: 'extend' }
  | { type: 'ambient'; sound: Ambient; on: boolean }
  | { type: 'volume'; value: number }
  /** Plays one of the family's songs on the baby screen (`id` null stops it). The baby screen fetches it from the server itself. */
  | { type: 'song'; id: string | null; loop?: boolean }
  | { type: 'show-parent'; on: boolean }
  /** A parent started or stopped talking: the baby screen stops its sounds so the baby hears them. */
  | { type: 'talk'; on: boolean }
  /** Asks the baby screen for a full-quality still from its own camera. */
  | { type: 'photo'; id: string }
  /** Front (user) or back (environment) camera. */
  | { type: 'camera'; facing: 'user' | 'environment' }
  /** Night view: the camera takes in as much light as it can. */
  | { type: 'night'; on: boolean }
  /** Night light: the baby screen glows a warm white, 0 (off) to 100; it always turns on very dim. */
  | { type: 'light'; level: number }
  /** Turns the camera and microphone off and ends every call. Parents only; the next watch turns them on again. */
  | { type: 'stop' };

/** A photo travels from the baby screen in pieces, over the encrypted data channel only. */
export interface PhotoChunk { type: 'photo'; id: string; i: number; n: number; data: string }

export type BabyMessage = BabyStatus | PhotoChunk;

export interface BabyStatus {
  type: 'status';
  sound: number;
  motion: number;
  mode: Mode;
  months: number;
  stage: string;
  scene: string | null;
  auto: boolean;
  ambient: Ambient[];
  /** The song playing now, if any. */
  song?: string | null;
  volume: number;
  left: number | null;
  battery: { level: number; charging: boolean } | null;
  camera: boolean;
  showingParent: boolean;
  /** Device id of the parent whose camera is on the baby screen, if any. */
  showingParentId?: string | null;
  /** Parent devices watching right now. */
  watching?: string[];
  /** Which camera is on, and how many the device has (older baby screens leave these out). */
  facing?: 'user' | 'environment';
  cameras?: number;
  night?: boolean;
  /** Night light level, 0 when off. */
  light?: number;
  /**
   * This baby screen only watches: no scenes, sounds, movement reading, photos or night view
   * (a phone app as the baby screen). Watching screens leave those controls out.
   */
  basic?: boolean;
  /**
   * A basic baby screen that does have scenes, sounds and screen time (the phone app while it is open
   * in front). Parents show those controls when this is true, even for a basic screen.
   */
  scenes?: boolean;
  /** A basic screen that still plays the family's songs (the phone app). */
  songs?: boolean;
}

// ---------- age stages ----------
export const STAGES = [
  { id: 'newborn', label: '0–3 months', from: 0, to: 3, note: 'High-contrast black and white, slow movement, soft steady sounds.' },
  { id: 'contrast', label: '3–6 months', from: 3, to: 6, note: 'Black, white and red. Objects that drift slowly to follow with the eyes.' },
  { id: 'peekaboo', label: '6–12 months', from: 6, to: 12, note: 'Bold colours, peekaboo, cause and effect: tap and something happens.' },
  { id: 'words', label: '12–24 months', from: 12, to: 24, note: 'Animals and everyday things with their names and sounds.' },
  { id: 'play', label: '2–3 years', from: 24, to: 37, note: 'Shapes, colours and counting to five.' },
] as const;

export type StageId = (typeof STAGES)[number]['id'];

export function stageFor(months: number): (typeof STAGES)[number] {
  return STAGES.find((s) => months >= s.from && months < s.to) ?? STAGES[STAGES.length - 1]!;
}

export function ageLabel(m: number): string {
  if (m < 24) return `${m} month${m === 1 ? '' : 's'}`;
  const y = Math.floor(m / 12), r = m % 12;
  return `${y} years${r ? `, ${r} mo` : ''}`;
}

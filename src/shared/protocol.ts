// Message and API shapes shared by the server and the browser.

export type Role = 'parent' | 'baby';

export interface RosterEntry { id: string; pub: string; role: Role }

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
}

export interface MeResponse {
  device: { id: string; role: Role; name: string; familyId: string; approved: boolean };
  devices: DeviceInfo[];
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
  | { t: 'adopt-offer'; lookupId: string };

export type ClientMessage = { t: 'signal'; to: string; data: SignalData };

/** Peer-to-peer signaling. Offers and answers are signed by the sending device's key. */
export type SignalData =
  | { k: 'offer' | 'answer'; session: string; sdp: string; ts: number; sig: string }
  | { k: 'ice'; session: string; c: RTCIceCandidateInit }
  | { k: 'busy'; session: string; reason: 'not-started' | 'declined' }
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
  | { type: 'show-parent'; on: boolean }
  /** Asks the baby screen for a full-quality still from its own camera. */
  | { type: 'photo'; id: string };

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
  volume: number;
  left: number | null;
  battery: { level: number; charging: boolean } | null;
  camera: boolean;
  showingParent: boolean;
  /** Device id of the parent whose camera is on the baby screen, if any. */
  showingParentId?: string | null;
  /** Parent devices watching right now. */
  watching?: string[];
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

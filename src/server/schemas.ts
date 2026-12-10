import { z } from 'zod';

const b64u = (len: number) => z.string().length(len).regex(/^[A-Za-z0-9_-]+$/);

export const DeviceId = b64u(32);
export const PubKey = b64u(87); // raw uncompressed P-256 point, 65 bytes
export const Role = z.enum(['parent', 'baby']);
export const Name = z.string().trim().min(1).max(40).regex(/^[^<>\u0000-\u001f]+$/, 'Use letters, numbers and spaces.');
const Mac = b64u(43);
const Sig = z.string().min(40).max(120).regex(/^[A-Za-z0-9_-]+$/);
const LookupId = b64u(22);

/** A family is started by its first device: usually the baby screen, or a parent. */
export const CreateFamily = z.object({ pub: PubKey, name: Name, role: Role.default('parent') }).strict();

export const CreateInvite = z.object({
  lookupId: LookupId,
  role: Role,
  roster: z.array(z.object({ id: DeviceId, pub: PubKey, role: Role }).strict()).min(1).max(30),
  rosterMac: Mac,
  /** short: a code shown on screen (10 minutes). long: a link sent to someone (24 hours). */
  ttl: z.enum(['short', 'long']).default('short'),
}).strict();

export const CancelInvite = z.object({ lookupId: LookupId }).strict();

export const AdoptOffer = z.object({ lookupId: LookupId }).strict();

export const OpenInvite = z.object({ lookupId: LookupId }).strict();

export const ClaimInvite = z.object({ lookupId: LookupId, pub: PubKey, name: Name, joinMac: Mac }).strict();

export const Endorse = z.object({ deviceId: DeviceId, sig: Sig }).strict();

export const Rename = z.object({ deviceId: DeviceId, name: Name }).strict();

export const RemoveDevice = z.object({ deviceId: DeviceId }).strict();

export const Empty = z.object({}).strict();

const IceCandidate = z.object({
  candidate: z.string().max(1024),
  sdpMid: z.string().max(64).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
  usernameFragment: z.string().max(256).nullable().optional(),
}).strict();

const Session = z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/);

export const SignalData = z.discriminatedUnion('k', [
  z.object({ k: z.enum(['offer', 'answer']), session: Session, sdp: z.string().max(32_000), ts: z.number().int(), sig: Sig }).strict(),
  z.object({ k: z.literal('ice'), session: Session, c: IceCandidate }).strict(),
  z.object({ k: z.literal('busy'), session: Session, reason: z.enum(['not-started', 'declined']) }).strict(),
  z.object({ k: z.literal('hangup'), session: Session }).strict(),
]);

export const ClientMessage = z.object({ t: z.literal('signal'), to: DeviceId, data: SignalData }).strict();

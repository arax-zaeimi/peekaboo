import { z } from 'zod';
import { GROOM_TASKS, PLAN_KINDS, SEVERITIES, SHOT_KEYS, SIGNS, SPECIES, STOOLS, UNITS } from '../shared/pets.js';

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
/** A signed-in parent device proves it holds a baby screen's code, so the baby screen can endorse it. */
export const Vouch = z.object({ lookupId: LookupId, joinMac: Mac }).strict();

export const Endorse = z.object({ deviceId: DeviceId, sig: Sig }).strict();

export const Rename = z.object({ deviceId: DeviceId, name: Name }).strict();

export const RemoveDevice = z.object({ deviceId: DeviceId }).strict();

export const Empty = z.object({}).strict();

const SongId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
/** What a parent calls a song: letters of any language, no control or markup characters. */
export const SongTitle = z.string().trim().min(1).max(80).regex(/^[^<>\u0000-\u001f]+$/);
const AccountId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const AdminAccountRef = z.object({ id: AccountId }).strict();
export const AdminBlock = z.object({ id: AccountId, blocked: z.boolean() }).strict();
export const AdminDevice = z.object({ deviceId: DeviceId }).strict();
/** budgetUsd 0 means no limit; prices are dollars per million tokens. */
export const AdminAi = z.object({
  enabled: z.boolean(),
  budgetUsd: z.number().min(0).max(100_000),
  inPerMillion: z.number().min(0).max(1000),
  outPerMillion: z.number().min(0).max(1000),
}).strict();
/** Where Google delivers a phone's alerts (an FCM registration token). */
export const PushRegister = z.object({ token: z.string().min(20).max(4096).regex(/^[A-Za-z0-9_:.%-]+$/), lang: z.enum(['en', 'fa']) }).strict();
export const PushListening = z.object({ on: z.boolean() }).strict();
export const SongRef = z.object({ id: SongId }).strict();
export const RenameSong = z.object({ id: SongId, title: SongTitle }).strict();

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
  z.object({ k: z.literal('busy'), session: Session, reason: z.enum(['not-started', 'declined', 'stopped']) }).strict(),
  z.object({ k: z.literal('hangup'), session: Session }).strict(),
]);

export const ClientMessage = z.object({ t: z.literal('signal'), to: DeviceId, data: SignalData }).strict();

// ======================= accounts =======================
export const Email = z.string().trim().toLowerCase().max(254).regex(/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/, 'Enter a valid email.');
const Password = z.string().min(1).max(200);
const PersonName = z.string().trim().min(1).max(40).regex(/^[^<>\u0000-\u001f]+$/);
const TwoStepCode = z.string().trim().regex(/^\d{6}$/);
const RecoveryCode = z.string().trim().min(16).max(40).regex(/^[A-Za-z0-9 -]+$/);

export const Signup = z.object({ email: Email, name: PersonName, password: Password }).strict();
export const Login = z.object({ email: Email, password: Password }).strict();
export const TwoStep = z.object({ code: TwoStepCode }).strict();
export const Recover = z.object({ email: Email, recoveryCode: RecoveryCode, password: Password }).strict();
export const ChangePassword = z.object({ current: Password.optional(), password: Password }).strict();
export const UpdateAccount = z.object({ name: PersonName }).strict();
export const ConfirmPassword = z.object({ password: Password.optional(), code: TwoStepCode.optional() }).strict();
export const DeleteAccount = z.object({ email: Email, password: Password.optional() }).strict();

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 2000 && d.getTime() <= Date.now() + 2 * 86_400_000;
}, 'Enter a real date.');

/** Free text typed by a person: no markup or control characters, one length limit per field. */
const Text = (max: number) => z.string().trim().max(max).regex(/^[^<>\u0000-\u0008\u000b\u000c\u000e-\u001f]*$/);
const Phone = z.string().trim().min(3).max(30).regex(/^[0-9+()\-.\s]+$/);
const ContactInfo = z.object({ name: Text(60).min(1), phone: Phone.optional() }).strict();

export const PetInfo = z.object({
  species: z.enum(SPECIES),
  breed: Text(60).optional(),
  fixed: z.boolean().optional(),
  microchip: z.string().trim().max(20).regex(/^[0-9A-Za-z-]*$/).optional(),
  vet: ContactInfo.optional(),
  emergencyVet: ContactInfo.optional(),
  health: Text(1000).optional(),
  routine: Text(1000).optional(),
  sitter: Text(1000).optional(),
}).strict();

export const BabyProfile = z.object({
  name: z.string().trim().min(1).max(40).regex(/^[^<>\u0000-\u001f]+$/),
  birthDate: DateStr,
  sex: z.enum(['girl', 'boy']).nullable(),
  province: z.enum(['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT']).nullable(),
  kind: z.enum(['baby', 'pet']).optional(),
  birthApprox: z.boolean().optional(),
  pet: PetInfo.optional(),
}).strict().refine((b) => (b.kind === 'pet') === !!b.pet, 'A pet needs its pet details, and a baby has none.');

/** Spends a sign-in ticket on this device. A new family also brings its first baby. */
export const CompleteSignIn = z.object({ pub: PubKey, name: Name, baby: BabyProfile.optional() }).strict();

// ======================= family settings and sessions =======================
export const Settings = z.object({
  sessionDays: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(90)]),
  guestMinutes: z.union([z.literal(15), z.literal(60), z.literal(480), z.literal(1440)]),
  ai: z.boolean(),
}).strict();

export const DeviceRef = z.object({ deviceId: DeviceId }).strict();

export const CreateShare = z.object({
  lookupId: LookupId,
  pub: PubKey,
  /** The creating parent's signature over the guest's key and its end time. */
  sig: Sig,
  label: Name,
  minutes: z.union([z.literal(15), z.literal(60), z.literal(480), z.literal(1440)]),
  expiresAt: z.number().int(),
  roster: z.array(z.object({ id: DeviceId, pub: PubKey, role: Role }).strict()).min(1).max(10),
  rosterMac: Mac,
  /** What the guest may do besides watching; covered by `sig`. */
  allow: z.array(z.enum(['screen', 'talk', 'photo', 'show', 'songs'])).max(5).refine((a) => new Set(a).size === a.length).default([]),
}).strict();

export const OpenShare = z.object({ lookupId: LookupId }).strict();

// ======================= babies and records =======================
const Id = b64u(22);
const Note = z.string().trim().max(300).optional();
const Time = z.number().int().min(946_684_800_000).max(4_102_444_800_000);
/** A calendar day that is not a birthday: anywhere from 2000 to five years ahead. */
const PlanDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 2000 && d.getTime() <= Date.now() + 5 * 366 * 86_400_000;
}, 'Enter a real date.');

const Feed = z.discriminatedUnion('kind', [
  z.object({ type: z.literal('feed'), kind: z.literal('breast'), side: z.enum(['left', 'right', 'both']), note: Note }).strict(),
  z.object({ type: z.literal('feed'), kind: z.literal('bottle'), ml: z.number().min(1).max(1000), milk: z.enum(['breast', 'formula']), note: Note }).strict(),
  z.object({ type: z.literal('feed'), kind: z.literal('solids'), food: z.string().trim().max(80).optional(), note: Note }).strict(),
]);

export const EntryData = z.discriminatedUnion('type', [
  Feed,
  z.object({ type: z.literal('pump'), ml: z.number().min(1).max(1000), note: Note }).strict(),
  z.object({ type: z.literal('sleep'), note: Note }).strict(),
  z.object({ type: z.literal('diaper'), wet: z.boolean(), dirty: z.boolean(), note: Note }).strict().refine((d) => d.wet || d.dirty, 'Pick wet, dirty or both.'),
  z.object({
    type: z.literal('growth'),
    weightKg: z.number().min(0.3).max(40).optional(),
    lengthCm: z.number().min(20).max(130).optional(),
    headCm: z.number().min(20).max(60).optional(),
    note: Note,
  }).strict().refine((d) => d.weightKg !== undefined || d.lengthCm !== undefined || d.headCm !== undefined, 'Enter at least one measurement.'),
  z.object({ type: z.literal('temp'), celsius: z.number().min(30).max(44), note: Note }).strict(),
  z.object({ type: z.literal('med'), name: z.string().trim().min(1).max(60), dose: z.string().trim().max(40).optional(), plan: Id.optional(), note: Note }).strict(),
  z.object({ type: z.literal('milestone'), key: z.string().regex(/^m\d{1,2}-[a-z0-9]{2,12}$/), note: Note }).strict(),
  z.object({ type: z.literal('vaccine'), key: z.string().regex(/^[A-Z]{2}:\d{1,2}$/), note: Note }).strict(),
  z.object({ type: z.literal('note'), text: z.string().trim().min(1).max(1000) }).strict(),
  z.object({
    type: z.literal('meal'), kind: z.enum(['meal', 'treat']), ate: z.enum(['all', 'some', 'none']),
    food: z.string().trim().max(80).optional(), grams: z.number().min(1).max(5000).optional(), note: Note,
  }).strict(),
  z.object({ type: z.literal('water'), amount: z.enum(['less', 'normal', 'more']), note: Note }).strict(),
  z.object({ type: z.literal('potty'), pee: z.boolean(), poop: z.boolean(), stool: z.enum(STOOLS).optional(), note: Note }).strict()
    .refine((d) => d.pee || d.poop, 'Pick pee, poop or both.'),
  z.object({ type: z.literal('walk'), note: Note }).strict(),
  z.object({
    type: z.literal('symptom'), signs: z.array(z.enum(SIGNS)).min(1).max(SIGNS.length).refine((a) => new Set(a).size === a.length),
    severity: z.enum(SEVERITIES), note: Note,
  }).strict(),
  z.object({ type: z.literal('weight'), kg: z.number().min(0.05).max(120), bcs: z.number().int().min(1).max(9).optional(), note: Note }).strict(),
  z.object({ type: z.literal('shot'), key: z.enum(SHOT_KEYS), dueAgain: PlanDate.optional(), note: Note }).strict(),
  z.object({
    type: z.literal('vet'), reason: z.string().trim().min(1).max(120), vet: z.string().trim().max(60).optional(),
    cost: z.number().min(0).max(100_000).optional(), followUp: PlanDate.optional(), note: Note,
  }).strict(),
  z.object({ type: z.literal('groom'), task: z.enum(GROOM_TASKS), plan: Id.optional(), note: Note }).strict(),
]);

export const NewEntry = z.object({ babyId: Id, at: Time, end: Time.nullable(), data: EntryData }).strict()
  .refine((e) => e.end === null || e.end >= e.at, 'The end is before the start.')
  .refine((e) => e.end === null || e.end - e.at <= 24 * 3600_000, 'That is longer than a day.');

export const UpdateEntry = z.object({ id: Id, at: Time, end: Time.nullable(), data: EntryData }).strict()
  .refine((e) => e.end === null || e.end >= e.at, 'The end is before the start.')
  .refine((e) => e.end === null || e.end - e.at <= 24 * 3600_000, 'That is longer than a day.');

export const EntryRef = z.object({ id: Id }).strict();
export const NewBaby = z.object({ profile: BabyProfile }).strict();
export const UpdateBaby = z.object({ id: Id, profile: BabyProfile }).strict();
export const BabyRef = z.object({ id: Id }).strict();

// ======================= repeating care (pets) =======================
const Hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const PlanData = z.object({
  kind: z.enum(PLAN_KINDS),
  name: z.string().trim().min(1).max(60),
  dose: z.string().trim().max(40).optional(),
  every: z.object({ n: z.number().int().min(1).max(60), unit: z.enum(UNITS) }).strict(),
  times: z.array(Hhmm).min(1).max(4).refine((a) => new Set(a).size === a.length).optional(),
  start: PlanDate,
  end: PlanDate.optional(),
  task: z.enum(GROOM_TASKS).optional(),
  note: Note,
}).strict()
  .refine((p) => !p.times || (p.every.n === 1 && p.every.unit === 'day'), 'Times of day only fit something given every day.')
  .refine((p) => !p.end || p.end >= p.start, 'The last day is before the first.')
  .refine((p) => p.kind === 'task' || !p.task, 'A grooming task belongs to a task plan.');

export const NewPlan = z.object({ babyId: Id, data: PlanData }).strict();
export const UpdatePlan = z.object({ id: Id, data: PlanData }).strict();
export const PlanRef = z.object({ id: Id }).strict();

export const InsightRequest = z.object({ babyId: Id, lang: z.enum(['en', 'fa']), refresh: z.boolean().default(false) }).strict();
export const AskRequest = z.object({ babyId: Id, lang: z.enum(['en', 'fa']), question: z.string().trim().min(3).max(500) }).strict();

// Reference content for the baby log: vaccine schedules, milestones and age guides.
// Text is given in English and Persian. This is general guidance, never medical advice.
import type { Province } from './care.js';

export interface Bi { en: string; fa: string }

// ---------- vaccines ----------
// Routine publicly funded schedules, birth to 6 years, by province and territory.
// Source: Public Health Agency of Canada, "Provincial and territorial routine and catch-up
// vaccination schedule for infants and children in Canada", last updated October 2026.
// Vaccines only some children get (for example hepatitis A for Indigenous children in BC
// and Saskatchewan), the yearly flu shot, and RSV protection are explained separately.
export const SCHEDULE_SOURCE = {
  updated: '2026-10',
  url: 'https://www.canada.ca/en/public-health/services/immunization-vaccines/provincial-territorial-routine-vaccination-programs-infants-children.html',
};

export const VACCINE_NAMES: Record<string, Bi> = {
  'DTaP-IPV-Hib': { en: 'Diphtheria, tetanus, whooping cough, polio and Hib', fa: 'دیفتری، کزاز، سیاه‌سرفه، فلج اطفال و هیب' },
  'DTaP-HB-IPV-Hib': { en: 'Diphtheria, tetanus, whooping cough, hepatitis B, polio and Hib', fa: 'دیفتری، کزاز، سیاه‌سرفه، هپاتیت ب، فلج اطفال و هیب' },
  'Pneu-C-15': { en: 'Pneumococcal (pneumonia, ear and blood infections)', fa: 'پنوموکوک (ذات‌الریه، عفونت گوش و خون)' },
  'Pneu-C-20': { en: 'Pneumococcal (pneumonia, ear and blood infections)', fa: 'پنوموکوک (ذات‌الریه، عفونت گوش و خون)' },
  Rota: { en: 'Rotavirus (drops by mouth)', fa: 'روتاویروس (قطره خوراکی)' },
  'Men-C-C': { en: 'Meningococcal C (meningitis)', fa: 'مننگوکوک C (مننژیت)' },
  'Men-C-ACYW': { en: 'Meningococcal ACYW (meningitis)', fa: 'مننگوکوک ACYW (مننژیت)' },
  MMR: { en: 'Measles, mumps and rubella', fa: 'سرخک، اوریون و سرخجه' },
  MMRV: { en: 'Measles, mumps, rubella and chickenpox', fa: 'سرخک، اوریون، سرخجه و آبله‌مرغان' },
  Var: { en: 'Chickenpox', fa: 'آبله‌مرغان' },
  'Tdap-IPV': { en: 'Tetanus, diphtheria, whooping cough and polio booster', fa: 'یادآور کزاز، دیفتری، سیاه‌سرفه و فلج اطفال' },
  HB: { en: 'Hepatitis B', fa: 'هپاتیت ب' },
  HAHB: { en: 'Hepatitis A and B', fa: 'هپاتیت آ و ب' },
  BCG: { en: 'Tuberculosis (BCG)', fa: 'سل (ب‌ث‌ژ)' },
};

export interface VaccineVisit { months: number; vaccines: string[] }

const std = (dose6: string[]): VaccineVisit[] => [
  { months: 2, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-15', 'Rota'] },
  { months: 4, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-15', 'Rota'] },
  { months: 6, vaccines: dose6 },
];

export const VACCINE_SCHEDULE: Record<Province, VaccineVisit[]> = {
  BC: [
    { months: 2, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-20', 'Rota', 'Men-C-C'] },
    { months: 4, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-20', 'Rota'] },
    { months: 6, vaccines: ['DTaP-HB-IPV-Hib'] },
    { months: 12, vaccines: ['MMR', 'Var', 'Pneu-C-20', 'Men-C-C'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib'] },
    { months: 48, vaccines: ['Tdap-IPV', 'MMRV'] },
  ],
  AB: [
    { months: 2, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 4, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-15', 'Men-C-C', 'Rota'] },
    { months: 6, vaccines: ['DTaP-HB-IPV-Hib'] },
    { months: 12, vaccines: ['Pneu-C-15', 'Men-C-C', 'MMRV'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  SK: [
    ...std(['DTaP-IPV-Hib', 'Rota']),
    { months: 12, vaccines: ['Pneu-C-15', 'MMRV', 'Men-C-ACYW'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  MB: [
    ...std(['DTaP-IPV-Hib', 'Rota']),
    { months: 12, vaccines: ['Pneu-C-15', 'MMRV', 'Men-C-ACYW'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib'] },
    { months: 48, vaccines: ['Tdap-IPV', 'MMRV'] },
  ],
  ON: [
    ...std(['DTaP-IPV-Hib']),
    { months: 12, vaccines: ['Pneu-C-15', 'MMR', 'Men-C-ACYW'] },
    { months: 15, vaccines: ['Var'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib'] },
    { months: 48, vaccines: ['Tdap-IPV', 'MMRV'] },
  ],
  QC: [
    { months: 2, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-20', 'Rota'] },
    { months: 4, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-20', 'Rota'] },
    { months: 12, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-20', 'MMRV'] },
    { months: 18, vaccines: ['HAHB', 'Men-C-ACYW', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  NB: [
    { months: 0, vaccines: ['HB'] },
    { months: 2, vaccines: ['HB', 'DTaP-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 4, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 6, vaccines: ['HB', 'DTaP-IPV-Hib', 'Rota'] },
    { months: 12, vaccines: ['Pneu-C-15', 'MMRV', 'Men-C-ACYW'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  NS: [
    ...std(['DTaP-IPV-Hib', 'Rota']),
    { months: 12, vaccines: ['Pneu-C-15', 'MMRV', 'Men-C-C'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  PE: [
    { months: 2, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 4, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 6, vaccines: ['DTaP-HB-IPV-Hib', 'Rota'] },
    { months: 12, vaccines: ['Pneu-C-15', 'MMRV', 'Men-C-ACYW'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  NL: [
    ...std(['DTaP-IPV-Hib']),
    { months: 12, vaccines: ['Pneu-C-15', 'MMRV', 'Men-C-C'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  YT: [
    { months: 2, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 4, vaccines: ['DTaP-HB-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 6, vaccines: ['DTaP-HB-IPV-Hib', 'Rota'] },
    { months: 12, vaccines: ['MMR', 'Var', 'Pneu-C-15', 'Men-C-ACYW'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib'] },
    { months: 48, vaccines: ['Tdap-IPV', 'MMRV'] },
  ],
  NT: [
    { months: 0, vaccines: ['HB'] },
    { months: 1, vaccines: ['BCG', 'HB'] },
    { months: 2, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-15', 'Rota', 'Men-C-ACYW'] },
    { months: 4, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-15', 'Rota'] },
    { months: 6, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-15', 'Rota', 'HB'] },
    { months: 12, vaccines: ['MMRV', 'Men-C-ACYW'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-15', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
  NU: [
    { months: 0, vaccines: ['HB'] },
    { months: 1, vaccines: ['BCG', 'HB'] },
    { months: 2, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-20', 'Rota'] },
    { months: 4, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-20', 'Rota'] },
    { months: 6, vaccines: ['DTaP-IPV-Hib', 'Pneu-C-20', 'Rota'] },
    { months: 9, vaccines: ['HB'] },
    { months: 12, vaccines: ['MMRV', 'Men-C-ACYW'] },
    { months: 15, vaccines: ['Pneu-C-20'] },
    { months: 18, vaccines: ['DTaP-IPV-Hib', 'MMRV'] },
    { months: 48, vaccines: ['Tdap-IPV'] },
  ],
};

export const PROVINCE_NAMES: Record<Province, Bi> = {
  AB: { en: 'Alberta', fa: 'آلبرتا' },
  BC: { en: 'British Columbia', fa: 'بریتیش کلمبیا' },
  MB: { en: 'Manitoba', fa: 'منیتوبا' },
  NB: { en: 'New Brunswick', fa: 'نیوبرانزویک' },
  NL: { en: 'Newfoundland and Labrador', fa: 'نیوفاندلند و لابرادور' },
  NS: { en: 'Nova Scotia', fa: 'نوااسکوشیا' },
  NT: { en: 'Northwest Territories', fa: 'سرزمین‌های شمال غربی' },
  NU: { en: 'Nunavut', fa: 'نوناووت' },
  ON: { en: 'Ontario', fa: 'انتاریو' },
  PE: { en: 'Prince Edward Island', fa: 'جزیره پرنس ادوارد' },
  QC: { en: 'Quebec', fa: 'کبک' },
  SK: { en: 'Saskatchewan', fa: 'ساسکاچوان' },
  YT: { en: 'Yukon', fa: 'یوکان' },
};

/** The key a vaccine visit is recorded under, e.g. "ON:12". */
export const visitKey = (p: Province, months: number) => `${p}:${months}`;

// ---------- milestones ----------
// Things most children (about 3 in 4) do by each age, adapted from the CDC's
// "Learn the Signs. Act Early." checklists (2022). A missed item is a reason to ask, not to worry.
export type Area = 'social' | 'language' | 'thinking' | 'movement';
export interface Milestone { key: string; area: Area; en: string; fa: string }

export const MILESTONES: { months: number; items: Milestone[] }[] = [
  { months: 2, items: [
    { key: 'm2-calms', area: 'social', en: 'Calms down when spoken to or picked up', fa: 'با صحبت یا بغل کردن آرام می‌شود' },
    { key: 'm2-smile', area: 'social', en: 'Smiles when you talk or smile', fa: 'وقتی با او حرف می‌زنید یا لبخند می‌زنید، لبخند می‌زند' },
    { key: 'm2-coo', area: 'language', en: 'Makes sounds other than crying', fa: 'غیر از گریه صداهای دیگری درمی‌آورد' },
    { key: 'm2-watch', area: 'thinking', en: 'Watches you as you move', fa: 'حرکت شما را با چشم دنبال می‌کند' },
    { key: 'm2-head', area: 'movement', en: 'Holds head up on tummy', fa: 'روی شکم که هست سرش را بالا نگه می‌دارد' },
  ] },
  { months: 4, items: [
    { key: 'm4-laugh', area: 'social', en: 'Chuckles when you try to make them laugh', fa: 'وقتی می‌خواهید بخندانیدش، می‌خندد' },
    { key: 'm4-turn', area: 'language', en: 'Turns head toward your voice', fa: 'سرش را به سمت صدای شما برمی‌گرداند' },
    { key: 'm4-hands', area: 'thinking', en: 'Looks at their hands with interest', fa: 'با کنجکاوی به دست‌هایش نگاه می‌کند' },
    { key: 'm4-steady', area: 'movement', en: 'Holds head steady without support', fa: 'سرش را بدون کمک ثابت نگه می‌دارد' },
    { key: 'm4-hold', area: 'movement', en: 'Holds a toy you put in their hand', fa: 'اسباب‌بازی را که در دستش می‌گذارید نگه می‌دارد' },
  ] },
  { months: 6, items: [
    { key: 'm6-know', area: 'social', en: 'Knows familiar people', fa: 'آدم‌های آشنا را می‌شناسد' },
    { key: 'm6-squeal', area: 'language', en: 'Squeals and takes turns making sounds with you', fa: 'جیغ شادی می‌کشد و با شما نوبتی صدا درمی‌آورد' },
    { key: 'm6-reach', area: 'thinking', en: 'Reaches for a toy they want', fa: 'برای برداشتن اسباب‌بازی دست دراز می‌کند' },
    { key: 'm6-roll', area: 'movement', en: 'Rolls from tummy to back', fa: 'از روی شکم به پشت غلت می‌زند' },
    { key: 'm6-push', area: 'movement', en: 'Pushes up on straight arms on tummy', fa: 'روی شکم با دست‌های صاف خودش را بالا می‌کشد' },
  ] },
  { months: 9, items: [
    { key: 'm9-shy', area: 'social', en: 'Is shy or upset with strangers', fa: 'با غریبه‌ها خجالتی یا ناآرام است' },
    { key: 'm9-babble', area: 'language', en: 'Says sounds like "mamama" and "bababa"', fa: 'صداهایی مثل «ماماما» و «بابابا» می‌گوید' },
    { key: 'm9-look', area: 'thinking', en: 'Looks for things you hide or drop', fa: 'دنبال چیزی که پنهان می‌کنید یا می‌افتد می‌گردد' },
    { key: 'm9-sit', area: 'movement', en: 'Sits without support', fa: 'بدون کمک می‌نشیند' },
    { key: 'm9-pass', area: 'movement', en: 'Moves things from one hand to the other', fa: 'چیزها را از یک دست به دست دیگر می‌دهد' },
  ] },
  { months: 12, items: [
    { key: 'm12-games', area: 'social', en: 'Plays games like pat-a-cake', fa: 'بازی‌هایی مثل دست‌دستی می‌کند' },
    { key: 'm12-wave', area: 'language', en: 'Waves bye-bye', fa: 'بای‌بای می‌کند' },
    { key: 'm12-mama', area: 'language', en: 'Calls a parent "mama", "dada" or another special name', fa: 'پدر یا مادر را «ماما»، «بابا» یا اسم خاص دیگری صدا می‌کند' },
    { key: 'm12-pincer', area: 'thinking', en: 'Picks up small things with thumb and finger', fa: 'چیزهای کوچک را با شست و انگشت برمی‌دارد' },
    { key: 'm12-pull', area: 'movement', en: 'Pulls up to stand and walks holding furniture', fa: 'خودش را بالا می‌کشد و با گرفتن مبل راه می‌رود' },
  ] },
  { months: 15, items: [
    { key: 'm15-show', area: 'social', en: 'Shows you an object they like', fa: 'چیزی را که دوست دارد به شما نشان می‌دهد' },
    { key: 'm15-words', area: 'language', en: 'Tries to say one or two words besides "mama" or "dada"', fa: 'جز «ماما» یا «بابا» یکی دو کلمه دیگر می‌گوید' },
    { key: 'm15-point', area: 'language', en: 'Points to ask for something', fa: 'برای خواستن چیزی اشاره می‌کند' },
    { key: 'm15-use', area: 'thinking', en: 'Tries to use things the right way, like a cup or book', fa: 'سعی می‌کند وسایل را درست به کار ببرد، مثل لیوان یا کتاب' },
    { key: 'm15-steps', area: 'movement', en: 'Takes a few steps on their own', fa: 'چند قدم خودش راه می‌رود' },
  ] },
  { months: 18, items: [
    { key: 'm18-help', area: 'social', en: 'Helps you dress by pushing an arm through a sleeve', fa: 'موقع لباس پوشیدن دستش را در آستین می‌کند' },
    { key: 'm18-3words', area: 'language', en: 'Tries to say three or more words besides "mama" or "dada"', fa: 'جز «ماما» یا «بابا» سه کلمه یا بیشتر می‌گوید' },
    { key: 'm18-copy', area: 'thinking', en: 'Copies you doing chores, like sweeping', fa: 'کارهای خانه را از شما تقلید می‌کند، مثل جارو کردن' },
    { key: 'm18-walk', area: 'movement', en: 'Walks without holding on', fa: 'بدون گرفتن جایی راه می‌رود' },
    { key: 'm18-spoon', area: 'movement', en: 'Tries to use a spoon', fa: 'سعی می‌کند با قاشق غذا بخورد' },
  ] },
  { months: 24, items: [
    { key: 'm24-notice', area: 'social', en: 'Notices when others are hurt or upset', fa: 'متوجه می‌شود دیگران ناراحت یا آسیب‌دیده‌اند' },
    { key: 'm24-2words', area: 'language', en: 'Says at least two words together, like "more milk"', fa: 'دست‌کم دو کلمه را با هم می‌گوید، مثل «شیر بیشتر»' },
    { key: 'm24-body', area: 'language', en: 'Points to at least two body parts when asked', fa: 'وقتی بپرسید دست‌کم به دو عضو بدنش اشاره می‌کند' },
    { key: 'm24-run', area: 'movement', en: 'Runs', fa: 'می‌دود' },
    { key: 'm24-kick', area: 'movement', en: 'Kicks a ball', fa: 'به توپ ضربه می‌زند' },
  ] },
  { months: 30, items: [
    { key: 'm30-play', area: 'social', en: 'Plays next to other children and sometimes with them', fa: 'کنار بچه‌های دیگر و گاهی با آنها بازی می‌کند' },
    { key: 'm30-50words', area: 'language', en: 'Says about 50 words', fa: 'حدود ۵۰ کلمه می‌گوید' },
    { key: 'm30-pretend', area: 'thinking', en: 'Uses things to pretend, like feeding a doll', fa: 'بازی خیالی می‌کند، مثل غذا دادن به عروسک' },
    { key: 'm30-jump', area: 'movement', en: 'Jumps off the ground with both feet', fa: 'با دو پا از زمین می‌پرد' },
  ] },
  { months: 36, items: [
    { key: 'm36-calm', area: 'social', en: 'Calms down within 10 minutes after you leave', fa: 'بعد از رفتن شما ظرف ۱۰ دقیقه آرام می‌شود' },
    { key: 'm36-talk', area: 'language', en: 'Talks with you in a conversation, back and forth', fa: 'با شما گفت‌وگوی رفت و برگشتی می‌کند' },
    { key: 'm36-circle', area: 'thinking', en: 'Draws a circle when you show how', fa: 'وقتی نشانش بدهید دایره می‌کشد' },
    { key: 'm36-dress', area: 'movement', en: 'Puts on some clothes by themselves', fa: 'بعضی لباس‌ها را خودش می‌پوشد' },
  ] },
];

export const ALL_MILESTONES = new Map(MILESTONES.flatMap((g) => g.items.map((i) => [i.key, { ...i, months: g.months }] as const)));

// ---------- age guides (shown without any AI) ----------
// Short, general notes by age, in line with Canadian Paediatric Society and Health Canada guidance.
export const AGE_GUIDES: { from: number; to: number; en: string[]; fa: string[] }[] = [
  { from: 0, to: 1, en: [
    'Newborns feed 8–12 times in 24 hours. Feed whenever your baby shows hunger cues.',
    'By day 5, expect 6 or more wet diapers a day.',
    'Always put your baby to sleep on their back, on a firm, flat surface with nothing else in the crib.',
  ], fa: [
    'نوزاد در ۲۴ ساعت ۸ تا ۱۲ بار شیر می‌خورد. هر وقت نشانه گرسنگی دیدید، شیرش بدهید.',
    'از روز پنجم انتظار ۶ پوشک خیس یا بیشتر در روز را داشته باشید.',
    'همیشه نوزاد را به پشت، روی سطحی سفت و صاف و بدون هیچ وسیله‌ای در تخت بخوابانید.',
  ] },
  { from: 1, to: 2, en: [
    'Fussiness often peaks around 6 weeks, then slowly eases.',
    'Short tummy-time sessions while awake help build neck strength.',
    'Babies sleep 14–17 hours a day in short stretches.',
  ], fa: [
    'بی‌قراری معمولاً حدود ۶ هفتگی به اوج می‌رسد و بعد کم‌کم کمتر می‌شود.',
    'زمان‌های کوتاه روی شکم در بیداری گردن را قوی می‌کند.',
    'نوزاد روزی ۱۴ تا ۱۷ ساعت در دوره‌های کوتاه می‌خوابد.',
  ] },
  { from: 2, to: 4, en: [
    'Social smiles and cooing appear. Talk and sing to your baby often.',
    'Longer night stretches may start, but night feeds are still normal.',
    'The 2-month and 4-month vaccines usually happen in this window.',
  ], fa: [
    'لبخند و صداهای نرم شروع می‌شود. زیاد با کودک حرف بزنید و برایش بخوانید.',
    'ممکن است خواب شبانه طولانی‌تر شود، ولی شیر شبانه هنوز طبیعی است.',
    'واکسن‌های ۲ و ۴ ماهگی معمولاً در همین دوره است.',
  ] },
  { from: 4, to: 6, en: [
    'Rolling begins: never leave your baby alone on a bed or change table.',
    'Around 4 months, sleep can change for a few weeks as patterns mature.',
    'Solid foods usually start around 6 months, iron-rich foods first.',
  ], fa: [
    'غلت زدن شروع می‌شود: هیچ‌وقت کودک را روی تخت یا میز تعویض تنها نگذارید.',
    'حدود ۴ ماهگی خواب ممکن است چند هفته تغییر کند.',
    'غذای کمکی معمولاً حدود ۶ ماهگی، با غذاهای سرشار از آهن شروع می‌شود.',
  ] },
  { from: 6, to: 9, en: [
    'Offer iron-rich foods (meat, beans, iron-fortified cereal) twice a day or more.',
    'Babies start sitting and may begin to crawl. Baby-proof low cupboards and outlets.',
    'Teething often starts now; a cool teething ring can help.',
  ], fa: [
    'روزی دو بار یا بیشتر غذای سرشار از آهن بدهید (گوشت، حبوبات، غلات غنی‌شده).',
    'کودک می‌نشیند و شاید چهار دست و پا برود. کابینت‌های پایین و پریزها را ایمن کنید.',
    'دندان درآوردن معمولاً از این زمان شروع می‌شود؛ حلقه دندانی خنک کمک می‌کند.',
  ] },
  { from: 9, to: 12, en: [
    'Stranger anxiety and separation worries are normal at this age.',
    'Offer finger foods and let your baby practise feeding themselves.',
    'Many babies pull up to stand and cruise along furniture.',
  ], fa: [
    'ترس از غریبه و نگرانی جدایی در این سن طبیعی است.',
    'غذاهای انگشتی بدهید و بگذارید خودش غذا خوردن را تمرین کند.',
    'بسیاری از کودکان خودشان را بالا می‌کشند و با گرفتن مبل راه می‌روند.',
  ] },
  { from: 12, to: 18, en: [
    'First steps and first words usually come in this window.',
    'Whole cow\'s milk can be offered from 9–12 months; about 500 mL a day is plenty.',
    'The 12-month vaccines include measles protection.',
  ], fa: [
    'اولین قدم‌ها و اولین کلمه‌ها معمولاً در این دوره است.',
    'شیر کامل گاو را می‌توان از ۹ تا ۱۲ ماهگی داد؛ حدود ۵۰۰ میلی‌لیتر در روز کافی است.',
    'واکسن‌های ۱۲ ماهگی شامل محافظت در برابر سرخک است.',
  ] },
  { from: 18, to: 24, en: [
    'Words grow quickly; name things you see together.',
    'Tantrums are a normal way to show big feelings. Stay calm and close.',
    'Screen time is not recommended before age 2, except video calls with family.',
  ], fa: [
    'کلمه‌ها سریع زیاد می‌شوند؛ چیزهایی را که با هم می‌بینید نام ببرید.',
    'بدخلقی روشی طبیعی برای نشان دادن احساسات بزرگ است. آرام و نزدیک بمانید.',
    'پیش از ۲ سالگی صفحه نمایش توصیه نمی‌شود، جز تماس تصویری با خانواده.',
  ] },
  { from: 24, to: 120, en: [
    'Short sentences, pretend play and running are typical now.',
    'Keep screen time under 1 hour a day, and watch together.',
    'Toilet learning often starts between 2 and 3 years, when your child shows interest.',
  ], fa: [
    'جمله‌های کوتاه، بازی خیالی و دویدن در این سن معمول است.',
    'صفحه نمایش را کمتر از یک ساعت در روز و با هم تماشا کنید.',
    'یادگیری دستشویی معمولاً بین ۲ تا ۳ سالگی، وقتی کودک علاقه نشان می‌دهد، شروع می‌شود.',
  ] },
];

export function ageGuide(months: number): { en: string[]; fa: string[] } {
  return AGE_GUIDES.find((g) => months >= g.from && months < g.to) ?? AGE_GUIDES[AGE_GUIDES.length - 1]!;
}

// متن فارسی حیوان خانگی: نمایه، ثبت‌ها، برنامه‌ها، سلامت و کارت نگهدار.
// Persian, written for Iranian families in Canada, not word for word.
import type { PetsMessages } from './pets-en';

const FA = '۰۱۲۳۴۵۶۷۸۹';
const n = (x: number | string) => String(x).replace(/[0-9]/g, (d) => FA[Number(d)]!);

export const petsFa: PetsMessages = {
  kind: {
    title: 'چه کسی را اضافه می‌کنید؟',
    baby: 'یک نوزاد',
    pet: 'یک حیوان خانگی',
    babyHint: 'شیر، خواب، رشد و واکسن.',
    petHint: 'غذا، پیاده‌روی، سلامت، دارو و کارت نگهدار.',
  },
  species: { dog: 'سگ', cat: 'گربه', other: 'حیوان خانگی دیگر' },

  form: {
    name: 'نام حیوان',
    species: 'چه حیوانی است؟',
    breed: 'نژاد',
    breedHelp: 'اختیاری.',
    birth: 'تاریخ تولد',
    approx: 'این تاریخ حدودی است',
    approxHelp: 'برای حیوان نجات‌یافته، حدس هم کافی است.',
    sex: 'جنسیت',
    female: 'ماده',
    male: 'نر',
    notSay: 'مطمئن نیستم',
    fixed: 'عقیم‌شده',
    microchip: 'شمارهٔ میکروچیپ',
    details: 'برای نگهدار و مواقع اضطراری',
    detailsHelp: 'فقط خانوادهٔ شما این را می‌بیند، مگر کارت نگهدار را به اشتراک بگذارید.',
    vetName: 'دامپزشک یا کلینیک همیشگی',
    emergencyName: 'دامپزشک اورژانس',
    phone: 'تلفن',
    health: 'آلرژی‌ها و بیماری‌ها',
    healthPlaceholder: 'به مرغ حساسیت دارد. قرص تیروئید می‌خورد.',
    routine: 'غذا و برنامهٔ روزانه',
    routinePlaceholder: 'یک پیمانه غذای خشک ساعت ۷ صبح و ۶ عصر. بعد از صبحانه پیاده‌روی.',
    sitter: 'آنچه نگهدار باید بداند',
    sitterPlaceholder: 'قلاده را می‌کشد. از رعد می‌ترسد. اگر اورژانسی نیست اول به من زنگ بزنید.',
    add: 'افزودن حیوان',
    firstTitle: 'دربارهٔ حیوانتان بگویید',
    firstSub: 'هر زمان می‌توانید نوزاد هم اضافه کنید.',
  },

  nav: { growth: 'وزن', health: 'سلامت', reports: 'گزارش‌ها', switch: 'تغییر نوزاد یا حیوان', add: 'افزودن نوزاد یا حیوان' },

  signs: {
    vomiting: 'استفراغ', diarrhea: 'اسهال', 'not-eating': 'غذا نمی‌خورد', 'low-energy': 'بی‌حالی', hiding: 'پنهان می‌شود',
    limping: 'لنگ می‌زند', scratching: 'خارش', coughing: 'سرفه', sneezing: 'عطسه', 'drinking-more': 'آب بیشتر می‌خورد',
    straining: 'زور زدن برای ادرار', breathing: 'مشکل تنفس', 'swollen-belly': 'شکم متورم', 'ate-toxin': 'چیز مضر خورده',
    seizure: 'تشنج', other: 'مورد دیگر',
  },
  severity: { mild: 'خفیف', moderate: 'متوسط', severe: 'شدید' },
  stools: { normal: 'طبیعی', soft: 'نرم', watery: 'آبکی', hard: 'سفت', bloody: 'خونی' },
  shots: {
    rabies: 'هاری', dhpp: 'دیستمپر و پاروو (DHPP)', bordetella: 'سرفهٔ کنل (بوردتلا)', lepto: 'لپتوسپیروز', lyme: 'بیماری لایم',
    flu: 'آنفلوانزای سگ', fvrcp: 'واکسن اصلی گربه (FVRCP)', felv: 'لوسمی گربه (FeLV)', other: 'واکسن دیگر',
  },
  tasks: { bath: 'حمام', brush: 'برس‌کشی', nails: 'گرفتن ناخن', teeth: 'مسواک زدن', ears: 'تمیز کردن گوش', other: 'نظافت' },
  ate: { all: 'همه را خورد', some: 'مقداری خورد', none: 'نخورد' },
  water: { less: 'کمتر از معمول', normal: 'معمولی', more: 'بیشتر از معمول' },

  describe: {
    meal: (ate, food, grams) => `غذا${food ? ` · ${food}` : ''}${grams ? ` · ${n(grams)} گرم` : ''} · ${ate}`,
    treat: (food) => `تشویقی${food ? ` · ${food}` : ''}`,
    water: (amount) => `آب · ${amount}`,
    potty: (pee, poop, stool) => `${[pee && 'ادرار', poop && 'مدفوع'].filter(Boolean).join(' و ')}${stool && poop ? ` · ${stool}` : ''}`,
    walk: 'پیاده‌روی',
    symptom: (signs, severity) => `${signs.join('، ')} · ${severity}`,
    weight: (kg, bcs) => `${n(kg)} کیلوگرم${bcs ? ` · امتیاز بدنی ${n(bcs)} از ۹` : ''}`,
    shot: (name) => `واکسن ${name}`,
    vet: (reason) => `دامپزشک · ${reason}`,
    groom: (task) => task,
  },
};

import { LanguagesIcon } from 'lucide-react';
import { Logo } from '@/components/logo';
import { Centered } from '@/components/page';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LANGUAGES, setLang, useLang, type Lang } from '@/i18n';
import { cn } from '@/lib/utils';

/** First screen on a new device: pick English or Persian. Both titles are shown, each in its own language. */
export function LanguagePicker({ onDone }: { onDone: () => void }) {
  const pick = (l: Lang) => { setLang(l); onDone(); };
  return (
    <Centered className="items-center text-center">
      <Logo className="size-20" />
      <div className="grid gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight" lang="en" dir="ltr">Choose your language</h1>
        <p className="text-muted-foreground text-2xl font-bold" lang="fa" dir="rtl">زبان را انتخاب کنید</p>
      </div>
      <div className="grid w-full gap-3">
        <button type="button" onClick={() => pick('en')} lang="en" dir="ltr"
          className="bg-card hover:bg-accent focus-visible:ring-ring/50 rounded-2xl border p-5 text-xl font-extrabold shadow-sm transition-colors outline-none focus-visible:ring-[3px]">
          English
        </button>
        <button type="button" onClick={() => pick('fa')} lang="fa" dir="rtl"
          className="bg-card hover:bg-accent focus-visible:ring-ring/50 rounded-2xl border p-5 text-xl font-extrabold shadow-sm transition-colors outline-none focus-visible:ring-[3px]">
          فارسی
        </button>
      </div>
      <p className="text-muted-foreground text-sm">
        <span lang="en" dir="ltr">You can change it later in Settings.</span>
        <br />
        <span lang="fa" dir="rtl">بعداً هم می‌توانید از تنظیمات عوضش کنید.</span>
      </p>
    </Centered>
  );
}

/** English / فارسی switch, for settings screens. */
export function LanguageSwitch({ className }: { className?: string }) {
  const lang = useLang();
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <LanguagesIcon className="text-muted-foreground size-5 shrink-0" aria-hidden />
      <ToggleGroup type="single" value={lang} onValueChange={(v) => v && setLang(v as Lang)} aria-label="Language / زبان" className="flex-1">
        {LANGUAGES.map((l) => <ToggleGroupItem key={l.id} value={l.id} lang={l.id}>{l.name}</ToggleGroupItem>)}
      </ToggleGroup>
    </div>
  );
}

import type { ReactNode } from 'react';
import { ArrowLeftIcon } from 'lucide-react';
import { Brand } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';
import { cn } from '@/lib/utils';

/** Page frame for the parent screens: a slim top bar and a centred column. */
export function Page({ children, back, title, right, wide, className }: {
  children: ReactNode; back?: string | (() => void); title?: ReactNode; right?: ReactNode; wide?: boolean; className?: string;
}) {
  const t = useT();
  return (
    <div className="min-h-dvh">
      <header className="bg-background/85 sticky top-0 z-40 border-b backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className={cn('mx-auto flex h-14 items-center gap-2 px-4', wide ? 'max-w-6xl' : 'max-w-2xl')}>
          {back ? (
            typeof back === 'string'
              ? <Button variant="ghost" size="sm" asChild><a href={back}><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</a></Button>
              : <Button variant="ghost" size="sm" onClick={back}><ArrowLeftIcon className="flip-rtl" /> {t.common.back}</Button>
          ) : <Brand />}
          <div className="min-w-0 flex-1 truncate text-center font-extrabold">{title}</div>
          <div className="flex min-w-16 justify-end">{right}</div>
        </div>
      </header>
      <main className={cn('mx-auto px-4 py-6 pb-[max(2rem,env(safe-area-inset-bottom))]', wide ? 'max-w-6xl' : 'max-w-2xl', className)}>{children}</main>
    </div>
  );
}

/** Full-height centred layout for onboarding and notices. */
export function Centered({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main className={cn('mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-5 py-10', className)}>
      {children}
    </main>
  );
}

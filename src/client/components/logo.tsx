import { useT } from '@/i18n';
import { cn } from '@/lib/utils';

/** Three peeking dots: the Peekaboo mark. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={cn('size-10', className)}>
      <rect width="48" height="48" rx="14" className="fill-primary" />
      <circle cx="15" cy="27" r="5" fill="#fff" />
      <circle cx="33" cy="27" r="5" fill="#fff" />
      <circle cx="15.8" cy="27.8" r="2.2" fill="#2a1f3d" />
      <circle cx="33.8" cy="27.8" r="2.2" fill="#2a1f3d" />
      <path d="M8 18c4-5 9-6 16-6s12 1 16 6" stroke="#fff" strokeWidth="3.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  const t = useT();
  return (
    <span className={cn('inline-flex items-center gap-2 text-lg font-extrabold tracking-tight', className)}>
      <Logo className="size-8" /> {t.brand}
    </span>
  );
}

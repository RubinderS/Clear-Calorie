'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {
  Dumbbell,
  FileText,
  LayoutDashboard,
  NotebookPen,
  Salad,
  type LucideIcon,
} from 'lucide-react';
import {cn} from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard,
  '/logs': NotebookPen,
  '/foods': Salad,
  '/exercise': Dumbbell,
  '/reports': FileText,
};

// An open exercise fills a phone's screen, down to its own buttons.
const HIDE_FOR_EXERCISE =
  'group-has-data-log-review/page:hidden group-has-data-workout/page:hidden';

/** The pages along the bottom of a phone's screen; desktops have them in the header. */
export function TabBar({items}: {items: {href: string; label: string}[]}) {
  const pathname = usePathname();

  return (
    <>
      {/* Room to scroll the end of the page clear of the bar. */}
      <div
        aria-hidden
        className={cn(
          'h-[calc(4rem+var(--tab-bar-inset))] shrink-0 md:hidden',
          HIDE_FOR_EXERCISE,
        )}
      />
      <nav
        aria-label="Pages"
        className={cn(
          'fixed inset-x-0 bottom-0 z-40 border-t border-border/50 bg-background/90 px-4 pb-(--tab-bar-inset) backdrop-blur-xl md:hidden',
          HIDE_FOR_EXERCISE,
        )}
      >
        <ul className="mx-auto grid h-16 max-w-lg auto-cols-fr grid-flow-col">
          {items.map(({href, label}) => {
            const Icon = ICONS[href];
            const current = pathname === href;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    current ? 'text-accent-foreground' : 'text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                      current && 'bg-accent',
                    )}
                  >
                    {Icon && <Icon aria-hidden className="size-5" />}
                  </span>
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

'use client';

import {CoachDockButton, useCoachDock} from '@/components/chat/coach-provider';
import {MusicPicker} from '@/components/music-picker';
import {QuickTimer} from '@/components/quick-timer';
import {cn} from '@/lib/utils';

/**
 * The buttons every dashboard page keeps in its bottom-right corner: the
 * timer and music, and on desktop the coach beside them when AI is on (phones
 * open it from the header). They move aside for the coach's drawer, and leave
 * the /chat page, which is the coach, alone. The Exercise page on desktop, and a
 * How to's big screen, have their own (see ExerciseDock).
 */
export function PageDock() {
  const coach = useCoachDock();
  if (coach?.hidden) return null;
  return (
    <>
      {/* Room to scroll the end of the page clear of the buttons on phones. */}
      <div aria-hidden className="h-12 shrink-0 md:hidden" />
      <div
        className={cn(
          // An open exercise fills a phone's screen, down to its own buttons.
          'group-has-data-log-review/page:hidden group-has-data-workout/page:hidden md:group-has-data-exercise-page/page:hidden',
          'pointer-events-none fixed bottom-4 right-4 z-40 flex flex-wrap items-end justify-end gap-3 md:bottom-6 md:right-6',
          coach?.open && 'md:right-[calc(420px+1.5rem)]',
        )}
      >
        <QuickTimer />
        <MusicPicker />
        <CoachDockButton />
      </div>
    </>
  );
}

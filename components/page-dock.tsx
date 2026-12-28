'use client';

import {CoachDockButton, useCoachDock} from '@/components/chat/coach-provider';
import {MusicPicker} from '@/components/music-picker';
import {QuickTimer} from '@/components/quick-timer';
import {cn} from '@/lib/utils';

/**
 * The buttons every dashboard page keeps in its bottom-right corner on
 * desktop: the timer and music, and the coach beside them when AI is on. They move aside
 * for the coach's drawer, and leave the /chat page, which is the coach, alone.
 * An exercise pop-up's big screen has its own (see ExerciseDock).
 */
export function PageDock() {
  const coach = useCoachDock();
  if (coach?.hidden) return null;
  return (
    <div
      className={cn(
        'pointer-events-none fixed bottom-6 right-6 z-40 flex flex-wrap items-end justify-end gap-3 max-md:hidden',
        coach?.open && 'right-[calc(420px+1.5rem)]',
      )}
    >
      <QuickTimer />
      <MusicPicker />
      <CoachDockButton />
    </div>
  );
}

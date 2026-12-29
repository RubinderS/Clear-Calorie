'use client';

import {BigScreenCoach} from '@/components/chat/coach-provider';
import {MusicPicker} from '@/components/music-picker';
import {QuickTimer} from '@/components/quick-timer';
import {cn} from '@/lib/utils';

/**
 * How far into a big-screen card the dock sits: the frame's zoomed padding
 * (p-6) to the card's edge, then 1rem in. Big-screen cards keep a strip this
 * tall free at the bottom (see DOCK_STRIP).
 */
const IN_CARD =
  'bottom-[calc(1.5rem*var(--big-zoom)+1rem)] right-[calc(1.5rem*var(--big-zoom)+1rem)] has-data-coach-panel:right-[calc(420px+1.5rem*var(--big-zoom)+1rem)]';

/**
 * Bottom padding for a card filling the big screen, so its content stays
 * clear of the dock in its corner. In the card's zoomed units: the dock's
 * 1rem inset and 3rem height, less the card's own 1.5rem bottom padding,
 * fits in 3rem at any zoom of 1 or more.
 */
export const DOCK_STRIP = 'pb-12';

/**
 * The buttons the Exercise page, on desktop, and a How to's big screen keep in
 * their bottom-right corner, workout or not: the timer, music and the coach. They're pinned
 * to the window, which mustn't scroll, and move aside for the coach's panel.
 * `inCard` puts them inside the corner of a card filling the window, rather
 * than in the window's own corner. A How to's normal view has none.
 */
export function ExerciseDock({big, inCard = false}: {big: boolean; inCard?: boolean}) {
  if (!big) return null;
  return (
    <div
      className={cn(
        'pointer-events-none fixed bottom-6 right-6 z-30 flex flex-wrap items-end justify-end gap-3 max-md:hidden has-data-coach-panel:right-[calc(420px+1.5rem)]',
        inCard && IN_CARD,
      )}
    >
      <QuickTimer />
      <MusicPicker />
      <BigScreenCoach />
    </div>
  );
}

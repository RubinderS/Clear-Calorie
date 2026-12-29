'use client';

import {usePathname} from 'next/navigation';
import {CoachDockButton, useCoachDock} from '@/components/chat/coach-provider';
import {MusicPicker, useMusicOn} from '@/components/music-picker';
import {QuickTimer, useQuickTimerOn} from '@/components/quick-timer';
import {cn} from '@/lib/utils';

/**
 * The buttons floating in a page's bottom-right corner: on desktop the coach,
 * when AI is on (phones open it from the header), and the timer and music on
 * the Exercise page, or on any page while they're running, to stop them. They
 * move aside for the coach's drawer, and leave the /chat page, which is the
 * coach, alone. The Exercise page on desktop, and a How to's big screen, have
 * their own (see ExerciseDock).
 */
export function PageDock() {
  const coach = useCoachDock();
  if (coach?.hidden) return null;
  return <Dock coachOpen={coach?.open ?? false} />;
}

function Dock({coachOpen}: {coachOpen: boolean}) {
  const onExercisePage = usePathname() === '/exercise';
  const timerOn = useQuickTimerOn();
  const musicOn = useMusicOn();
  const showTimer = onExercisePage || timerOn;
  const showMusic = onExercisePage || musicOn;
  return (
    <>
      {/* Room to scroll the end of the page clear of the buttons on phones. */}
      {(showTimer || showMusic) && (
        <div aria-hidden className="h-12 shrink-0 md:hidden" />
      )}
      <div
        className={cn(
          // An open exercise fills a phone's screen, down to its own buttons.
          'group-has-data-log-review/page:hidden group-has-data-workout/page:hidden md:group-has-data-exercise-page/page:hidden',
          // On phones, above the tab bar.
          'pointer-events-none fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 flex flex-wrap items-end justify-end gap-3 md:bottom-6 md:right-6',
          coachOpen && 'md:right-[calc(420px+1.5rem)]',
        )}
      >
        {showTimer && <QuickTimer />}
        {showMusic && <MusicPicker />}
        <CoachDockButton />
      </div>
    </>
  );
}

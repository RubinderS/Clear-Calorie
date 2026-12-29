'use client';

import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {ChevronDown, Loader2, Music, Play, Square} from 'lucide-react';
import {DockBubble} from '@/components/dock-bubble';
import {Button} from '@/components/ui/button';
import {useBigScreen, useIsDesktop} from '@/components/workout-big-screen';
import {
  getMusicState,
  getServerMusicState,
  playMusic,
  stopMusic,
  subscribeMusic,
} from '@/lib/music-player';
import {useWakeLock} from '@/lib/use-wake-lock';
import {ALL_MUSIC_TRACKS, preloadWorkoutMusic} from '@/lib/workout-music';
import {unlockAudio} from '@/lib/workout-sound';
import {cn} from '@/lib/utils';

/** Whether a track is picked, so a page without the music button shows it. */
export function useMusicOn() {
  return (
    useSyncExternalStore(subscribeMusic, getMusicState, getServerMusicState).track !== null
  );
}

/**
 * Background music for training without a guided workout, on the Exercise page
 * and exercise big screens. A button opens the list of tracks: click one to play
 * it, which closes the list, and again to stop. It keeps playing, named on the
 * button, while closed, with a button beside it to stop.
 */
export function MusicPicker({className}: {className?: string}) {
  const big = useBigScreen();
  const desktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  const {track, loading, failed} = useSyncExternalStore(
    subscribeMusic,
    getMusicState,
    getServerMusicState,
  );
  const toggleRef = useRef<HTMLButtonElement>(null);
  const playing = track !== null;
  // A phone locking its screen would cut the music off.
  useWakeLock(playing && !desktop);

  // Phones suspend the sound for a call or a locked screen; carry on after.
  useEffect(() => {
    if (!playing) return;
    const resume = () => {
      if (document.visibilityState === 'visible') unlockAudio();
    };
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [playing]);

  function close() {
    setOpen(false);
    focusToggle();
  }

  // The button that opens it, once it's back, if this page keeps it.
  function focusToggle() {
    requestAnimationFrame(() => toggleRef.current?.focus({preventScroll: true}));
  }

  async function play(name: string) {
    close();
    await playMusic(name);
    // Back to the tracks, to say so and offer another try.
    if (getMusicState().failed) setOpen(true);
  }

  return (
    <div className={cn('pointer-events-none flex items-end', className)}>
      {open ? (
        <section
          aria-label="Music"
          className={cn(
            'pointer-events-auto w-72 space-y-3 rounded-2xl border border-border/60 bg-card p-4 text-card-foreground shadow-xl',
            big && 'w-80 space-y-4 p-5',
          )}
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold">
              <Music aria-hidden className="size-4" /> Music
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-mr-2 size-9"
              aria-label="Hide music"
              onClick={close}
            >
              <ChevronDown aria-hidden />
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {ALL_MUSIC_TRACKS.map((name) => {
              const picked = name === track;
              return (
                <Button
                  key={name}
                  type="button"
                  variant={picked ? 'default' : 'outline'}
                  className={cn('h-10 justify-start px-3', big && 'h-12 text-base')}
                  aria-pressed={picked}
                  aria-busy={picked && loading}
                  onClick={() => (picked ? stopMusic() : void play(name))}
                >
                  {!picked ? (
                    <Play aria-hidden />
                  ) : loading ? (
                    <Loader2 aria-hidden className="animate-spin" />
                  ) : (
                    <Square aria-hidden />
                  )}
                  {name}
                </Button>
              );
            })}
          </div>

          {failed && (
            <p role="alert" className="text-sm text-destructive">
              Couldn&apos;t play that track. Try again.
            </p>
          )}
        </section>
      ) : (
        <DockBubble
          ref={toggleRef}
          on={playing}
          big={big}
          label={track ? `Music, ${track} playing` : 'Music'}
          busy={loading}
          stopLabel="Stop music"
          onOpen={() => {
            setOpen(true);
            void preloadWorkoutMusic().catch(() => {});
          }}
          onStop={() => {
            stopMusic();
            focusToggle();
          }}
        >
          {loading ? <Loader2 aria-hidden className="animate-spin" /> : <Music aria-hidden />}
          {track ?? 'Music'}
        </DockBubble>
      )}
    </div>
  );
}

'use client';

import {useRef, useState, useSyncExternalStore} from 'react';
import {ChevronDown, Loader2, Music, Play, Square} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {useBigScreen} from '@/components/workout-big-screen';
import {
  getMusicState,
  getServerMusicState,
  playMusic,
  stopMusic,
  subscribeMusic,
} from '@/lib/music-player';
import {ALL_MUSIC_TRACKS, preloadWorkoutMusic} from '@/lib/workout-music';
import {cn} from '@/lib/utils';

/**
 * Background music for training without a guided workout, on every page and
 * exercise big screen. A button opens the list of tracks: click one to play
 * it, and again to stop. It keeps playing, named on the button, while closed.
 */
export function MusicPicker({className}: {className?: string}) {
  const big = useBigScreen();
  const [open, setOpen] = useState(false);
  const {track, loading, failed} = useSyncExternalStore(
    subscribeMusic,
    getMusicState,
    getServerMusicState,
  );
  const toggleRef = useRef<HTMLButtonElement>(null);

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
              onClick={() => {
                setOpen(false);
                // The button that opened it, once it's back.
                requestAnimationFrame(() => toggleRef.current?.focus({preventScroll: true}));
              }}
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
                  onClick={() => (picked ? stopMusic() : void playMusic(name))}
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
        <Button
          ref={toggleRef}
          type="button"
          variant={track ? 'default' : 'outline'}
          className={cn(
            'pointer-events-auto h-11 rounded-full bg-card px-4 shadow-lg',
            track && 'bg-primary',
            big && 'h-12 px-5',
          )}
          aria-label={track ? `Music, ${track} playing` : 'Music'}
          onClick={() => {
            setOpen(true);
            void preloadWorkoutMusic().catch(() => {});
          }}
        >
          <Music aria-hidden />
          {track ?? 'Music'}
        </Button>
      )}
    </div>
  );
}

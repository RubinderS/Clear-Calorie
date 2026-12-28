// Music picked by hand from the Music button, to train to without a guided
// workout. One player for every page and exercise big screen, so a track
// started on one carries on in the next. A guided workout has its own music;
// the two never play together, and whichever was turned on last wins.

import {
  createTrackMusic,
  type WorkoutMusic,
} from '@/lib/workout-music';
import {unlockAudio} from '@/lib/workout-sound';

export type MusicPlayerState = {
  /** The track picked, or null with nothing playing. */
  track: string | null;
  /** Whether that track is still loading. */
  loading: boolean;
  /** Whether the last track picked couldn't be played. */
  failed: boolean;
};

const IDLE: MusicPlayerState = {track: null, loading: false, failed: false};

let state = IDLE;
let music: WorkoutMusic | null = null;
// Counts the picks and stops, so a track that loads after another is dropped.
let request = 0;
let yieldWorkoutMusic: (() => void) | null = null;
const listeners = new Set<() => void>();

function setState(next: MusicPlayerState) {
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeMusic(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    // Once nothing shows it there'd be no way to turn it off. Later, so one
    // button handing over to another doesn't stop it.
    window.setTimeout(() => {
      if (listeners.size === 0) stopMusic();
    });
  };
}

export const getMusicState = () => state;
export const getServerMusicState = () => IDLE;

/** Must be called from a tap, so the browser allows the sound. */
export async function playMusic(track: string) {
  unlockAudio();
  yieldWorkoutMusic?.();
  stopMusic();
  const id = request;
  setState({track, loading: true, failed: false});
  try {
    const next = await createTrackMusic(track);
    if (id !== request) return next.dispose();
    music = next;
    next.setPlaying(true);
    setState({track, loading: false, failed: false});
  } catch {
    if (id === request) setState({...IDLE, failed: true});
  }
}

export function stopMusic() {
  request++;
  music?.dispose();
  music = null;
  if (state !== IDLE) setState(IDLE);
}

/**
 * Stops the picked track for a guided workout's own music. `onYield` turns
 * that music off again if a track is picked meanwhile. Returns a release.
 */
export function claimMusic(onYield: () => void) {
  stopMusic();
  yieldWorkoutMusic = onYield;
  return () => {
    if (yieldWorkoutMusic === onYield) yieldWorkoutMusic = null;
  };
}

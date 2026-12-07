'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import {Maximize2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {cn} from '@/lib/utils';
import {COACH_PANEL_ATTR} from '@/components/chat/coach-provider';

/*
 * The big screen is the same workout screen, filling the window and scaled
 * up so it can be followed from across the room. It's the same elements, not
 * a copy, so every control is there and nothing restarts when it's toggled.
 */

// Tailwind's md breakpoint, where the big screen is offered.
const DESKTOP_QUERY = '(min-width: 48rem)';
/** How much bigger everything is on the big screen, at most. */
export const BIG_SCREEN_ZOOM = 1.35;
/**
 * The window height, in CSS pixels before zoom, the big screen's layout is
 * made to fit. Shorter windows zoom less (never below 1), so everything
 * still fits without scrolling.
 */
const BIG_SCREEN_FIT_HEIGHT = 800;

/** The zoom that fits the big screen's layout in a window this tall. */
export function bigScreenZoomFor(windowHeight: number): number {
  const zoom = Math.floor((windowHeight / BIG_SCREEN_FIT_HEIGHT) * 100) / 100;
  return Math.min(BIG_SCREEN_ZOOM, Math.max(1, zoom));
}

function subscribeResize(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

function subscribe(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Whether the screen is desktop-wide; false on the server. */
export function useIsDesktop() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

export type BigScreenState = {big: boolean; setBig: (big: boolean) => void};

/**
 * A window's state, plus a screen inside it that Escape goes back from.
 * `nested` marks a screen opened over the window's own, whose Escape goes
 * back even off the big screen, rather than closing the whole window.
 */
type KeyTarget = BigScreenState & {back?: () => void; nested?: boolean};

// For a component outside any big screen, so its hooks still run.
const NO_BIG_SCREEN: BigScreenState = {big: false, setBig() {}};

const BigScreenContext = createContext<BigScreenState | null>(null);
export const BigScreenProvider = BigScreenContext.Provider;

/** The big screen around this one, if there is one to toggle. */
export function useBigScreenState(): BigScreenState | null {
  return useContext(BigScreenContext);
}

/** Whether the screen around this one is on the big screen. */
export function useBigScreen(): boolean {
  return useContext(BigScreenContext)?.big ?? false;
}

// Windows and screens listening for the keys, innermost (last opened) last:
// only it acts, so F11 in a How to opened over the exercise panel toggles the
// How to, and Escape in a workout goes back to the plan.
const listening: {current: KeyTarget & {desktop: boolean}}[] = [];

function onBigScreenKey(event: KeyboardEvent) {
  const current = listening.at(-1)?.current;
  if (!current) return;
  if (event.key === 'F11' && !event.repeat) {
    // The big screen is only offered on desktop.
    if (!current.desktop) return;
    event.preventDefault();
    current.setBig(!current.big);
  } else if (event.key === 'Escape' && (current.big || current.nested)) {
    // The coach panel on the big screen closes itself first.
    if (event.target instanceof Element && event.target.closest(`[${COACH_PANEL_ATTR}]`)) return;
    // Caught first, so the dialog it's in doesn't also close.
    event.preventDefault();
    event.stopPropagation();
    // A held key shouldn't go back and then leave the big screen too.
    if (event.repeat) return;
    if (current.back) current.back();
    else current.setBig(false);
  }
}

/**
 * Goes back from the innermost screen opened inside a window (a workout, a log
 * review), as its Cancel and Escape do. False if there's none to go back from.
 */
export function goBackFromNestedScreen(): boolean {
  const current = listening.at(-1)?.current;
  if (!current?.nested || !current.back) return false;
  current.back();
  return true;
}

/**
 * While enabled (a workout window is showing) on desktop, F11 toggles the big
 * screen in place of the browser's own full screen. On it, Escape leaves it
 * rather than closing the window it's in; a nested screen's Escape goes back
 * on either view.
 */
export function useBigScreenKeys(enabled: boolean, state: KeyTarget) {
  const desktop = useIsDesktop();
  const latest = useRef({...state, desktop});
  useEffect(() => {
    latest.current = {...state, desktop};
  });
  useEffect(() => {
    if (!enabled) return;
    if (listening.length === 0) {
      window.addEventListener('keydown', onBigScreenKey, {capture: true});
    }
    listening.push(latest);
    return () => {
      listening.splice(listening.indexOf(latest), 1);
      if (listening.length === 0) {
        window.removeEventListener('keydown', onBigScreenKey, {capture: true});
      }
    };
  }, [enabled]);
}

/**
 * While active, a screen opened inside a workout window (a workout, a log
 * review): Escape there runs `back`, on the big screen or not, so only a
 * second Escape leaves the big screen or closes the window.
 */
export function useBigScreenBack(active: boolean, back: () => void) {
  const state = useContext(BigScreenContext);
  useBigScreenKeys(active && state !== null, {
    ...(state ?? NO_BIG_SCREEN),
    back,
    nested: true,
  });
}

/**
 * Classes that make a card or dialog fill the window on the big screen,
 * leaving room down the right for the coach while it's open.
 */
export const BIG_SCREEN_FRAME =
  'fixed inset-0 z-50 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto rounded-none border-0 bg-background shadow-none hover:shadow-none md:has-data-coach-panel:pr-[420px]';

/**
 * Scales the big screen's content as far as the window's height allows;
 * `--big-zoom` lets sizes in vh undo it, so `100dvh / var(--big-zoom)` is
 * the height there is to fill.
 */
export function useBigScreenZoom(big: boolean): CSSProperties | undefined {
  const zoom = useSyncExternalStore(
    subscribeResize,
    () => bigScreenZoomFor(window.innerHeight),
    () => BIG_SCREEN_ZOOM,
  );
  return big ? ({zoom, '--big-zoom': zoom} as CSSProperties) : undefined;
}

/**
 * Turns the big screen on; desktop only. The big screen has no button back
 * to the regular view: its close button closes the window, and F11 toggles.
 */
export function BigScreenToggle({className}: {className?: string}) {
  const state = useContext(BigScreenContext);
  if (!state || state.big) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn('max-md:hidden', className)}
      onClick={() => state.setBig(true)}
    >
      <Maximize2 />
      Big screen
    </Button>
  );
}

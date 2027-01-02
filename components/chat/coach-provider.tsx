'use client';

import * as React from 'react';
import {createPortal} from 'react-dom';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {ArrowLeft, Maximize2, Sparkles, SquarePen, X} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Select} from '@/components/ui/select';
import {ChatPanel} from './chat-panel';
import {cn} from '@/lib/utils';
import {useChat, useThreads, type ChatState} from './use-chat';

const OPEN_KEY = 'clearcalorie-coach-open';
const THREAD_KEY = 'clearcalorie-coach-thread';
const MOBILE_QUERY = '(max-width: 767px)';
/** Search param marking the history entry pushed when the sheet opens on mobile. */
const COACH_PARAM = 'coach';

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked, e.g. in a private window; the coach still works.
  }
}

function useIsMobile() {
  return React.useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(MOBILE_QUERY);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

/**
 * The visible viewport while the sheet is open, so the on-screen keyboard
 * never hides the message box (iOS overlays the keyboard instead of
 * resizing the page).
 */
function useVisualViewport(active: boolean) {
  const [viewport, setViewport] = React.useState<{height: number; top: number} | null>(null);
  React.useEffect(() => {
    const visual = window.visualViewport;
    if (!active || !visual) return;
    const update = () => setViewport({height: visual.height, top: visual.offsetTop});
    update();
    visual.addEventListener('resize', update);
    visual.addEventListener('scroll', update);
    return () => {
      visual.removeEventListener('resize', update);
      visual.removeEventListener('scroll', update);
      setViewport(null);
    };
  }, [active]);
  return viewport;
}

/**
 * Whether a vertical drag of `deltaY` px (positive is the finger moving down)
 * that starts on `target` would scroll one of its scrollable ancestors.
 */
function canScrollVertically(target: EventTarget | null, deltaY: number) {
  let node = target instanceof Element ? target : null;
  for (; node && node !== document.body; node = node.parentElement) {
    const {overflowY} = getComputedStyle(node);
    if (overflowY !== 'auto' && overflowY !== 'scroll') continue;
    const atTop = node.scrollTop <= 0;
    const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
    if (deltaY > 0 ? !atTop : !atBottom) return true;
  }
  return false;
}

const hasCoachParam = () =>
  new URLSearchParams(window.location.search).get(COACH_PARAM) === '1';

/** Reopens the desktop drawer, or the sheet after a reload with ?coach=1. */
function initialOpen() {
  if (typeof window === 'undefined') return false;
  return (
    hasCoachParam() ||
    (!window.matchMedia(MOBILE_QUERY).matches && readStorage(OPEN_KEY) === '1')
  );
}

const subscribeNothing = () => () => {};

type ChatThreads = ReturnType<typeof useThreads>['threads'];

type CoachContextValue = {
  openCoach: () => void;
  hidden: boolean;
  /** Whether the drawer or sheet is open; false until hydrated. */
  open: boolean;
  threads: ChatThreads;
  /** Loads the last conversation, the first time any coach view opens. */
  restore: () => void;
};

const CoachContext = React.createContext<CoachContextValue | null>(null);

/**
 * The coach's conversation, which the /chat page shows too, so a reply
 * streaming in the drawer carries on when it is expanded to the full page.
 */
const CoachChatContext = React.createContext<ChatState | null>(null);

export function useCoachChat() {
  const chat = React.useContext(CoachChatContext);
  if (!chat) throw new Error('useCoachChat must be used inside CoachProvider');
  return chat;
}

/**
 * The AI coach, available on every dashboard page: a right-side drawer on
 * desktop (opened from a floating button) and a full-screen sheet on mobile
 * (opened from the header). Hidden on /chat, which shows the full page.
 */
export function CoachProvider({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const hidden = pathname === '/chat' || pathname.startsWith('/chat/');
  const mobile = useIsMobile();
  // The Exercise page has its own in-place coach on desktop (see BigScreenCoach).
  const drawerHidden = hidden || (!mobile && pathname === '/exercise');
  // Nothing renders until after hydration, so restoring open state can't mismatch.
  const mounted = React.useSyncExternalStore(subscribeNothing, () => true, () => false);
  const [open, setOpen] = React.useState(initialOpen);
  // Whether opening pushed a history entry that closing should pop.
  const pushedRef = React.useRef(false);
  const restoredRef = React.useRef(false);
  const triggerRef = React.useRef<HTMLElement | null>(null);

  const {threads, refresh} = useThreads();
  const chat = useChat({onThreadsChanged: refresh});
  const {loadThread, threadId} = chat;
  const hasConversation = threadId !== null || chat.items.length > 0;

  const openCoach = React.useCallback(() => {
    triggerRef.current = document.activeElement as HTMLElement | null;
    if (window.matchMedia(MOBILE_QUERY).matches && !hasCoachParam()) {
      const url = new URL(window.location.href);
      url.searchParams.set(COACH_PARAM, '1');
      window.history.pushState(null, '', url);
      pushedRef.current = true;
    }
    setOpen(true);
  }, []);

  const closeCoach = React.useCallback(() => {
    setOpen(false);
    // Only pop the entry the sheet pushed, not a page navigated to since.
    if (pushedRef.current && hasCoachParam()) {
      pushedRef.current = false;
      window.history.back();
    }
    triggerRef.current?.focus({preventScroll: true});
  }, []);

  // A reload kept ?coach=1; drop it so closing doesn't need to go back.
  React.useEffect(() => {
    if (!hasCoachParam()) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(COACH_PARAM);
    window.history.replaceState(null, '', url);
  }, []);

  // Back button or swipe closes the sheet; forward reopens it.
  React.useEffect(() => {
    const handlePopState = () => {
      if (hasCoachParam()) {
        pushedRef.current = true;
        setOpen(true);
      } else {
        pushedRef.current = false;
        setOpen(false);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // The sheet covers the page on mobile, so close it when navigating; the
  // desktop drawer stays open beside the new page.
  const [prevPathname, setPrevPathname] = React.useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (mobile && open) setOpen(false);
  }

  React.useEffect(() => {
    if (mounted && !mobile) writeStorage(OPEN_KEY, open ? '1' : null);
  }, [mobile, mounted, open]);

  // Load the last conversation the first time the coach opens, unless one
  // was already started on the /chat page.
  const restore = React.useCallback(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    void refresh();
    const saved = readStorage(THREAD_KEY);
    if (saved && !hasConversation) void loadThread(saved);
  }, [hasConversation, loadThread, refresh]);

  React.useEffect(() => {
    if (open) restore();
  }, [open, restore]);

  React.useEffect(() => {
    if (restoredRef.current) writeStorage(THREAD_KEY, threadId);
  }, [threadId]);

  const sheetOpen = open && mobile && !hidden;
  const viewport = useVisualViewport(sheetOpen);

  // Lock the page behind the sheet. iOS ignores overflow: hidden for touch
  // scrolling, so pin the body in place and restore the scroll on close.
  // A pinned body still pans with the keyboard open, or when a drag starts
  // outside the messages or runs past their end, so also cancel any drag
  // that wouldn't scroll something inside the sheet.
  React.useEffect(() => {
    if (!sheetOpen) return;
    const {body, documentElement: root} = document;
    const scrollY = window.scrollY;
    const previous = {
      rootOverflow: root.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    };
    root.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.width = '100%';

    let startX = 0;
    let startY = 0;
    const handleTouchStart = (event: TouchEvent) => {
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    };
    const handleTouchMove = (event: TouchEvent) => {
      // Two fingers are a pinch to zoom.
      if (event.touches.length > 1) return;
      const deltaX = event.touches[0].clientX - startX;
      const deltaY = event.touches[0].clientY - startY;
      // Leave sideways swipes alone, such as swiping back to close the sheet.
      if (Math.abs(deltaX) > Math.abs(deltaY)) return;
      if (event.cancelable && !canScrollVertically(event.target, deltaY)) {
        event.preventDefault();
      }
    };
    document.addEventListener('touchstart', handleTouchStart, {passive: true});
    document.addEventListener('touchmove', handleTouchMove, {passive: false});

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      root.style.overflow = previous.rootOverflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      window.scrollTo(0, scrollY);
    };
  }, [sheetOpen]);

  const value = React.useMemo(
    () => ({openCoach, hidden, open: mounted && open, threads, restore}),
    [hidden, mounted, open, openCoach, restore, threads],
  );

  return (
    <CoachContext.Provider value={value}>
      <CoachChatContext.Provider value={chat}>
        {/* The page is inert behind the full-screen sheet, which traps focus. */}
        <div className={className} inert={sheetOpen}>
          {children}
        </div>

        {mounted &&
          open &&
          !drawerHidden &&
          createPortal(
            <div
              role="dialog"
              aria-modal={mobile}
              aria-label="Coach"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  closeCoach();
                }
              }}
              style={mobile && viewport ? {height: viewport.height, top: viewport.top} : undefined}
              className="fixed inset-x-0 top-0 z-[60] flex h-dvh flex-col bg-background md:bottom-0 md:left-auto md:h-auto md:w-[420px] md:border-l md:border-border/60 md:shadow-2xl"
            >
              <CoachHeader
                chat={chat}
                threads={threads}
                onClose={closeCoach}
                closeIcon={mobile ? <ArrowLeft aria-hidden /> : <X aria-hidden />}
              />
              <ChatPanel chat={chat} autoFocus={!mobile} className="flex-1" />
            </div>,
            document.body,
          )}
      </CoachChatContext.Provider>
    </CoachContext.Provider>
  );
}

/**
 * Opens the desktop drawer: the button in the page's dock (see PageDock),
 * shown until the drawer opens.
 */
export function CoachDockButton() {
  const context = React.useContext(CoachContext);
  // Not before hydration, since the drawer may restore itself open.
  const mounted = React.useSyncExternalStore(subscribeNothing, () => true, () => false);
  if (!mounted || !context || context.hidden || context.open) return null;
  return (
    <Button
      type="button"
      onClick={context.openCoach}
      className="pointer-events-auto h-12 rounded-full px-5 shadow-xl max-md:hidden"
    >
      <Sparkles aria-hidden /> Ask coach
    </Button>
  );
}

/** The coach's state for the page's dock, or null without the coach. */
export function useCoachDock() {
  const context = React.useContext(CoachContext);
  return context && {hidden: context.hidden, open: context.open};
}

/** Opens the coach sheet from the header on mobile. */
export function CoachHeaderButton() {
  const context = React.useContext(CoachContext);
  if (!context || context.hidden) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Open coach"
      onClick={context.openCoach}
      className="md:hidden"
    >
      <Sparkles aria-hidden className="size-5" />
    </Button>
  );
}

/**
 * Close, the chat picker, new chat and, unless `inPlace`, a link to the full
 * page. On phones the chat picker gets a second row under the buttons;
 * inline it would be squeezed unreadably narrow.
 */
function CoachHeader({
  chat,
  threads,
  onClose,
  closeIcon,
  inPlace = false,
}: {
  chat: ChatState;
  threads: ChatThreads;
  onClose: () => void;
  closeIcon: React.ReactNode;
  /** Leave out the full-page link, for a view that mustn't be navigated away from. */
  inPlace?: boolean;
}) {
  const {threadId, loadThread} = chat;
  const showCurrent = threadId !== null && !threads.some((thread) => thread.id === threadId);
  return (
    <div
      className={cn(
        'grid items-center gap-1 border-b border-border/50 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:h-16 md:py-0',
        inPlace
          ? 'grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[auto_auto_minmax(0,1fr)_auto]'
          : 'grid-cols-[auto_minmax(0,1fr)_auto_auto] md:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto]',
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0"
        aria-label="Close coach"
        onClick={onClose}
      >
        {closeIcon}
      </Button>
      <h2 className="mr-1 font-semibold">Coach</h2>
      <Select
        aria-label="Chat"
        value={threadId ?? ''}
        onChange={(event) => {
          if (event.target.value) void loadThread(event.target.value);
          else chat.newChat();
        }}
        wrapperClassName="col-span-full row-start-2 min-w-0 px-1 md:col-span-1 md:col-start-3 md:row-start-1 md:px-0"
        className="h-10"
      >
        <option value="">New chat</option>
        {showCurrent && <option value={threadId}>Current chat</option>}
        {threads.map((thread) => (
          <option key={thread.id} value={thread.id}>
            {thread.title}
          </option>
        ))}
      </Select>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0"
        aria-label="New chat"
        onClick={chat.newChat}
      >
        <SquarePen aria-hidden />
      </Button>
      {!inPlace && (
        <Button asChild variant="ghost" size="icon" className="size-11 shrink-0">
          <Link
            href={threadId ? `/chat?thread=${threadId}` : '/chat'}
            aria-label="Open full page"
          >
            <Maximize2 aria-hidden />
          </Link>
        </Button>
      )}
    </div>
  );
}

/** Marks a coach panel, whose Escape the big screen leaves to it. */
export const COACH_PANEL_ATTR = 'data-coach-panel';

/**
 * The coach on the big screen: the Exercise page, or a How to, which is a modal
 * dialog the page's own drawer can't show over. A button (see ExerciseDock) opening a panel
 * down the right, sharing the drawer's conversation. The big screen makes
 * room for the panel rather than hiding behind it, and the panel has no
 * link to the full page, so asking never leaves the workout.
 */
export function BigScreenCoach() {
  const context = React.useContext(CoachContext);
  const chat = React.useContext(CoachChatContext);
  const [open, setOpen] = React.useState(false);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const closedRef = React.useRef(false);
  const restore = context?.restore;

  React.useEffect(() => {
    if (open) restore?.();
  }, [open, restore]);

  // Back to the button once it's there again.
  React.useEffect(() => {
    if (open || !closedRef.current) return;
    closedRef.current = false;
    buttonRef.current?.focus({preventScroll: true});
  }, [open]);

  if (!context || !chat || context.hidden) return null;

  const close = () => {
    closedRef.current = true;
    setOpen(false);
  };

  if (!open) {
    return (
      <Button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(true)}
        className="pointer-events-auto h-12 rounded-full px-5 shadow-xl max-md:hidden"
      >
        <Sparkles aria-hidden /> Ask coach
      </Button>
    );
  }

  return (
    <div
      role="region"
      aria-label="Coach"
      {...{[COACH_PANEL_ATTR]: ''}}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          // Before the dialog's own Escape, so only the coach closes.
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
      className="pointer-events-auto fixed inset-y-0 right-0 z-30 flex w-[420px] flex-col border-l border-border/60 bg-background shadow-2xl max-md:hidden"
    >
      <CoachHeader
        chat={chat}
        threads={context.threads}
        onClose={close}
        closeIcon={<X aria-hidden />}
        inPlace
      />
      <ChatPanel chat={chat} autoFocus className="flex-1" />
    </div>
  );
}

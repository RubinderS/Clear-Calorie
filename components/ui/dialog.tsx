'use client';

import {useEffect, useRef} from 'react';
import {X} from 'lucide-react';
import {cn} from '@/lib/utils';

type DialogProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  /** Extra classes, e.g. a wider max-width. */
  className?: string;
  children: React.ReactNode;
};

/** How long the phone's keyboard may take to slide away after a dialog closes. */
const KEYBOARD_CLOSE_MS = 1000;

/**
 * Puts the page back where it was before a dialog opened. Typing in a dialog
 * scrolls the page behind it to make room for the keyboard, and it can move
 * again while the keyboard closes, so hold it until that's done.
 */
function restoreScroll(top: number) {
  const {pathname} = window.location;
  const restore = () => {
    // A link in the dialog may have led to another page.
    if (window.location.pathname === pathname) window.scrollTo(0, top);
  };
  restore();

  const keyboard = new AbortController();
  const {signal} = keyboard;
  window.visualViewport?.addEventListener('resize', restore, {signal});
  window.visualViewport?.addEventListener('scroll', restore, {signal});
  // The user's own scrolling wins.
  for (const type of ['touchstart', 'wheel', 'keydown']) {
    window.addEventListener(type, () => keyboard.abort(), {signal, passive: true});
  }
  setTimeout(() => keyboard.abort(), KEYBOARD_CLOSE_MS);
}

export function Dialog({
  open,
  onClose,
  label,
  className,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const scrollTopRef = useRef(0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      scrollTopRef.current = window.scrollY;
      dialog.showModal();
      // showModal focuses the close button, which iOS paints with a focus ring.
      dialog.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      restoreScroll(scrollTopRef.current);
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      // React passes a nested dialog's close up the tree; only this one's counts.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          // A dialog opened from inside another closes alone.
          event.stopPropagation();
          onClose();
        }
      }}
      className={cn(
        'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-background p-0 text-foreground shadow-xl outline-none backdrop:bg-black/50 backdrop:backdrop-blur-sm',
        className,
      )}
    >
      <button
        type="button"
        aria-label="Close"
        data-dialog-close
        onClick={onClose}
        className="absolute right-3 top-3 z-20 rounded-lg p-2 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-4 w-4" />
      </button>
      {open && children}
    </dialog>
  );
}

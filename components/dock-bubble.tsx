import type {ReactNode, Ref} from 'react';
import {Square} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {cn} from '@/lib/utils';

/**
 * A closed timer or music panel: the button that opens it and, while it's on,
 * one joined to its right that stops it without opening it.
 */
export function DockBubble({
  ref,
  on,
  big,
  label,
  busy,
  stopLabel,
  onOpen,
  onStop,
  children,
}: {
  ref: Ref<HTMLButtonElement>;
  on: boolean;
  big: boolean;
  label: string;
  busy?: boolean;
  stopLabel: string;
  onOpen: () => void;
  onStop: () => void;
  children: ReactNode;
}) {
  // Joined, so neither half shrinks away from the other when pressed.
  const half = 'relative shadow-none hover:shadow-none focus-visible:z-10 active:scale-100';
  return (
    <div className="pointer-events-auto flex rounded-full shadow-lg">
      <Button
        ref={ref}
        type="button"
        variant={on ? 'default' : 'outline'}
        className={cn(
          'h-11 rounded-full px-4',
          big && 'h-12 px-5',
          on ? cn(half, 'rounded-r-none pr-3') : 'bg-card',
        )}
        aria-label={label}
        aria-busy={busy}
        onClick={onOpen}
      >
        {children}
      </Button>
      {on && (
        <Button
          type="button"
          className={cn(
            half,
            'h-11 w-11 rounded-full rounded-l-none border-l border-primary-foreground/25 px-0 pr-1',
            big && 'h-12 w-12',
          )}
          aria-label={stopLabel}
          onClick={onStop}
        >
          <Square aria-hidden className="fill-current" />
        </Button>
      )}
    </div>
  );
}

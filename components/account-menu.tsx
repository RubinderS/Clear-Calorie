'use client';

import {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {signOut} from 'next-auth/react';
import {CircleUser, LogOut, UserRound} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {cn} from '@/lib/utils';

const ITEM =
  'flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring';
const IDLE = 'text-muted-foreground hover:bg-accent hover:text-accent-foreground';

/** The header's button for the profile page and signing out. */
export function AccountMenu() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const onProfile = pathname === '/profile';

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleSignOut() {
    setOpen(false);
    if (window.confirm('Are you sure you want to sign out?')) {
      signOut({callbackUrl: '/'}).catch(() => {
        window.alert("You're offline. Sign out once you're connected.");
      });
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <Button
        ref={toggleRef}
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Account"
        aria-expanded={open}
        className={cn(onProfile && 'bg-accent text-accent-foreground')}
        onClick={() => setOpen((prev) => !prev)}
      >
        <CircleUser className="size-5" />
      </Button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-40 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-lg">
          <Link
            href="/profile"
            aria-current={onProfile ? 'page' : undefined}
            onClick={() => setOpen(false)}
            className={cn(ITEM, onProfile ? 'bg-accent text-accent-foreground' : IDLE)}
          >
            <UserRound className="size-4" />
            Profile
          </Link>
          <button type="button" onClick={handleSignOut} className={cn(ITEM, IDLE)}>
            <LogOut className="size-4" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

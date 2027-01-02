import type {Metadata} from 'next';
import {WifiOff} from 'lucide-react';
import {ReloadButton} from '@/components/reload-button';

export const metadata: Metadata = {title: 'Offline - Clear Calorie'};

/** Shown by the service worker in place of a page that isn't saved on the device. */
export default function OfflinePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <WifiOff aria-hidden className="size-10 text-muted-foreground" />
      <h1 className="text-xl font-bold">You&apos;re offline</h1>
      <p className="max-w-sm text-muted-foreground">
        This page isn&apos;t saved on your device. Try again once you&apos;re connected.
      </p>
      <ReloadButton />
    </main>
  );
}

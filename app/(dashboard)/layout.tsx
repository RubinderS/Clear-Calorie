import Link from 'next/link';
import {getServerSession} from 'next-auth/next';
import {redirect} from 'next/navigation';
import {after} from 'next/server';
import {authOptions} from '@/lib/auth-options';
import {BRAND_GRADIENT, LogoGlyph} from '@/lib/app-icon';
import {MobileNav} from '@/components/mobile-nav';
import {DesktopNav} from '@/components/desktop-nav';
import {ThemeToggle} from '@/components/theme-toggle';
import {SignOutButton} from '@/components/sign-out-button';
import {TimezoneSync} from '@/components/timezone-sync';
import {HeaderTitle} from '@/components/header-title';
import {getDetectedTimeZone} from '@/lib/timezone';
import {recordUserVisit} from '@/lib/user-activity';
import {isAiEnabled} from '@/lib/ai';
import {CoachHeaderButton, CoachProvider} from '@/components/chat/coach-provider';
import {PageDock} from '@/components/page-dock';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  if (!session?.user) {
    redirect('/login');
  }

  // Cookies can't be read inside after(), so read the timezone first.
  const userId = session.user.id;
  const detectedTimeZone = await getDetectedTimeZone();
  after(() =>
    recordUserVisit(userId, detectedTimeZone).catch((error) =>
      console.error('Failed to record user visit', error),
    ),
  );

  const aiEnabled = isAiEnabled();
  const navItems = [
    {href: '/dashboard', label: 'Dashboard'},
    {href: '/logs', label: 'Logs'},
    {href: '/foods', label: 'Foods'},
    {href: '/exercise', label: 'Exercise'},
    {href: '/profile', label: 'Profile'},
    ...(aiEnabled
      ? [
          {href: '/reports', label: 'Reports'},
          {href: '/chat', label: 'Coach'},
        ]
      : []),
  ];

  const content = (
    <>
      <TimezoneSync />
      <header className="group-has-data-log-review/page:invisible group-has-data-workout/page:invisible max-md:group-has-data-log-review/page:hidden max-md:group-has-data-workout/page:hidden sticky top-0 z-50 border-b border-border/50 bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link
            href="/dashboard"
            className="flex min-w-0 items-center gap-2 text-lg font-bold tracking-tight"
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg shadow-sm"
              style={{background: BRAND_GRADIENT}}
            >
              <LogoGlyph size={20} />
            </span>
            <HeaderTitle items={navItems} />
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            <DesktopNav items={navItems} />
            <SignOutButton className="ml-2" />
          </nav>
          <div className="flex items-center gap-1">
            {aiEnabled && <CoachHeaderButton />}
            <ThemeToggle />
            <MobileNav items={navItems} />
          </div>
        </div>
      </header>
      <main className="flex-1 py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">{children}</div>
      </main>
      <PageDock />
    </>
  );

  return aiEnabled ? (
    <CoachProvider className="group/page flex min-h-full flex-col">{content}</CoachProvider>
  ) : (
    <div className="group/page flex min-h-full flex-col">{content}</div>
  );
}

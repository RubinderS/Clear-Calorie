// The service worker, which opens the app without a connection. Built into
// public/sw.js by scripts/build-service-worker.mjs, which fills in the two
// values below.
//
// - The app's own files are all saved when it installs.
// - Pages come from the server, or from the last saved copy without one. They
//   are saved again after anything is logged or changed.
// - Changes are never queued here; see lib/offline/outbox.ts for logs.

const VERSION = '__VERSION__';
/** @type {string[]} */
const ASSETS = '__ASSETS__';

const PREFIX = 'clearcalorie-';
const ASSET_CACHE = `${PREFIX}assets-${VERSION}`;
/** Personal: pages and lists of the signed-in user, deleted on sign-out. */
const USER_CACHE = `${PREFIX}user-${VERSION}`;

const OFFLINE_PAGE = '/offline';
/** Saved in the background, so they open offline without a visit first. */
const PAGES = [
  '/dashboard',
  '/exercise',
  '/foods',
  '/logs',
  '/logs?tab=exercise',
  '/logs?tab=body',
  '/logs?tab=trends',
  '/profile',
];
/** Opening it marks the report as read, so it's only saved once visited. */
const REPORTS_PAGE = '/reports';
const PAGE_PATHS = new Set([...PAGES.map((page) => page.split('?')[0]), REPORTS_PAGE]);
/** The lists the log forms suggest from. */
const LISTS = ['/api/saved-food', '/api/saved-exercise'];

/** How long to wait on a weak signal when there's a saved copy to show. */
const PAGE_TIMEOUT_MS = 5000;
/** Waits for more changes before saving the pages again. */
const REFRESH_DELAY_MS = 2000;
const REFRESH_MAX_AGE_MS = 10 * 60 * 1000;
const MAX_USER_ENTRIES = 40;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Bumped when the user changes, so a page still loading isn't saved after.
let session = 0;

async function saveForUser(key, response, startedIn) {
  if (!response.ok || response.redirected || startedIn !== session) return;
  const cache = await caches.open(USER_CACHE);
  await cache.put(key, response);
  // Weeks of reports and such add up; the oldest go first.
  const keys = await cache.keys();
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - MAX_USER_ENTRIES)).map((old) => cache.delete(old)),
  );
}

async function savedForUser(key) {
  const cache = await caches.open(USER_CACHE);
  return cache.match(key, {ignoreVary: true});
}

async function isRecent(key) {
  const date = (await savedForUser(key))?.headers.get('date');
  return Boolean(date) && Date.now() - Date.parse(date) < REFRESH_MAX_AGE_MS;
}

/** Saves the pages and lists again, one at a time to go easy on the server. */
async function refresh({onlyOld = false} = {}) {
  for (const key of [...LISTS, ...PAGES]) {
    if (onlyOld && (await isRecent(key))) continue;
    const startedIn = session;
    try {
      const response = await fetch(key, {cache: 'no-store'});
      // Signed out: the rest would only redirect too.
      if (response.status === 401 || response.redirected) return;
      await saveForUser(key, response, startedIn);
    } catch {
      return;
    }
  }
}

let nextRefresh = null;
function refreshSoon() {
  nextRefresh ??= sleep(REFRESH_DELAY_MS).then(() => {
    nextRefresh = null;
    return refresh();
  });
  return nextRefresh;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(ASSET_CACHE);
      await cache.addAll([...ASSETS, OFFLINE_PAGE]);
      // Pages need the files of the build they came from, so save them anew.
      await refresh();
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(PREFIX) && name !== ASSET_CACHE && name !== USER_CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'refresh') event.waitUntil(refresh({onlyOld: true}));
});

const assetPaths = new Set(ASSETS);

self.addEventListener('fetch', (event) => {
  const {request} = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    handleApi(event, url);
  } else if (request.method !== 'GET') {
    return;
  } else if (request.mode === 'navigate') {
    event.respondWith(openPage(event, url));
  } else if (assetPaths.has(url.pathname)) {
    event.respondWith(openAsset(request, url));
  } else if (
    url.pathname === REPORTS_PAGE &&
    request.headers.has('RSC') &&
    !request.headers.has('Next-Router-Prefetch')
  ) {
    event.waitUntil(saveReports());
  }
  // Anything else goes to the server as usual. When moving between pages
  // fails, Next.js loads the page in full instead, which openPage answers.
});

async function saveReports() {
  await sleep(REFRESH_DELAY_MS);
  const startedIn = session;
  await fetch(REPORTS_PAGE, {cache: 'no-store'})
    .then((response) => saveForUser(REPORTS_PAGE, response, startedIn))
    .catch(() => {});
}

async function openAsset(request, url) {
  const cache = await caches.open(ASSET_CACHE);
  return (await cache.match(url.pathname, {ignoreVary: true})) ?? fetch(request);
}

async function openPage(event, url) {
  const key = url.pathname + url.search;
  const isPage = PAGE_PATHS.has(url.pathname);
  const copy = isPage ? await savedForUser(key) : undefined;
  const startedIn = session;
  const unreachable = async () => {
    if (copy) return copy;
    // Without this exact view, the page as it opens by default.
    const fallback = url.pathname === '/' ? '/dashboard' : url.pathname;
    if (fallback !== key && (await savedForUser(fallback))) return Response.redirect(fallback);
    const assets = await caches.open(ASSET_CACHE);
    return (await assets.match(OFFLINE_PAGE, {ignoreVary: true})) ?? Response.error();
  };

  const load = fetch(event.request).then((response) => {
    if (isPage) event.waitUntil(saveForUser(key, response.clone(), startedIn).catch(() => {}));
    return response;
  });
  try {
    const response = await (copy
      ? Promise.race([load, sleep(PAGE_TIMEOUT_MS).then(() => copy)])
      : load);
    // A proxy answering for a server that's down.
    return response.status > 500 ? await unreachable() : response;
  } catch {
    return unreachable();
  }
}

/** What a request gets when the server can't be reached; forms show the error. */
function offlineAnswer() {
  return Response.json(
    {error: "You're offline. Try again once you're connected."},
    {status: 503},
  );
}

function handleApi(event, url) {
  const {request} = event;
  const {pathname} = url;

  if (pathname === '/api/auth/signout' || pathname.startsWith('/api/auth/callback/')) {
    if (request.method === 'POST') event.respondWith(changeUser(request));
    return;
  }
  // These handle a lost connection themselves.
  if (
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/mcp' ||
    (pathname.startsWith('/api/chat') && !pathname.startsWith('/api/chat/actions/'))
  ) {
    return;
  }

  if (request.method === 'GET') {
    event.respondWith(readApi(event, pathname));
    return;
  }
  const answer = fetch(request);
  event.respondWith(answer.catch(offlineAnswer));
  // An estimate changes nothing.
  if (pathname === '/api/food/estimate') return;
  event.waitUntil(
    answer.then(
      (response) => (response.ok ? refreshSoon() : undefined),
      () => {},
    ),
  );
}

async function readApi(event, pathname) {
  const isList = LISTS.includes(pathname);
  const startedIn = session;
  try {
    const response = await fetch(event.request);
    if (isList) {
      event.waitUntil(saveForUser(pathname, response.clone(), startedIn).catch(() => {}));
    }
    return response;
  } catch {
    return (isList && (await savedForUser(pathname))) || offlineAnswer();
  }
}

/** Signing in or out: nobody should see the last user's pages. */
async function changeUser(request) {
  const response = await fetch(request);
  session++;
  await caches.delete(USER_CACHE);
  return response;
}

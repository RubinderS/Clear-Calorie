// Writes public/sw.js after `next build`: the service worker with the list of
// files to save, which are only known once they're built.
import {createHash} from 'node:crypto';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import path from 'node:path';

const SOURCE = 'lib/offline/service-worker.js';
const ICONS = ['/icon', '/icon-192', '/icon-512', '/apple-icon', '/manifest.webmanifest'];

/** Every file under `folder`, as the URLs they're served at. */
async function urlsIn(folder, baseUrl) {
  const entries = await readdir(folder, {recursive: true, withFileTypes: true});
  return entries
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.map'))
    .map((entry) => {
      const file = path.relative(folder, path.join(entry.parentPath, entry.name));
      return encodeURI(`${baseUrl}/${file.split(path.sep).join('/')}`);
    })
    .sort();
}

const assets = [
  ...(await urlsIn('.next/static', '/_next/static')),
  ...(await urlsIn('public/audio', '/audio')),
  ...ICONS,
];
const source = await readFile(SOURCE, 'utf8');
const buildId = await readFile('.next/BUILD_ID', 'utf8');
const version = createHash('sha256')
  .update([buildId, source, ...assets].join('\n'))
  .digest('hex')
  .slice(0, 12);

const fill = (text, placeholder, value) => {
  if (!text.includes(placeholder)) throw new Error(`${SOURCE} has no ${placeholder}`);
  return text.replace(placeholder, () => value);
};
await writeFile(
  'public/sw.js',
  fill(
    fill(source, "'__VERSION__'", JSON.stringify(version)),
    "'__ASSETS__'",
    JSON.stringify(assets),
  ),
);
console.log(`Service worker ${version}: ${assets.length} files for offline use`);

import type {MetadataRoute} from 'next';
import {THEME_COLORS} from '@/lib/theme-colors';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Clear Calorie',
    short_name: 'Clear Calorie',
    description: 'Track calories, exercise, weight, and health goals.',
    start_url: '/dashboard',
    // Without an explicit scope, iOS limits the web app to the page it was added from.
    scope: '/',
    display: 'standalone',
    background_color: THEME_COLORS.light,
    icons: [
      {src: '/icon', sizes: '64x64', type: 'image/png'},
      {src: '/icon-192', sizes: '192x192', type: 'image/png', purpose: 'any'},
      {
        src: '/icon-192',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {src: '/icon-512', sizes: '512x512', type: 'image/png', purpose: 'any'},
      {
        src: '/icon-512',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

import type { MetadataRoute } from 'next';
import { APP } from '@/config/app';

/**
 * The web app manifest (FR-15, ADR-0026): what a phone needs to put the site on the home screen
 * with its own icon and open it without the browser's bars. Served as `/manifest.webmanifest`,
 * which is readable before signing in (it names the app and nothing else).
 *
 * There is no service worker: the app still needs a connection. Offline use is a later step.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP.name,
    short_name: 'ChordBase',
    description: APP.description,
    // Home when signed in; a signed-out phone is sent to sign in and comes back here.
    start_url: '/home',
    scope: '/',
    display: 'standalone',
    // The colour behind the icon while the app starts: the icon's own background.
    background_color: '#18181b',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // The same drawing is safe to crop to a circle or a rounded square (see scripts/make-icons.ts).
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

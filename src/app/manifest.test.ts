import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPublicPath } from '@/lib/auth/paths';
import manifest from './manifest';
import { metadata } from './layout';

const PUBLIC_DIR = path.join(process.cwd(), 'public');
const PNG_SIGNATURE = '89504e470d0a1a0a';

/** Width and height from a PNG file's header. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = fs.readFileSync(path.join(PUBLIC_DIR, file));
  expect(bytes.subarray(0, 8).toString('hex'), `${file} is a PNG`).toBe(PNG_SIGNATURE);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('web app manifest (FR-15, ADR-0026)', () => {
  const data = manifest();

  it('opens the app on Home, on its own, under its name', () => {
    expect(data.name).toBe('ChordBase Hub');
    expect(data.start_url).toBe('/home');
    expect(data.display).toBe('standalone');
  });

  it('names icons that exist and have the sizes it says', () => {
    const icons = data.icons ?? [];
    expect(icons.map((i) => i.sizes)).toEqual(['192x192', '512x512', '512x512']);
    for (const icon of icons) {
      const [width, height] = (icon.sizes ?? '').split('x').map(Number);
      expect(pngSize(icon.src.replace(/^\//, ''))).toEqual({ width, height });
      expect(icon.type).toBe('image/png');
    }
    expect(icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it('has the icons the page itself links to', () => {
    expect(pngSize('icon-32.png')).toEqual({ width: 32, height: 32 });
    expect(pngSize('apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
    const linked = JSON.stringify(metadata.icons);
    for (const file of ['icon-32.png', 'icon-192.png', 'apple-touch-icon.png']) {
      expect(linked).toContain(`/${file}`);
    }
  });

  it('adds no page that is readable without signing in', () => {
    // The manifest and the icons are files (the proxy lets every path with a dot through) and
    // hold the product's name and description only. The start page still needs a session.
    expect(isPublicPath('/home')).toBe(false);
    expect(Object.keys(data).sort()).toEqual([
      'background_color',
      'description',
      'display',
      'icons',
      'name',
      'scope',
      'short_name',
      'start_url',
      'theme_color',
    ]);
  });
});

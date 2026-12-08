import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** UX-4: the app is Daybook on the Home Screen, with the dot-arc icon. */
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'latin1');

function pngSize(p: string): [number, number] {
  const b = read(p);
  expect(b.slice(1, 4), `${p} is a PNG`).toBe('PNG');
  const u32 = (at: number) => [0, 1, 2, 3].reduce((n, i) => n * 256 + b.charCodeAt(at + i), 0);
  return [u32(16), u32(20)];
}

describe('Daybook name and icon (UX-4)', () => {
  it('is called Daybook on the Home Screen and in the browser', () => {
    const m = JSON.parse(read('public/manifest.webmanifest'));
    expect(m.name).toBe('Daybook');
    expect(m.short_name).toBe('Daybook');
    const html = read('index.html');
    expect(html).toContain('<title>Daybook</title>');
    expect(html).toContain('name="apple-mobile-web-app-title" content="Daybook"');
  });

  it('every icon the manifest names exists at its stated size', () => {
    const m = JSON.parse(read('public/manifest.webmanifest')) as { icons: { src: string; sizes: string }[] };
    for (const i of m.icons) {
      const [w, h] = i.sizes.split('x').map(Number);
      expect(pngSize(`public/${i.src}`)).toEqual([w, h]);
    }
    expect(pngSize('public/icons/apple-touch-icon.png')).toEqual([180, 180]);
  });

  it('the icon is the dot arc in Harbour Dawn', () => {
    const svg = read('public/icons/icon.svg');
    expect(svg).toBe(read('design/icons/daybook.svg'));
    expect(svg).toContain('#131824'); // Harbour Dawn background
    expect(svg).toContain('#f0ab7f'); // Harbour Dawn accent
  });
});

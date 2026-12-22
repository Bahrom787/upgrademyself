// Renders the PWA icons from the brand mark with headless Chrome.
// Usage: PW_CHROME_PATH=/usr/bin/google-chrome node scripts/make-icons.mjs
import { chromium } from '@playwright/test';

const mark = (inset) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">
  <rect width="64" height="64" fill="#070a14"/>
  <g transform="translate(32 32) scale(${inset}) translate(-32 -32)">
    <path d="M32 7 53.6 19.5v25L32 57 10.4 44.5v-25Z" fill="none" stroke="#4cc2ff" stroke-width="3"/>
    <path d="M32 19 43 25.5v13L32 45 21 38.5v-13Z" fill="#8b6cff"/>
  </g>
</svg>`;

// Maskable icons are cropped to a circle or squircle, so the mark stays inside the safe zone.
const ICONS = [
  { file: 'icon-192.png', size: 192, inset: 0.86 },
  { file: 'icon-512.png', size: 512, inset: 0.86 },
  { file: 'icon-maskable-512.png', size: 512, inset: 0.62 },
  { file: 'apple-touch-icon.png', size: 180, inset: 0.8 },
];

const browser = await chromium.launch(
  process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {},
);
for (const icon of ICONS) {
  const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
  await page.setContent(
    `<style>html,body{margin:0;height:100%}svg{display:block}</style>${mark(icon.inset)}`,
  );
  await page.screenshot({
    path: new URL(`../public/icons/${icon.file}`, import.meta.url).pathname,
  });
  await page.close();
}
await browser.close();

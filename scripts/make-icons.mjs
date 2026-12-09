// Renders the app icons (a small whiteboard with "abc") to PNG with Playwright.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { fileURLToPath } from 'node:url';

const out = (f) => fileURLToPath(new URL(`../icons/${f}`, import.meta.url));

const svg = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#2f6fde"/>
  <g transform="translate(${pad} ${pad}) scale(${(512 - pad * 2) / 512})">
    <rect x="56" y="110" width="400" height="270" rx="34" fill="#fff" stroke="#b8c2d6" stroke-width="18"/>
    <text x="256" y="292" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="150" fill="#1f4fbf">abc</text>
    <rect x="300" y="388" width="110" height="26" rx="13" fill="#ffc83d"/>
  </g>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
for (const [file, size, pad] of [
  ['icon-512.png', 512, 0],
  ['icon-192.png', 192, 0],
  ['icon-maskable-512.png', 512, 60],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg(pad)}`);
  await page.screenshot({ path: out(file) });
}
await browser.close();
console.log('icons written');

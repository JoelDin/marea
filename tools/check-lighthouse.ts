/**
 * Mobile Lighthouse against the built app in mock mode, so nothing is fetched from outside. Run after the build.
 * The map must be drawn, or its cost would be left out: with the graphics card where the browser can use it, else in
 * software, which is far slower than any phone. The line "Map drawn by" says which. With several cards, or when the
 * browser finds none, VK_DRIVER_FILES chooses the Vulkan driver.
 * Uses the browser that Playwright installed. Middle of three runs, because one run varies by several points.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';

const LIMITS = { performance: 85, accessibility: 95 } as const;
const RUNS = 3;

const FLAGS = [
  '--headless=new',
  '--use-angle=vulkan',
  '--enable-features=Vulkan',
  '--ignore-gpu-blocklist',
  '--enable-unsafe-swiftshader',
];
/** Who draws WebGL 2 in this browser, or null when nobody does. */
async function renderer(): Promise<string | null> {
  const browser = await chromium.launch({ args: FLAGS.slice(1) });
  try {
    const page = await browser.newPage();
    return await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
    });
  } finally {
    await browser.close();
  }
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() =>
        typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port')),
      );
    });
  });

const port = await freePort();
const url = `http://127.0.0.1:${port}/`;
const cache = await mkdtemp(join(tmpdir(), 'marea-lighthouse-'));
const server = spawn(process.execPath, ['apps/server/src/main.ts'], {
  cwd: join(import.meta.dirname, '..'),
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', MAREA_MODE: 'mock', MAREA_CACHE_DIR: cache },
  stdio: ['ignore', 'ignore', 'inherit'],
});
try {
  const ready = async (): Promise<boolean> => (await fetch(url).catch(() => null))?.ok === true;
  for (let i = 0; !(await ready()); i++) {
    if (i > 50 || server.exitCode !== null)
      throw new Error('The server did not answer. Run "npm run build" first.');
    await new Promise((r) => setTimeout(r, 200));
  }
  const drawnBy = await renderer();
  if (drawnBy === null) throw new Error('This browser cannot draw the map, so the result would not count.');
  console.log(`Map drawn by ${drawnBy}`);
  const runs: Record<keyof typeof LIMITS, number>[] = [];
  const failing = new Set<string>();
  for (let i = 0; i < RUNS; i++) {
    const chrome = await launch({ chromePath: chromium.executablePath(), chromeFlags: FLAGS });
    try {
      const result = await lighthouse(url, {
        port: chrome.port,
        logLevel: 'error',
        onlyCategories: Object.keys(LIMITS),
      });
      const score = (id: keyof typeof LIMITS) => Math.round((result?.lhr.categories[id]?.score ?? 0) * 100);
      for (const { id } of result?.lhr.categories['accessibility']?.auditRefs ?? []) {
        if (result?.lhr.audits[id]?.score === 0) failing.add(id);
      }
      runs.push({ performance: score('performance'), accessibility: score('accessibility') });
    } finally {
      chrome.kill();
    }
  }
  for (const id of ['performance', 'accessibility'] as const) {
    const values = runs.map((r) => r[id]).sort((a, b) => a - b);
    const middle = values[Math.floor(RUNS / 2)]!;
    const bad = middle < LIMITS[id];
    if (bad) process.exitCode = 1;
    console.log(
      `${bad ? 'LOW ' : 'ok  '}  ${middle} (needs ${LIMITS[id]})  ${id}, runs ${values.join(', ')}`,
    );
  }
  if (failing.size > 0) console.log(`Accessibility audits that fail: ${[...failing].join(', ')}`);
} finally {
  server.kill();
  await rm(cache, { recursive: true, force: true });
}

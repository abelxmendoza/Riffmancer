#!/usr/bin/env node
/**
 * Zero-dependency 1920x1080 frame renderer for Riffmancer trailer v3 (Antigravity).
 * Drives local Google Chrome (--headless=new) via native Node 24 WebSocket CDP.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHROME = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));

if (!CHROME) {
  console.error('Could not find Chrome/Chromium. Set CHROME_PATH.');
  process.exit(1);
}

const SCENES = [
  { id: 'hook', dur: 4.95 },
  { id: 'split', dur: 5.05 },
  { id: 'sing_key', dur: 6.05 },
  { id: 'learn_road', dur: 7.25 },
  { id: 'fret_genres', dur: 6.05 },
  { id: 'own_it', dur: 3.85 },
  { id: 'end', dur: 4.30 },
];

const outDir = process.argv[2];
const mode = process.argv[3] || '30';
const only = new Set(process.argv.slice(4));
if (!outDir) {
  console.error('Usage: node render.mjs <outDir> [fps|stills] [sceneId ...]');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const port = 9420 + Math.floor(Math.random() * 350);
const userDataDir = path.join(outDir, '.chrome-profile');
fs.mkdirSync(userDataDir, { recursive: true });

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userDataDir}`,
  '--window-size=1920,1080',
  '--hide-scrollbars',
  '--disable-gpu-sandbox',
  '--no-first-run',
  '--no-default-browser-check',
  '--force-device-scale-factor=1',
  '--allow-file-access-from-files',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

async function waitForTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for Chrome DevTools endpoint');
}

function connectCDP(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    ws.addEventListener('open', () => {
      const send = (method, params = {}) => new Promise((res, rej) => {
        const id = nextId++;
        pending.set(id, { res, rej });
        ws.send(JSON.stringify({ id, method, params }));
      });
      resolve({ ws, send });
    });
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(`${msg.error.code}: ${msg.error.message}`));
        else res(msg.result);
      }
    });
    ws.addEventListener('error', reject);
  });
}

try {
  const wsUrl = await waitForTarget();
  const { ws, send } = await connectCDP(wsUrl);

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false,
  });
  await send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 8, g: 14, b: 13, a: 1 },
  });

  await send('Page.navigate', { url: 'file://' + path.join(__dirname, 'trailer.html') });

  for (let i = 0; i < 60; i++) {
    const r = await send('Runtime.evaluate', { expression: 'window.__READY__ === true', returnByValue: true });
    if (r.result?.value === true) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  const evalAsync = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'Page eval failed');
    return r.result?.value;
  };

  for (const scene of SCENES.filter((s) => only.size === 0 || only.has(s.id))) {
    if (mode === 'stills') {
      for (const t of [0.25, 0.58, 0.85].map((f) => +(f * scene.dur).toFixed(2))) {
        await evalAsync(`window.renderAt(${JSON.stringify(scene.id)}, ${t})`);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(outDir, `${scene.id}-${t.toFixed(2)}.png`), Buffer.from(shot.data, 'base64'));
      }
      console.log('stills:', scene.id);
      continue;
    }

    const fps = Number(mode);
    const dir = path.join(outDir, scene.id);
    fs.mkdirSync(dir, { recursive: true });
    const total = Math.round(scene.dur * fps);
    for (let f = 0; f < total; f++) {
      await evalAsync(`window.renderAt(${JSON.stringify(scene.id)}, ${f / fps})`);
      const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
      fs.writeFileSync(path.join(dir, `${String(f).padStart(4, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
    }
    console.log(`rendered ${scene.id}: ${total} jpg frames`);
  }

  ws.close();
} finally {
  chrome.kill('SIGTERM');
  await new Promise((r) => { chrome.once('exit', r); setTimeout(r, 1500); });
  try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
}

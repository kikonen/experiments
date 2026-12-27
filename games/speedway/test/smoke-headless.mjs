// Headless smoke test (real time, CDP — no virtual-time RAF starvation).
// Boots the game with ?auto=1&autotest=1&autopilot=1&crash=1&aicrash=1 in
// headless Chrome, waits, then asserts: race reached the racing phase, the
// forced player AND AI crashes produced their crash/reset events, and no
// page errors.
// Also proves the pause flow: Esc opens the pause panel, Esc resumes, and
// the panel's quit button returns to the title screen.
// Saves a screenshot to tmp/sp-smoke.jpg and prints the last state log.
//
// Usage:  bin/serve 8123 &   (from the worktree root)
//         node games/speedway/test/smoke-headless.mjs [waitSeconds]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WAIT_S = Number(process.argv[2] || 12);
const PORT = Number(process.env.SMOKE_PORT || 9333);
const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:8123';
const CHROME = process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PAGE_URL =
    BASE + '/games/speedway/?auto=1&autotest=1&autopilot=1&crash=1&' +
    'aicrash=1';

const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
    '--remote-debugging-port=' + PORT,
    '--window-size=1280,720',
    '--user-data-dir=' + join(tmpdir(), 'sp-smoke-profile'),
    PAGE_URL,
], { stdio: 'ignore' });

async function waitTarget() {
    for (let i = 0; i < 60; i++) {
        try {
            const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
            const page = (await r.json()).find((t) => t.type === 'page');
            if (page) return page;
        } catch { /* not up yet */ }
        await new Promise((res) => setTimeout(res, 250));
    }
    throw new Error('chrome devtools endpoint never came up');
}

const target = await waitTarget();
const ws = new WebSocket(target.webSocketDebuggerUrl);
let nextId = 0;
const pending = new Map();
const errors = [];
const states = [];
const events = [];
let flameShot = false;

function noteText(type, text) {
    if (type === 'error') errors.push(text);
    if (text.startsWith('speedway:state ')) {
        try { states.push(JSON.parse(text.slice(15))); } catch { }
    }
    if (text.startsWith('speedway:event ')) {
        const name = text.slice(15);
        events.push(name);
        // deterministic FX frame: 0.6 s into the crash burn
        if (name === 'crash' && !flameShot) {
            flameShot = true;
            setTimeout(async () => {
                try {
                    const shot2 = await send('Page.captureScreenshot',
                        { format: 'jpeg', quality: 82 });
                    writeFileSync(new URL('../../../tmp/sp-crash.jpg',
                        import.meta.url),
                        Buffer.from(shot2.result.data, 'base64'));
                } catch { /* page gone */ }
            }, 600);
        }
    }
}

ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
        errors.push(msg.params.exceptionDetails.text || 'exception');
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
        const arg = msg.params.args && msg.params.args[0];
        const text = arg && typeof arg.value === 'string' ? arg.value : '';
        noteText(msg.params.type, text);
    }
    if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry;
        noteText(e.level, e.text);
    }
};

const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++nextId;
    pending.set(id, (msg) => msg.error ? rej(new Error(msg.error.message))
        : res(msg));
    ws.send(JSON.stringify({ id, method, params }));
});

await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('websocket failed'));
});
await send('Runtime.enable');
await send('Log.enable');
await new Promise((res) => setTimeout(res, WAIT_S * 1000));

const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
const png = Buffer.from(shot.result.data, 'base64');
writeFileSync(new URL('../../../tmp/sp-smoke.jpg', import.meta.url), png);

// Pause flow proof: Esc pauses (panel up, hud down), Esc resumes, then the
// pause panel's quit button returns to the title screen.
const escKey = "window.dispatchEvent(" +
    "new KeyboardEvent('keydown', { key: 'Escape' }))";
const uiExpr = 'JSON.stringify({' +
    " pause: !document.querySelector('.screen-pause').hidden," +
    " hud: !document.querySelector('.hud').hidden," +
    " title: !document.querySelector('.screen-title').hidden })";
const quitExpr = "[...document.querySelectorAll('.screen-pause button')]" +
    ".find((b) => b.textContent.includes('quit')).click()";
const settle = () => new Promise((res) => setTimeout(res, 300));
async function uiState() {
    const r = await send('Runtime.evaluate', {
        expression: uiExpr, returnByValue: true,
    });
    return JSON.parse(r.result.result.value);
}

await send('Runtime.evaluate', { expression: escKey });
await settle();
const paused = await uiState();
await send('Runtime.evaluate', { expression: escKey });
await settle();
const resumed = await uiState();
await send('Runtime.evaluate', { expression: escKey });
await settle();
await send('Runtime.evaluate', { expression: quitExpr });
await settle();
const quit = await uiState();

const pauseFails = [];
if (!(paused.pause && !paused.hud)) {
    pauseFails.push('Esc did not open the pause panel');
}
if (!(resumed.hud && !resumed.pause)) {
    pauseFails.push('Esc did not resume the race hud');
}
if (!(quit.title && !quit.pause && !quit.hud)) {
    pauseFails.push('quit button did not reach the title');
}
if (pauseFails.length) {
    console.error('SMOKE FAIL:', pauseFails.join('; '),
        JSON.stringify({ paused, resumed, quit }));
    process.exit(1);
}
console.log('pause flow: open / resume / quit-to-title proven');

ws.close();
chrome.kill();

const last = states[states.length - 1] || null;
const phases = [...new Set(states.map((s) => s.phase))];
console.log('states:', states.length, 'phases:', phases.join('->'));
console.log('events:', events.length ? events.join(',') : 'none');
console.log('last:', JSON.stringify(last));
console.log('errors:', errors.length ? errors : 'none');
console.log('screenshot: tmp/sp-smoke.jpg', png.length, 'bytes');
console.log('flame frame: tmp/sp-crash.jpg', flameShot ? 'captured' : 'MISSING');

const aiMoved = last && last.ai &&
    (Math.abs(last.ai.x - 64) > 4 || Math.abs(last.ai.z - 236) > 4);
if (!last || last.phase !== 'racing') {
    console.error('SMOKE FAIL: race never reached the racing phase');
    process.exit(1);
}
const need = ['cp', 'crash', 'crash-reset', 'ai-crash', 'ai-crash-reset'];
if (!need.every((e) => events.includes(e))) {
    console.error('SMOKE FAIL: crash chain missing:', need.filter(
        (e) => !events.includes(e)).join(','));
    process.exit(1);
}
if (errors.length) {
    console.error('SMOKE FAIL: page errors present');
    process.exit(1);
}
console.log(aiMoved ? 'SMOKE OK (AI moving, crash chain proven)'
    : 'SMOKE OK (AI idle — check driver)');
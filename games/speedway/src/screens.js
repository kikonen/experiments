import { CONFIG } from './config.js';
import { load, save } from './options.js';

const CAR_COLORS = [
    '#d23c2a', '#2a7bd2', '#3aa655', '#e8b52d', '#8a4fd3', '#e07b28',
];
const DIFFS = ['easy', 'normal', 'hard'];

function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
}

function btn(label, cls, onclick) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', onclick);
    return b;
}

function slider(min, max, step, value, oninput) {
    const s = el('input', 'range');
    s.type = 'range';
    s.min = min;
    s.max = max;
    s.step = step;
    s.value = value;
    s.addEventListener('input', () => oninput(parseFloat(s.value), s));
    return s;
}

function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '--:--.-';
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

export function mountScreens(hooks = {}) {
    const root = document.getElementById('overlay');
    const opts = load();
    let state = 'title';
    let optionsReturn = 'title';

    // --- title -----------------------------------------------------------
    const title = el('section', 'panel screen-title');
    title.append(
        el('h1', 'logo', 'SPEEDWAY'),
        el('p', 'tagline', 'classic top-down rally · three.js · c64 spirit'),
        el('p', 'prompt', 'click or press Enter'),
    );
    const controls = el('ul', 'controls');
    const rows = [
        ['arrows / wasd', 'drive & steer'],
        ['space', 'handbrake drift'],
        ['enter', 'start race'],
        ['esc', 'pause race / close options'],
    ];
    for (const [k, d] of rows) {
        const li = el('li');
        li.append(el('span', 'key', k), ' — ' + d);
        controls.append(li);
    }
    const titleBtns = el('div', 'btn-row');
    titleBtns.append(
        btn('start', 'primary', startRace),
        btn('options', '', () => openOptions('title')),
    );
    title.append(controls, titleBtns);

    // --- options ---------------------------------------------------------
    const optionsPanel = el('section', 'panel screen-options');
    optionsPanel.append(el('h2', 'panel-title', 'OPTIONS'));

    const lapsLabel = el('span', 'opt-val', String(opts.laps));
    const lapsRow = el('div', 'opt-row');
    lapsRow.append(
        el('span', 'opt-name', 'laps'),
        slider(CONFIG.lapsRange[0], CONFIG.lapsRange[1], 1, opts.laps, (v) => {
            opts.laps = v;
            lapsLabel.textContent = String(v);
            save(opts);
        }),
        lapsLabel,
    );
    optionsPanel.append(lapsRow);

    const diffBtns = DIFFS.map((name, i) =>
        btn(name, i === opts.difficulty ? 'active' : '', () => {
            opts.difficulty = i;
            save(opts);
            diffBtns.forEach((b, j) => b.classList.toggle('active', i === j));
        }));
    const diffRow = el('div', 'opt-row seg');
    diffRow.append(el('span', 'opt-name', 'difficulty'), ...diffBtns);
    optionsPanel.append(diffRow);

    const musicLabel = el('span', 'opt-val', Math.round(opts.music * 100) + '%');
    const musicRow = el('div', 'opt-row');
    musicRow.append(
        el('span', 'opt-name', 'music'),
        slider(0, 1, 0.05, opts.music, (v) => {
            opts.music = v;
            musicLabel.textContent = Math.round(v * 100) + '%';
            save(opts);
        }),
        musicLabel,
    );
    optionsPanel.append(musicRow);

    const sfxLabel = el('span', 'opt-val', Math.round(opts.sfx * 100) + '%');
    const sfxRow = el('div', 'opt-row');
    sfxRow.append(
        el('span', 'opt-name', 'sfx'),
        slider(0, 1, 0.05, opts.sfx, (v) => {
            opts.sfx = v;
            sfxLabel.textContent = Math.round(v * 100) + '%';
            save(opts);
        }),
        sfxLabel,
    );
    optionsPanel.append(sfxRow);

    const swatchRow = el('div', 'opt-row');
    const swatches = CAR_COLORS.map((c) => {
        const b = el('button', 'swatch' + (c === opts.carColor ? ' active' : ''));
        b.type = 'button';
        b.style.background = c;
        b.setAttribute('aria-label', 'car color ' + c);
        b.addEventListener('click', () => {
            opts.carColor = c;
            save(opts);
            swatches.forEach((s) => s.classList.remove('active'));
            b.classList.add('active');
        });
        return b;
    });
    const swatchWrap = el('span', 'swatches');
    swatchWrap.append(...swatches);
    swatchRow.append(el('span', 'opt-name', 'car'), swatchWrap);
    optionsPanel.append(swatchRow);

    const optBtns = el('div', 'btn-row');
    optBtns.append(btn('back', 'primary', () => show(optionsReturn || 'title')));
    optionsPanel.append(optBtns);

    // --- finish ----------------------------------------------------------
    const finish = el('section', 'panel screen-finish');
    const finishTitle = el('h2', 'panel-title', '');
    const finishTime = el('p', 'finish-time', '');
    const finishBtns = el('div', 'btn-row');
    finishBtns.append(
        btn('restart', 'primary', () => hooks.onRestart && hooks.onRestart()),
        btn('menu', '', () => hooks.onQuit && hooks.onQuit()),
    );
    finish.append(finishTitle, finishTime, finishBtns);

    // --- pause -----------------------------------------------------------
    const pausePanel = el('section', 'panel screen-pause');
    pausePanel.append(el('h2', 'panel-title', 'PAUSED'));
    const pauseBtns = el('div', 'btn-row');
    pauseBtns.append(
        btn('resume', 'primary', () => resumeRace()),
        btn('quit to menu', '', () => hooks.onQuit && hooks.onQuit()),
    );
    pausePanel.append(
        pauseBtns, el('p', 'prompt', 'esc resumes'),
    );

    // --- race hud ----------------------------------------------------------
    const hud = el('div', 'hud');
    hud.hidden = true;
    const lapEl = el('div', 'hud-item hud-lap', '');
    const posEl = el('div', 'hud-item hud-pos', '');
    const speedEl = el('div', 'hud-item hud-speed', '');
    const dmgEl = el('div', 'hud-item hud-damage');
    const dmgFill = el('div', 'dmg-fill');
    const dmgTrack = el('div', 'dmg-track');
    dmgTrack.append(dmgFill);
    dmgEl.append(el('span', 'hud-label', 'damage'), dmgTrack);
    hud.append(lapEl, posEl, speedEl, dmgEl);

    const countdown = el('div', 'countdown');
    countdown.hidden = true;

    const notice = el('div', 'notice');
    notice.hidden = true;
    let noticeTimer = null;

    root.append(title, optionsPanel, finish, pausePanel, hud, countdown, notice);

    // --- api -----------------------------------------------------------
    function show(name) {
        state = name;
        title.hidden = name !== 'title';
        optionsPanel.hidden = name !== 'options';
        finish.hidden = name !== 'finish';
        pausePanel.hidden = name !== 'pause';
        hud.hidden = name !== 'race';
        if (name !== 'race') {
            setCountdown(null);
            notice.hidden = true;
        }
    }

    function openOptions(from) {
        optionsReturn = from;
        show('options');
    }

    function startRace() {
        hooks.onStart && hooks.onStart(opts);
    }

    function pauseRace() {
        if (state !== 'race') return;
        hooks.onPause && hooks.onPause();
        show('pause');
    }

    function resumeRace() {
        if (state !== 'pause') return;
        show('race');
        hooks.onResume && hooks.onResume();
    }

    function setHud(h = {}) {
        const { lap, laps, speed, damage, pos, of } = h;
        if (lap !== undefined) lapEl.textContent = 'LAP ' + lap + '/' + laps;
        if (pos !== undefined) posEl.textContent = 'POS ' + pos + '/' + of;
        if (speed !== undefined) {
            speedEl.textContent = Math.round(speed) + ' km/h';
        }
        if (damage !== undefined) {
            const d = Math.max(0, Math.min(1, damage));
            dmgFill.style.width = (d * 100).toFixed(0) + '%';
            dmgFill.style.background = 'hsl(' + Math.round(120 * (1 - d)) + ',80%,45%)';
        }
    }

    function setCountdown(text) {
        countdown.textContent = text || '';
        countdown.hidden = !text;
    }

    function setNotice(text, seconds = 2.5) {
        clearTimeout(noticeTimer);
        notice.textContent = text;
        notice.hidden = false;
        noticeTimer = setTimeout(() => {
            notice.hidden = true;
        }, seconds * 1000);
    }

    function showFinish(r = {}) {
        finishTitle.textContent = r.won ? 'YOU WIN!' : 'RACE OVER';
        finishTitle.classList.toggle('won', !!r.won);
        finishTime.textContent = 'time ' + formatTime(r.time);
        show('finish');
    }

    // --- keys & first gesture ------------------------------------------
    function onKeyDown(e) {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'Enter' && state === 'title') {
            if (e.target.closest && e.target.closest('button')) return;
            e.preventDefault();
            startRace();
        } else if (e.key === 'Escape' && state === 'race') {
            pauseRace();
        } else if (e.key === 'Escape' && state === 'pause') {
            resumeRace();
        } else if (e.key === 'Escape' && state === 'options') {
            show(optionsReturn || 'title');
        }
    }

    function onPointerDown(e) {
        if (state !== 'title') return;
        if (e.target.closest && e.target.closest('button')) return;
        startRace();
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);

    return {
        show,
        setHud,
        setCountdown,
        setNotice,
        showFinish,
        options: opts,
        dispose() {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('pointerdown', onPointerDown);
            clearTimeout(noticeTimer);
        },
    };
}

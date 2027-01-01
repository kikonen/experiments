import { CONFIG } from './config.js';
import { load, save } from './options.js';
import { VERSION } from '../version.js';

const TRACKS = [
    ['track1', 'Sandpit Ring'],
    ['track2', 'Overpass Eight'],
    ['track3', 'Gravel Ridge'],
];
const CAR_COLORS = [
    '#d23c2a', '#2a7bd2', '#3aa655', '#e8b52d', '#8a4fd3', '#e07b28',
];
const DIFFS = ['easy', 'normal', 'hard'];
const CONFETTI_COLORS = [
    '#e8b52d', '#d23c2a', '#2a7bd2', '#3aa655', '#d8e0d8', '#e07b28',
];

// Side-view car for the HUD behind-mark; the body picks up the car colour.
// The svg carries explicit width/height: a viewBox-only svg collapses to
// zero width inside the shrink-to-fit flex row. The wheels are outlined
// so they still read against the dark HUD panel.
const CAR_GLYPH = [
    '<svg class="car-glyph" viewBox="0 0 26 13" width="34" height="17"',
    ' aria-hidden="true">',
    '<path fill="currentColor" d="M2 6h4l3-4h8l3 4h4v4H2z"/>',
    '<circle cx="7.5" cy="10.5" r="2.4" fill="#0c0f12"',
    ' stroke="#d8e0d8" stroke-width="1.1"/>',
    '<circle cx="19" cy="10.5" r="2.4" fill="#0c0f12"',
    ' stroke="#d8e0d8" stroke-width="1.1"/>',
    '</svg>',
].join('');

const SPLASH_COLORS = {
    sky: '#161c22', road: '#1b2229', edge: '#2a343c', ink: '#d8e0d8',
    dim: '#8a968a', accent: '#e8b52d', dark: '#0c0f12', red: '#d23c2a',
};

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

// chunky inline-SVG rally scene for the title: low sun, road, checkers, car
function splashSvg() {
    const c = SPLASH_COLORS;
    const parts = [];
    parts.push('<svg viewBox="0 0 300 96" role="img" ' +
        'aria-label="rally car on a road under a low sun, checkered band">');
    for (const [sx, sy] of [[18, 12], [58, 6], [132, 10], [226, 8], [272, 18]]) {
        parts.push('<rect x="' + sx + '" y="' + sy +
            '" width="2" height="2" fill="' + c.dim + '"/>');
    }
    parts.push('<rect x="28" y="34" width="3" height="58" fill="' + c.dim + '"/>');
    parts.push('<polygon points="31,34 55,41 31,48" fill="' + c.accent + '"/>');
    parts.push('<circle cx="150" cy="58" r="30" fill="' + c.accent + '"/>');
    for (let y = 40; y <= 56; y += 8) {
        parts.push('<rect x="112" y="' + y + '" width="76" height="3" ' +
            'fill="' + c.sky + '"/>');
    }
    parts.push('<rect x="0" y="56" width="300" height="40" fill="' +
        c.road + '"/>');
    parts.push('<rect x="0" y="56" width="300" height="2" fill="' +
        c.edge + '"/>');
    for (let x = 8; x < 300; x += 44) {
        if (x + 16 > 186 && x < 206) continue; // keep the band clear
        parts.push('<rect x="' + x + '" y="76" width="16" height="3" ' +
            'fill="' + c.dim + '"/>');
    }
    for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 2; col++) {
            const fill = (row + col) % 2 === 0 ? c.ink : c.dark;
            parts.push('<rect x="' + (191 + col * 5) + '" y="' +
                (56 + row * 5) + '" width="5" height="5" fill="' +
                fill + '"/>');
        }
    }
    parts.push('<rect x="46" y="83" width="80" height="3" fill="' +
        c.dark + '"/>');
    parts.push('<rect x="50" y="68" width="72" height="11" fill="' +
        c.red + '"/>');
    parts.push('<rect x="66" y="60" width="34" height="8" fill="' +
        c.red + '"/>');
    parts.push('<rect x="70" y="62" width="11" height="5" fill="' +
        c.sky + '"/>');
    parts.push('<rect x="86" y="62" width="11" height="5" fill="' +
        c.sky + '"/>');
    parts.push('<rect x="76" y="56" width="12" height="4" fill="' +
        c.dark + '"/>');
    parts.push('<rect x="120" y="70" width="3" height="4" fill="' +
        c.accent + '"/>');
    for (const wx of [64, 108]) {
        parts.push('<circle cx="' + wx + '" cy="80" r="7" fill="' +
            c.dark + '"/>');
        parts.push('<circle cx="' + wx + '" cy="80" r="2.5" fill="' +
            c.dim + '"/>');
    }
    parts.push('</svg>');
    return parts.join('');
}

export function mountScreens(hooks = {}) {
    const root = document.getElementById('overlay');
    const opts = load();
    let state = 'title';
    let optionsReturn = 'title';
    const reduceMotion = !!(window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    // --- title -----------------------------------------------------------
    const title = el('section', 'panel screen-title');
    const splash = el('div', 'splash');
    const photo = el('img', 'splash-photo');
    photo.src = 'speedway-preview.jpg';
    photo.alt = 'red rally car drifting through a gravel corner';
    photo.addEventListener('error', () => {
        const svg = document.createElement('div');
        svg.innerHTML = splashSvg();
        photo.replaceWith(svg.firstElementChild);
    }, { once: true });
    const splashOverlay = el('div', 'splash-overlay');
    splashOverlay.append(
        el('h1', 'logo', 'SPEEDWAY'),
        el('p', 'tagline', 'classic top-down rally · three.js · c64 spirit'),
    );
    splash.append(photo, splashOverlay);
    title.append(
        splash,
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
    title.append(controls, titleBtns, el('p', 'version', 'v' + VERSION));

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

    const trackBtns = TRACKS.map(([id, label]) =>
        btn(label, id === opts.track ? 'active' : '', () => {
            opts.track = id;
            save(opts);
            trackBtns.forEach((b, j) =>
                b.classList.toggle('active', TRACKS[j][0] === id));
        }));
    const trackRow = el('div', 'opt-row seg');
    trackRow.append(el('span', 'opt-name', 'track'), ...trackBtns);
    optionsPanel.append(trackRow);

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
    const podium = el('div', 'podium');
    const podHi = el('div', 'podium-block pod-hi');
    const podLo = el('div', 'podium-block pod-lo');
    const chipHi = el('span', 'chip chip-1');
    const chipLo = el('span', 'chip chip-2');
    podHi.append(chipHi, el('div', 'pod-num', '1st'));
    podLo.append(chipLo, el('div', 'pod-num', '2nd'));
    podium.append(podHi, podLo);
    const statTime = el('span', 'stat-val', '');
    const statBest = el('span', 'stat-val', '');
    const statPos = el('span', 'stat-val', '');
    function statRow(name, val) {
        const row = el('div', 'stat');
        row.append(el('span', 'stat-name', name), val);
        return row;
    }
    const stats = el('div', 'finish-stats');
    stats.append(
        statRow('time', statTime),
        statRow('best lap', statBest),
        statRow('position', statPos),
    );
    const confetti = el('div', 'confetti');
    confetti.setAttribute('aria-hidden', 'true');
    const finishBtns = el('div', 'btn-row');
    finishBtns.append(
        btn('restart', 'primary', () => hooks.onRestart && hooks.onRestart()),
        btn('menu', '', () => hooks.onQuit && hooks.onQuit()),
    );
    finish.append(finishTitle, podium, stats, confetti, finishBtns);
    let confettiTimer = null;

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
    // Explains a teleport: the gap rule pulls a car back off-screen.
    const carMark = el('div', 'hud-item hud-car');
    carMark.hidden = true;
    carMark.innerHTML = CAR_GLYPH + '<span class="car-mark-text">behind</span>';
    let carMarkTimer = null;
    hud.append(lapEl, posEl, speedEl, dmgEl, carMark);

    const countdown = el('div', 'countdown');
    countdown.hidden = true;

    const notice = el('div', 'notice');
    notice.hidden = true;
    let noticeTimer = null;

    // --- lap popup -------------------------------------------------------
    const lapPop = el('div', 'lap-pop');
    lapPop.hidden = true;
    const lapPennant = el('div', 'lap-pennant');
    const lapPole = el('div', 'lap-pole');
    lapPole.append(lapPennant);
    const lapText = el('div', 'lap-text', '');
    const lapFinal = el('div', 'lap-final', 'FINAL LAP!');
    lapFinal.hidden = true;
    const lapLabel = el('div', 'lap-label');
    lapLabel.append(lapText, lapFinal);
    lapPop.append(lapPole, lapLabel);
    let lapTimer = null;

    root.append(
        title, optionsPanel, finish, pausePanel, hud, countdown, notice, lapPop,
    );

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
            clearTimeout(lapTimer);
            lapPop.hidden = true;
            clearTimeout(carMarkTimer);
            carMark.hidden = true;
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

    function setCarMark(color, seconds = 2.5) {
        clearTimeout(carMarkTimer);
        carMark.style.color = color || '#d8e0d8';
        carMark.hidden = false;
        carMarkTimer = setTimeout(() => {
            carMark.hidden = true;
        }, seconds * 1000);
    }

    function showLap(l = {}) {
        clearTimeout(lapTimer);
        const isFinal = !!l.final;
        lapPop.classList.toggle('final', isFinal);
        lapPennant.classList.toggle('checkered', isFinal);
        lapFinal.hidden = !isFinal;
        lapText.textContent = 'LAP ' + l.lap + '/' + l.laps;
        lapPop.hidden = false;
        lapTimer = setTimeout(() => {
            lapPop.hidden = true;
        }, 1800);
    }

    function launchConfetti() {
        clearTimeout(confettiTimer);
        confetti.textContent = '';
        if (reduceMotion) return;
        for (let i = 0; i < 36; i++) {
            const s = el('span', 'confetto');
            s.style.left = (Math.random() * 100).toFixed(1) + '%';
            s.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
            s.style.animationDelay = (Math.random() * 0.5).toFixed(2) + 's';
            s.style.animationDuration = (1.5 + Math.random() * 0.5).toFixed(2) + 's';
            confetti.append(s);
        }
        // clear just after the longest piece lands, so the shower stops
        confettiTimer = setTimeout(() => {
            confetti.textContent = '';
        }, 2600);
    }

    function showFinish(r = {}) {
        const won = !!r.won;
        finishTitle.textContent = won ? 'YOU WIN!' : 'RACE OVER';
        finishTitle.classList.toggle('won', won);
        // the chip matching pos stands on the taller block
        chipHi.className = 'chip ' + (r.pos === 2 ? 'chip-2' : 'chip-1');
        chipLo.className = 'chip ' + (r.pos === 2 ? 'chip-1' : 'chip-2');
        statTime.textContent = formatTime(r.time);
        statBest.textContent = formatTime(r.bestLap);
        statPos.textContent = r.pos != null && r.of != null
            ? 'P' + r.pos + ' of ' + r.of
            : '--';
        show('finish');
        if (won) launchConfetti();
        else {
            clearTimeout(confettiTimer);
            confetti.textContent = '';
        }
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
        setCarMark,
        showLap,
        showFinish,
        options: opts,
        dispose() {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('pointerdown', onPointerDown);
            clearTimeout(noticeTimer);
            clearTimeout(lapTimer);
            clearTimeout(confettiTimer);
            clearTimeout(carMarkTimer);
        },
    };
}
const svg   = document.getElementById('dance');
const parts = ['background.svg', 'lights.svg', 'dancer.svg'];

async function loadParts() {
    for (const src of parts) {
        const holder = svg.querySelector(`[data-src="${src}"]`);
        const res = await fetch(src);
        if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`);
        const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
        const err = doc.querySelector('parsererror');
        if (err) throw new Error(`${src}: ${err.textContent}`);
        for (const node of [...doc.documentElement.childNodes])
            holder.appendChild(document.importNode(node, true));
    }
}

function initControls() {
    const btn   = document.getElementById('toggle');
    const label = document.getElementById('speed');
    const timed = [...svg.querySelectorAll('animate, animateTransform')];

    const baseDur = new Map(), baseBegin = new Map();
    for (const el of timed) {
        const d = el.getAttribute('dur'), b = el.getAttribute('begin');
        if (d != null) baseDur.set(el, parseFloat(d));
        if (b != null && /\d/.test(b)) baseBegin.set(el, parseFloat(b));
    }

    let speed = 1;
    function setSpeed(s) {
        speed = Math.min(3, Math.max(0.25, Math.round(s * 100) / 100));
        for (const el of timed) {
            const d = baseDur.get(el);
            if (d != null) el.setAttribute('dur', (d / speed).toFixed(3) + 's');
            const b = baseBegin.get(el);
            if (b != null) el.setAttribute('begin', (b / speed).toFixed(3) + 's');
        }
        label.textContent = speed.toFixed(2) + '×';
    }

    let playing = true;
    function setPlaying(on) {
        playing = on;
        on ? svg.unpauseAnimations() : svg.pauseAnimations();
        btn.textContent = on ? 'pause' : 'play';
    }

    const restart = () => svg.setCurrentTime(0);

    const full = () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
    };

    btn.onclick        = () => setPlaying(!playing);
    document.getElementById('restart').onclick  = restart;
    document.getElementById('slower').onclick   = () => setSpeed(speed / 1.25);
    document.getElementById('faster').onclick   = () => setSpeed(speed * 1.25);
    document.getElementById('full').onclick     = full;

    addEventListener('keydown', e => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const k = e.key.toLowerCase();
        if (k === ' ' || k === 'spacebar') { e.preventDefault(); setPlaying(!playing); }
        else if (k === 'r') restart();
        else if (k === 'f') full();
        else if (k === '+' || k === '=') setSpeed(speed * 1.25);
        else if (k === '-' || k === '_') setSpeed(speed / 1.25);
    });
}

loadParts()
    .then(initControls)
    .catch(err => console.error(
        'dance: could not load svg parts (fetch needs http, file:// is blocked) — ' +
        'run e.g. "python -m http.server" in this directory', err));
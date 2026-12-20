import { createStage } from './stage3d.js';
import { createDancer } from './dancer3d.js';
import { createMusic } from './music3d.js';

window.__dance3dBooted = true;

const overlay = document.getElementById('overlay');

try {
    main();
} catch (err) {
    console.error('dance3d:', err);
    if (overlay) overlay.innerHTML = '<span>could not start the 3d scene: ' + err.message + '</span>';
}

function main() {
    const stage  = createStage();
    const dancer = createDancer();
    const music  = createMusic({ bpm: 100 });

    const host = document.getElementById('stage');
    stage.scene.add(dancer.group);
    host.appendChild(stage.renderer.domElement);
    stage.resize();

    let last = performance.now();
    function frame(now) {
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        const beat = music.getBeat();
        stage.update(beat, dt);
        dancer.update(beat);
        stage.render();
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    const toggle     = document.getElementById('toggle');
    const speedLabel = document.getElementById('speed');

    let speed = 1;
    function setSpeed(s) {
        speed = Math.min(3, Math.max(0.25, Math.round(s * 100) / 100));
        music.setSpeed(speed);
        speedLabel.textContent = speed.toFixed(2) + '×';
    }

    let playing = true;
    function setPlaying(on) {
        playing = on;
        music.setPlaying(on);
        toggle.textContent = on ? 'pause' : 'play';
    }

    const restart = () => music.restart();

    const full = () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
    };

    let soundOn = false;
    function enableSound() {
        if (soundOn) return;
        soundOn = true;
        music.start();
        if (overlay) overlay.classList.add('hidden');
    }

    document.getElementById('sound')?.addEventListener('click', enableSound);
    addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        if (!e.target.closest('footer')) enableSound();
    });

    toggle.onclick        = () => setPlaying(!playing);
    document.getElementById('restart').onclick = restart;
    document.getElementById('slower').onclick  = () => setSpeed(speed / 1.25);
    document.getElementById('faster').onclick  = () => setSpeed(speed * 1.25);
    document.getElementById('full').onclick    = full;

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
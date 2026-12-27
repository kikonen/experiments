import { createGame } from './game.js';
import { mountScreens } from './screens.js';
import { load } from './options.js';

window.__speedwayBooted = true;

const overlay = document.getElementById('overlay');

try {
    main();
} catch (err) {
    console.error('speedway:', err);
    bootError(err);
}

function bootError(err) {
    if (!overlay) return;
    overlay.textContent = '';
    const box = document.createElement('div');
    box.className = 'panel panel-error';
    const msg = document.createElement('p');
    msg.textContent = 'could not start speedway: ' +
        (err && err.message ? err.message : String(err));
    box.append(msg);
    overlay.append(box);
}

function main() {
    const canvas = document.getElementById('game');
    const opts = load();
    let game = null;

    const screens = mountScreens({
        onStart(next) {
            Object.assign(opts, next || {});
            if (!game) {
                game = createGame({ canvas, options: opts, hooks: screens });
            }
            game.startRace(opts);
            screens.show('race');
        },
        onRestart() {
            if (!game) return;
            game.startRace(opts);
            screens.show('race');
        },
        onQuit() {
            if (game) game.stop();
            screens.show('title');
        },
        onPause() {
            if (game) game.pause();
        },
        onResume() {
            if (game) game.resume();
        },
    });

    screens.show('title');

    // Test seam: ?auto=1 starts the race via the real Enter binding.
    if (new URLSearchParams(location.search).has('auto')) {
        setTimeout(() => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        }, 400);
    }
}
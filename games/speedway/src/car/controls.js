// Keyboard controls. Touch input intentionally skipped for now (see report).
import { CONFIG } from '../config.js';

const KEYMAP = {
    ArrowUp: 'throttle', KeyW: 'throttle',
    ArrowDown: 'brake', KeyS: 'brake',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'handbrake',
};
const PREVENT = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
]);

export function createControls() {
    const ctrl = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    const keys = new Set();

    function sync() {
        ctrl.throttle = keys.has('throttle') ? 1 : 0;
        ctrl.brake = keys.has('brake') ? 1 : 0;
        ctrl.handbrake = keys.has('handbrake');
    }
    function onKeyDown(e) {
        const k = KEYMAP[e.code];
        if (!k) return;
        if (PREVENT.has(e.code)) e.preventDefault();
        keys.add(k);
        sync();
    }
    function onKeyUp(e) {
        const k = KEYMAP[e.code];
        keys.delete(k);
        sync();
    }
    function onBlur() {
        keys.clear();
        sync();
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    function update(dt) {
        const target = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
        const rate = CONFIG.physics.steerSpeed * (target === 0 ? 1.4 : 1);
        const step = rate * Math.min(Math.max(dt, 0), 0.1);
        if (ctrl.steer < target) ctrl.steer = Math.min(target, ctrl.steer + step);
        else if (ctrl.steer > target) ctrl.steer = Math.max(target, ctrl.steer - step);
    }
    return {
        ctrl,
        update,
        dispose() {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', onBlur);
            keys.clear();
            sync();
        },
    };
}
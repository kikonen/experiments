// Damage model: hit() accumulates 0..1, step() eases smoke and mirrors
// v.damage. Burned cars get no engine power (game.js enforces via wiring).
import { CONFIG } from '../config.js';

export function createDamage() {
    const D = {
        state: { value: 0, smoke: 0, burned: false },

        hit(severity) {
            const s = Math.min(Math.max(severity || 0, 0), 1);
            D.state.value = Math.min(1, D.state.value + s);
        },

        step(dt, v) {
            const { smokeAt, burnAt } = CONFIG.damage;
            const value = D.state.value;
            const target = value <= smokeAt
                ? 0
                : Math.min(1, (value - smokeAt) / (burnAt - smokeAt));
            const k = Math.min(1, Math.max(dt, 0) * 1.5);
            D.state.smoke += (target - D.state.smoke) * k;
            D.state.burned = value >= burnAt;
            if (v) v.damage = value;
        },

        reset() {
            D.state.value = 0;
            D.state.smoke = 0;
            D.state.burned = false;
        },
    };
    return D;
}
const KEY = 'speedway.opts';

export const DEFAULTS = {
    laps: 3,
    difficulty: 1,
    track: 'track2',
    music: 0.7,
    sfx: 0.8,
    carColor: '#d23c2a',
};

export function load() {
    try {
        const raw = localStorage.getItem(KEY);
        const saved = raw ? JSON.parse(raw) : {};
        return { ...DEFAULTS, ...saved };
    } catch (_err) {
        return { ...DEFAULTS };
    }
}

export function save(opts) {
    try {
        localStorage.setItem(KEY, JSON.stringify(opts));
    } catch (_err) {
        // storage unavailable (private mode, quota) — run without persistence
    }
}
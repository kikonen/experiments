// Race state machine: countdown, ordered checkpoints, laps, positions,
// finish. Pure module — no three.js, no DOM. game.js freezes driving while
// state.phase === 'countdown' and consumes the event list.
//
// Events: { type: 'countdown', n }        n = 2, 1, 0 ('GO!')
//         { type: 'cp', car, cp }         car passed checkpoint index cp
//         { type: 'lap', car, lap }       car index completed a lap
//         { type: 'finish', car, time }   car index finished the race
// state.lapTimes[i] holds per-lap seconds for car i (best-lap stats).
import { elevAt } from '../track/tilemap.js';

const CP_RADIUS = 8; // meters, per architecture.md

export function createRace(track, opts = {}) {
    const laps = opts.laps || track.laps || 3;
    const cps = track.checkpoints.map((c) => ({
        x: c.x * track.tileSize,
        z: c.y * track.tileSize,
        h: c.h || 0,
    }));
    const last = cps.length - 1;
    const r2 = CP_RADIUS * CP_RADIUS;

    let cars = [];
    let phase = 'countdown';
    let countdown = 3;
    let time = 0;
    let order = [];

    const R = {
        state: null,

        reset(carList) {
            cars = carList.map((c) => ({
                car: c, lap: 0, cp: 0, lapAt: 0, lapTimes: [],
            }));
            phase = 'countdown';
            countdown = 3;
            time = 0;
            order = cars.map((_, i) => i);
            R.state = {
                phase, countdown, time, laps,
                order: order.slice(),
                lapsDone: cars.map(() => 0),
                lapTimes: cars.map(() => []),
            };
            return R.state;
        },

        update(dt) {
            const ev = [];
            const s = R.state;
            if (phase === 'finished') return ev;

            if (phase === 'countdown') {
                const prev = Math.ceil(Math.max(countdown, 0));
                countdown -= dt;
                const now = Math.ceil(Math.max(countdown, 0));
                if (now < prev && now >= 0) {
                    ev.push({ type: 'countdown', n: now });
                }
                if (countdown <= 0) {
                    phase = 'racing';
                    s.phase = 'racing';
                }
                s.countdown = Math.max(countdown, 0);
                return ev;
            }

            s.lapTimes = cars.map((c) => c.lapTimes);
            time += dt;
            s.time = time;

            for (let i = 0; i < cars.length; i++) {
                const c = cars[i];
                const cp = cps[c.cp];
                const dx = c.car.v.x - cp.x;
                const dz = c.car.v.z - cp.z;
                if (dx * dx + dz * dz > r2) continue;
                // Layer gate: the car's OWN level decides, so a ground car
                // crossing beneath a deck cp still captures it while a car
                // on the deck does not. A car without h reads the topmost.
                const carH = Number.isFinite(c.car.v.h)
                    ? c.car.v.h : elevAt(track, c.car.v.x, c.car.v.z);
                if (Math.abs(carH - cp.h) >= 3) {
                    continue;
                }
                ev.push({ type: 'cp', car: i, cp: c.cp });
                c.cp++;
                if (c.cp <= last) continue;
                c.cp = 0;
                c.lap++;
                c.lapTimes.push(time - c.lapAt);
                c.lapAt = time;
                ev.push({ type: 'lap', car: i, lap: c.lap });
                if (c.lap >= laps) {
                    phase = 'finished';
                    s.phase = 'finished';
                    ev.push({ type: 'finish', car: i, time });
                }
            }
            s.lapsDone = cars.map((c) => c.lap);

            order = cars.map((_, i) => i).sort((a, b) => {
                const ca = cars[a];
                const cb = cars[b];
                if (ca.lap !== cb.lap) return cb.lap - ca.lap;
                if (ca.cp !== cb.cp) return cb.cp - ca.cp;
                return distToNext(ca) - distToNext(cb);
            });
            s.order = order.slice();
            return ev;
        },
    };

    function distToNext(c) {
        const cp = cps[c.cp];
        const dx = c.car.v.x - cp.x;
        const dz = c.car.v.z - cp.z;
        return Math.sqrt(dx * dx + dz * dz);
    }

    return R;
}

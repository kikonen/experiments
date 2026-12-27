import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register('../test/three-stub-hook.mjs', import.meta.url);
const { loadTrack, solidAt, solidPropAt, gripAt } =
    await import('../src/track/tilemap.js');
const { createVehicle, stepVehicle } = await import('../src/car/vehicle.js');
const { createAIDriver } = await import('../src/ai/driver.js');
const json = JSON.parse(readFileSync(new URL('../src/track/track1.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const ts = track.tileSize;
const DT = 1 / 120;
const v = createVehicle(track.start.x * ts, track.start.y * ts, track.start.heading);
const d = createAIDriver(track, { difficulty: 2 });
let stuck = 0;
for (let s = 0; s < 90 * 120; s++) {
    const ctrl = d.ctrlFor(v, DT, []);
    const px = v.x, pz = v.z;
    stepVehicle(v, ctrl, DT, gripAt(track, v.x, v.z));
    if (solidAt(track, v.x, v.z) || solidPropAt(track, v.x, v.z)) {
        v.x = px; v.z = pz; v.vx *= -0.3; v.vz *= -0.3;
    }
    if (v.speed < 1) stuck++;
    if (s % 600 === 0) {
        console.log(`t=${(s * DT).toFixed(1)} pos=(${v.x.toFixed(0)},${v.z.toFixed(0)}) `
            + `spd=${v.speed.toFixed(1)} hdg=${v.heading.toFixed(2)} `
            + `thr=${ctrl.throttle.toFixed(2)} brk=${ctrl.brake.toFixed(2)} st=${ctrl.steer.toFixed(2)}`);
    }
}
console.log('steps with speed<1:', stuck);

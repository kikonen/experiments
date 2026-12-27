// Throwaway AI-driver sim: 90 s @ dt=1/120 from track1's start, each
// difficulty. Three AI cars race; each uses the others as rivals.
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// tilemap -> tiles -> three: register the stub hook before importing.
register('../test/three-stub-hook.mjs', import.meta.url);

const { loadTrack, solidAt, solidPropAt, gripAt } =
    await import('../src/track/tilemap.js');
const { createVehicle, stepVehicle } = await import('../src/car/vehicle.js');
const { createAIDriver } = await import('../src/ai/driver.js');

const json = JSON.parse(
    readFileSync(new URL('../src/track/track1.json', import.meta.url), 'utf8'));
const track = loadTrack(json);
const ts = track.tileSize;
const cps = track.checkpoints.map((c) => ({ x: c.x * ts, z: c.y * ts }));
const DT = 1 / 120;
const STEPS = Math.round(90 / DT);
const TOP_SPEED = 34;

for (let level = 0; level < 3; level++) {
    const cars = [];
    const drivers = [];
    const wpIdx = [0, 0, 0];
    const laps = [0, 0, 0];
    const onGround = [0, 0, 0];
    const spdSum = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
        cars.push(createVehicle(
            track.start.x * ts - i * 7, track.start.y * ts + i * 2.5,
            track.start.heading));
        drivers.push(createAIDriver(track, { difficulty: level }));
    }
    for (let s = 0; s < STEPS; s++) {
        for (let i = 0; i < 3; i++) {
            const v = cars[i];
            const rivals = cars.filter((_, j) => j !== i);
            const ctrl = drivers[i].ctrlFor(v, DT, rivals);
            const px = v.x;
            const pz = v.z;
            stepVehicle(v, ctrl, DT, gripAt(track, v.x, v.z));
            // Stand-in for game.js wall collision: revert into solid ground.
            if (solidAt(track, v.x, v.z) || solidPropAt(track, v.x, v.z)) {
                v.x = px;
                v.z = pz;
                v.vx *= -0.3;
                v.vz *= -0.3;
                v.speed = Math.hypot(v.vx, v.vz);
            }
            if (!solidAt(track, v.x, v.z)) onGround[i]++;
            spdSum[i] += v.speed;
            // Lap tracking mirrors the driver's capture rule.
            const d = Math.hypot(cps[wpIdx[i]].x - v.x, cps[wpIdx[i]].z - v.z);
            if (d < 8) {
                wpIdx[i] = (wpIdx[i] + 1) % cps.length;
                if (wpIdx[i] === 0) laps[i]++;
            }
        }
    }
    const name = ['easy', 'normal', 'hard'][level];
    console.log(`--- difficulty ${level} (${name}) ---`);
    for (let i = 0; i < 3; i++) {
        const ground = (100 * onGround[i] / STEPS).toFixed(1);
        const spd = (100 * spdSum[i] / STEPS / TOP_SPEED).toFixed(1);
        console.log(`car ${i}: ground ${ground}%  laps ${laps[i]}`
            + `  mean speed ${spd}% of topSpeed`);
    }
}
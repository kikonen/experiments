import * as THREE from 'three';
import { CONFIG } from './config.js';
import { loadTrack, gripAt, solidAt, solidPropAt } from './track/tilemap.js';
import { buildTrack } from './track/build.js';
import { createVehicle, stepVehicle, wallHit } from './car/vehicle.js';
import { createControls } from './car/controls.js';
import { createDamage } from './car/damage.js';
import { createCarMesh } from './car/mesh.js';
import { createRace } from './race/race.js';
import { createHud } from './race/hud.js';
import { createMusic } from './audio/music.js';
import { createSfx } from './audio/sfx.js';

const SUB = 1 / 120;      // physics substep
const MAX_FRAME = 0.05;   // frame dt clamp
const GO_SHOW = 0.7;      // seconds 'GO!' stays on screen

// Optional modules: the core loop plays fine without them.
async function optional(path) {
    try {
        return await import(path);
    } catch (err) {
        console.warn('speedway: optional module unavailable:', path);
        return null;
    }
}

export function createGame({ canvas, options = {}, hooks = null } = {}) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101418);
    scene.fog = new THREE.Fog(0x101418, 150, 340);

    const camera = new THREE.PerspectiveCamera(
        CONFIG.camera.fov, 1, 0.1, 1200);

    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x30281e, 1.0));
    const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
    sun.position.set(60, 120, 40);
    scene.add(sun);

    let track = null;
    let trackBuilt = null;
    let worldPromise = null;

    let controls = null;
    let damage = null;
    let carMesh = null;
    let race = null;
    let hud = null;
    let music = null;
    let sfx = null;
    let fx = null;
    let drivers = [];
    let cars = [];
    let autoDriver = null;

    let raf = 0;
    let running = false;
    let last = 0;
    let acc = 0;
    let goTimer = 0;
    let autoLogId = 0;
    const look = new THREE.Vector3();
    const camPos = new THREE.Vector3();

    function resize() {
        const host = canvas.parentElement || canvas;
        const w = canvas.clientWidth || host.clientWidth;
        const h = canvas.clientHeight || host.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', resize);
    resize();

    async function loadWorld() {
        if (track) return;
        const url = new URL('./track/track1.json', import.meta.url);
        const res = await fetch(url);
        if (!res.ok) throw new Error('track1.json: HTTP ' + res.status);
        track = loadTrack(await res.json());
        trackBuilt = buildTrack(track);
        scene.add(trackBuilt.group);
    }

    function clearRace() {
        if (carMesh) {
            scene.remove(carMesh.group);
            carMesh.dispose();
            carMesh = null;
        }
        if (fx) {
            scene.remove(fx.group);
            fx.dispose();
            fx = null;
        }
        for (const d of drivers) {
            scene.remove(d.mesh.group);
            d.mesh.dispose();
        }
        drivers = [];
        cars = [];
        autoDriver = null;
        goTimer = 0;
    }

    async function startRace(opts = {}) {
        try {
            worldPromise ||= loadWorld();
            await worldPromise;
        } catch (err) {
            worldPromise = null;
            throw err;
        }
        clearRace();

        const ts = track.tileSize;
        const sx = track.start.x * ts;
        const sz = track.start.y * ts;

        if (!controls) controls = createControls();
        damage = createDamage();
        const playerV = createVehicle(sx, sz, track.start.heading);
        carMesh = createCarMesh(options.carColor || '#d23c2a');
        scene.add(carMesh.group);
        cars = [{ v: playerV, isAI: false }];

        const aiMod = await optional('./ai/driver.js');
        if (aiMod) {
            const aiV = createVehicle(sx - 2 * ts, sz, track.start.heading);
            const mesh = createCarMesh('#3c7ad2');
            scene.add(mesh.group);
            drivers.push({
                v: aiV,
                mesh,
                driver: aiMod.createAIDriver(track, {
                    difficulty: opts.difficulty ?? 1,
                }),
            });
            cars.push({ v: aiV, isAI: true });
        }

        // Test seam: ?autopilot=1 drives the player car with the AI driver.
        if (aiMod && new URLSearchParams(location.search).has('autopilot')) {
            autoDriver = aiMod.createAIDriver(track, { difficulty: 1 });
        }

        race = createRace(track, { laps: opts.laps || CONFIG.laps });
        race.reset(cars);
        hud = createHud(hooks, race);

        const fxMod = await optional('./fx/particles.js');
        if (fxMod) {
            fx = fxMod.createParticles();
            scene.add(fx.group);
        }

        if (!sfx) sfx = createSfx();
        sfx.setVolume(options.sfx ?? CONFIG.audio.sfx);
        if (!music) music = createMusic({ bpm: CONFIG.audio.bpm });
        music.setVolume(options.music ?? CONFIG.audio.music);
        sfx.resume();
        music.start();

        if (hooks && hooks.setCountdown) hooks.setCountdown('3');
        if (hooks && hooks.setHud) {
            hooks.setHud({
                lap: 1, laps: race.state.laps, speed: 0,
                damage: 0, pos: 1, of: cars.length,
            });
        }

        // Test seam: ?autotest=1 logs race state for headless smoke runs.
        if (new URLSearchParams(location.search).has('autotest')) {
            startAutoLog();
        }

        if (!running) {
            running = true;
            last = performance.now();
            acc = 0;
            raf = requestAnimationFrame(frame);
        }
    }

    function startAutoLog() {
        clearInterval(autoLogId);
        autoLogId = setInterval(() => {
            if (!race || !cars.length) return;
            const v = cars[0].v;
            const ai = cars[1] ? cars[1].v : null;
            console.log('speedway:state ' + JSON.stringify({
                phase: race.state.phase,
                t: Math.round(race.state.time * 10) / 10,
                lap: (race.state.lapsDone || [0])[0],
                speed: Math.round(v.speed * 10) / 10,
                x: Math.round(v.x),
                z: Math.round(v.z),
                ai: ai ? {
                    speed: Math.round(ai.speed * 10) / 10,
                    x: Math.round(ai.x),
                    z: Math.round(ai.z),
                } : null,
            }));
        }, 1500);
    }

    function collide(v, px, pz, isPlayer) {
        if (!solidAt(track, v.x, v.z) && !solidPropAt(track, v.x, v.z)) {
            return;
        }
        const ex = v.x;
        const ez = v.z;                 // embedded (solid) position
        v.x = px;
        v.z = pz;                       // back onto free ground
        let nx = px - ex;
        let nz = pz - ez;               // fallback: back-out direction
        const fl = Math.hypot(nx, nz);
        if (fl > 1e-6) {
            nx /= fl;
            nz /= fl;
        } else {
            nx = 0;
            nz = 0;
        }
        // refine: free ring direction closest to the back-out direction
        let best = -Infinity;
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const dx = Math.cos(a);
            const dz = Math.sin(a);
            if (solidAt(track, ex + dx * 2, ez + dz * 2) ||
                    solidPropAt(track, ex + dx * 2, ez + dz * 2)) continue;
            const dot = dx * (px - ex) + dz * (pz - ez);
            if (dot > best) {
                best = dot;
                nx = dx;
                nz = dz;
            }
        }
        const impact = Math.abs(v.vx * nx + v.vz * nz);
        if (impact <= 0) return;        // graze along the wall, no bounce
        wallHit(v, nx, nz, impact);
        if (!isPlayer) return;
        const sev = Math.min(1, impact / CONFIG.physics.wallDamageSpeed);
        if (sev > 0.05) {
            damage.hit(sev);
            if (sfx) sfx.impact(sev);
            if (fx) fx.sparks(v.x, v.z, 8);
        }
    }

    function step(dt) {
        const ev = race.update(dt);
        for (const e of ev) {
            if (e.type === 'countdown') {
                if (hooks && hooks.setCountdown) {
                    hooks.setCountdown(e.n === 0 ? 'GO!' : String(e.n));
                }
                if (sfx) sfx.countdown(e.n);
                if (e.n === 0) goTimer = GO_SHOW;
            } else if (e.type === 'lap' && e.car === 0) {
                if (sfx) sfx.beep(660, 0.09);
            } else if (e.type === 'finish') {
                const won = e.car === 0;
                if (sfx) {
                    sfx.finish(won);
                    sfx.engineOff();
                    sfx.skid(0);
                }
                if (music) music.stop();
                if (hooks && hooks.showFinish) {
                    hooks.showFinish({ won, time: e.time });
                }
            }
        }

        if (race.state.phase !== 'racing') return;

        controls.update(dt);
        const v = cars[0].v;
        const rivals = cars.filter((c) => c.v !== v).map((c) => c.v);
        const ctrl = damage.state.burned
            ? { steer: 0, throttle: 0, brake: 0, handbrake: false }
            : (autoDriver ? autoDriver.ctrlFor(v, dt, rivals) : controls.ctrl);
        const px = v.x;
        const pz = v.z;
        stepVehicle(v, ctrl, dt, gripAt(track, v.x, v.z));
        collide(v, px, pz, true);

        for (const d of drivers) {
            const c = d.driver.ctrlFor(d.v, dt, [v]);
            const ax = d.v.x;
            const az = d.v.z;
            stepVehicle(d.v, c, dt, gripAt(track, d.v.x, d.v.z));
            collide(d.v, ax, az, false);
        }

        damage.step(dt, v);

        if (sfx) {
            sfx.engine(v.rpm, ctrl.throttle);
            sfx.skid(v.slip > 0.25 ? Math.min(1, v.slip) : 0);
        }
        if (fx) {
            // smoke() must be called every frame: level 0 drains the source
            const smoke = Math.min(1, Math.max(0, (v.slip - 0.15) * 2) +
                damage.state.smoke);
            fx.smoke(v.x, v.z, smoke);
            if (damage.state.burned) fx.fire(v.x, v.z, true);
        }
    }

    function render(dt) {
        if (cars.length) {
            const v = cars[0].v;
            if (carMesh) carMesh.setPose(v, damage.state, dt);
            for (const d of drivers) {
                d.mesh.setPose(d.v, { burned: false }, dt);
            }
            if (fx) fx.update(dt);
            if (hud) hud.update(v, damage.state);
            const k = 1 - Math.exp(-CONFIG.camera.lerp * dt);
            camPos.set(v.x, CONFIG.camera.height, v.z + CONFIG.camera.back);
            camera.position.lerp(camPos, k);
            look.set(v.x, 0, v.z);
            camera.lookAt(look);
        }
        renderer.render(scene, camera);
    }

    function frame(now) {
        if (!running) return;
        const dt = Math.min((now - last) / 1000, MAX_FRAME);
        last = now;
        acc += dt;
        let guard = 0;
        while (acc >= SUB && guard++ < 12) {
            step(SUB);
            acc -= SUB;
        }
        if (goTimer > 0) {
            goTimer -= dt;
            if (goTimer <= 0 && hooks && hooks.setCountdown) {
                hooks.setCountdown(null);
            }
        }
        render(dt);
        raf = requestAnimationFrame(frame);
    }

    function stop() {
        running = false;
        cancelAnimationFrame(raf);
        clearInterval(autoLogId);
        if (music) music.stop();
        if (sfx) {
            sfx.engineOff();
            sfx.skid(0);
        }
    }

    function dispose() {
        stop();
        window.removeEventListener('resize', resize);
        if (controls) controls.dispose();
        if (trackBuilt) trackBuilt.dispose();
        clearRace();
        renderer.dispose();
    }

    return { startRace, stop, dispose };
}
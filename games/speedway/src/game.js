import * as THREE from 'three';
import { CONFIG } from './config.js';
import {
    loadTrack, gripAt, solidAt, solidPropAt, elevAt, rideHeight, LEVEL_JOIN,
} from './track/tilemap.js';
import { createPath } from './track/path.js';
import { buildTrack } from './track/build.js';
import { createVehicle, stepVehicle, wallHit } from './car/vehicle.js';
import { createControls } from './car/controls.js';
import { createDamage } from './car/damage.js';
import { createCarMesh } from './car/mesh.js';
import { createRace } from './race/race.js';
import { createHud } from './race/hud.js';
import { createMusic } from './audio/music.js';
import { createSfx } from './audio/sfx.js';
import { createDebugTools } from './debug/tools.js';
import { createSkyTexture } from './sky.js';

const SUB = 1 / 120;      // physics substep
const MAX_FRAME = 0.05;   // frame dt clamp
const GO_SHOW = 0.7;      // seconds 'GO!' stays on screen

const ZERO_CTRL = { steer: 0, throttle: 0, brake: 0, handbrake: false };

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
    const Q = new URLSearchParams(location.search);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    scene.background = createSkyTexture();
    scene.fog = new THREE.Fog(0xcfe5f2, 150, 340);

    const camera = new THREE.PerspectiveCamera(
        CONFIG.camera.fov, 1, 0.1, 1200);

    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x30281e, 1.0));
    const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
    sun.position.set(60, 120, 40);
    scene.add(sun);

    let track = null;
    let trackName = null;
    let worldGen = 0;
    let path = null;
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

    // C64-style crash/penalty state: spin-out animation and the off-screen
    // gap rule all live here.
    const crash = { active: false, t: 0, spin: 0, seamDone: false };
    let rubberHold = 0;    // s the car gap has stayed beyond the limit
    let rubberCd = 0;      // s before the gap rule may trip again
    let aiSeamDone = false; // ?aicrash=1 test seam latch
    const CP_FLASH = 0.9;  // s a registered cp's flag pennants flash
    let cpFlash = [];      // s of flash left per checkpoint
    let sceneT = 0;        // scenery animation clock
    let sceneryUpdate = null;
    let penaltySpin = null; // { car, t } late-car indicator

    let raf = 0;
    let running = false;
    let last = 0;
    let acc = 0;
    let goTimer = 0;
    let autoLogId = 0;
    const look = new THREE.Vector3();
    const camPos = new THREE.Vector3();

    // Debug camera (F3): free-fly inspection tools; the sim freezes
    // while they are active.
    const debug = createDebugTools({
        canvas,
        getTrack: () => track,
        getRunning: () => running,
        onActiveChange: (on) => {
            if (on && sfx) {
                sfx.engineOff();
                sfx.skid(0);
            }
        },
    });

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

    async function loadWorld(name = 'track2') {
        if (track && trackName === name) return;
        const gen = ++worldGen;
        const url = new URL('./track/' + name + '.json', import.meta.url);
        const res = await fetch(url);
        if (!res.ok) throw new Error(name + '.json: HTTP ' + res.status);
        // Validate BEFORE disposing the old world: a failed load must
        // leave the current track intact.
        const loaded = loadTrack(await res.json());
        // A newer loadWorld superseded this one — drop, don't assign.
        if (gen !== worldGen) return;
        if (trackBuilt) {
            scene.remove(trackBuilt.group);
            trackBuilt.dispose();
        }
        track = loaded;
        trackName = name;
        path = createPath(track);
        trackBuilt = buildTrack(track);
        scene.add(trackBuilt.group);
    }

    // The surface a car rides: one cell can offer two levels (a road under a
    // bridge deck), so the car keeps the level it is on. Physics stays 2D.
    function syncH(v) {
        v.h = rideHeight(track, v.x, v.z, v.h);
    }

    // A cell offering no level within LEVEL_JOIN of the car's own is a wall
    // or a drop, not somewhere a body at that level can stand: the deck's
    // side face, or ground a long way beneath the deck.
    function levelOK(x, z, h) {
        return Math.abs(rideHeight(track, x, z, h) - h) < LEVEL_JOIN;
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
            const want = opts.track || 'track2';
            if (!worldPromise || trackName !== want) worldPromise = loadWorld(want);
            await worldPromise;
        } catch (err) {
            worldPromise = null;
            throw err;
        }
        clearRace();

        crash.active = false;
        crash.t = 0;
        crash.spin = 0;
        crash.seamDone = false;
        aiSeamDone = false;
        rubberHold = 0;
        rubberCd = 0;
        cpFlash = new Array(track.checkpoints.length).fill(0);
        penaltySpin = null;
        sceneT = 0;
        sceneryUpdate = trackBuilt && trackBuilt.update
            ? trackBuilt.update : null;

        const ts = track.tileSize;
        const sx = track.start.x * ts;
        const sz = track.start.y * ts;
        const h0 = track.start.heading;
        // Side-by-side start grid: player left, AI right of the start point.
        const [plSlot, aiSlot] = path.pair(sx, sz,
            Math.cos(h0), Math.sin(h0), CONFIG.start.lateral);

        if (!controls) controls = createControls();
        damage = createDamage();
        const playerV = createVehicle(plSlot.x, plSlot.z, h0);
        playerV.h = rideHeight(track, plSlot.x, plSlot.z, null);
        carMesh = createCarMesh(options.carColor || '#d23c2a');
        scene.add(carMesh.group);
        cars = [{ v: playerV, isAI: false }];

        const aiMod = await optional('./ai/driver.js');
        if (aiMod) {
            const aiV = createVehicle(aiSlot.x, aiSlot.z, h0);
            aiV.h = rideHeight(track, aiSlot.x, aiSlot.z, null);
            const mesh = createCarMesh('#3c7ad2');
            scene.add(mesh.group);
            drivers.push({
                v: aiV,
                mesh,
                damage: createDamage(),
                crash: { active: false, t: 0, spin: 0 },
                driver: aiMod.createAIDriver(track, {
                    difficulty: opts.difficulty ?? 1,
                }),
            });
            cars.push({ v: aiV, isAI: true });
        }

        // Test seam: ?autopilot=1 drives the player car with the AI driver.
        if (aiMod && Q.has('autopilot')) {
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
        if (Q.has('autotest')) {
            startAutoLog();
        }

        // Test seam: ?debug=1 opens the debug camera with the race.
        if (Q.has('debug') && debug.enable()) {
            window.__speedwayDebug = debug;
            logEvent('debug');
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
                y: Math.round(elevAt(track, v.x, v.z) * 100) / 100,
                h: Math.round(v.h * 100) / 100,
                crash: crash.active,
                ai: ai ? {
                    speed: Math.round(ai.speed * 10) / 10,
                    x: Math.round(ai.x),
                    z: Math.round(ai.z),
                    y: Math.round(elevAt(track, ai.x, ai.z) * 100) / 100,
                    h: Math.round(ai.h * 100) / 100,
                } : null,
            }));
        }, 400);
    }

    function logEvent(name) {
        if (Q.has('autotest')) console.log('speedway:event ' + name);
    }

    function collide(v, px, pz, ph, who) {
        if (!solidAt(track, v.x, v.z) && !solidPropAt(track, v.x, v.z)
                && levelOK(v.x, v.z, ph)) {
            return;
        }
        const ex = v.x;
        const ez = v.z;                 // embedded (solid) position
        v.x = px;
        v.z = pz;                       // back onto free ground
        syncH(v);                       // the push-back can change level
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
                    solidPropAt(track, ex + dx * 2, ez + dz * 2) ||
                    !levelOK(ex + dx * 2, ez + dz * 2, ph)) continue;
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
        // `who` null = player, driver entry = AI; both take damage now.
        const dmg = who ? who.damage : damage;
        if ((who ? who.crash : crash).active) return;
        const sev = Math.min(1, impact / CONFIG.physics.wallDamageSpeed);
        if (sev > 0.05) {
            dmg.hit(sev);
            if (sfx) sfx.impact(sev);
            if (fx) fx.sparks(v.x, v.z, 8, v.h);
        }
        if (sev >= CONFIG.crash.sev) {
            if (who) beginAiCrash(who);
            else beginCrash();
        }
    }

    // Big hit or fully accumulated damage: spin-out, burn, then the reset.
    function beginCrash() {
        if (crash.active || !race || race.state.phase !== 'racing') return;
        crash.active = true;
        crash.t = 0;
        crash.spin = (Math.random() < 0.5 ? -1 : 1) * CONFIG.crash.spin;
        const v = cars[0].v;
        if (sfx) {
            sfx.impact(1);
            sfx.burn();
        }
        if (fx) {
            const y = v.h;
            fx.explode(v.x, v.z, y);
            fx.fire(v.x, v.z, true, y);
        }
        logEvent('crash');
    }

    function beginAiCrash(d) {
        if (d.crash.active || !race || race.state.phase !== 'racing') return;
        d.crash.active = true;
        d.crash.t = 0;
        d.crash.spin = (Math.random() < 0.5 ? -1 : 1) * CONFIG.crash.spin;
        if (sfx) {
            sfx.impact(1);
            sfx.burn();
        }
        if (fx) {
            const y = d.v.h;
            fx.explode(d.v.x, d.v.z, y);
            fx.fire(d.v.x, d.v.z, true, y);
        }
        logEvent('ai-crash');
    }

    // Shared spin-out integrator; true once the animation is over and the
    // caller should run the matching reset.
    function stepSpin(v, st, dt) {
        st.t += dt;
        stepVehicle(v, ZERO_CTRL, dt, gripAt(track, v.x, v.z));
        v.heading += st.spin * dt;
        st.spin *= Math.max(0, 1 - 1.6 * dt);
        const damp = Math.max(0, 1 - 2.8 * dt);
        v.vx *= damp;
        v.vz *= damp;
        v.speed = Math.hypot(v.vx, v.vz);
        v.rpm = 0.15;
        if (fx) {
            const y = v.h;
            fx.fire(v.x, v.z, true, y);
            fx.smoke(v.x, v.z, 1, y);
        }
        return st.t >= CONFIG.crash.duration;
    }

    function stepCrash(v, dt) {
        if (stepSpin(v, crash, dt)) doCrashReset();
    }

    // `layer` is the surface the car should ride once it is back on the road.
    function teleport(v, slot, layer) {
        const spd = CONFIG.crash.respawnSpeed;
        v.x = slot.x;
        v.z = slot.z;
        v.h = rideHeight(track, slot.x, slot.z, layer);
        v.heading = slot.heading;
        v.vx = Math.cos(slot.heading) * spd;
        v.vz = Math.sin(slot.heading) * spd;
        v.steer = 0;
        v.slip = 0;
    }

    // A reset slot must not land on solid ground or scenery — snap it back
    // onto the road instead of aiming the car into a wall (playtest bug).
    function safeSlot(slot, h = null) {
        if (!solidAt(track, slot.x, slot.z) &&
                !solidPropAt(track, slot.x, slot.z)) return slot;
        const snapped = path.roadSnap(slot.x, slot.z, 0.85, h);
        return { x: snapped.x, z: snapped.z, heading: slot.heading };
    }

    // Both cars back onto the road: `back` metres before (x, z) along the
    // checkpoint loop (0 = at the point itself), side by side, facing on.
    // `layer` is the level to reset onto — the crash site's own, so a deck
    // crash resets on the deck and a car under the deck stays on the ground.
    function placePair(x, z, back, layer) {
        const h = Number.isFinite(layer)
            ? layer : rideHeight(track, x, z, null);
        const p = back > 0 ? path.behind(x, z, back) : path.project(x, z);
        const snap = path.roadSnap(p.x, p.z, 0.85, h);
        const [pl0, ai0] = path.pair(snap.x, snap.z, p.dirX, p.dirZ,
            CONFIG.start.lateral, h);
        const pl = safeSlot(pl0, h);
        const ai = safeSlot(ai0, h);
        teleport(cars[0].v, pl, h);
        if (autoDriver) autoDriver.syncTo(pl.x, pl.z, pl.heading, h);
        if (cars[1] && drivers[0]) {
            const d = drivers[0];
            if (d.crash.active) {
                // both-car reset supersedes an AI spin-out in progress
                d.crash.active = false;
                if (fx) fx.fire(d.v.x, d.v.z, false);
                d.mesh.setBurn(0);
                logEvent('ai-crash-reset');
            }
            d.damage.reset();
            teleport(cars[1].v, ai, h);
            drivers[0].driver.syncTo(ai.x, ai.z, ai.heading, h);
        }
    }

    function doCrashReset() {
        const v = cars[0].v;
        const cx = v.x;
        const cz = v.z;
        crash.active = false;
        placePair(cx, cz, CONFIG.crash.respawnBack, v.h);
        damage.reset();
        rubberHold = 0;
        if (fx) fx.fire(cx, cz, false);
        if (carMesh) carMesh.setBurn(0);
        if (hooks && hooks.setNotice) {
            hooks.setNotice('CRASH!', CONFIG.crash.notice);
        }
        logEvent('crash-reset');
    }

    // AI-only reset: the AI car alone goes back before its own crash site;
    // the player crash keeps the both-car reset (user spec).
    function aiCrashReset(d) {
        const v = d.v;
        const cx = v.x;
        const cz = v.z;
        d.crash.active = false;
        const p = path.behind(cx, cz, CONFIG.crash.respawnBack);
        const h = v.h;
        const snap = path.roadSnap(p.x, p.z, 0.85, h);
        const slot = safeSlot({
            x: snap.x,
            z: snap.z,
            heading: Math.atan2(p.dirZ, p.dirX),
        }, h);
        teleport(v, slot, h);
        d.driver.syncTo(slot.x, slot.z, slot.heading, h);
        d.damage.reset();
        if (fx) fx.fire(cx, cz, false);
        d.mesh.setBurn(0);
        logEvent('ai-crash-reset');
    }

    // Cars split beyond one screen: the TRAILER alone is pulled a short way
    // back behind the leader, so the leading car is never punished for the
    // trailer's mistake. Ranking uses laps then arc progress from the gate.
    function doRubberCatchup() {
        const laps = race.state.lapsDone || [0, 0];
        const prog = [0, 1].map((i) =>
            path.progress(cars[i].v.x, cars[i].v.z));
        const rank = [0, 1].sort((a, b) => (laps[b] - laps[a]) ||
            (prog[b] - prog[a]));
        const lead = cars[rank[0]].v;
        const trail = rank[1];
        const tv = cars[trail].v;
        const p = path.behind(lead.x, lead.z, CONFIG.rubber.catchup);
        const snap = path.roadSnap(p.x, p.z, 0.85, tv.h);
        const slot = safeSlot({
            x: snap.x,
            z: snap.z,
            heading: Math.atan2(p.dirZ, p.dirX),
        }, tv.h);
        teleport(tv, slot, tv.h);
        if (trail === 1 && drivers[0]) {
            drivers[0].driver.syncTo(slot.x, slot.z, slot.heading, tv.h);
        } else if (trail === 0 && autoDriver) {
            autoDriver.syncTo(slot.x, slot.z, slot.heading, tv.h);
        }
        penaltySpin = { car: trail, t: CONFIG.rubber.ack };
        rubberHold = 0;
        rubberCd = CONFIG.rubber.cooldown;
        logEvent('rubber-catchup');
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
            } else if (e.type === 'cp') {
                if (e.cp >= 0 && e.cp < cpFlash.length) {
                    cpFlash[e.cp] = CP_FLASH;
                }
                logEvent('cp');
            } else if (e.type === 'lap' && e.car === 0) {
                if (sfx) sfx.beep(660, 0.09);
                if (hooks && hooks.showLap) {
                    const next = e.lap + 1;
                    if (next <= race.state.laps) {
                        hooks.showLap({
                            lap: next, laps: race.state.laps,
                            final: next === race.state.laps,
                        });
                    }
                }
            } else if (e.type === 'finish') {
                const won = e.car === 0;
                if (sfx) {
                    sfx.finish(won);
                    sfx.engineOff();
                    sfx.skid(0);
                }
                if (music) music.stop();
                if (hooks && hooks.showFinish) {
                    const times = (race.state.lapTimes || [])[0] || [];
                    hooks.showFinish({
                        won, time: e.time,
                        bestLap: times.length ? Math.min(...times) : null,
                        pos: won ? 1 : cars.length, of: cars.length,
                    });
                }
            }
        }

        if (race.state.phase !== 'racing') return;

        // Test seam: ?crash=1 forces a crash shortly after GO.
        if (Q.has('crash') && !crash.seamDone && race.state.time > 1.5) {
            crash.seamDone = true;
            damage.hit(1);
            logEvent('seam-crash');
        }
        // Test seam: ?aicrash=1 forces an AI crash shortly after GO.
        if (Q.has('aicrash') && !aiSeamDone && race.state.time > 1.5 &&
                drivers[0]) {
            aiSeamDone = true;
            drivers[0].damage.hit(1);
            logEvent('seam-ai-crash');
        }

        if (rubberCd > 0) rubberCd -= dt;

        controls.update(dt);
        const v = cars[0].v;
        const rivals = cars.filter((c) => c.v !== v).map((c) => c.v);

        const px = v.x;
        const pz = v.z;
        const ph = v.h;
        let ctrl = ZERO_CTRL;
        if (crash.active) {
            stepCrash(v, dt);
        } else if (autoDriver) {
            ctrl = autoDriver.ctrlFor(v, dt, rivals);
            stepVehicle(v, ctrl, dt, gripAt(track, v.x, v.z));
        } else {
            ctrl = controls.ctrl;
            stepVehicle(v, ctrl, dt, gripAt(track, v.x, v.z));
        }
        syncH(v);
        collide(v, px, pz, ph, null);

        for (const d of drivers) {
            const ax = d.v.x;
            const az = d.v.z;
            const ahp = d.v.h;
            if (d.crash.active) {
                if (stepSpin(d.v, d.crash, dt)) aiCrashReset(d);
            } else {
                d.damage.step(dt, d.v);
                if (d.damage.state.burned) {
                    beginAiCrash(d);
                } else {
                    const c = d.driver.ctrlFor(d.v, dt, [v]);
                    stepVehicle(d.v, c, dt,
                        gripAt(track, d.v.x, d.v.z));
                }
            }
            syncH(d.v);
            collide(d.v, ax, az, ahp, d);
            if (fx && !d.crash.active) {
                const smoke = Math.min(1, Math.max(0, (d.v.slip - 0.15) * 2)
                    + d.damage.state.smoke);
                const y = d.v.h;
                fx.smoke(d.v.x, d.v.z, smoke, y);
                if (d.damage.state.burned) fx.fire(d.v.x, d.v.z, true, y);
            }
        }

        damage.step(dt, v);
        if (damage.state.burned && !crash.active) beginCrash();

        // Off-screen gap rule: cars more than CONFIG.rubber.gap apart for
        // CONFIG.rubber.hold seconds -> pull the trailer back behind the
        // leader so both cars stay inside one screen.
        const aiCrashing = drivers.some((d) => d.crash.active);
        if (cars.length > 1 && !crash.active && !aiCrashing
                && rubberCd <= 0) {
            const ai = cars[1].v;
            const gap = Math.hypot(ai.x - v.x, ai.z - v.z);
            if (gap > CONFIG.rubber.gap) {
                rubberHold += dt;
                if (rubberHold >= CONFIG.rubber.hold) doRubberCatchup();
            } else {
                rubberHold = 0;
            }
        }

        if (sfx) {
            sfx.engine(v.rpm, ctrl.throttle);
            sfx.skid(v.slip > 0.25 ? Math.min(1, v.slip) : 0);
        }
        if (fx) {
            // smoke() must be called every frame: level 0 drains the source
            const smoke = Math.min(1, Math.max(0, (v.slip - 0.15) * 2) +
                damage.state.smoke);
            const y = v.h;
            fx.smoke(v.x, v.z, smoke, y);
            if (damage.state.burned) fx.fire(v.x, v.z, true, y);
        }
    }

    function render(dt) {
        if (cars.length) {
            const v = cars[0].v;
            if (carMesh) {
                carMesh.setPose(v, damage.state, dt);
                carMesh.group.position.y = v.h;
            }
            for (const d of drivers) {
                d.mesh.setPose(d.v, d.damage.state, dt);
                d.mesh.group.position.y = d.v.h;
            }
            sceneT += dt;
            // registered checkpoints: blink their pennants hidden
            const hiddenCps = [];
            for (let i = 0; i < cpFlash.length; i++) {
                if (cpFlash[i] <= 0) continue;
                cpFlash[i] -= dt;
                const on = cpFlash[i] > 0
                    && (((cpFlash[i] * 12) | 0) & 1) === 0;
                if (!on) hiddenCps.push(i);
            }
            if (sceneryUpdate) sceneryUpdate(sceneT, hiddenCps);
            if (penaltySpin) {
                penaltySpin.t -= dt;
                // Smoothstep donut over the ack window: one eased turn that
                // lands exactly on the heading — no runaway, no snap-back.
                const k = Math.min(1, Math.max(0,
                    1 - penaltySpin.t / CONFIG.rubber.ack));
                const ang = k * k * (3 - 2 * k) * Math.PI * 2 *
                    CONFIG.rubber.spinTurns;
                const mesh = penaltySpin.car === 0 ? carMesh
                    : (drivers[0] ? drivers[0].mesh : null);
                if (mesh) mesh.group.rotation.y += ang;
                if (penaltySpin.t <= 0) penaltySpin = null;
            }
            if (fx) fx.update(dt);
            if (hud) hud.update(v, damage.state);
            // Frame both cars. A tilted camera's ground band is NOT
            // symmetric around the aim point, so offset the aim (bias) to
            // centre the band on the car pair; pull back with separation.
            const C = CONFIG.camera;
            let tx = v.x;
            let tz = v.z;
            let ty = v.h;
            let zoom = 0;
            if (cars[1]) {
                const b = cars[1].v;
                tx = (v.x + b.x) / 2;
                tz = (v.z + b.z) / 2;
                ty = (v.h + b.h) / 2;
                zoom = Math.min(Math.hypot(b.x - v.x, b.z - v.z), C.maxSpan);
            }
            const height = C.height + zoom * C.zoomH;
            const back = C.back + zoom * C.zoomB;
            const half = THREE.MathUtils.degToRad(C.fov / 2);
            const th = Math.atan2(back, height);
            const bias = height * (Math.tan(th + half) + Math.tan(th - half)) / 2
                - back;
            const k = 1 - Math.exp(-C.lerp * dt);
            camPos.set(tx, height, tz + bias + back);
            camera.position.lerp(camPos, k);
            // Aim carries the cars' level so a ramp climb pitches down.
            look.set(tx, ty, tz + bias);
            camera.lookAt(look);
            // fog follows the zoom so pull-back stays clear
            scene.fog.near = height * 3.4;
            scene.fog.far = height * 7.6;
        }
        if (debug.active) {
            // The debug cam replaces the chase band; wide fog keeps the
            // high presets from clipping into the fog wall.
            debug.applyTo(camera, look);
            scene.fog.near = 300;
            scene.fog.far = 1500;
        }
        renderer.render(scene, camera);
    }

    function frame(now) {
        if (!running) return;
        const dt = Math.min((now - last) / 1000, MAX_FRAME);
        last = now;
        if (debug.active) {
            acc = 0;              // frozen sim time is dropped, not banked
            debug.update(dt);
        } else {
            acc += dt;
            let guard = 0;
            while (acc >= SUB && guard++ < 12) {
                step(SUB);
                acc -= SUB;
            }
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
        debug.disable();
        if (music) music.stop();
        if (sfx) {
            sfx.engineOff();
            sfx.skid(0);
        }
    }

    // Pause freezes the scene for the pause panel; music keeps playing,
    // only the engine and skid loops are silenced.
    function pause() {
        if (!running) return;
        running = false;
        cancelAnimationFrame(raf);
        debug.setVisible(false);   // panel yields to the pause overlay
        if (sfx) {
            sfx.engineOff();
            sfx.skid(0);
        }
    }

    function resume() {
        if (running || !cars.length) return;
        running = true;
        debug.setVisible(debug.active);
        last = performance.now();
        acc = 0;
        raf = requestAnimationFrame(frame);
    }

    function dispose() {
        stop();
        window.removeEventListener('resize', resize);
        if (controls) controls.dispose();
        debug.dispose();
        if (trackBuilt) trackBuilt.dispose();
        clearRace();
        renderer.dispose();
    }

    return { startRace, stop, pause, resume, dispose };
}

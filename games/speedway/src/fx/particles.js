import * as THREE from 'three';

// Two fixed particle pools sharing ring-buffer recycling: grey smoke with
// NormalBlending, sparks + fire with AdditiveBlending. Dead slots stay in
// the draw but carry zero alpha, so no draw-range bookkeeping is needed.
const POOL = 400;
const SMOKE_RATE = 26;    // puffs per second at level 1
const SMOKE_ALPHA = 0.5;
const SPARK_GRAV = -20;   // m/s^2
const SPARK_LIFE_MAX = 0.55;
const SMOKE_STALE = 0.3;  // s without a smoke() call -> drain the source
const FIRE_RATE = 150;    // particles per second per burning car
const FIRE_LIFE = 0.55;

function radialSprite(size, stops) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(
        size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    for (const [t, c] of stops) g.addColorStop(t, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function makePool(texture, blending, size) {
    const geo = new THREE.BufferGeometry();
    const position = new Float32Array(POOL * 3);
    // vec4 colors: vertexColors + itemSize 4 gives per-particle alpha.
    const color = new Float32Array(POOL * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 4));
    const material = new THREE.PointsMaterial({
        size, map: texture, transparent: true, depthWrite: false,
        vertexColors: true, blending, sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false; // pool bounds change every frame
    return { geo, material, texture, points, position, color };
}

// Plain-JS per-particle state, one slot per pool index.
function makeState(position, color) {
    const arr = () => new Array(POOL).fill(0);
    return {
        x: arr(), y: arr(), z: arr(), vx: arr(), vy: arr(), vz: arr(),
        life: arr(), maxLife: arr(), grav: arr(), kind: arr(), head: 0,
        position, color,
    };
}

// Ring cursor: recycles the oldest slot once the pool is full.
function take(st) {
    const i = st.head;
    st.head = (st.head + 1) % POOL;
    return i;
}

const rand = (a, b) => a + Math.random() * (b - a);

export function createParticles() {
    const group = new THREE.Group();
    group.name = 'particles';

    const smokeTex = radialSprite(32, [
        [0, 'rgba(255,255,255,0.9)'],
        [0.5, 'rgba(205,205,205,0.45)'],
        [1, 'rgba(160,160,160,0)'],
    ]);
    const glowTex = radialSprite(32, [
        [0, 'rgba(255,255,255,1)'],
        [0.35, 'rgba(255,220,120,0.9)'],
        [1, 'rgba(255,120,20,0)'],
    ]);

    const smokePool = makePool(smokeTex, THREE.NormalBlending, 1.3);
    const glowPool = makePool(glowTex, THREE.AdditiveBlending, 0.35);
    group.add(smokePool.points, glowPool.points);

    const ss = makeState(smokePool.position, smokePool.color);
    const gs = makeState(glowPool.position, glowPool.color);

    const smokeSources = new Map(); // 0.5 m cell key -> {x, z, level, acc}
    const fires = [];               // {x, z} while burning
    let fireAcc = 0;
    let clock = 0;

    function emitSmokePuff(x, z, spread = 0.25) {
        const i = take(ss);
        ss.x[i] = x + rand(-spread, spread);
        ss.y[i] = 0.15;
        ss.z[i] = z + rand(-spread, spread);
        ss.vx[i] = rand(-0.5, 0.5);
        ss.vy[i] = rand(1.0, 2.0);
        ss.vz[i] = rand(-0.5, 0.5);
        ss.maxLife[i] = rand(1.0, 1.4);
        ss.life[i] = ss.maxLife[i];
    }

    function emitSpark(x, z) {
        const i = take(gs);
        const a = Math.random() * Math.PI * 2;
        const s = rand(3, 9);
        gs.x[i] = x;
        gs.y[i] = 0.2;
        gs.z[i] = z;
        gs.vx[i] = Math.cos(a) * s;
        gs.vy[i] = rand(1.5, 6.5);
        gs.vz[i] = Math.sin(a) * s;
        gs.grav[i] = SPARK_GRAV;
        gs.maxLife[i] = rand(0.25, SPARK_LIFE_MAX);
        gs.life[i] = gs.maxLife[i];
        gs.kind[i] = 0;
    }

    function emitFireParticle(f) {
        const i = take(gs);
        gs.x[i] = f.x + rand(-0.35, 0.35);
        gs.y[i] = rand(0.1, 0.4);
        gs.z[i] = f.z + rand(-0.35, 0.35);
        gs.vx[i] = rand(-0.4, 0.4);
        gs.vy[i] = rand(2.5, 5.0);
        gs.vz[i] = rand(-0.4, 0.4);
        gs.grav[i] = 0.5; // slight buoyancy, fire rises
        gs.maxLife[i] = rand(0.35, FIRE_LIFE + 0.2);
        gs.life[i] = gs.maxLife[i];
        gs.kind[i] = 1;
    }

    function smoke(x, z, level) {
        const key = Math.round(x * 2) + ':' + Math.round(z * 2);
        let s = smokeSources.get(key);
        if (!s) {
            s = { x, z, level: 0, acc: 0, t: clock };
            smokeSources.set(key, s);
        }
        s.x = x;
        s.z = z;
        s.level = Math.min(1, Math.max(0, level));
        s.t = clock;
    }

    function sparks(x, z, n) {
        for (let k = 0; k < n; k++) emitSpark(x, z);
    }

    // One-shot crash cloud: wide smoke puff plus a spark ring.
    function burst(x, z) {
        for (let k = 0; k < 14; k++) emitSmokePuff(x, z, 1.1);
        sparks(x, z, 18);
    }

    function fire(x, z, on) {
        let idx = -1;
        for (let i = 0; i < fires.length; i++) {
            const dx = fires[i].x - x;
            const dz = fires[i].z - z;
            if (dx * dx + dz * dz < 1) { idx = i; break; }
        }
        if (on) {
            if (idx < 0) fires.push({ x, z });
            else { fires[idx].x = x; fires[idx].z = z; }
        } else if (idx >= 0) {
            fires.splice(idx, 1);
        }
    }

    function update(dt) {
        clock += dt;

        // Drain the smoke sources: dt * level * rate, whole puffs only.
        for (const [key, s] of smokeSources) {
            const stale = clock - s.t > SMOKE_STALE;
            if (stale) s.level = 0; // no recent call: stop emitting here
            if (s.level <= 0.01) {
                // stale sources drop their sub-puff fraction and go at once
                if (stale || s.acc < 0.05) smokeSources.delete(key);
                continue;
            }
            s.acc += dt * s.level * SMOKE_RATE;
            const n = Math.floor(s.acc);
            s.acc -= n;
            for (let k = 0; k < n; k++) emitSmokePuff(s.x, s.z);
        }

        fireAcc += dt * FIRE_RATE * fires.length;
        let n = Math.floor(fireAcc);
        fireAcc -= n;
        if (n > 24) n = 24; // never emit more than a burst per frame
        for (let k = 0; k < n; k++) emitFireParticle(fires[k % fires.length]);

        // Integrate + write attributes for the smoke pool.
        for (let i = 0; i < POOL; i++) {
            if (ss.life[i] <= 0) continue;
            ss.life[i] -= dt;
            if (ss.life[i] <= 0) {
                ss.color[i * 4 + 3] = 0;
                continue;
            }
            ss.x[i] += ss.vx[i] * dt;
            ss.y[i] += ss.vy[i] * dt;
            ss.z[i] += ss.vz[i] * dt;
            const j = i * 3;
            ss.position[j] = ss.x[i];
            ss.position[j + 1] = ss.y[i];
            ss.position[j + 2] = ss.z[i];
            const f = ss.life[i] / ss.maxLife[i];
            const age = 1 - f;
            const c = i * 4;
            ss.color[c] = 0.72;
            ss.color[c + 1] = 0.72;
            ss.color[c + 2] = 0.75;
            ss.color[c + 3] = SMOKE_ALPHA * f * Math.min(1, age * 6);
        }
        smokePool.geo.attributes.position.needsUpdate = true;
        smokePool.geo.attributes.color.needsUpdate = true;

        // Integrate + write attributes for the sparks/fire pool.
        for (let i = 0; i < POOL; i++) {
            if (gs.life[i] <= 0) continue;
            gs.life[i] -= dt;
            if (gs.life[i] <= 0) {
                gs.color[i * 4 + 3] = 0;
                continue;
            }
            gs.vy[i] += gs.grav[i] * dt;
            gs.x[i] += gs.vx[i] * dt;
            gs.y[i] += gs.vy[i] * dt;
            gs.z[i] += gs.vz[i] * dt;
            const j = i * 3;
            gs.position[j] = gs.x[i];
            gs.position[j + 1] = gs.y[i];
            gs.position[j + 2] = gs.z[i];
            const f = gs.life[i] / gs.maxLife[i];
            const c = i * 4;
            if (gs.kind[i] === 1) {
                const flick = 0.75 + 0.25 * Math.sin(clock * 30 + i * 1.7);
                gs.color[c] = flick;
                gs.color[c + 1] = 0.1 + 0.5 * f * flick;
                gs.color[c + 2] = 0.12 * f;
                gs.color[c + 3] = 0.85 * f;
            } else {
                gs.color[c] = 1;
                gs.color[c + 1] = 0.8 * f;
                gs.color[c + 2] = 0.3 * f * f;
                gs.color[c + 3] = f;
            }
        }
        glowPool.geo.attributes.position.needsUpdate = true;
        glowPool.geo.attributes.color.needsUpdate = true;
    }

    function dispose() {
        for (const p of [smokePool, glowPool]) {
            p.texture.dispose();
            p.material.dispose();
            p.geo.dispose();
        }
        smokeSources.clear();
        fires.length = 0;
        group.clear();
    }

    return { group, smoke, sparks, fire, burst, update, dispose };
}
import * as THREE from 'three';

// Three fixed particle pools sharing ring-buffer recycling: grey smoke
// (NormalBlending), sparks (small, AdditiveBlending) and big flames +
// explosion fireball (large additive sprites — visible from the chase cam).
// Dead slots stay in the draw but carry zero alpha.
const POOL = 400;
const SMOKE_RATE = 26;    // puffs per second at level 1
const SMOKE_ALPHA = 0.5;
const SPARK_GRAV = -20;   // m/s^2
const SPARK_LIFE_MAX = 0.55;
const SMOKE_STALE = 0.3;  // s without a smoke() call -> drain the source
const FIRE_RATE = 160;    // particles per second per burning car
const FIRE_LIFE = 0.75;
const FIREBALL_N = 90;    // explosion dome particle count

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
    const sparkTex = radialSprite(32, [
        [0, 'rgba(255,255,255,1)'],
        [0.35, 'rgba(255,220,120,0.9)'],
        [1, 'rgba(255,120,20,0)'],
    ]);
    const fireTex = radialSprite(64, [
        [0, 'rgba(255,255,240,1)'],
        [0.25, 'rgba(255,210,90,0.95)'],
        [0.6, 'rgba(255,110,20,0.55)'],
        [1, 'rgba(255,60,0,0)'],
    ]);

    const smokePool = makePool(smokeTex, THREE.NormalBlending, 1.3);
    const sparkPool = makePool(sparkTex, THREE.AdditiveBlending, 0.35);
    const firePool = makePool(fireTex, THREE.AdditiveBlending, 3.2);
    group.add(smokePool.points, sparkPool.points, firePool.points);

    const ss = makeState(smokePool.position, smokePool.color);
    const gs = makeState(sparkPool.position, sparkPool.color);
    const fs = makeState(firePool.position, firePool.color);

    const smokeSources = new Map(); // 0.5 m cell key -> {x, z, level, acc}
    const fires = [];               // {x, z} while burning
    let fireAcc = 0;
    let clock = 0;

    function emitSmokePuff(x, z, spread = 0.25, y = 0) {
        const i = take(ss);
        ss.x[i] = x + rand(-spread, spread);
        ss.y[i] = 0.15 + y;
        ss.z[i] = z + rand(-spread, spread);
        ss.vx[i] = rand(-0.5, 0.5);
        ss.vy[i] = rand(1.0, 2.0);
        ss.vz[i] = rand(-0.5, 0.5);
        ss.maxLife[i] = rand(1.0, 1.4);
        ss.life[i] = ss.maxLife[i];
    }

    function emitSpark(x, z, y = 0) {
        const i = take(gs);
        const a = Math.random() * Math.PI * 2;
        const s = rand(3, 9);
        gs.x[i] = x;
        gs.y[i] = 0.2 + y;
        gs.z[i] = z;
        gs.vx[i] = Math.cos(a) * s;
        gs.vy[i] = rand(1.5, 6.5);
        gs.vz[i] = Math.sin(a) * s;
        gs.grav[i] = SPARK_GRAV;
        gs.maxLife[i] = rand(0.25, SPARK_LIFE_MAX);
        gs.life[i] = gs.maxLife[i];
    }

    function emitFireParticle(f) {
        const i = take(fs);
        fs.x[i] = f.x + rand(-0.5, 0.5);
        fs.y[i] = rand(0.1, 0.5) + f.y;
        fs.z[i] = f.z + rand(-0.5, 0.5);
        fs.vx[i] = rand(-1.2, 1.2);
        fs.vy[i] = rand(2.5, 6.5);
        fs.vz[i] = rand(-1.2, 1.2);
        fs.grav[i] = 0.5; // slight buoyancy, fire rises
        fs.maxLife[i] = rand(0.45, FIRE_LIFE);
        fs.life[i] = fs.maxLife[i];
    }

    function smoke(x, z, level, y = 0) {
        const key = Math.round(x * 2) + ':' + Math.round(z * 2);
        let s = smokeSources.get(key);
        if (!s) {
            s = { x, z, y, level: 0, acc: 0, t: clock };
            smokeSources.set(key, s);
        }
        s.x = x;
        s.z = z;
        s.y = y;
        s.level = Math.min(1, Math.max(0, level));
        s.t = clock;
    }

    function sparks(x, z, n, y = 0) {
        for (let k = 0; k < n; k++) emitSpark(x, z, y);
    }

    // One-shot crash cloud: wide smoke ring plus a spark burst.
    function burst(x, z, y = 0) {
        for (let k = 0; k < 26; k++) emitSmokePuff(x, z, 2.4, y);
        sparks(x, z, 18, y);
    }

    // Explosion: fast radial fireball dome + the burst cloud; the sustained
    // burn column (fire() sources) takes over right after.
    function explode(x, z, y = 0) {
        for (let k = 0; k < FIREBALL_N; k++) {
            const i = take(fs);
            const a = Math.random() * Math.PI * 2;
            const sp = rand(4, 16);
            fs.x[i] = x + rand(-0.4, 0.4);
            fs.y[i] = rand(0.2, 0.8) + y;
            fs.z[i] = z + rand(-0.4, 0.4);
            fs.vx[i] = Math.cos(a) * sp;
            fs.vz[i] = Math.sin(a) * sp;
            fs.vy[i] = rand(2, 9);
            fs.grav[i] = rand(-1, 1.5);
            fs.maxLife[i] = rand(0.35, 1.0);
            fs.life[i] = fs.maxLife[i];
        }
        burst(x, z, y);
    }

    function fire(x, z, on, y = 0) {
        let idx = -1;
        for (let i = 0; i < fires.length; i++) {
            const dx = fires[i].x - x;
            const dz = fires[i].z - z;
            if (dx * dx + dz * dz < 1 && Math.abs(fires[i].y - y) < 3) {
                idx = i; break;
            }
        }
        if (on) {
            if (idx < 0) fires.push({ x, z, y });
            else { fires[idx].x = x; fires[idx].z = z; fires[idx].y = y; }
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
            for (let k = 0; k < n; k++) emitSmokePuff(s.x, s.z, 0.25, s.y);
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

        // Integrate + write attributes for the spark pool.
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
            gs.color[c] = 1;
            gs.color[c + 1] = 0.8 * f;
            gs.color[c + 2] = 0.3 * f * f;
            gs.color[c + 3] = f;
        }
        sparkPool.geo.attributes.position.needsUpdate = true;
        sparkPool.geo.attributes.color.needsUpdate = true;

        // Integrate + write attributes for the fire pool.
        for (let i = 0; i < POOL; i++) {
            if (fs.life[i] <= 0) continue;
            fs.life[i] -= dt;
            if (fs.life[i] <= 0) {
                fs.color[i * 4 + 3] = 0;
                continue;
            }
            fs.vy[i] += fs.grav[i] * dt;
            fs.x[i] += fs.vx[i] * dt;
            fs.y[i] += fs.vy[i] * dt;
            fs.z[i] += fs.vz[i] * dt;
            const j = i * 3;
            fs.position[j] = fs.x[i];
            fs.position[j + 1] = fs.y[i];
            fs.position[j + 2] = fs.z[i];
            const f = fs.life[i] / fs.maxLife[i];
            const flick = 0.8 + 0.2 * Math.sin(clock * 24 + i * 2.3);
            const c = i * 4;
            fs.color[c] = flick;
            fs.color[c + 1] = 0.15 + 0.55 * f * flick;
            fs.color[c + 2] = 0.08 * f;
            fs.color[c + 3] = 0.9 * Math.min(1, f * 2.5);
        }
        firePool.geo.attributes.position.needsUpdate = true;
        firePool.geo.attributes.color.needsUpdate = true;
    }

    function dispose() {
        for (const p of [smokePool, sparkPool, firePool]) {
            p.texture.dispose();
            p.material.dispose();
            p.geo.dispose();
        }
        smokeSources.clear();
        fires.length = 0;
        group.clear();
    }

    return { group, smoke, sparks, fire, burst, explode, update, dispose };
}

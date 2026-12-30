import * as THREE from 'three';
import { topAt } from './tilemap.js';

export const SCENERY = {
    10: 'houseA', 11: 'houseB', 12: 'houseC',
    13: 'fence', 14: 'bush', 15: 'sign', 16: 'flag',
};

const HOUSE_PALETTES = {
    houseA: { wall: 0xe8dcc0, roof: 0xb03a2e },
    houseB: { wall: 0xe5d28a, roof: 0x2e5fb0 },
    houseC: { wall: 0xb8b4a8, roof: 0x3a6b35 },
};

const ROOF_ANGLE = Math.atan2(2.0, 5.4);
const TAU = Math.PI * 2;

// Scratch objects: update() rewrites instance matrices without allocating.
const _dummy = new THREE.Object3D();
const _rot = new THREE.Matrix4();
const _a = new THREE.Matrix4();
const _b = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
// Pennant rest pose: out from the pole at flap height. The update swings
// the pennant ABOUT THE POLE axis (lift, swing, reach out), so it orbits
// the pole instead of spinning about its own centre.
const PENNANT_T = new THREE.Matrix4().makeTranslation(0.71, 2.3, 0);
const PENNANT_LIFT = new THREE.Matrix4().makeTranslation(0, 2.3, 0);
const PENNANT_OFF = new THREE.Matrix4().makeTranslation(0.71, 0, 0);

function hash01(x, z) {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return s - Math.floor(s);
}

// Local part matrix relative to a prop's origin (build-time scratch use).
function part(x, y, z, rx, s) {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(rx || 0, 0, 0);
    _dummy.scale.setScalar(s === undefined ? 1 : s);
    _dummy.updateMatrix();
    return _dummy.matrix.clone();
}

// One bucket per (geometry, material) pair -> one InstancedMesh each.
function makeParts() {
    const geos = {
        body: new THREE.BoxGeometry(12, 3.2, 10),
        roofPanel: new THREE.BoxGeometry(12.8, 0.24, 5.8),
        ridge: new THREE.BoxGeometry(12.8, 0.3, 0.6),
        door: new THREE.BoxGeometry(0.16, 2.1, 1.3),
        window: new THREE.BoxGeometry(1.3, 1.0, 0.16),
        post: new THREE.BoxGeometry(0.18, 1.1, 0.18),
        rail: new THREE.BoxGeometry(8, 0.12, 0.1),
        blob: new THREE.IcosahedronGeometry(1, 0),
        signPost: new THREE.BoxGeometry(0.16, 2.2, 0.16),
        signBoard: new THREE.BoxGeometry(1.9, 1.1, 0.1),
        stripe: new THREE.BoxGeometry(0.28, 0.6, 0.06),
        flagPole: new THREE.BoxGeometry(0.14, 2.6, 0.14),
        flagPennant: new THREE.BoxGeometry(1.3, 0.55, 0.06),
    };
    const wall = {};
    const roof = {};
    for (const kind of Object.keys(HOUSE_PALETTES)) {
        wall[kind] = new THREE.MeshLambertMaterial(
            { color: HOUSE_PALETTES[kind].wall });
        roof[kind] = new THREE.MeshLambertMaterial(
            { color: HOUSE_PALETTES[kind].roof });
    }
    const dark = new THREE.MeshLambertMaterial({ color: 0x2a2622 });
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a5c35 });
    const bushA = new THREE.MeshLambertMaterial({ color: 0x2c5e22 });
    const bushB = new THREE.MeshLambertMaterial({ color: 0x356b2b });
    const board = new THREE.MeshLambertMaterial({ color: 0xe8e8e0 });
    const pole = new THREE.MeshLambertMaterial({ color: 0xf2f2ea });
    const pennant = new THREE.MeshLambertMaterial({ color: 0xc23a2c });
    const buckets = {};
    for (const kind of Object.keys(HOUSE_PALETTES)) {
        buckets[`body:${kind}`] = { geo: geos.body, mat: wall[kind] };
        buckets[`roof:${kind}`] = { geo: geos.roofPanel, mat: roof[kind] };
        buckets[`ridge:${kind}`] = { geo: geos.ridge, mat: roof[kind] };
    }
    buckets.door = { geo: geos.door, mat: dark };
    buckets.window = { geo: geos.window, mat: dark };
    buckets.post = { geo: geos.post, mat: wood };
    buckets.rail = { geo: geos.rail, mat: wood };
    buckets.blobA = { geo: geos.blob, mat: bushA };
    buckets.blobB = { geo: geos.blob, mat: bushB };
    buckets.signPost = { geo: geos.signPost, mat: wood };
    buckets.signBoard = { geo: geos.signBoard, mat: board };
    buckets.stripe = { geo: geos.stripe, mat: dark };
    buckets.pole = { geo: geos.flagPole, mat: pole };
    buckets.pennant = { geo: geos.flagPennant, mat: pennant };
    return { buckets };
}

function houseParts(kind) {
    return [
        [`body:${kind}`, part(0, 1.6, 0)],
        [`roof:${kind}`, part(0, 4.1, 2.7, ROOF_ANGLE)],
        [`roof:${kind}`, part(0, 4.1, -2.7, -ROOF_ANGLE)],
        [`ridge:${kind}`, part(0, 5.15, 0)],
        // Door on the +x wall (+x is the prop's facing).
        ['door', part(6.02, 1.05, 0)],
        ['window', part(-2.6, 1.9, 5.0)],
        ['window', part(2.6, 1.9, 5.0)],
        ['window', part(0, 1.9, -5.0)],
    ];
}

function fenceParts() {
    return [
        ['post', part(-4, 0.55, 0)],
        ['post', part(0, 0.55, 0)],
        ['post', part(4, 0.55, 0)],
        ['rail', part(0, 0.45, 0)],
        ['rail', part(0, 0.9, 0)],
    ];
}

function bushParts(p) {
    const h1 = hash01(p.x, p.y);
    const h2 = hash01(p.y, p.x);
    return [
        ['blobA', part(0, 0.75, 0, 0, 0.85)],
        ['blobB', part(0.5 + h1 * 0.2, 0.5, 0.35, 0, 0.55)],
        ['blobB', part(-0.45, 0.55, -0.3 - h2 * 0.2, 0, 0.5)],
    ];
}

function signParts() {
    return [
        ['signPost', part(0, 1.1, 0)],
        ['signBoard', part(0, 2.0, 0)],
        // Board faces local +z; stripes on the front face read as lettering.
        ['stripe', part(-0.55, 2.0, 0.08)],
        ['stripe', part(0, 2.0, 0.08)],
        ['stripe', part(0.55, 2.0, 0.08)],
    ];
}

export function buildScenery(track) {
    const group = new THREE.Group();
    group.name = 'scenery';
    const ts = track.tileSize;
    const { buckets } = makeParts();

    // Bucket key -> instance entries; animated entries carry extra state.
    const items = {};
    const flags = [];    // public metadata only: { cp, phase }
    const pennants = []; // internal: { mesh, index, propM, phase, cp }
    const bushes = [];   // internal: { propM, phase, blobs: [...] }

    for (const p of track.props) {
        const kind = SCENERY[p.tile];
        if (!kind) continue;
        let plist;
        let scale = 1;
        let spin = 0;
        let bushRec = null;
        if (kind.startsWith('house')) {
            // Hash-based scale and spin are baked into the prop matrix.
            scale = 0.9 + hash01(p.x, p.y) * 0.25;
            spin = (hash01(p.y, p.x) - 0.5) * 0.1;
            plist = houseParts(kind);
        } else if (kind === 'fence') {
            plist = fenceParts();
        } else if (kind === 'bush') {
            plist = bushParts(p);
            bushRec = { phase: hash01(p.y, p.x) * TAU, blobs: [] };
            bushes.push(bushRec);
        } else if (kind === 'sign') {
            plist = signParts();
        } else {
            plist = [['pole', part(0, 1.3, 0)]];
        }

        // Props stand on the surface the render draws: flat on a box cell,
        // on the sloped wedge of a ramp cell. A bilinear blend (elevAt) bled
        // a neighbour's height across the boundary and sank deck poles.
        _dummy.position.set(p.x * ts, topAt(track, p.x * ts, p.y * ts),
            p.y * ts);
        _dummy.rotation.set(0, p.rot + spin, 0);
        _dummy.scale.setScalar(scale);
        _dummy.updateMatrix();
        const propM = _dummy.matrix.clone();
        if (bushRec) bushRec.propM = propM;

        if (kind === 'flag') {
            const cp = Math.floor(flags.length / 2);
            const phase = hash01(p.x, p.y) * TAU;
            flags.push({ cp, phase });
            pennants.push({ mesh: null, index: 0, propM, phase, cp });
            plist.push(['pennant', PENNANT_T]);
        }

        for (const [key, local] of plist) {
            const item = { propM, local };
            if (bushRec) item.bush = bushRec;
            if (kind === 'flag' && key === 'pennant') {
                item.flag = pennants[pennants.length - 1];
            }
            (items[key] || (items[key] = [])).push(item);
        }
    }

    for (const key of Object.keys(buckets)) {
        const list = items[key];
        if (!list || !list.length) continue;
        const bucket = buckets[key];
        const mesh = new THREE.InstancedMesh(
            bucket.geo, bucket.mat, list.length);
        mesh.name = key;
        list.forEach((item, i) => {
            _a.multiplyMatrices(item.propM, item.local);
            mesh.setMatrixAt(i, _a);
            if (item.bush) {
                item.bush.blobs.push({ mesh, index: i, local: item.local });
            }
            if (item.flag) {
                item.flag.mesh = mesh;
                item.flag.index = i;
            }
        });
        mesh.instanceMatrix.needsUpdate = true;
        group.add(mesh);
    }

    function isHidden(hidden, cp) {
        if (Array.isArray(hidden)) return hidden.indexOf(cp) >= 0;
        return hidden.has(cp);
    }

    // Ambient motion: pennants flap, bushes sway, hidden cps blink off.
    // Matrix rewrites only; no per-frame allocation.
    function update(t, hiddenCps) {
        for (const f of pennants) {
            if (hiddenCps && isHidden(hiddenCps, f.cp)) {
                f.mesh.setMatrixAt(f.index, ZERO);
                continue;
            }
            _rot.makeRotationY(Math.sin(t * 6 + f.phase) * 0.28);
            _b.multiplyMatrices(f.propM, PENNANT_LIFT).multiply(_rot)
                .multiply(PENNANT_OFF);
            f.mesh.setMatrixAt(f.index, _b);
        }
        for (const f of pennants) f.mesh.instanceMatrix.needsUpdate = true;
        for (const b of bushes) {
            _rot.makeRotationZ(Math.sin(t * 1.8 + b.phase) * 0.03);
            _a.multiplyMatrices(b.propM, _rot);
            for (const blob of b.blobs) {
                _b.multiplyMatrices(_a, blob.local);
                blob.mesh.setMatrixAt(blob.index, _b);
                blob.mesh.instanceMatrix.needsUpdate = true;
            }
        }
    }

    function dispose() {
        const seen = new Set();
        group.traverse((o) => {
            if (!o.material || seen.has(o.material)) return;
            seen.add(o.material);
            o.material.dispose();
        });
        group.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
        });
        group.clear();
    }

    return { group, dispose, flags, update };
}

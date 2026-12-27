import * as THREE from 'three';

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

function hash01(x, z) {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return s - Math.floor(s);
}

function mesh(geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
}

function makeParts() {
    const wall = {};
    const roof = {};
    for (const kind of Object.keys(HOUSE_PALETTES)) {
        wall[kind] = new THREE.MeshLambertMaterial({ color: HOUSE_PALETTES[kind].wall });
        roof[kind] = new THREE.MeshLambertMaterial({ color: HOUSE_PALETTES[kind].roof });
    }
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
    return {
        wall, roof, geos,
        dark: new THREE.MeshLambertMaterial({ color: 0x2a2622 }),
        wood: new THREE.MeshLambertMaterial({ color: 0x7a5c35 }),
        bushA: new THREE.MeshLambertMaterial({ color: 0x2c5e22 }),
        bushB: new THREE.MeshLambertMaterial({ color: 0x356b2b }),
        board: new THREE.MeshLambertMaterial({ color: 0xe8e8e0 }),
        pole: new THREE.MeshLambertMaterial({ color: 0xf2f2ea }),
        pennant: new THREE.MeshLambertMaterial({ color: 0xc23a2c }),
    };
}

function makeHouse(parts, kind, p) {
    const g = parts.geos;
    const obj = new THREE.Group();
    obj.add(mesh(g.body, parts.wall[kind], 0, 1.6, 0));
    const roofA = mesh(g.roofPanel, parts.roof[kind], 0, 4.1, 2.7);
    roofA.rotation.x = ROOF_ANGLE;
    const roofB = mesh(g.roofPanel, parts.roof[kind], 0, 4.1, -2.7);
    roofB.rotation.x = -ROOF_ANGLE;
    obj.add(roofA, roofB);
    obj.add(mesh(g.ridge, parts.roof[kind], 0, 5.15, 0));
    // Door on the +x wall (+x is the prop's facing).
    obj.add(mesh(g.door, parts.dark, 6.02, 1.05, 0));
    obj.add(mesh(g.window, parts.dark, -2.6, 1.9, 5.0));
    obj.add(mesh(g.window, parts.dark, 2.6, 1.9, 5.0));
    obj.add(mesh(g.window, parts.dark, 0, 1.9, -5.0));
    obj.scale.setScalar(0.9 + hash01(p.x, p.y) * 0.25);
    obj.userData.spin = (hash01(p.y, p.x) - 0.5) * 0.1;
    return obj;
}

function makeFence(parts) {
    const g = parts.geos;
    const obj = new THREE.Group();
    for (const x of [-4, 0, 4]) obj.add(mesh(g.post, parts.wood, x, 0.55, 0));
    obj.add(mesh(g.rail, parts.wood, 0, 0.45, 0));
    obj.add(mesh(g.rail, parts.wood, 0, 0.9, 0));
    return obj;
}

function makeBush(parts, p) {
    const h1 = hash01(p.x, p.y);
    const h2 = hash01(p.y, p.x);
    const obj = new THREE.Group();
    const blobs = [
        { s: 0.85, x: 0, y: 0.75, z: 0, mat: parts.bushA },
        { s: 0.55, x: 0.5 + h1 * 0.2, y: 0.5, z: 0.35, mat: parts.bushB },
        { s: 0.5, x: -0.45, y: 0.55, z: -0.3 - h2 * 0.2, mat: parts.bushB },
    ];
    for (const b of blobs) {
        const m = mesh(parts.geos.blob, b.mat, b.x, b.y, b.z);
        m.scale.setScalar(b.s);
        obj.add(m);
    }
    return obj;
}

function makeSign(parts) {
    const g = parts.geos;
    const obj = new THREE.Group();
    obj.add(mesh(g.signPost, parts.wood, 0, 1.1, 0));
    obj.add(mesh(g.signBoard, parts.board, 0, 2.0, 0));
    // Board faces local +z; stripes on the front face read as lettering.
    for (const x of [-0.55, 0, 0.55]) {
        obj.add(mesh(g.stripe, parts.dark, x, 2.0, 0.08));
    }
    return obj;
}

function makeFlag(parts, p) {
    const g = parts.geos;
    const obj = new THREE.Group();
    obj.add(mesh(g.flagPole, parts.pole, 0, 1.3, 0));
    const pennant = mesh(g.flagPennant, parts.pennant, 0.71, 2.3, 0);
    obj.add(pennant);
    obj.userData.pennant = pennant;
    return obj;
}

export function buildScenery(track) {
    const group = new THREE.Group();
    group.name = 'scenery';
    const ts = track.tileSize;
    const parts = makeParts();
    const flags = [];
    const bushes = [];

    for (const p of track.props) {
        const kind = SCENERY[p.tile];
        if (!kind) continue;
        let obj;
        if (kind.startsWith('house')) obj = makeHouse(parts, kind, p);
        else if (kind === 'fence') obj = makeFence(parts);
        else if (kind === 'bush') {
            obj = makeBush(parts, p);
            bushes.push({ group: obj, phase: hash01(p.y, p.x) * TAU });
        } else if (kind === 'flag') {
            obj = makeFlag(parts, p);
            flags.push({
                group: obj,
                pennant: obj.userData.pennant,
                phase: hash01(p.x, p.y) * TAU,
                cp: Math.floor(flags.length / 2),
            });
        } else obj = makeSign(parts);
        obj.position.set(p.x * ts, 0, p.y * ts);
        obj.rotation.y = p.rot + (obj.userData.spin || 0);
        group.add(obj);
    }

    // Ambient motion: pennants flap, bushes sway. No per-frame allocation.
    function update(t) {
        for (const f of flags) {
            f.pennant.rotation.y = Math.sin(t * 6 + f.phase) * 0.28;
        }
        for (const b of bushes) {
            b.group.rotation.z = Math.sin(t * 1.8 + b.phase) * 0.03;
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

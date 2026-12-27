import * as THREE from 'three';
import {
    TILE, createTileTextures, surfaceMaskAt, createSurfaceTextures,
} from './tiles.js';
import { buildScenery } from './props.js';

// Per-type render height; tiny offsets keep neighbouring tile planes from
// z-fighting where they meet. Water sits slightly lower and is see-through.
const TILE_Y = { 0: 0.0, 1: 0.02, 2: 0.03, 3: 0.04, 4: -0.02 };
const TILE_COLOR = { 5: 0x74747c };

function hash01(x, z) {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return s - Math.floor(s);
}

function instanceGrid(mesh, dummy, pts, y, setup) {
    pts.forEach((p, i) => {
        dummy.position.set(p.x, y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        if (setup) setup(dummy, p, i);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
}

export function buildTrack(track) {
    const group = new THREE.Group();
    group.name = 'track';
    const ts = track.tileSize;
    const dummy = new THREE.Object3D();
    const textures = createTileTextures();

    // Dark underlay spanning the whole map hides gaps at the edges.
    const underGeo = new THREE.PlaneGeometry(track.cols * ts, track.rows * ts);
    const underMat = new THREE.MeshLambertMaterial({ color: 0x101a0e });
    const under = new THREE.Mesh(underGeo, underMat);
    under.rotation.x = -Math.PI / 2;
    under.position.set((track.cols * ts) / 2, -0.06, (track.rows * ts) / 2);
    group.add(under);

    // One InstancedMesh per ground tile type (rock uses boxes, rest planes).
    const cells = {};
    const maskedCells = {};
    const MASKED = [TILE.ROAD, TILE.DIRT, TILE.WATER];
    for (let row = 0; row < track.rows; row++) {
        for (let col = 0; col < track.cols; col++) {
            const id = track.tiles[row * track.cols + col];
            const cell = {
                x: (col + 0.5) * ts, z: (row + 0.5) * ts,
            };
            if (MASKED.includes(id)) {
                const mask = surfaceMaskAt(
                    track.tiles, track.cols, track.rows, col, row, id);
                const buckets = maskedCells[id] || (maskedCells[id] = {});
                (buckets[mask] = buckets[mask] || []).push(cell);
                continue;
            }
            (cells[id] = cells[id] || []).push(cell);
        }
    }
    for (const key of Object.keys(cells)) {
        const id = Number(key);
        const pts = cells[id];
        if (id === TILE.ROCK) {
            const geo = new THREE.BoxGeometry(ts, 1.4, ts);
            const mat = new THREE.MeshLambertMaterial({ color: TILE_COLOR[id] });
            const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
            instanceGrid(mesh, dummy, pts, 0.6, (d, p) => {
                d.rotation.y = hash01(p.x, p.z) * 0.12 - 0.06;
            });
            group.add(mesh);
        } else {
            const geo = new THREE.PlaneGeometry(ts, ts);
            geo.rotateX(-Math.PI / 2);
            const mat = new THREE.MeshLambertMaterial({ map: textures[id] });
            const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
            instanceGrid(mesh, dummy, pts, TILE_Y[id]);
            group.add(mesh);
        }
    }

    // Masked surfaces split into per-mask buckets: one InstancedMesh per
    // neighbour configuration so the seam fades and corners round, not
    // jagged. Water keeps its lower height; opaque, since there is no
    // bed below it and translucency only reads as void.
    for (const key of Object.keys(maskedCells)) {
        const id = Number(key);
        const texs = createSurfaceTextures(id);
        for (const mkey of Object.keys(maskedCells[id])) {
            const mask = Number(mkey);
            const pts = maskedCells[id][mask];
            const geo = new THREE.PlaneGeometry(ts, ts);
            geo.rotateX(-Math.PI / 2);
            const mat = new THREE.MeshLambertMaterial({ map: texs[mask] });
            const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
            instanceGrid(mesh, dummy, pts, TILE_Y[id]);
            group.add(mesh);
        }
    }

    // Props: one instanced mesh per geometry part, matrices shared per prop.
    const byType = {};
    let trees = null;
    for (const p of track.props) (byType[p.tile] = byType[p.tile] || []).push(p);

    function propMatrices(list) {
        return list.map((p) => {
            dummy.position.set(p.x * ts, 0, p.y * ts);
            dummy.rotation.set(0, p.rot, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            return dummy.matrix.clone();
        });
    }

    function instanced(geo, color, matrices, place) {
        if (!matrices.length) return null;
        const mesh = new THREE.InstancedMesh(
            geo, new THREE.MeshLambertMaterial({ color }), matrices.length);
        const m = new THREE.Matrix4();
        const local = new THREE.Matrix4();
        matrices.forEach((pm, i) => {
            local.copy(place(i));
            m.multiplyMatrices(pm, local);
            mesh.setMatrixAt(i, m);
        });
        mesh.instanceMatrix.needsUpdate = true;
        group.add(mesh);
        return mesh;
    }

    if (byType[6]) {
        const mats = propMatrices(byType[6]);
        const vary = (i) => {
            const s = 0.8 + hash01(byType[6][i].x, byType[6][i].y) * 0.5;
            return new THREE.Vector3(s, s, s);
        };
        instanced(new THREE.CylinderGeometry(0.35, 0.45, 1.8, 6), 0x5d4326,
            mats, () => new THREE.Matrix4().makeTranslation(0, 0.9, 0));
        const coneLocal = (i) => new THREE.Matrix4()
            .makeTranslation(0, 4.2, 0).scale(vary(i));
        const cones = instanced(
            new THREE.ConeGeometry(2.1, 5.2, 7), 0x2c5e22, mats, coneLocal);
        if (cones) {
            trees = {
                mesh: cones,
                mats,
                locals: mats.map((_, i) => coneLocal(i)),
                phase: byType[6].map((p) => hash01(p.y, p.x) * Math.PI * 2),
            };
        }
    }
    if (byType[7]) {
        const mats = propMatrices(byType[7]);
        instanced(new THREE.DodecahedronGeometry(1.5, 0), 0x84848c, mats, (i) => {
            const s = 0.7 + hash01(byType[7][i].x, byType[7][i].y) * 0.7;
            const m = new THREE.Matrix4().makeRotationY(hash01(byType[7][i].y, byType[7][i].x) * 6.28);
            m.scale(new THREE.Vector3(s, s * 0.75, s));
            m.setPosition(0, 0.8 * s, 0);
            return m;
        });
    }
    if (byType[8]) {
        const mats = propMatrices(byType[8]);
        // Gate spans local Z; rot 0 fits a start line for travel along +/-x.
        for (const side of [-1, 1]) {
            instanced(new THREE.CylinderGeometry(0.28, 0.28, 5.5, 8), 0xdadada,
                mats, () => new THREE.Matrix4()
                    .makeTranslation(0, 2.75, side * (ts - 0.5)));
        }
        instanced(new THREE.BoxGeometry(0.5, 1.6, ts * 2 - 1), 0xc23a2c, mats,
            () => new THREE.Matrix4().makeTranslation(0, 5.2, 0));
    }
    if (byType[9]) {
        const mats = propMatrices(byType[9]);
        const tire = new THREE.CylinderGeometry(1.0, 1.0, 0.42, 12);
        for (let k = 0; k < 3; k++) {
            instanced(tire, k === 1 ? 0xd8d8d8 : 0x1c1c1f, mats,
                () => new THREE.Matrix4().makeTranslation(0, 0.22 + k * 0.44, 0));
        }
    }

    // Scenery props (houses/fence/bush/sign) come from props.js.
    const scenery = buildScenery(track);
    group.add(scenery.group);

    function dispose() {
        const seen = new Set();
        group.traverse((o) => {
            if (!o.material || seen.has(o.material)) return;
            seen.add(o.material);
            if (o.material.map) o.material.map.dispose();
            o.material.dispose();
        });
        group.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
        });
        // Plain dirt/water textures never get a mesh (masked path takes them).
        for (const key of Object.keys(textures)) textures[key].dispose();
        group.clear();
    }

    // Ambient motion: scenery flags/bushes (pennant blink via hiddenCps),
    // tree sway. Accumulating clock t; safe for any monotonic t.
    const swayRot = new THREE.Matrix4();
    const swayOut = new THREE.Matrix4();
    function update(t, hiddenCps) {
        scenery.update(t, hiddenCps);
        if (trees) {
            for (let k = 0; k < trees.mats.length; k++) {
                const ph = trees.phase[k];
                const gust = Math.sin(t + ph)
                    + 0.5 * Math.sin(2.3 * t + ph * 1.7);
                swayRot.makeRotationZ(gust * 0.07);
                swayOut.multiplyMatrices(trees.mats[k], swayRot);
                swayOut.multiply(trees.locals[k]);
                trees.mesh.setMatrixAt(k, swayOut);
            }
            trees.mesh.instanceMatrix.needsUpdate = true;
        }
    }

    return { group, dispose, flags: scenery.flags, update };
}

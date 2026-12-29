import * as THREE from 'three';
import {
    TILE, TILE_DEFS, createTileTextures, surfaceMaskAt, createSurfaceTextures,
} from './tiles.js';
import { elevAt, surfacesAt, cellTilt, underLevels, LEVEL_JOIN }
    from './tilemap.js';
import { buildScenery } from './props.js';

// Per-type render height; tiny offsets keep neighbouring tile planes from
// z-fighting where they meet. Water sits slightly lower and is see-through.
const TILE_Y = { 0: 0.0, 1: 0.02, 2: 0.03, 3: 0.04, 4: -0.02 };
const TILE_COLOR = { 5: 0x74747c };
// Sun direction, matching game.js's directional light; the deck shadow is
// offset along its horizontal projection (physically: h * sun.xz / sun.y).
const SUN = { x: 60, y: 120, z: 40 };
const SHADOW_Y = 0.05;
const SHADOW_OPACITY = 0.35;
// Embankment skirts: a step down of at least this much gets a visible
// vertical face, so no elevated cell hovers over the ground beneath it.
const SKIRT_MIN = 0.5;
const CLIFF_COLOR = 0x6e6e76;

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
    const elev = track.elev || null;

    // Elevation at a cell centre (cell centres are the bilinear grid points,
    // so this is exactly the cell's elev value; 0 without an elev layer).
    const cellE = (col, row) => elevAt(track, (col + 0.5) * ts, (row + 0.5) * ts);

    // Surface texture sets cached per tile id (flat and ramp buckets share).
    const surfTex = {};
    const surfTexs = (id) => surfTex[id] || (surfTex[id] = createSurfaceTextures(id));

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
    const rampCells = {};
    // Ground types the render lays as seam-faded quads; tiledefs owns it.
    const MASKED = Object.entries(TILE_DEFS)
        .filter(([, d]) => d.surface).map(([id]) => Number(id));

    // Ramp cells come from tilemap.cellTilt, so the render tilt and the
    // physics ride height cannot disagree about where a ramp is.

    for (let row = 0; row < track.rows; row++) {
        for (let col = 0; col < track.cols; col++) {
            const id = track.tiles[row * track.cols + col];
            const cell = {
                x: (col + 0.5) * ts, z: (row + 0.5) * ts,
                e: cellE(col, row),
            };
            if (MASKED.includes(id)) {
                const ramp = cellTilt(track, col, row);
                if (ramp) {
                    // Ramp quads keep the pure-id mask: their N/S edges join
                    // other ramp/deck cells and must not grow grass fades.
                    const mask = surfaceMaskAt(
                        track.tiles, track.cols, track.rows, col, row, id);
                    const buckets = rampCells[id] || (rampCells[id] = {});
                    (buckets[mask] = buckets[mask] || []).push({
                        x: cell.x, z: cell.z, e: cell.e, ...ramp,
                    });
                    continue;
                }
                const mask = surfaceMaskAt(
                    track.tiles, track.cols, track.rows, col, row, id, elev,
                    track.underIndex);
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
            // Plain ground lifts with its cell height (deck-side shoulders).
            instanceGrid(mesh, dummy, pts, 0, (d, p) => {
                d.position.y = TILE_Y[id] + p.e;
            });
            group.add(mesh);
        }
    }

    // Masked surfaces split into per-mask buckets: one InstancedMesh per
    // neighbour configuration so the seam fades and corners round, not
    // jagged. Instances lift by their cell elevation (deck plateaus ride
    // at h); water keeps its lower offset, opaque (no bed below it).
    for (const key of Object.keys(maskedCells)) {
        const id = Number(key);
        const texs = surfTexs(id);
        for (const mkey of Object.keys(maskedCells[id])) {
            const mask = Number(mkey);
            const pts = maskedCells[id][mask];
            const geo = new THREE.PlaneGeometry(ts, ts);
            geo.rotateX(-Math.PI / 2);
            const mat = new THREE.MeshLambertMaterial({ map: texs[mask] });
            const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
            instanceGrid(mesh, dummy, pts, 0, (d, p) => {
                d.position.y = TILE_Y[id] + p.e;
            });
            group.add(mesh);
        }
    }

    // Ramp cells: tilted quads (per-instance rotation, one mesh per
    // mask bucket) plus yellow chevron arms pointing uphill.
    for (const key of Object.keys(rampCells)) {
        const id = Number(key);
        const texs = surfTexs(id);
        for (const mkey of Object.keys(rampCells[id])) {
            const pts = rampCells[id][mkey];
            const geo = new THREE.PlaneGeometry(ts, ts);
            geo.rotateX(-Math.PI / 2);
            const mat = new THREE.MeshLambertMaterial({ map: texs[Number(mkey)] });
            const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
            instanceGrid(mesh, dummy, pts, 0, (d, p) => {
                d.position.y = p.y + TILE_Y[id];
                d.rotation.set(-Math.atan(p.sz), 0, Math.atan(p.sx));
            });
            group.add(mesh);
        }
    }

    // Ground-level quads beneath a deck: a marked lower level gets an extra
    // quad only where the topmost sits meaningfully above it, so a marked
    // cell whose topmost already equals the lower height keeps its single
    // ground quad instead of a duplicate that z-fights.
    function buildUnderQuads() {
        if (!track.under) return;
        const buckets = {};
        for (const u of track.under) {
            const id = track.tiles[u.r * track.cols + u.c];
            const x = (u.c + 0.5) * ts;
            const z = (u.r + 0.5) * ts;
            if (elevAt(track, x, z) - u.h <= 0.5) continue;
            // Neighbour counts when it offers this same level as a surface.
            const same = (c, r) => c >= 0 && r >= 0 && c < track.cols
                && r < track.rows
                && track.tiles[r * track.cols + c] === id
                && surfacesAt(track, (c + 0.5) * ts, (r + 0.5) * ts)
                    .includes(u.h);
            let mask = 0;
            if (same(u.c, u.r - 1)) mask |= 1;
            if (same(u.c + 1, u.r)) mask |= 2;
            if (same(u.c, u.r + 1)) mask |= 4;
            if (same(u.c - 1, u.r)) mask |= 8;
            const byMask = buckets[id] || (buckets[id] = {});
            (byMask[mask] = byMask[mask] || []).push({ x, z, h: u.h });
        }
        for (const key of Object.keys(buckets)) {
            const id = Number(key);
            const texs = surfTexs(id);
            for (const mkey of Object.keys(buckets[id])) {
                const pts = buckets[id][mkey];
                const geo = new THREE.PlaneGeometry(ts, ts);
                geo.rotateX(-Math.PI / 2);
                const mat = new THREE.MeshLambertMaterial({
                    map: texs[Number(mkey)],
                });
                const mesh = new THREE.InstancedMesh(geo, mat, pts.length);
                instanceGrid(mesh, dummy, pts, 0, (d, p) => {
                    d.position.y = TILE_Y[id] + p.h;
                });
                group.add(mesh);
            }
        }
    }

    function buildChevrons() {
        const list = [];
        for (const key of Object.keys(rampCells)) {
            if (Number(key) !== TILE.ROAD) continue;
            for (const mkey of Object.keys(rampCells[key])) {
                list.push(...rampCells[key][mkey]);
            }
        }
        if (!list.length) return;
        const geo = new THREE.BoxGeometry(0.45, 0.12, 3.0);
        const mat = new THREE.MeshLambertMaterial({ color: 0xf2c230 });
        const mesh = new THREE.InstancedMesh(geo, mat, list.length * 2);
        let i = 0;
        for (const p of list) {
            const zAxis = Math.abs(p.sz) >= Math.abs(p.sx);
            const u = zAxis ? Math.sign(p.sz) : Math.sign(p.sx);
            for (const s of [-1, 1]) {
                // Two arms meeting at an apex on the uphill side.
                let yaw;
                if (zAxis) yaw = u > 0 ? Math.PI - s * 0.5 : s * 0.5;
                else yaw = u > 0 ? -Math.PI / 2 + s * 0.5 : Math.PI / 2 - s * 0.5;
                const ox = zAxis ? s * 0.72 : -u * 0.12;
                const oz = zAxis ? -u * 0.12 : s * 0.72;
                dummy.position.set(p.x + ox, p.y + TILE_Y[TILE.ROAD] + 0.14,
                    p.z + oz);
                dummy.rotation.set(zAxis ? -Math.atan(p.sz) : 0, yaw,
                    zAxis ? 0 : Math.atan(p.sx));
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                mesh.setMatrixAt(i++, dummy.matrix);
            }
        }
        mesh.instanceMatrix.needsUpdate = true;
        group.add(mesh);
    }

    // Deck edge rails: auto-derived from the elevation boundary — an
    // elevated cell next to a lower cell of a DIFFERENT surface. Rails on
    // same-surface seams would block the ramp mouth or the trunk passing
    // under the deck, so those stay open. Red/white alternate per segment.
    function buildRails() {
        if (!elev) return;
        const rails = [];
        for (let row = 0; row < track.rows; row++) {
            for (let col = 0; col < track.cols; col++) {
                const e = cellE(col, row);
                if (e <= 0.01) continue;
                const id = track.tiles[row * track.cols + col];
                const edge = (c, r) => {
                    if (c < 0 || r < 0 || c >= track.cols || r >= track.rows) {
                        return;
                    }
                    if (cellE(c, r) > 0.01) return;
                    if (track.tiles[r * track.cols + c] === id) return;
                    rails.push({
                        x: (col + 0.5 + (c - col) / 2) * ts,
                        z: (row + 0.5 + (r - row) / 2) * ts,
                        y: e,
                        alongX: r !== row,
                    });
                };
                edge(col, row - 1);
                edge(col, row + 1);
                edge(col - 1, row);
                edge(col + 1, row);
            }
        }
        if (!rails.length) return;
        const geo = new THREE.BoxGeometry(0.35, 0.7, ts);
        [0xc23a2c, 0xe8e8e0].forEach((color, phase) => {
            const pts = rails.filter((_, i) => i % 2 === phase);
            if (!pts.length) return;
            const mesh = new THREE.InstancedMesh(
                geo, new THREE.MeshLambertMaterial({ color }), pts.length);
            instanceGrid(mesh, dummy, pts, 0, (d, p) => {
                d.position.y = p.y + 0.3;
                d.rotation.y = p.alongX ? Math.PI / 2 : 0;
            });
            group.add(mesh);
        });
    }

    // One translucent shadow quad under the top-level footprint, offset
    // along the sun's horizontal direction — the height cue from above.
    function buildShadow() {
        if (!elev) return;
        let top = 0;
        for (const e of elev) if (e > top) top = e;
        if (top <= 0) return;
        let c0 = Infinity;
        let c1 = -Infinity;
        let r0 = Infinity;
        let r1 = -Infinity;
        for (let row = 0; row < track.rows; row++) {
            for (let col = 0; col < track.cols; col++) {
                if (elev[row * track.cols + col] < top - 0.01) continue;
                if (col < c0) c0 = col;
                if (col > c1) c1 = col;
                if (row < r0) r0 = row;
                if (row > r1) r1 = row;
            }
        }
        if (c1 < c0) return;
        const geo = new THREE.PlaneGeometry((c1 - c0 + 1) * ts, (r1 - r0 + 1) * ts);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshLambertMaterial({
            color: 0x000000, transparent: true, opacity: SHADOW_OPACITY,
            depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(
            ((c0 + c1 + 1) / 2) * ts - (SUN.x / SUN.y) * top,
            SHADOW_Y,
            ((r0 + r1 + 1) / 2) * ts - (SUN.z / SUN.y) * top);
        group.add(mesh);
    }

    // Vertical skirts on the elevated cells' down-steps: the deck and its
    // ramps read as solid embankments instead of slabs hovering over the
    // ground, and the wall the physics refuses is the wall you can see.
    // Ramp mouths stay open — a step smaller than a level change with a
    // driveable surface on both sides is a slope the car crosses, not a face.
    function buildCliffs() {
        if (!elev) return;
        const skirts = [];
        const driveable = (c, r) => {
            if (c < 0 || r < 0 || c >= track.cols || r >= track.rows) {
                return false;
            }
            const d = TILE_DEFS[track.tiles[r * track.cols + c]];
            return d.surface === true && d.solid !== true;
        };
        for (let row = 0; row < track.rows; row++) {
            for (let col = 0; col < track.cols; col++) {
                const e = cellE(col, row);
                if (e <= SKIRT_MIN) continue;
                const cx = (col + 0.5) * ts;
                const cz = (row + 0.5) * ts;
                const edge = (c, r, x, z, yaw) => {
                    if (c < 0 || r < 0 || c >= track.cols
                            || r >= track.rows) return;
                    const en = cellE(c, r);
                    const drop = e - en;
                    if (drop < SKIRT_MIN) return;
                    if (drop < LEVEL_JOIN && driveable(c, r)) return;
                    // an under level continuing into a driveable
                    // neighbour is a corridor: the car drives through
                    const under = underLevels(track, col, row);
                    if (under.length && driveable(c, r) && under.some(
                            (uh) => Math.abs(en - uh) < LEVEL_JOIN)) {
                        return;
                    }
                    skirts.push({
                        x, z, y: (e + en) / 2, drop: drop + 0.1, yaw,
                    });
                };
                edge(col, row - 1, cx, row * ts, Math.PI);
                edge(col, row + 1, cx, (row + 1) * ts, 0);
                edge(col - 1, row, col * ts, cz, -Math.PI / 2);
                edge(col + 1, row, (col + 1) * ts, cz, Math.PI / 2);
            }
        }
        if (!skirts.length) return;
        const geo = new THREE.PlaneGeometry(ts, 1);
        const mat = new THREE.MeshLambertMaterial({
            color: CLIFF_COLOR, side: THREE.DoubleSide,
        });
        const mesh = new THREE.InstancedMesh(geo, mat, skirts.length);
        instanceGrid(mesh, dummy, skirts, 0, (d, p) => {
            d.position.set(p.x, p.y, p.z);
            d.rotation.set(0, p.yaw, 0);
            d.scale.set(1, p.drop, 1);
        });
        group.add(mesh);
    }

    buildChevrons();
    buildUnderQuads();
    buildCliffs();
    buildRails();
    buildShadow();

    // Props: one instanced mesh per geometry part, matrices shared per prop.
    const byType = {};
    let trees = null;
    for (const p of track.props) (byType[p.tile] = byType[p.tile] || []).push(p);

    function propMatrices(list) {
        return list.map((p) => {
            const wx = p.x * ts;
            const wz = p.y * ts;
            dummy.position.set(wx, elevAt(track, wx, wz), wz);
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

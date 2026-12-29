import * as THREE from 'three';
import {
    TILE, TILE_DEFS, createTileTextures, surfaceMaskAt, createSurfaceTextures,
} from './tiles.js';
import { elevAt, surfacesAt, blockKind, cornerHeights, rampAxis,
    CORRIDOR_H } from './tilemap.js';
import { buildTrackBlocks } from './blocks.js';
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
// One colour for every block side face (docs/block-tiles.md): the elevated
// track reads as a single solid embankment.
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
    // Ground types the render lays as seam-faded quads; tiledefs owns it.
    const MASKED = Object.entries(TILE_DEFS)
        .filter(([, d]) => d.surface).map(([id]) => Number(id));

    for (let row = 0; row < track.rows; row++) {
        for (let col = 0; col < track.cols; col++) {
            // Round-10 block model: every elevated cell is a closed block
            // (box/wedge/tunnel) that buildBlocks draws; only plain ground
            // cells reach the quad buckets below.
            if (blockKind(track, col, row)) continue;
            const id = track.tiles[row * track.cols + col];
            const cell = {
                x: (col + 0.5) * ts, z: (row + 0.5) * ts,
                e: cellE(col, row),
            };
            if (MASKED.includes(id)) {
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
            // Blocks own every elevated cell now; the lift stays a no-op
            // safeguard for plain ground.
            instanceGrid(mesh, dummy, pts, 0, (d, p) => {
                d.position.y = TILE_Y[id] + p.e;
            });
            group.add(mesh);
        }
    }

    // Masked surfaces split into per-mask buckets: one InstancedMesh per
    // neighbour configuration so the seam fades and corners round, not
    // jagged. Plain ground only (the blocks own the elevated cells); water
    // keeps its lower offset, opaque (no bed below it).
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

    // Round-10 blocks (docs/block-tiles.md): one merged side mesh carrying
    // every vertical/underside face + one textured top mesh per elevated
    // cell. The generator is pure; this is where its groups become three
    // objects. Tops get no TILE_Y: the block sides reach the corner heights
    // exactly, and an offset top would open a slit under its edges.
    function buildBlocks() {
        const groups = buildTrackBlocks(track, {
            cornerHeights, rampAxis, blockKind, CORRIDOR_H,
        });
        for (const g of groups) {
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position',
                new THREE.BufferAttribute(new Float32Array(g.positions), 3));
            geo.setAttribute('normal',
                new THREE.BufferAttribute(new Float32Array(g.normals), 3));
            if (g.material === 'side') {
                geo.setIndex(g.indices);
                const mesh = new THREE.Mesh(geo,
                    new THREE.MeshLambertMaterial({ color: CLIFF_COLOR }));
                mesh.name = 'block-sides';
                group.add(mesh);
                continue;
            }
            // Ramp tops keep the pure-id mask (their N/S edges join other
            // ramp/deck cells and must not grow grass fades); flat block
            // tops use the level-aware mask, like the deck quads they
            // replace. Non-surface ids (the raised grass shoulder) use the
            // plain tile texture.
            const id = track.tiles[g.row * track.cols + g.col];
            const wedge = blockKind(track, g.col, g.row) === 'wedge';
            const tex = MASKED.includes(id)
                ? surfTexs(id)[surfaceMaskAt(track.tiles, track.cols,
                    track.rows, g.col, g.row, id,
                    wedge ? undefined : elev,
                    wedge ? undefined : track.underIndex)]
                : textures[id];
            // The generator's uv v-axis runs north->south; flip it so the
            // masked textures land on the same world edges as the flat
            // quads they replace (three plane uvs are v south->north).
            const uvs = new Array(g.uvs.length);
            for (let i = 0; i < g.uvs.length; i += 2) {
                uvs[i] = g.uvs[i];
                uvs[i + 1] = 1 - g.uvs[i + 1];
            }
            geo.setAttribute('uv', new THREE.BufferAttribute(
                new Float32Array(uvs), 2));
            geo.setIndex(g.indices);
            const mesh = new THREE.Mesh(geo,
                new THREE.MeshLambertMaterial({ map: tex }));
            mesh.name = `block-top-${g.col}-${g.row}`;
            mesh.userData = { col: g.col, row: g.row };
            group.add(mesh);
        }
    }

    // Ground-level quads beneath a deck: a marked lower level gets an extra
    // quad only where the topmost sits meaningfully above it, so a marked
    // cell whose topmost already equals the lower height keeps its single
    // ground quad instead of a duplicate that z-fights. These are the
    // tunnel corridor floors - the block model leaves the floor open.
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

    // Chevron arms on the wedge tops: two per ramp road cell, lying on the
    // block's own top plane - gradient and height both come from the same
    // cornerHeights the mesh carries, so they can no longer slap on.
    function buildChevrons() {
        const list = [];
        for (let row = 0; row < track.rows; row++) {
            for (let col = 0; col < track.cols; col++) {
                if (blockKind(track, col, row) !== 'wedge') continue;
                if (track.tiles[row * track.cols + col] !== TILE.ROAD) {
                    continue;
                }
                const hs = cornerHeights(track, col, row);
                const zAxis = rampAxis(track, col, row) === 'ns';
                // Signed gradient of the top plane along the ramp axis and
                // its centre height (the average of the four corners).
                const grad = zAxis
                    ? ((hs[2] + hs[3]) - (hs[0] + hs[1])) / (2 * ts)
                    : ((hs[1] + hs[2]) - (hs[0] + hs[3])) / (2 * ts);
                list.push({
                    x: (col + 0.5) * ts, z: (row + 0.5) * ts,
                    y: (hs[0] + hs[1] + hs[2] + hs[3]) / 4,
                    grad, zAxis,
                });
            }
        }
        if (!list.length) return;
        const geo = new THREE.BoxGeometry(0.45, 0.12, 3.0);
        const mat = new THREE.MeshLambertMaterial({ color: 0xf2c230 });
        const mesh = new THREE.InstancedMesh(geo, mat, list.length * 2);
        let i = 0;
        for (const p of list) {
            const u = Math.sign(p.grad);
            for (const s of [-1, 1]) {
                // Two arms meeting at an apex on the uphill side.
                let yaw;
                if (p.zAxis) yaw = u > 0 ? Math.PI - s * 0.5 : s * 0.5;
                else yaw = u > 0 ? -Math.PI / 2 + s * 0.5 : Math.PI / 2 - s * 0.5;
                const ox = p.zAxis ? s * 0.72 : -u * 0.12;
                const oz = p.zAxis ? -u * 0.12 : s * 0.72;
                dummy.position.set(p.x + ox, p.y + 0.14, p.z + oz);
                dummy.rotation.set(p.zAxis ? -Math.atan(p.grad) : 0, yaw,
                    p.zAxis ? 0 : Math.atan(p.grad));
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
    // under the deck, so those stay open. Wedge edges are ramp mouths and
    // stay open too. Red/white alternate per segment.
    function buildRails() {
        if (!elev) return;
        const rails = [];
        for (let row = 0; row < track.rows; row++) {
            for (let col = 0; col < track.cols; col++) {
                const e = cellE(col, row);
                if (e <= 0.01) continue;
                if (blockKind(track, col, row) === 'wedge') continue;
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

    buildBlocks();
    buildChevrons();
    buildUnderQuads();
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

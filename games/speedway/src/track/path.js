import { solidAt, solidPropAt, gripAt } from './tilemap.js';

const SNAP_ANGLES = 16;
const SNAP_RINGS = 10;

export function createPath(track) {
    const cps = track.checkpoints.map((c) => ({
        x: c.x * track.tileSize,
        z: c.y * track.tileSize,
    }));
    const segs = [];
    let loopLen = 0;
    for (let i = 0; i < cps.length; i++) {
        const a = cps[i];
        const b = cps[(i + 1) % cps.length];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        segs.push({
            ax: a.x, az: a.z,
            len, dirX: dx / len, dirZ: dz / len, start: loopLen,
        });
        loopLen += len;
    }

    function nearest(x, z) {
        let best = null;
        for (let i = 0; i < segs.length; i++) {
            const seg = segs[i];
            const dx = seg.dirX * seg.len;
            const dz = seg.dirZ * seg.len;
            let t = ((x - seg.ax) * dx + (z - seg.az) * dz) / (seg.len * seg.len);
            t = Math.min(1, Math.max(0, t));
            const px = seg.ax + dx * t;
            const pz = seg.az + dz * t;
            const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
            if (best === null || d2 < best.d2) {
                best = { i, d2, px, pz, seg, t };
            }
        }
        let s = best.seg.start + best.t * best.seg.len;
        if (s >= loopLen) s -= loopLen;
        return {
            x: best.px, z: best.pz,
            dirX: best.seg.dirX, dirZ: best.seg.dirZ, s, i: best.i,
        };
    }

    function project(x, z) {
        const n = nearest(x, z);
        return { x: n.x, z: n.z, dirX: n.dirX, dirZ: n.dirZ, s: n.s };
    }

    function behind(x, z, meters) {
        const near = nearest(x, z);
        let target = (near.s - meters) % loopLen;
        if (target < 0) target += loopLen;
        // Walk backwards from the projected segment; wraps handle loop end.
        let i = near.i;
        for (let guard = 0; guard <= segs.length; guard++) {
            const seg = segs[i];
            if (target >= seg.start && target < seg.start + seg.len) break;
            i = (i - 1 + segs.length) % segs.length;
        }
        const seg = segs[i];
        const d = target - seg.start;
        return {
            x: seg.ax + seg.dirX * d,
            z: seg.az + seg.dirZ * d,
            dirX: seg.dirX, dirZ: seg.dirZ,
        };
    }

    function freeAt(cx, cz) {
        return !solidAt(track, cx, cz) && !solidPropAt(track, cx, cz);
    }

    function snapRing(x, z, minGrip) {
        const step = track.tileSize / 2;
        for (let ring = 1; ring <= SNAP_RINGS; ring++) {
            const r = ring * step;
            let best = null;
            for (let k = 0; k < SNAP_ANGLES; k++) {
                const a = (k / SNAP_ANGLES) * Math.PI * 2;
                const cx = x + Math.cos(a) * r;
                const cz = z + Math.sin(a) * r;
                if (!freeAt(cx, cz)) continue;
                const grip = gripAt(track, cx, cz);
                if (grip < minGrip) continue;
                if (best === null || grip > best.grip) best = { x: cx, z: cz, grip };
            }
            if (best !== null) return best;
        }
        return null;
    }

    function roadSnap(x, z, minGrip = 0) {
        if (freeAt(x, z) && gripAt(track, x, z) >= minGrip) {
            return { x, z };
        }
        // minGrip > 0 prefers high-grip ground (respawns land on the road);
        // falls back to any free ground; the input point is the last resort.
        const hit = snapRing(x, z, minGrip) ||
            (minGrip > 0 ? snapRing(x, z, 0) : null);
        return hit ? { x: hit.x, z: hit.z } : { x, z };
    }

    function pair(x, z, dirX, dirZ, lat) {
        const len = Math.hypot(dirX, dirZ);
        const ux = dirX / len;
        const uz = dirZ / len;
        const heading = Math.atan2(uz, ux);
        // Left of travel is (uz, -ux): heading 0 -> -z, screen-left top-down.
        return [
            { x: x + uz * lat, z: z - ux * lat, heading },
            { x: x - uz * lat, z: z + ux * lat, heading },
        ];
    }

    return { project, behind, roadSnap, pair };
}
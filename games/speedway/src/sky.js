import * as THREE from 'three';

// Daytime sky for scene.background: a small equirect canvas (vertical
// gradient + soft clouds) so the horizon haze melts into the fog colour.

const W = 512;
const H = 256;
const ZENITH = '#3f7fd4';
const MID = '#8ab4e6';
const HORIZON = '#cfe5f2';  // must match the fog colour in game.js
const BELOW = '#aecbdd';    // ground haze, seen when the cam looks down

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14) >>> 0) / 4294967296);
    };
}

// One soft cloud lobe: a radial gradient fading to transparent.
function puff(ctx, x, y, rx, ry, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
    g.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

// Clouds wrap the equirect seam: every lobe is stamped at all three
// horizontal offsets so x=0/W stays continuous.
function paintClouds(ctx, rng) {
    for (let i = 0; i < 9; i++) {
        const cx = rng() * W;
        // Keep clouds below ~40 deg elevation: near the equirect pole the
        // texture stretches into streaks when the cam looks straight up.
        const cy = H * (0.28 + rng() * 0.18);
        const s = 18 + rng() * 30;
        const lobes = 4 + ((rng() * 3) | 0);
        for (let j = 0; j < lobes; j++) {
            const lx = cx + (rng() - 0.5) * s * 3;
            const ly = cy + (rng() - 0.5) * s * 0.7;
            const r = s * (0.6 + rng() * 0.6);
            for (const dx of [-W, 0, W]) {
                puff(ctx, lx + dx, ly, r, r * 0.55, 0.5);
            }
        }
    }
}

function paintSky(ctx, rng) {
    // Equirect: y=0 zenith, y=H/2 horizon, y=H nadir.
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0.0, ZENITH);
    g.addColorStop(0.28, MID);
    g.addColorStop(0.46, HORIZON);
    g.addColorStop(0.54, HORIZON);
    g.addColorStop(1.0, BELOW);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    paintClouds(ctx, rng);
}

export function createSkyTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    paintSky(canvas.getContext('2d'), mulberry32(7));
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    return tex;
}

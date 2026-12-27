import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// Self-contained three stub for car/mesh.js: the shared three-stub.js only
// covers particles.js, and mesh.js needs Shape/Extrude/Mesh/Color/etc.
// The stub is embedded as a data: URL module wired up via a resolve hook.
const STUB_SRC = `
class V3 {
    constructor() { this.x = 0; this.y = 0; this.z = 0; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Rot {
    constructor() { this.x = 0; this.y = 0; this.z = 0; }
}
class Object3D {
    constructor() {
        this.position = new V3();
        this.rotation = new Rot();
        this.children = [];
        this.name = '';
    }
    add(...objs) { this.children.push(...objs); return this; }
    clear() { this.children.length = 0; }
    traverse(fn) {
        fn(this);
        for (const c of this.children) c.traverse(fn);
    }
}
export class Group extends Object3D { }
export class Mesh extends Object3D {
    constructor(geometry, material) {
        super();
        this.geometry = geometry;
        this.material = material;
        this.isMesh = true;
    }
}
export class Color {
    constructor(c) {
        this.r = 1; this.g = 1; this.b = 1;
        if (c !== undefined) this.set(c);
    }
    set(c) {
        if (typeof c === 'number') {
            this.r = ((c >> 16) & 255) / 255;
            this.g = ((c >> 8) & 255) / 255;
            this.b = (c & 255) / 255;
        } else if (typeof c === 'string') {
            this.set(parseInt(c.replace('#', ''), 16));
        }
        return this;
    }
    clone() {
        const c = new Color();
        c.r = this.r; c.g = this.g; c.b = this.b;
        return c;
    }
    copy(o) { this.r = o.r; this.g = o.g; this.b = o.b; return this; }
    lerp(o, a) {
        this.r += (o.r - this.r) * a;
        this.g += (o.g - this.g) * a;
        this.b += (o.b - this.b) * a;
        return this;
    }
}
class Geo {
    constructor(...args) { this.args = args; this.boundingBox = null; }
    rotateX() { return this; }
    translate() { return this; }
    computeBoundingBox() {
        this.boundingBox = {
            min: { x: -1, y: -0.35, z: -1 },
            max: { x: 1, y: 0.35, z: 1 },
        };
    }
    dispose() { this.disposed = true; }
}
export class BoxGeometry extends Geo { }
export class CylinderGeometry extends Geo { }
export class SphereGeometry extends Geo { }
export class CircleGeometry extends Geo { }
export class ExtrudeGeometry extends Geo { }
export class Shape {
    moveTo() { }
    lineTo() { }
    quadraticCurveTo() { }
}
class Mat {
    constructor(opts = {}) {
        Object.assign(this, opts);
        this.color = new Color(this.color);
        this.emissive = new Color(this.emissive ?? 0x000000);
        if (this.emissiveIntensity === undefined) this.emissiveIntensity = 1;
    }
    dispose() { this.disposed = true; }
}
export class MeshStandardMaterial extends Mat { }
export class MeshLambertMaterial extends Mat { }
export const MathUtils = {
    clamp(v, a, b) { return Math.min(Math.max(v, a), b); },
};
export default {};
`;

const stubURL = 'data:text/javascript;base64,' +
    Buffer.from(STUB_SRC).toString('base64');
const hook = 'export async function resolve(spec, ctx, next) {\n' +
    '  if (spec === "three") return { url: ' + JSON.stringify(stubURL) +
    ', shortCircuit: true };\n' +
    '  return next(spec, ctx);\n}\n';
register('data:text/javascript,' + encodeURIComponent(hook), import.meta.url);

const { createCarMesh } = await import('../src/car/mesh.js');

const V = {
    x: 12.5, z: -7.25, heading: 1.1, speed: 18, slip: 0.2,
    vx: 10, vz: 4, steer: -0.15, rpm: 0.7,
};

function meshes(car) {
    const out = [];
    car.group.traverse((o) => { if (o.isMesh) out.push(o); });
    return out;
}

test('createCarMesh exposes the game.js API', () => {
    const car = createCarMesh('#d23c2a');
    assert.ok(car.group, 'group exists');
    assert.equal(typeof car.setPose, 'function');
    assert.equal(typeof car.setBurn, 'function');
    assert.equal(typeof car.dispose, 'function');
    car.dispose();
});

test('setPose places the group and builds a detailed part count', () => {
    const car = createCarMesh('#3c7ad2');
    car.setPose(V, { burned: false, smoke: 0, value: 0 }, 1 / 60);
    assert.equal(car.group.position.x, V.x);
    assert.equal(car.group.position.y, 0);
    assert.equal(car.group.position.z, V.z);
    assert.equal(car.group.rotation.y, -V.heading);
    // 4 wheels x 3 (tire/hub/cap) + body, cabin, stripes, lights, ...
    assert.ok(meshes(car).length >= 20,
        'part count was ' + meshes(car).length);
    car.dispose();
});

test('burn glow state stays sane across setBurn/setPose', () => {
    const car = createCarMesh('#d23c2a');
    car.setBurn(1);
    car.setPose(V, { burned: true, smoke: 1, value: 1 }, 1 / 60);
    const glow = () => meshes(car).reduce((m, o) =>
        Math.max(m, o.material.emissiveIntensity || 0), 0);
    assert.ok(glow() > 0, 'burned car glows');
    car.setBurn(0);
    car.setPose(V, { burned: false, smoke: 0, value: 0 }, 1 / 60);
    for (const o of meshes(car)) {
        const e = o.material.emissiveIntensity;
        assert.ok(Number.isFinite(e) && e >= 0 && e <= 2.1,
            'emissiveIntensity out of range: ' + e);
    }
    car.dispose();
});

test('dispose runs and clears the group', () => {
    const car = createCarMesh('#d23c2a');
    car.setPose(V, { burned: false, smoke: 0, value: 0 }, 1 / 60);
    car.dispose();
    assert.equal(car.group.children.length, 0, 'group cleared');
});

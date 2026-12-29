// Minimal three.js stand-in for node tests — enough for particles.js
// (Group / BufferGeometry / BufferAttribute / PointsMaterial / Points /
// CanvasTexture + the constants it uses) and track/props.js (Object3D-ish
// transforms / Mesh / materials / geometries). The browser uses real three
// via importmap; tests never render, they only exercise our own logic.
class Vec3 {
    constructor() {
        this.x = 0;
        this.y = 0;
        this.z = 0;
    }
    set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
    }
    setScalar(s) {
        this.x = this.y = this.z = s;
        return this;
    }
}
// Minimal Matrix4 (column-major, like three.js) - just enough for the
// instanced scenery in track/props.js and tests.
class Matrix4 {
    constructor() {
        this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }
    copy(m) {
        this.elements = m.elements.slice();
        return this;
    }
    clone() {
        const m = new Matrix4();
        m.copy(this);
        return m;
    }
    identity() {
        this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        return this;
    }
    multiplyMatrices(a, b) {
        const ae = a.elements;
        const be = b.elements;
        const te = this.elements;
        for (let c = 0; c < 4; c++) {
            for (let r = 0; r < 4; r++) {
                let s = 0;
                for (let k = 0; k < 4; k++) s += ae[k * 4 + r] * be[c * 4 + k];
                te[c * 4 + r] = s;
            }
        }
        return this;
    }
    multiply(m) {
        return this.multiplyMatrices(this, m);
    }
    premultiply(m) {
        return this.multiplyMatrices(m, this);
    }
    makeTranslation(x, y, z) {
        const e = this.identity().elements;
        e[12] = x; e[13] = y; e[14] = z;
        return this;
    }
    makeRotationY(t) {
        const c = Math.cos(t);
        const s = Math.sin(t);
        const e = this.identity().elements;
        e[0] = c; e[2] = -s; e[8] = s; e[10] = c;
        return this;
    }
    makeRotationZ(t) {
        const c = Math.cos(t);
        const s = Math.sin(t);
        const e = this.identity().elements;
        e[0] = c; e[1] = s; e[4] = -s; e[5] = c;
        return this;
    }
    makeScale(x, y, z) {
        const e = this.identity().elements;
        e[0] = x; e[5] = y; e[10] = z;
        return this;
    }
    setPosition(x, y, z) {
        const e = this.elements;
        e[12] = x; e[13] = y; e[14] = z;
        return this;
    }
    // Euler order XYZ: M = Rx * Ry * Rz (same formula as three.js).
    makeRotationFromEuler(x, y, z) {
        const a = Math.cos(x), b = Math.sin(x);
        const c = Math.cos(y), d = Math.sin(y);
        const e = Math.cos(z), f = Math.sin(z);
        const ae = a * e, af = a * f, be = b * e, bf = b * f;
        const te = this.identity().elements;
        te[0] = c * e; te[4] = -c * f; te[8] = d;
        te[1] = af + be * d; te[5] = ae - bf * d; te[9] = -b * c;
        te[2] = bf - ae * d; te[6] = be + af * d; te[10] = a * c;
        return this;
    }
    scale(v) {
        const e = this.elements;
        e[0] *= v.x; e[1] *= v.x; e[2] *= v.x; e[3] *= v.x;
        e[4] *= v.y; e[5] *= v.y; e[6] *= v.y; e[7] *= v.y;
        e[8] *= v.z; e[9] *= v.z; e[10] *= v.z; e[11] *= v.z;
        return this;
    }
}
class Euler {
    constructor() {
        this.x = 0;
        this.y = 0;
        this.z = 0;
    }
    set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
    }
}
class Object3D {
    constructor() {
        this.position = new Vec3();
        this.rotation = new Euler();
        this.scale = new Vec3();
        this.scale.setScalar(1);
        this.userData = {};
        this.children = [];
        this.name = '';
        this.visible = true;
        this.matrix = new Matrix4();
    }
    updateMatrix() {
        this.matrix.makeRotationFromEuler(
            this.rotation.x, this.rotation.y, this.rotation.z);
        this.matrix.elements[12] = this.position.x;
        this.matrix.elements[13] = this.position.y;
        this.matrix.elements[14] = this.position.z;
        this.matrix.scale(this.scale);
    }
    add(...objs) {
        this.children.push(...objs);
    }
    clear() {
        this.children.length = 0;
    }
    traverse(fn) {
        fn(this);
        for (const c of this.children) c.traverse(fn);
    }
}
class Group extends Object3D { }
class Mesh extends Object3D {
    constructor(geometry, material) {
        super();
        this.geometry = geometry;
        this.material = material;
    }
}
class InstancedMesh extends Object3D {
    constructor(geometry, material, count) {
        super();
        this.isInstancedMesh = true;
        this.geometry = geometry;
        this.material = material;
        this.count = count;
        this.instanceMatrix = { needsUpdate: false };
        this.setMatrixCalls = 0;
        // Recorded per-instance matrices (element snapshots) so tests can
        // read back translations; real three uploads these to the GPU.
        this.matrices = [];
    }
    setMatrixAt(i, m) {
        this.setMatrixCalls++;
        while (this.matrices.length <= i) this.matrices.push(null);
        this.matrices[i] = m.elements.slice();
    }
}
class BufferAttribute {
    constructor(array, itemSize) {
        this.array = array;
        this.itemSize = itemSize;
        this.needsUpdate = false;
    }
}
class BufferGeometry {
    constructor() {
        this.attributes = {};
        this.index = null;
    }
    setAttribute(name, attr) {
        this.attributes[name] = attr;
    }
    setIndex(idx) {
        this.index = idx;
    }
    dispose() { }
}
// Plain geometries: only dispose()/rotateX() are ever exercised in tests.
class Geometry extends BufferGeometry {
    rotateX() { }
}
class BoxGeometry extends Geometry { }
class PlaneGeometry extends Geometry { }
class IcosahedronGeometry extends Geometry { }
class CylinderGeometry extends Geometry { }
class ConeGeometry extends Geometry { }
class DodecahedronGeometry extends Geometry { }
class MeshLambertMaterial {
    constructor(opts = {}) {
        Object.assign(this, opts);
    }
    dispose() { }
}
class PointsMaterial {
    constructor(opts = {}) {
        Object.assign(this, opts);
    }
    dispose() { }
}
class Points {
    constructor(geo, material) {
        this.geometry = geo;
        this.material = material;
        this.frustumCulled = true;
    }
}
class CanvasTexture {
    constructor(canvas) {
        this.canvas = canvas;
        this.colorSpace = '';
    }
    dispose() { }
}
export { Group, Object3D, Mesh, BufferGeometry, Geometry, BufferAttribute,
    BoxGeometry, PlaneGeometry, IcosahedronGeometry, MeshLambertMaterial,
    PointsMaterial, Points, CanvasTexture, Matrix4, InstancedMesh,
    CylinderGeometry, ConeGeometry, DodecahedronGeometry };
export { Vec3 as Vector3 };
export const NormalBlending = 1;
export const AdditiveBlending = 2;
// Material side constants (values mirror three.js) — build.js's embankment
// skirts render double-sided so the face reads from either side of the deck.
export const FrontSide = 0;
export const BackSide = 1;
export const DoubleSide = 2;
export const SRGBColorSpace = 'srgb';
// Texture setup constants used by track/tiles.js (values mirror three.js).
export const RepeatWrapping = 1000;
export const NearestFilter = 1003;
export const LinearMipmapLinearFilter = 1008;
export default {};

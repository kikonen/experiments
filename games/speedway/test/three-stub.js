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
    }
    setAttribute(name, attr) {
        this.attributes[name] = attr;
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
    PointsMaterial, Points, CanvasTexture };
export const NormalBlending = 1;
export const AdditiveBlending = 2;
export const SRGBColorSpace = 'srgb';
// Texture setup constants used by track/tiles.js (values mirror three.js).
export const RepeatWrapping = 1000;
export const NearestFilter = 1003;
export const LinearMipmapLinearFilter = 1008;
export default {};
// Minimal three.js stand-in for node tests — enough for particles.js
// (Group / BufferGeometry / BufferAttribute / PointsMaterial / Points /
// CanvasTexture + the constants it uses). The browser uses real three via
// importmap; tests never render, they only exercise our own logic.
class Group {
    constructor() {
        this.children = [];
        this.name = '';
    }
    add(...objs) {
        this.children.push(...objs);
    }
    clear() {
        this.children.length = 0;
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
export { Group, BufferGeometry, BufferAttribute, PointsMaterial, Points,
    CanvasTexture };
export const NormalBlending = 1;
export const AdditiveBlending = 2;
export const SRGBColorSpace = 'srgb';
// Texture setup constants used by track/tiles.js (values mirror three.js).
export const RepeatWrapping = 1000;
export const NearestFilter = 1003;
export const LinearMipmapLinearFilter = 1008;
export default {};
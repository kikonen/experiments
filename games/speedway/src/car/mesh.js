// Sculpted low-poly rally car. Mesh forward is local +x: setPose maps the
// V heading via rotation.y = -heading, because a positive three.js y-rotation
// turns +x toward -z while heading increases toward +z (architecture.md).
import * as THREE from 'three';

const BODY_LEN = 4.2;
const BODY_WID = 1.9;
const BODY_H = 0.45;
const BODY_Y = 0.65;        // body shell centre height (underside ~0.30 m)
const WHEEL_R = 0.34;
const WHEEL_W = 0.26;
const FRONT_X = 1.3;
const REAR_X = -1.4;
const WHEEL_Z = 0.82;
const CHARRED = new THREE.Color(0x0d0b09);
const EMBER = new THREE.Color(0xff4400);

function shellGeometry(len, wid, height, noseR, tailR) {
    const hl = len / 2;
    const hw = wid / 2;
    const s = new THREE.Shape();
    s.moveTo(-hl + tailR, -hw);
    s.lineTo(hl - noseR, -hw);
    s.quadraticCurveTo(hl, -hw, hl, -hw + noseR);
    s.lineTo(hl, hw - noseR);
    s.quadraticCurveTo(hl, hw, hl - noseR, hw);
    s.lineTo(-hl + tailR, hw);
    s.quadraticCurveTo(-hl, hw, -hl, hw - tailR);
    s.lineTo(-hl, -hw + tailR);
    s.quadraticCurveTo(-hl, -hw, -hl + tailR, -hw);
    const geo = new THREE.ExtrudeGeometry(s, {
        depth: height,
        steps: 1,
        bevelEnabled: true,
        bevelThickness: 0.12,
        bevelSize: 0.1,
        bevelSegments: 2,
        curveSegments: 8,
    });
    geo.rotateX(-Math.PI / 2);       // extrusion axis -> world y
    geo.translate(0, height / 2, 0); // centre vertically on the origin
    return geo;
}

function makeWheel(tireMat, hubMat) {
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, WHEEL_W, 18), tireMat);
    tire.rotation.x = Math.PI / 2;   // axle along local z
    const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(WHEEL_R * 0.55, WHEEL_R * 0.55,
            WHEEL_W + 0.02, 12), hubMat);
    hub.rotation.x = Math.PI / 2;
    // hubcap disc proud of the tire reads as a light dot from above
    const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, WHEEL_W + 0.06, 8), hubMat);
    cap.rotation.x = Math.PI / 2;
    spin.add(tire, hub, cap);
    return spin;
}

export function createCarMesh(color = '#d23c2a') {
    const baseColor = new THREE.Color(color);
    const bodyMat = new THREE.MeshStandardMaterial({
        color: baseColor.clone(), metalness: 0.35, roughness: 0.5,
    });
    const glassMat = new THREE.MeshStandardMaterial({
        color: 0x0a1418, metalness: 0.9, roughness: 0.15,
    });
    const tireMat = new THREE.MeshStandardMaterial({
        color: 0x141414, roughness: 0.95,
    });
    const hubMat = new THREE.MeshStandardMaterial({
        color: 0xb8bcc4, metalness: 0.9, roughness: 0.35,
    });
    const trimMat = new THREE.MeshStandardMaterial({
        color: 0x1c1c1e, metalness: 0.4, roughness: 0.6,
    });
    const lampMat = new THREE.MeshStandardMaterial({
        color: 0x201a08, emissive: 0xfff2c0, emissiveIntensity: 2,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
        color: 0xf0e6cf, roughness: 0.6,
    });
    const headMat = new THREE.MeshStandardMaterial({
        color: 0xf5ecc8, emissive: 0xfff2c0, emissiveIntensity: 0.7,
    });
    const tailMat = new THREE.MeshStandardMaterial({
        color: 0x7a1010, emissive: 0xff2211, emissiveIntensity: 0.6,
    });
    const helmetMat = new THREE.MeshStandardMaterial({
        color: 0xf2f2f2, roughness: 0.4,
    });

    const group = new THREE.Group();
    group.name = 'car';
    const chassis = new THREE.Group(); // rolls/pitches; wheels stay flat
    group.add(chassis);

    const body = new THREE.Mesh(
        shellGeometry(BODY_LEN, BODY_WID, BODY_H, 0.55, 0.45), bodyMat);
    body.position.y = BODY_Y;
    chassis.add(body);

    const cabin = new THREE.Mesh(
        shellGeometry(1.9, 1.5, 0.3, 0.5, 0.35), glassMat);
    cabin.position.set(-0.2, 0.93, 0);
    chassis.add(cabin);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 1.7),
        trimMat);
    wing.position.set(-1.95, 1.2, 0);
    chassis.add(wing);
    for (const z of [-0.6, 0.6]) {
        const strut = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.28, 0.08), trimMat);
        strut.position.set(-1.9, 1.04, z);
        chassis.add(strut);
    }

    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 1.1),
        trimMat);
    bar.position.set(0.45, 1.1, 0);
    chassis.add(bar);
    for (const z of [-0.36, -0.12, 0.12, 0.36]) {
        const lamp = new THREE.Mesh(
            new THREE.CircleGeometry(0.07, 12), lampMat);
        lamp.rotation.y = Math.PI / 2; // face +x
        lamp.position.set(0.5, 1.1, z);
        chassis.add(lamp);
    }

    // twin cream stripes: full body run + a patch over the cabin roof
    for (const z of [-0.38, 0.38]) {
        const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(3.96, 0.06, 0.3), stripeMat);
        stripe.position.set(0, 0.99, z);
        chassis.add(stripe);
        const roof = new THREE.Mesh(
            new THREE.BoxGeometry(1.7, 0.05, 0.3), stripeMat);
        roof.position.set(-0.2, 1.21, z);
        chassis.add(roof);
    }

    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.34),
        trimMat);
    scoop.position.set(0.35, 1.24, 0);
    chassis.add(scoop);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 1.7),
        trimMat);
    bumper.position.set(2.06, 0.55, 0);
    chassis.add(bumper);

    for (const z of [-0.6, 0.6]) {
        const head = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.14, 0.32), headMat);
        head.position.set(1.98, 0.8, z);
        chassis.add(head);
        const tail = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.13, 0.32), tailMat);
        tail.position.set(-2.02, 0.78, z);
        chassis.add(tail);
    }

    // helmet dot pokes above the cabin roofline so it reads from above
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6),
        helmetMat);
    helmet.position.set(-0.55, 1.16, 0);
    chassis.add(helmet);

    const spins = [];
    const steers = [];
    for (const [x, z, front] of [[FRONT_X, -WHEEL_Z, true],
        [FRONT_X, WHEEL_Z, true], [REAR_X, -WHEEL_Z, false],
        [REAR_X, WHEEL_Z, false]]) {
        const wheel = makeWheel(tireMat, hubMat);
        if (front) {
            const steer = new THREE.Group();
            steer.position.set(x, WHEEL_R, z);
            steer.add(wheel);
            group.add(steer);
            steers.push(steer);
        } else {
            wheel.position.set(x, WHEEL_R, z);
            group.add(wheel);
        }
        spins.push(wheel);
    }

    let prevSpeed = 0;
    let flickerT = 0;
    let burnLevel = 0;

    function setBurn(level) {
        burnLevel = THREE.MathUtils.clamp(level || 0, 0, 1);
        bodyMat.color.copy(baseColor).lerp(CHARRED, burnLevel);
        bodyMat.emissive.copy(EMBER);
        bodyMat.emissiveIntensity = burnLevel * 0.5;
    }

    function setPose(v, dstate, dt = 1 / 60) {
        const step = Math.min(Math.max(dt, 0), 0.1);
        group.position.set(v.x, 0, v.z);
        group.rotation.y = -v.heading;

        const spin = (v.speed * step) / WHEEL_R;
        for (const w of spins) w.rotation.z -= spin;
        for (const s of steers) s.rotation.y = -v.steer;

        // Roll from signed lateral velocity (leans outward in a slide),
        // pitch from accel; both smoothed with dt.
        const sn = Math.sin(v.heading);
        const cs = Math.cos(v.heading);
        const lat = -v.vx * sn + v.vz * cs;
        const rollT = THREE.MathUtils.clamp(lat * 0.02, -0.1, 0.1);
        const accel = step > 0 ? (v.speed - prevSpeed) / step : 0;
        prevSpeed = v.speed;
        const pitchT = THREE.MathUtils.clamp(accel * 0.005, -0.06, 0.06);
        const k = Math.min(1, step * 8);
        chassis.rotation.x += (rollT - chassis.rotation.x) * k;
        chassis.rotation.z += (pitchT - chassis.rotation.z) * k;

        flickerT += step;
        if (burnLevel > 0) {
            // steady ember glow; fire/smoke particles carry the burn
            bodyMat.emissiveIntensity =
                burnLevel * (0.55 + 0.07 * Math.sin(flickerT * 5));
        }
        if (dstate && dstate.burned && burnLevel < 1) setBurn(1);
    }

    function dispose() {
        const geos = new Set();
        const mats = new Set();
        group.traverse((o) => {
            if (o.isMesh) {
                geos.add(o.geometry);
                mats.add(o.material);
            }
        });
        for (const g of geos) g.dispose();
        for (const m of mats) m.dispose();
        group.clear();
    }

    return { group, setPose, setBurn, dispose };
}
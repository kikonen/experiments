import * as THREE from 'three';

const D2R = Math.PI / 180;
const S = 1.7 / 150;

const SWAY = [-18, -26, -18, 18, 26, 18, 0, 0, -18];
const THIGH_L = [8, 8, 16, -14, -24, -6, 4, -4, 8];
const THIGH_R = [-8, -20, -8, 14, 24, 10, -4, 4, -8];
const KNEE_L = [-10, -10, -18, -12, -20, -6, -8, -8, -10];
const KNEE_R = [10, 18, 8, 12, 20, 6, 8, 8, 10];
const TORSO = [4, -3, 4, -4, 3, 0, 0, 0, 4];
const ARM_L = [30, 25, 20, 145, 160, 120, 90, 90, 30];
const ARM_R = [-30, -145, -150, -20, -160, -120, -90, -90, -30];
const FORE_L = [40, 35, 30, 45, 25, 30, 10, 10, 40];
const FORE_R = [-40, -35, -30, -45, -25, -30, -10, -10, -40];
const BOB = [-8, 6, -8, 8, -6, 0, 0, 0, -8];

function sample(keys, phase) {
  const i = Math.floor(phase);
  const t = phase - i;
  const e = t * t * (3 - 2 * t);
  return keys[i] + (keys[i + 1] - keys[i]) * e;
}

export function createDancer() {
  const yellow = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xffd166,
    emissiveIntensity: 0.75,
    roughness: 0.45,
    metalness: 0.05,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x241a3d, roughness: 0.6 });

  const bone = (radius, len) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(len - radius * 2, 0.01), 4, 12), yellow);
    mesh.position.y = -len / 2;
    mesh.castShadow = true;
    return mesh;
  };
  const knob = (radius) => new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), dark);

  const root = new THREE.Group();
  const hips = new THREE.Object3D();
  hips.position.y = 70 * S;
  root.add(hips);

  const spine = new THREE.Object3D();
  hips.add(spine);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 52 * S - 0.15, 4, 12), yellow);
  torso.position.y = (52 * S) / 2;
  torso.castShadow = true;
  spine.add(torso);

  const chest = new THREE.Object3D();
  chest.position.y = 0.3;
  spine.add(chest);

  const neck = new THREE.Object3D();
  neck.position.y = 0.357;
  chest.add(neck);

  const neckMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.05, 4, 10), yellow);
  neckMesh.position.y = -0.02;
  neck.add(neckMesh);

  const head = new THREE.Object3D();
  head.position.y = 0.133;
  neck.add(head);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 18), yellow);
  headMesh.castShadow = true;
  head.add(headMesh);

  const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.065, 0.06), dark);
  glasses.position.set(0, 0.03, 0.115);
  head.add(glasses);

  const makeArm = (side) => {
    const shoulder = new THREE.Object3D();
    shoulder.position.set(0.06 * side, 0.245, 0);
    chest.add(shoulder);
    shoulder.add(knob(0.05));
    shoulder.add(bone(0.042, 26 * S));
    const elbow = new THREE.Object3D();
    elbow.position.y = -26 * S;
    shoulder.add(elbow);
    elbow.add(knob(0.042));
    elbow.add(bone(0.036, 24 * S));
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), yellow);
    hand.position.y = -24 * S;
    hand.castShadow = true;
    elbow.add(hand);
    return { shoulder, elbow };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const makeLeg = (side) => {
    const thigh = new THREE.Object3D();
    thigh.position.set(0.07 * side, 0, 0);
    hips.add(thigh);
    thigh.add(knob(0.055));
    thigh.add(bone(0.05, 32 * S));
    const shin = new THREE.Object3D();
    shin.position.y = -32 * S;
    thigh.add(shin);
    shin.add(knob(0.045));
    shin.add(bone(0.042, 32 * S));
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.19), yellow);
    foot.position.set(0, -0.4, 0.04);
    foot.castShadow = true;
    shin.add(foot);
    return { thigh, shin };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  const update = (beat) => {
    const phase = ((beat % 8) + 8) % 8;
    const t = phase - Math.floor(phase);
    const half = t < 0.5 ? t * 2 : (1 - t) * 2;
    const hop = half * half * (3 - 2 * half);

    const sway = sample(SWAY, phase) * S;
    root.position.set(sway, 12 * S * hop, 0);
    // subtle counter-yaw on the hips so the side-step reads in depth, not just on screen
    hips.rotation.y = sway * 0.25;

    if (phase > 5.6 && phase < 7.5) {
      const u = (phase - 5.6) / 1.9;
      root.rotation.y = Math.PI * 2 * (u * u * (3 - 2 * u));
    } else {
      root.rotation.y = 0;
    }

    legL.thigh.rotation.z = -sample(THIGH_L, phase) * D2R;
    legR.thigh.rotation.z = -sample(THIGH_R, phase) * D2R;
    legL.shin.rotation.z = -sample(KNEE_L, phase) * D2R;
    legR.shin.rotation.z = -sample(KNEE_R, phase) * D2R;
    spine.rotation.z = -sample(TORSO, phase) * D2R;
    armL.shoulder.rotation.z = -sample(ARM_L, phase) * D2R;
    armR.shoulder.rotation.z = -sample(ARM_R, phase) * D2R;
    armL.elbow.rotation.z = -sample(FORE_L, phase) * D2R;
    armR.elbow.rotation.z = -sample(FORE_R, phase) * D2R;
    neck.rotation.z = -sample(BOB, phase) * D2R;
  };

  return { group: root, update };
}
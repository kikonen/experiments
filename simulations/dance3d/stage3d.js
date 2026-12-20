import * as THREE from 'three';

function makeFloorTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  g.addColorStop(0, '#b9aede');
  g.addColorStop(0.45, '#5c4f8c');
  g.addColorStop(1, '#14101f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStage() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0814);
  scene.fog = new THREE.FogExp2(0x0a0814, 0.05);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
  camera.position.set(0, 1.7, 4.5);
  camera.lookAt(0, 1.0, 0);

  function resize() {
    const parent = renderer.domElement.parentElement;
    const w = (parent && parent.clientWidth) || window.innerWidth;
    const h = (parent && parent.clientHeight) || window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.MeshStandardMaterial({
      color: 0x2a2140,
      roughness: 0.35,
      metalness: 0.35,
      map: makeFloorTexture(),
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const hemi = new THREE.HemisphereLight(0x3d2b66, 0x0a0814, 0.32);
  scene.add(hemi);

  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.22, 2),
    new THREE.MeshStandardMaterial({
      color: 0xcfc6e8,
      metalness: 1,
      roughness: 0.2,
      flatShading: true,
      emissive: 0x6a5acd,
      emissiveIntensity: 0.55,
    })
  );
  ball.position.set(0, 2.75, 0);
  scene.add(ball);

  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 1.75, 8),
    new THREE.MeshStandardMaterial({ color: 0x1d1832, roughness: 0.8, metalness: 0.3 })
  );
  rod.position.set(0, 3.78, 0);
  scene.add(rod);

  const beamGeo = new THREE.ConeGeometry(1, 1, 24, 1, true);
  // apex moved to origin so the cone can be aimed from the light outward
  beamGeo.translate(0, -0.5, 0);

  const rig = [];
  const PALETTE = [0xff2d95, 0x00e5ff, 0xffd166, 0x7b2dff];

  function makeRig(colorIndex, x, y, z, phase, castShadow) {
    const color = PALETTE[colorIndex];
    const spot = new THREE.SpotLight(color, 100, 0, 0.45, 0.55, 2);
    spot.position.set(x, y, z);
    scene.add(spot);
    scene.add(spot.target);
    if (castShadow) {
      spot.castShadow = true;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.bias = -0.0004;
      spot.shadow.camera.near = 0.5;
      spot.shadow.camera.far = 20;
    }
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.06,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    scene.add(beam);
    return { spot, beam, phase };
  }

  // r169 physical light units, tuned for decay 2 at a ~4-5 unit throw
  rig.push(makeRig(0, -2.6, 3.4, 1.8, 0, true));
  rig.push(makeRig(1, 2.6, 3.4, 1.6, Math.PI * 0.5, false));
  rig.push(makeRig(2, 0.0, 3.6, -2.6, Math.PI, false));
  rig.push(makeRig(3, -1.8, 3.2, -2.2, Math.PI * 1.5, false));

  const pulse = new THREE.PointLight(0x8f7bff, 1.5, 9, 2);
  pulse.position.set(0, 2.4, 0);
  scene.add(pulse);

  const DOWN = new THREE.Vector3(0, -1, 0);
  const dir = new THREE.Vector3();
  let lastBar = -1;

  function update(beat, dt) {
    ball.rotation.y = beat * 0.6;
    ball.rotation.x = Math.sin(beat * 0.3) * 0.1;

    for (let i = 0; i < rig.length; i++) {
      const { spot, beam, phase } = rig[i];
      const a = beat * 0.4 + phase;
      const tx = Math.cos(a) * 1.3;
      const tz = Math.sin(a) * 1.3;
      spot.target.position.set(tx, 0, tz);

      dir.copy(spot.target.position).sub(spot.position);
      const len = dir.length();
      dir.normalize();
      beam.position.copy(spot.position);
      beam.quaternion.setFromUnitVectors(DOWN, dir);
      beam.scale.set(0.38, len, 0.38);
    }

    const bar = Math.floor(beat / 8) % PALETTE.length;
    if (bar !== lastBar) {
      lastBar = bar;
      const cycling = rig[3];
      cycling.spot.color.set(PALETTE[(bar + 3) % PALETTE.length]);
      cycling.beam.material.color.copy(cycling.spot.color);
    }

    const frac = beat - Math.floor(beat);
    pulse.intensity = 1.5 + 5 * Math.pow(1 - frac, 3);
  }

  function render() {
    renderer.render(scene, camera);
  }

  return { renderer, scene, camera, update, resize, render };
}
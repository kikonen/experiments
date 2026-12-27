import * as THREE from 'three';
import { CONFIG } from './config.js';

// Placeholder glue — rewritten at integration (M2) to wire the real
// track/car/race/ai/audio modules. Keeps the shell unblocked during wave 1.

export function createGame({ canvas, options = {} } = {}) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101418);
    scene.fog = new THREE.Fog(0x101418, 140, 320);

    const camera = new THREE.PerspectiveCamera(
        CONFIG.camera.fov, 1, 0.1, 1000);

    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x30281e, 1.0));
    const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
    sun.position.set(40, 80, 25);
    scene.add(sun);

    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(640, 640),
        new THREE.MeshLambertMaterial({ color: 0x2e4d2e }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    scene.add(new THREE.GridHelper(640, 80, 0x446644, 0x335533));

    const car = new THREE.Mesh(
        new THREE.BoxGeometry(2, 0.8, 4),
        new THREE.MeshLambertMaterial({ color: options.carColor || 0xd23c2a }));
    car.position.y = 0.6;
    scene.add(car);

    let raf = 0;
    let running = false;
    let last = 0;
    const look = new THREE.Vector3();

    function resize() {
        const host = canvas.parentElement || canvas;
        const w = canvas.clientWidth || host.clientWidth;
        const h = canvas.clientHeight || host.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }

    function frame(now) {
        if (!running) return;
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        car.rotation.y += dt * 0.4;
        car.position.x = Math.sin(now / 2400) * 30;
        car.position.z = Math.cos(now / 2400) * 30;
        camera.position.set(
            car.position.x, CONFIG.camera.height,
            car.position.z + CONFIG.camera.back);
        look.set(car.position.x, 0, car.position.z);
        camera.lookAt(look);
        renderer.render(scene, camera);
        raf = requestAnimationFrame(frame);
    }

    window.addEventListener('resize', resize);
    resize();

    return {
        startRace(_opts) {
            if (running) return;
            running = true;
            last = performance.now();
            raf = requestAnimationFrame(frame);
        },
        stop() {
            running = false;
            cancelAnimationFrame(raf);
        },
        dispose() {
            this.stop();
            window.removeEventListener('resize', resize);
            renderer.dispose();
        },
    };
}
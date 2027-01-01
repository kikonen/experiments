// Debug camera tools: free-fly inspection cam + preset viewpoint panel.
// Input and DOM only — the camera math lives in flycam.js / presets.js,
// so node tests never load this file.
import { createFlyCam, stepFlyCam, turnFlyCam, flycamDir, flycamLookAt,
    FLY_BOOST } from './flycam.js';
import { bridgePresets, overviewPreset } from './presets.js';
import { createDebugPanel } from './panel.js';

const TOGGLE_KEYS = new Set(['F3', 'Backquote']);
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
    'ShiftLeft', 'ShiftRight']);
const MOUSE_SENS = 0.0035;      // rad per dragged pixel
const DEFAULT_PRESET = 'crossing';

export function createDebugTools({ canvas, getTrack, getRunning,
    onActiveChange }) {
    let cam = null;
    let presets = [];
    let presetFor = null;   // the track these presets were built from
    let lastPreset = null;
    let active = false;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const keys = new Set();

    const panel = createDebugPanel({
        onPreset: applyPreset,
        onClose: () => toggle(),
    });

    function enable() {
        const track = getTrack ? getTrack() : null;
        if (!track) return false;
        // Presets belong to a track: switching tracks must not leave the
        // old deck's viewpoints - and the camera parked on one of them -
        // wired to the new geometry.
        if (presetFor !== track) {
            presetFor = track;
            // The bridge presets need a deck. A flat or merely hilly track
            // has none and still gets a camera: free-fly needs no preset.
            presets = bridgePresets(track).concat(overviewPreset(track));
            cam = null;
            lastPreset = null;
        }
        if (!cam) {
            cam = createFlyCam(0, 0, 0);
            const first = presets[0];
            const start = presets.some((p) => p.name === DEFAULT_PRESET)
                ? DEFAULT_PRESET : (first && first.name);
            if (start) applyPreset(start);
        }
        panel.setPresets(presets);
        panel.markActive(lastPreset);
        panel.setVisible(true);
        active = true;
        if (onActiveChange) onActiveChange(true);
        return true;
    }

    function disable() {
        active = false;
        keys.clear();
        dragging = false;
        panel.setVisible(false);
        if (onActiveChange) onActiveChange(false);
    }

    function toggle() {
        // The loop only runs during a race; toggling from the title or
        // the pause overlay would show a panel with a frozen render.
        if (!active && getRunning && !getRunning()) return;
        if (active) disable();
        else enable();
    }

    function applyPreset(name) {
        const p = presets.find((q) => q.name === name);
        if (!p || !cam) return;
        cam.pos.x = p.pos.x;
        cam.pos.y = p.pos.y;
        cam.pos.z = p.pos.z;
        flycamLookAt(cam, p.look.x, p.look.y, p.look.z);
        lastPreset = name;
        panel.markActive(name);
    }

    function update(dt) {
        if (!active || !cam) return;
        const fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
        const strafe = (keys.has('KeyD') ? 1 : 0)
            - (keys.has('KeyA') ? 1 : 0);
        const up = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
        const boost = keys.has('ShiftLeft') || keys.has('ShiftRight')
            ? FLY_BOOST : 1;
        stepFlyCam(cam, { fwd, strafe, up }, dt, boost);
        panel.setReadout(cam);
    }

    // Poses the given three camera (duck-typed: position.set + lookAt).
    function applyTo(camera, look) {
        if (!cam) return;
        const d = flycamDir(cam);
        camera.position.set(cam.pos.x, cam.pos.y, cam.pos.z);
        look.set(cam.pos.x + d.x * 10, cam.pos.y + d.y * 10,
            cam.pos.z + d.z * 10);
        camera.lookAt(look);
    }

    // Pause/stop hide the panel; the tools stay armed for the resume.
    function setVisible(v) {
        panel.setVisible(v && active);
    }

    function onKeyDown(e) {
        if (TOGGLE_KEYS.has(e.code)) {
            e.preventDefault();
            if (!e.repeat) toggle();
            return;
        }
        if (!active || !MOVE_KEYS.has(e.code)) return;
        keys.add(e.code);
    }

    function onKeyUp(e) {
        keys.delete(e.code);
    }

    function onBlur() {
        keys.clear();
        dragging = false;
    }

    function onMouseDown(e) {
        if (!active) return;
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        e.preventDefault();
    }

    function onMouseMove(e) {
        if (!dragging || !active || !cam) return;
        turnFlyCam(cam, (e.clientX - lastX) * MOUSE_SENS,
            -(e.clientY - lastY) * MOUSE_SENS);
        lastX = e.clientX;
        lastY = e.clientY;
    }

    function onMouseUp() {
        dragging = false;
    }

    function onContextMenu(e) {
        if (active) e.preventDefault();
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('contextmenu', onContextMenu);

    function dispose() {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        canvas.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        canvas.removeEventListener('contextmenu', onContextMenu);
        keys.clear();
        panel.destroy();
    }

    return {
        get active() { return active; },
        enable,
        disable,
        toggle,
        applyPreset,
        update,
        applyTo,
        setVisible,
        dispose,
        get cam() { return cam; },
    };
}
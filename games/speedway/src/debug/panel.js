// Debug tools panel: preset viewpoint buttons + cam readout. DOM only.
function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
}

export function createDebugPanel({ onPreset, onClose }) {
    const root = el('div', 'debug-panel');
    root.hidden = true;

    const title = el('div', 'debug-title', 'DEBUG CAM');
    const close = el('button', 'debug-close', 'close');
    close.type = 'button';
    close.addEventListener('click', () => onClose());
    const head = el('div', 'debug-head');
    head.append(title, close);

    const readout = el('div', 'debug-readout', 'sim frozen');
    const grid = el('div', 'debug-grid');
    const help = el('div', 'debug-help',
        'F3 toggle - drag look - WASD move - Q/E down/up - shift fast');
    root.append(head, readout, grid, help);

    const buttons = new Map();

    function setPresets(list) {
        grid.textContent = '';
        buttons.clear();
        for (const p of list) {
            const b = el('button', '', p.name);
            b.type = 'button';
            b.dataset.preset = p.name;
            b.addEventListener('click', () => onPreset(p.name));
            buttons.set(p.name, b);
            grid.append(b);
        }
    }

    function markActive(name) {
        for (const [n, b] of buttons) {
            b.classList.toggle('active', n === name);
        }
    }

    function setReadout(cam) {
        const deg = ((cam.yaw * 180 / Math.PI) % 360 + 360) % 360;
        readout.textContent =
            'x ' + cam.pos.x.toFixed(0) + '  y ' + cam.pos.y.toFixed(1)
            + '  z ' + cam.pos.z.toFixed(0)
            + '\nhdg ' + String(deg | 0).padStart(3, '0') + '\u00b0';
    }

    function setVisible(v) {
        root.hidden = !v;
    }

    function destroy() {
        root.remove();
    }

    const stage = document.getElementById('stage') || document.body;
    stage.append(root);
    return { root, setPresets, markActive, setReadout, setVisible, destroy };
}
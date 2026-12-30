export const CONFIG = {
    laps: 3,
    lapsRange: [1, 9],
    physics: {
        mass: 1150,
        engineForce: 9800,
        brakeForce: 14000,
        dragK: 6.0,
        maxSteer: 0.6,
        steerSpeed: 3.2,
        steerReturn: 4.5,
        latGrip: 9.0,
        handbrakeGrip: 0.35,
        wallBounce: 0.35,
        wallDamageSpeed: 14.0,
        // Low-grip ground cuts engine power and adds drag, so cutting
        // off-road is never the fast line; grip 1 leaves physics as-is.
        offRoad: { min: 0.45, drag: 1.2 },
    },
    damage: {
        smokeAt: 0.55,
        burnAt: 1.0,
    },
    start: { lateral: 2.6 },
    crash: {
        sev: 0.7,         // impact severity that crashes instantly
        duration: 1.6,    // spin-out seconds before the reset
        spin: 5.5,        // rad/s at crash onset
        respawnBack: 22,  // m before the crash site to respawn at
        respawnSpeed: 8,  // m/s handed out at respawn (equal for both)
        notice: 2.5,      // disclaimer seconds on screen
    },
    rubber: {
        gap: 160,         // m — beyond what the camera can frame
        hold: 3.0,        // s the gap must persist
        catchup: 15,      // m the trailer is pulled back behind the leader
        cooldown: 6.0,    // s before the rule may trip again
        ack: 3.0,         // s of the catch-up donut on the trailer
        spinTurns: 1,     // full mesh turns of that donut
    },
    ai: [
        { name: 'easy', speed: 0.82, error: 0.30, rubber: 0.0 },
        { name: 'normal', speed: 0.92, error: 0.15, rubber: 0.05 },
        { name: 'hard', speed: 1.0, error: 0.05, rubber: 0.10 },
    ],
    camera: {
        height: 42, back: 24, fov: 55, lerp: 3.5,
        // dual-car framing: pull back as the cars separate; maxSpan covers
        // the rubber.gap backstop so both cars stay framed until it trips
        zoomH: 0.45, zoomB: 0.30, maxSpan: 165,
    },
    audio: { bpm: 132, music: 0.7, sfx: 0.8 },
};
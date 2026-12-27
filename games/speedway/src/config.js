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
        stun: 2.5,        // penalty seconds after respawn
        respawnBack: 22,  // m before the crash site to respawn at
        respawnSpeed: 8,  // m/s handed out at respawn
        notice: 2.5,      // disclaimer seconds on screen
    },
    rubber: {
        gap: 100,         // m between cars that trips the rule
        hold: 2.0,        // s the gap must persist
        stun: 2.0,        // penalty seconds for the slower car
        cooldown: 6.0,    // s before the rule may trip again
        notice: 3.0,      // disclaimer seconds on screen
    },
    ai: [
        { name: 'easy', speed: 0.82, error: 0.30, rubber: 0.0 },
        { name: 'normal', speed: 0.92, error: 0.15, rubber: 0.05 },
        { name: 'hard', speed: 1.0, error: 0.05, rubber: 0.10 },
    ],
    camera: { height: 42, back: 24, fov: 55, lerp: 3.5 },
    audio: { bpm: 132, music: 0.7, sfx: 0.8 },
};
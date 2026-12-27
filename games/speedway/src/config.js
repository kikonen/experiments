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
    ai: [
        { name: 'easy', speed: 0.82, error: 0.30, rubber: 0.0 },
        { name: 'normal', speed: 0.92, error: 0.15, rubber: 0.05 },
        { name: 'hard', speed: 1.0, error: 0.05, rubber: 0.10 },
    ],
    camera: { height: 42, back: 24, fov: 55, lerp: 3.5 },
    audio: { bpm: 132, music: 0.7, sfx: 0.8 },
};
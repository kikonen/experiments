// Thin per-frame HUD binder: race + car state -> screens hooks.
export function createHud(hooks, race) {
    return {
        update(playerV, damageState) {
            if (!hooks || !hooks.setHud) return;
            const order = race.state.order;
            const lapsDone = race.state.lapsDone || [];
            hooks.setHud({
                lap: Math.min((lapsDone[0] || 0) + 1, race.state.laps),
                laps: race.state.laps,
                speed: Math.round(playerV.speed * 3.6),
                damage: damageState.value,
                pos: order.indexOf(0) + 1,
                of: order.length,
            });
        },
    };
}
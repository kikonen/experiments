// Resolve hook: maps the bare specifier 'three' to three-stub.js so node can
// evaluate three-importing modules (tilemap <- tiles) without npm.
export async function resolve(specifier, context, next) {
    if (specifier === 'three') {
        return next(new URL('./three-stub.js', import.meta.url).href, context);
    }
    return next(specifier, context);
}
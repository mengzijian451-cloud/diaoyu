(() => {
  'use strict';

  const DEPTH_SCALE = 23;
  const EDGE_EPSILON = 1e-6;
  const X = { x: 1, y: 0, z: 0 };
  const Y = { x: 0, y: 1, z: 0 };
  const UP = { x: 0, y: 0, z: 1 };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const scale = (vector, factor) => ({ x: vector.x * factor, y: vector.y * factor, z: vector.z * factor });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const length = (v) => Math.hypot(v.x, v.y, v.z);
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const unit = (v) => scale(v, 1 / (length(v) || 1));
  const perpendicular = (v, axis) => sub(v, scale(axis, dot(v, axis)));

  function cylinderEnvelope(start, end, thickness, key) {
    const delta = sub(end, start);
    const axis = unit(delta);
    const side = unit(cross(UP, axis));
    return {
      center: add(start, scale(delta, .5)), axes: [axis, side, cross(axis, side)],
      radii: [length(delta) * .5 + thickness * .18, thickness, thickness],
      key, kind: 'log',
    };
  }

  // The three tubes follow driftwood() in the first-person renderer. Ellipsoids fit
  // within the splintered ends and let the line pass below the floating trunk.
  function logEnvelopes(obstacle, key) {
    const { x, y, radius } = obstacle;
    const angle = obstacle.angle ?? 0;
    const bark = radius * .16;
    const at = (along, z) => ({ x: x + Math.cos(angle) * along * radius, y: y + Math.sin(angle) * along * radius, z });
    const branch = (start, azimuth, along, z) => ({
      x: start.x + Math.cos(azimuth) * radius * along, y: start.y + Math.sin(azimuth) * radius * along, z,
    });
    const root = at(.19, bark * .53);
    const stump = at(-.22, bark * .89);
    return [
      cylinderEnvelope(at(-1.06, 1.0), at(1.04, 1.6), bark * .92, `${key}:trunk`),
      cylinderEnvelope(root, branch(root, angle + 1.18, .67, bark * 2.4), bark * .34, `${key}:fork`),
      cylinderEnvelope(stump, branch(stump, angle - .98, .35, bark * 1.78), bark * .23, `${key}:spur`),
    ];
  }

  function envelope(world, obstacle, index) {
    const { x, y, radius } = obstacle;
    const kind = obstacle.kind ?? 'reed';
    const key = `${kind}:${index}:${x}:${y}`;
    if (kind === 'log') return logEnvelopes(obstacle, key);

    const ground = world.sample(x, y);
    if (kind === 'rock') {
      const deck = ground.terrain === 'deck' ? 3.2 : 0;
      const field = world.info?.id || world.id;
      const rise = field === 'creek' ? 24 : field === 'sea' ? 13 : 8;
      const distance = Math.max(0, -(ground.bank ?? 0) - 12);
      const slope = ground.wet ? 0 : (1 - Math.exp(-distance / 104)) ** 2 * rise
        * (.71 + .19 * Math.sin(x * .012 + y * .008) + .10 * Math.cos(y * .029));
      const base = Math.max(deck, slope);
      const below = 3;
      const above = (obstacle.height ?? .45) * 25;
      return [{ center: { x, y, z: base + (above - below) * .5 }, axes: [X, Y, UP],
        radii: [radius * .82, radius * .54, (above + below) * .5], key, kind }];
    }

    // The stand is populated by individual 10–37 unit shoots over 81% of the
    // patch radius. Water depth bounds the submerged portion of those shoots.
    const root = ground.wet ? Math.min((ground.depth ?? 0) * DEPTH_SCALE, radius * .72) : 0;
    const top = Number.isFinite(obstacle.height) ? obstacle.height * DEPTH_SCALE : 35;
    return [{ center: { x, y, z: (top - root) * .5 }, axes: [X, Y, UP],
      radii: [radius * .83, radius * .83, (top + root) * .5], key, kind }];
  }

  function toLocal(shape, point) {
    const position = sub(point, shape.center);
    const [a, b, c] = shape.axes;
    const [rx, ry, rz] = shape.radii;
    return { x: dot(position, a) / rx, y: dot(position, b) / ry, z: dot(position, c) / rz };
  }

  function toWorld(shape, vector) {
    const [a, b, c] = shape.axes;
    const [rx, ry, rz] = shape.radii;
    return add(add(scale(a, vector.x * rx), scale(b, vector.y * ry)), scale(c, vector.z * rz));
  }

  function intersect(shape, tip, end) {
    const start = toLocal(shape, tip);
    const finish = toLocal(shape, end);
    const delta = sub(finish, start);
    const span = length(delta);
    if (span < EDGE_EPSILON) return null;
    const axis = scale(delta, 1 / span);
    const startAlong = dot(start, axis);
    const foot = sub(start, scale(axis, startAlong));
    const radius2 = 1 - dot(foot, foot);
    if (radius2 <= EDGE_EPSILON) return null;
    const extent = Math.sqrt(radius2);
    const entry = (-extent - startAlong) / span;
    const exit = (extent - startAlong) / span;
    if (entry >= .995 || exit <= .005) return null;
    const u = clamp(-startAlong / span, Math.max(.005, entry), Math.min(.995, exit));
    const nearest = add(start, scale(delta, u));
    const penetration = 1 - length(nearest);
    return { axis, start, finish, foot, u, entry: Math.max(0, entry), penetration };
  }

  function bypassSide(shape, hit, previous) {
    const across = unit(cross(UP, hit.axis));
    if (shape.kind === 'reed' && length(across) > .9) {
      const offset = dot(across, hit.foot);
      const reference = previous?.key === shape.key && previous.side && Math.abs(offset) < .68
        ? dot(across, previous.side) : offset;
      return scale(across, Math.sign(reference) || 1);
    }
    const lateral = unit(perpendicular(previous?.side ?? UP, hit.axis));
    if (previous?.key === shape.key && length(lateral) > .9 && length(hit.foot) < .68) return lateral;
    if (length(hit.foot) > .055) return unit(hit.foot);
    const up = unit(perpendicular(UP, hit.axis));
    return length(up) > .9 ? up : X;
  }

  function outerTangent(point, radius) {
    const radius2 = radius * radius;
    const square = point.x * point.x + point.y * point.y;
    if (square <= radius2 + EDGE_EPSILON) return null;
    const center = radius2 / square;
    const extent = radius * Math.sqrt(square - radius2) / square;
    const sign = point.x >= 0 ? 1 : -1;
    return { x: point.x * center - point.y * extent * sign, y: point.y * center + Math.abs(point.x) * extent };
  }

  function tangentVertex(hit, side) {
    const offset = dot(hit.foot, side);
    const remainder = sub(hit.foot, scale(side, offset));
    const radius = Math.sqrt(Math.max(0, 1 - dot(remainder, remainder)));
    const a = { x: dot(hit.start, hit.axis), y: offset };
    const b = { x: dot(hit.finish, hit.axis), y: offset };
    const ta = outerTangent(a, radius);
    const tb = outerTangent(b, radius);
    if (!ta || !tb) return add(remainder, scale(side, radius));
    const ax = ta.x - a.x, ay = ta.y - a.y;
    const bx = tb.x - b.x, by = tb.y - b.y;
    const denominator = ax * by - ay * bx;
    if (Math.abs(denominator) < EDGE_EPSILON) return add(remainder, scale(side, radius));
    const time = (b.x - a.x) * by / denominator;
    const x = a.x + ax * time;
    const y = a.y + ay * time;
    // A true route around a solid often has two contact points. Near an endpoint,
    // their tangent intersection can be far outside the solid. Keep the one point
    // within bark/stone scale rather than inventing extra line length.
    if (y < radius * .85 || y > radius * 1.35 || Math.abs(x) > radius * .85) {
      return add(remainder, scale(side, radius));
    }
    return add(remainder, add(scale(hit.axis, x), scale(side, y)));
  }

  function anchor(shape, hit, tip, end, previous) {
    const side = bypassSide(shape, hit, previous);
    const straight = add(tip, scale(sub(end, tip), hit.u));
    let position;
    if (shape.kind === 'reed') {
      // Contact with yielding stems bends a little. It does not route the line
      // around the whole reed stand as if it were a solid cylinder.
      const push = clamp(hit.penetration * 9, .04, 4.8);
      position = add(straight, scale(unit(toWorld(shape, side)), push));
    } else {
      position = add(shape.center, toWorld(shape, tangentVertex(hit, side)));
    }
    if (previous?.key === shape.key && Number.isFinite(previous.z)) {
      const change = sub(position, previous);
      const stride = length(change);
      if (stride > 3.0) position = add(previous, scale(change, 3.0 / stride));
    }
    const before = sub(position, tip);
    const after = sub(end, position);
    if (length(before) < .10 || length(after) < .10) return null;
    const deflection = Math.atan2(length(cross(before, after)), dot(before, after));
    return { ...position, kind: shape.kind, key: shape.key, side, deflection, u: hit.u };
  }

  function resolve(world, obstacles, tip, end, previous = null) {
    const span = length(sub(end, tip));
    if (span < .1) return null;
    let first = null;
    let retained = null;
    for (const [index, obstacle] of obstacles.entries()) {
      const extent = obstacle.radius * 1.30;
      if (obstacle.x + extent < Math.min(tip.x, end.x) || obstacle.x - extent > Math.max(tip.x, end.x)
        || obstacle.y + extent < Math.min(tip.y, end.y) || obstacle.y - extent > Math.max(tip.y, end.y)) continue;
      for (const shape of envelope(world, obstacle, index)) {
        const hit = intersect(shape, tip, end);
        if (!hit || hit.penetration < EDGE_EPSILON) continue;
        const sameShape = previous?.key === shape.key;
        if (!sameShape && first && first.entry <= hit.entry) continue;
        const contact = anchor(shape, hit, tip, end, previous);
        if (!contact) continue;
        const candidate = { contact, entry: hit.entry };
        if (!first || hit.entry < first.entry) first = candidate;
        if (sameShape) retained = candidate;
      }
    }
    if (retained && first && (retained.entry - first.entry) * span < 1.5) return retained.contact;
    return first?.contact ?? null;
  }

  globalThis.FishingLineContact = { resolve };
})();

(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const DEPTH_SCALE = 23;
  const METERS_TO_WORLD = 25;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const mix = (a, b, t) => a + (b - a) * t;

  // Shape values are relative to standard body length, from snout to tail tip.
  function species(length, width, height, head, jaw, tail, fork, dorsal, colors, pattern) {
    return { length, width, height, head, jaw, tail, fork, dorsal, colors, pattern };
  }

  const models = {
    crucian: species(9, .142, .186, .83, -.013, .120, .068, 'long', ['#475a52', '#acb994', '#ede0b8', '#848979'], 'scales'),
    carp: species(10.7, .151, .155, .85, -.041, .136, .087, 'long', ['#514837', '#ad894c', '#ead4a0', '#a66e40'], 'scales'),
    chub: species(11, .094, .123, .92, .024, .119, .098, 'short', ['#5c7164', '#a8beb5', '#efe0c8', '#bb8152'], 'bars'),
    bleak: species(11.9, .069, .102, .61, .033, .110, .117, 'short', ['#365c68', '#a5c9d0', '#f7f0dd', '#778f95'], 'stripe'),
    dace: species(10.6, .111, .151, .70, .014, .129, .082, 'high', ['#526c65', '#b3c8ba', '#e0d4ad', '#c19646'], 'bars'),
    streamGrouper: species(9.5, .146, .109, 1.11, -.014, .101, .037, 'low', ['#475745', '#93936b', '#e5d9ad', '#8e8359'], 'mottle'),
    topmouth: species(12.9, .086, .119, .67, .079, .147, .130, 'short', ['#415d6f', '#bdd0d0', '#f5eddf', '#919b94'], 'stripe'),
    mandarin: species(10.1, .142, .189, 1.18, .021, .133, .041, 'spiny', ['#596747', '#aaa56f', '#e7d4a6', '#8c8552'], 'mottle'),
    silverCarp: species(10.6, .158, .164, 1.12, .034, .146, .108, 'short', ['#566971', '#b4c0bb', '#ece4ce', '#9c9d85'], 'scales'),
    blackCarp: species(11.8, .144, .129, .90, -.024, .128, .105, 'high', ['#323d41', '#646f69', '#b6af8d', '#535c56'], 'scales'),
    seaBass: species(11.3, .120, .139, 1.03, .015, .126, .076, 'double', ['#3e595f', '#9baaa3', '#dfd9bd', '#818c78'], 'stripe'),
    seaBream: species(9.5, .128, .197, .81, -.020, .145, .089, 'spiny', ['#4d625d', '#bec8ad', '#f1e5c1', '#c7a24b'], 'bars'),
    amberjack: species(11.6, .132, .167, .82, -.024, .148, .126, 'double', ['#456465', '#a3baa9', '#e4dac0', '#a28c58'], 'ribbon'),
    grouper: species(10.0, .180, .163, 1.20, .014, .149, .025, 'spiny', ['#4f5e43', '#8e8a61', '#dbcb9a', '#7e7752'], 'spots'),
  };

  const dorsalShapes = {
    short: [[.03, -.17, -.24, .075]], low: [[.23, -.05, -.36, .043]],
    high: [[.13, -.08, -.27, .097]], long: [[.17, .01, -.34, .096]],
    spiny: [[.28, .13, -.31, .100]], double: [[.25, .11, -.04, .091], [-.08, -.19, -.33, .062]],
  };
  const swimStyles = {
    crucian: { shoulder: .20, lag: 5.9, sweep: .148, banking: .22, finStroke: .30 },
    carp: { shoulder: .09, lag: 4.9, sweep: .193, banking: .16, finStroke: .20 },
  };
  const lighting = [-.28, -.45, .85];
  const pigments = new Map();
  const meshCache = new Map();
  let nearSurface;

  function rgb(hex) {
    return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  }

  function tint(a, b, t) {
    return a.map((value, channel) => mix(value, b[channel], t));
  }

  function normal(a, b, c) {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const length = Math.hypot(x, y, z) || 1;
    return { x: x / length, y: y / length, z: z / length };
  }

  function sections(model) {
    return [
      [.51, .20 * model.head, .12 * model.head, model.jaw],
      [.43, .54 * model.head, .46 * model.head, model.jaw * .68],
      [.27, .88 * model.head, .77 * model.head, model.jaw * .24],
      [.09, 1, 1, .012],
      [-.14, .86, .88, .012],
      [-.31, .52, .52, .007],
      [-.46, .23, .23, .003],
    ];
  }

  function profileAt(model, x) {
    let i = 1;
    while (i < model.sections.length - 1 && model.sections[i][0] > x) i += 1;
    const a = model.sections[i - 1], b = model.sections[i];
    const before = model.sections[i - 2], after = model.sections[i + 1];
    const span = a[0] - b[0];
    const t = clamp((a[0] - x) / span, 0, 1);
    const t2 = t * t, t3 = t2 * t;
    const tangent = (left, right) => left * right > 0 ? 2 * left * right / (left + right) : 0;
    return [1, 2, 3].map(channel => {
      const slope = (b[channel] - a[channel]) / span;
      const start = before ? tangent((a[channel] - before[channel]) / (before[0] - a[0]), slope) : slope;
      const end = after ? tangent(slope, (after[channel] - b[channel]) / (b[0] - after[0])) : slope;
      return (2 * t3 - 3 * t2 + 1) * a[channel] + (t3 - 2 * t2 + t) * start * span
        + (-2 * t3 + 3 * t2) * b[channel] + (t3 - t2) * end * span;
    });
  }

  function bodyPoint(model, x, bearing, shell = 1, profile = profileAt(model, x)) {
    const [width, height, center] = profile;
    const rise = Math.sin(bearing);
    return {
      x,
      y: Math.cos(bearing) * model.width * width * shell,
      z: center + rise * model.height * height * shell * (rise > 0 ? 1 : .78),
    };
  }

  function patternColor(model, x, sector, rise) {
    const [back, flank, belly] = model.palette;
    let color = rise >= 0 ? tint(flank, back, rise ** 1.43) : tint(flank, belly, (-rise) ** 1.1);
    const hash = (Math.sin((x + sector * .19) * 197.81) * 24354.16) % 1;
    if (model.pattern === 'bars' && x < .37 && Math.abs(rise) < .78) {
      const ink = Math.max(0, Math.sin((x + rise * .09) * 52.1));
      color = tint(color, back, ink * .31);
    } else if (model.pattern === 'mottle' || model.pattern === 'spots') {
      const patch = Math.sin(x * 32.6 + sector * 1.23) * Math.cos(x * 10.4 - sector * .89);
      color = tint(color, back, Math.max(0, patch + .16) * .63);
      if (model.pattern === 'spots' && hash > .23) color = tint(color, [139, 90, 48], hash * .42);
    } else if ((model.pattern === 'stripe' || model.pattern === 'ribbon') && Math.abs(rise) < .35 && x < .41) {
      color = tint(color, model.pattern === 'ribbon' ? [177, 152, 68] : back, .40);
    } else if (model.pattern === 'scales') {
      color = tint(color, hash > 0 ? belly : back, Math.abs(hash) * .10);
    }
    return color;
  }

  function buildMesh(id, source, detail) {
    const model = { ...source, sections: sections(source), palette: source.colors.map(rgb) };
    const vertices = [], faces = [], markings = [];
    const segments = detail === 'near' ? 18 : detail === 'far' ? 8 : 10;
    const rings = model.sections.slice(0, -1).flatMap(([x], index) => detail === 'near'
      ? [x, mix(x, model.sections[index + 1][0], .5)] : [x]);
    rings.push(model.sections.at(-1)[0]);
    const point = (x, y, z) => vertices.push({ x, y, z }) - 1;
    const shape = p => point(p.x, p.y, p.z);
    const body = (ring, side) => ring * segments + side % segments;
    const add = (indices, material, thin = false, edges = null) => faces.push({ indices, material, thin, edges });
    const rim = Array.from({ length: segments }, (_, side) => {
      const angle = side / segments * TAU;
      const normalY = Math.cos(angle) / model.width;
      const normalZ = Math.sin(angle) / (model.height * (angle > Math.PI ? .78 : 1));
      const length = Math.hypot(normalY, normalZ);
      return { y: normalY / length, z: normalZ / length };
    });

    for (const x of rings) {
      const profile = profileAt(model, x);
      for (let side = 0; side < segments; side += 1) shape(bodyPoint(model, x, side / segments * TAU, 1, profile));
    }
    for (let ring = 0; ring < rings.length - 1; ring += 1) {
      const x = (rings[ring] + rings[ring + 1]) / 2;
      for (let side = 0; side < segments; side += 1) {
        const start = side / segments * TAU, end = (side + 1) / segments * TAU;
        const material = patternColor(model, x, side, Math.sin((start + end) * .5));
        const edges = detail === 'near' ? [
          { normal: rim[side], color: patternColor(model, x, side, Math.sin(start)) },
          { normal: rim[(side + 1) % segments], color: patternColor(model, x, (side + 1) % segments, Math.sin(end)) },
        ] : null;
        add([body(ring, side), body(ring + 1, side), body(ring + 1, side + 1), body(ring, side + 1)], material, false, edges);
      }
    }
    const nose = point(.525, 0, model.jaw);
    const last = rings.length - 1;
    const origin = point(-.475, 0, .003);
    for (let side = 0; side < segments; side += 1) {
      add([nose, body(0, side), body(0, side + 1)], model.palette[1]);
      add([origin, body(last, side + 1), body(last, side)], model.palette[0]);
    }

    // The caudal fin is a skinned fan, while the body has paired pectoral and pelvic fins.
    const fin = (coordinates, strength = 1) => {
      const joints = coordinates.map(shape);
      for (let index = 1; index < joints.length - 1; index += 1) {
        const brightness = detail === 'near' ? .06 + .06 * index / (joints.length - 1) : index % 2 === 1 ? .16 : .03;
        add([joints[0], joints[index], joints[index + 1]], tint(model.palette[3], model.palette[2], brightness * strength), true);
      }
      return joints;
    };
    fin([
      { x: -.450, y: 0, z: .004 },
      { x: -.514, y: 0, z: model.tail * .68 },
      { x: -.689, y: 0, z: model.tail * 1.07 },
      { x: -.667, y: 0, z: model.tail * .69 },
      { x: -.686 + model.fork, y: 0, z: .003 },
      { x: -.694, y: 0, z: -model.tail * .65 },
      { x: -.705, y: 0, z: -model.tail * .89 },
      { x: -.532, y: 0, z: -model.tail * .58 },
    ]);

    for (const [front, peak, rear, height] of dorsalShapes[model.dorsal]) {
      const root = x => bodyPoint(model, x, Math.PI / 2);
      const silhouette = detail !== 'near' ? [[front, 0], [peak, 1], [mix(peak, rear, .38), .64], [mix(peak, rear, .74), .58], [rear, 0]]
        : [[front, 0], [mix(front, peak, .38), .62], [mix(front, peak, .78), .95], [peak, 1],
          [mix(peak, rear, .27), .84], [mix(peak, rear, .53), .69], [mix(peak, rear, .76), .54], [mix(peak, rear, .94), .23], [rear, 0]];
      fin(silhouette.map(([x, amount]) => { const edge = root(x); return { ...edge, z: edge.z + height * amount }; }));
    }
    const belly = x => bodyPoint(model, x, -Math.PI / 2);
    fin([belly(-.12), { x: -.23, y: -.005, z: belly(-.23).z - .046 }, belly(-.34)]);

    for (const side of [-1, 1]) {
      const bearing = rise => side > 0 ? rise : Math.PI - rise;
      const gill = (x, rise, shell) => bodyPoint(model, x, bearing(rise), shell);
      const pectoral = gill(.28, -.23, 1.00);
      const blade = fin([pectoral, { x: .037, y: side * model.width * 1.55, z: -.069 },
        { x: -.06, y: side * model.width * 1.82, z: -.095 }, gill(.16, -.55, 1.18)]);
      vertices[blade[1]].pectoral = pectoral;
      vertices[blade[2]].pectoral = pectoral;
      const pelvic = gill(.05, -1.05, 1.02);
      fin([pelvic, { x: -.116, y: side * model.width * 1.17, z: -model.height * .93 },
        { x: -.172, y: side * model.width * 1.04, z: -model.height * .99 }, gill(-.08, -1.00, 1.16)]);

      const eyeBearing = id === 'silverCarp' ? -.12 : .39;
      const eyeX = id === 'grouper' || id === 'mandarin' ? .389 : .408;
      markings.push({ kind: 'eye', side, points: [shape(gill(eyeX, eyeBearing, 1.075))] });
      const gillLine = [[.247, .93], [.206, .53], [.198, .09], [.226, -.38], [.273, -.87]];
      markings.push({ kind: 'gill', side, points: gillLine.map(([x, rise]) => shape(gill(x, rise, 1.025))) });
      const mouth = [[.516, -.22], [.487, -.28], [.434, -.36]];
      markings.push({ kind: 'mouth', side, points: mouth.map(([x, rise]) => shape(gill(x, rise, 1.055))) });

      if (id === 'carp') {
        const jaw = gill(.453, -.29, 1.056);
        markings.push({ kind: 'barbel', side, points: [shape(jaw), point(.408, jaw.y * 1.23, jaw.z - .037),
          point(.359, jaw.y * 1.34, jaw.z - .050)] });
      }
      if (model.pattern === 'scales') {
        for (let row = -1; row <= 1; row += 1) {
          for (let column = 0; column < 8; column += 1) {
            const x = .17 - column * .062 + (row === 0 ? .027 : 0);
            const rise = row * .29;
            const rim = [[x + .004, rise - .089], [x - .016, rise], [x + .004, rise + .089]];
            markings.push({ kind: 'scale', side, points: rim.map(([along, up]) => shape(gill(along, up, 1.018))) });
          }
        }
      }
      if (model.pattern === 'mottle' || model.pattern === 'spots') {
        for (let patch = 0; patch < 22; patch += 1) {
          const x = mix(-.36, .35, (patch % 11) / 10) + Math.sin(patch * 5.12) * .027;
          const rise = (patch < 11 ? .43 : -.32) + Math.sin(patch * 6.71) * .20;
          markings.push({ kind: 'spot', side, radius: .71 + Math.sin(patch) * .29,
            points: [shape(gill(x, rise, 1.025))] });
        }
      }
    }
    return { model, vertices, faces, markings };
  }

  function modelFor(speciesID) {
    return models[speciesID] ?? models.carp;
  }

  function meshFor(speciesID, detail) {
    const id = Object.hasOwn(models, speciesID) ? speciesID : 'carp';
    const key = id + ':' + detail;
    if (!meshCache.has(key)) meshCache.set(key, buildMesh(id, models[id], detail));
    return meshCache.get(key);
  }

  function sightDistance(fish, view, z) {
    return Math.hypot(fish.x - view.camera.x, fish.y - view.camera.y, z - view.camera.z) / METERS_TO_WORLD;
  }

  function visibility(fish, view, options, center, depth, z) {
    if (!center || center.depth < 7 || center.x < -100 || center.x > view.width + 100
      || center.y < -75 || center.y > view.height + 75) return 0;
    if (Number.isFinite(options.alpha)) return clamp(options.alpha, 0, 1);
    if (!(depth > 0) || options.z >= .1) return 1;
    const clarity = clamp(options.clarity ?? .78, .2, 1);
    const transmission = clamp(options.transmission?.(fish, z) ?? 1, 0, 1);
    if (view.submerged) {
      const loss = mix(.73, .29, clarity);
      return Math.exp(-sightDistance(fish, view, z) * loss) * transmission;
    }
    const span = Math.hypot(fish.x - view.camera.x, fish.y - view.camera.y);
    const incidence = clamp(view.camera.z / Math.max(1, span), .04, 1);
    const travel = depth / (.70 + incidence * .50);
    const depthVisibility = Math.exp(-travel * (2 - clarity * 1.4));
    const glare = mix(.67, 1, clamp(incidence * 1.8, 0, 1));
    return clamp(mix(.37, 1, clarity) * depthVisibility * glare * transmission, 0, 1);
  }

  function paletteFor(mesh) {
    if (!pigments.has(mesh)) pigments.set(mesh, new Map());
    return pigments.get(mesh);
  }

  function paintColor(material, light, water, palette) {
    const level = Math.round(light * 24);
    const tintLevel = Math.round(water * 16);
    const key = `${material.join(',')}:${level}:${tintLevel}`;
    if (palette.has(key)) return palette.get(key);
    const color = tint(material.map(value => clamp(value * (level / 24), 0, 255)), [49, 104, 99], tintLevel / 16);
    const style = `rgb(${color.map(Math.round).join(',')})`;
    if (palette.size < 4096) palette.set(key, style);
    return style;
  }

  function fishLength(model, fish) {
    return clamp(model.length * Math.cbrt(Math.max(.028, fish.weight ?? 1)), 3.1, 27);
  }

  function jumpingPitch(fish) {
    return fish.air > .2 ? Math.min(.5, fish.air / 19) : 0;
  }

  function hangingPose(fish, view = {}) {
    const motion = view.reducedMotion || view.time == null ? 0 : view.time;
    const drift = view.reducedMotion || !motion ? 0 : Math.sin(motion * 4.9 + (fish.id ?? 0) * 1.27);
    return { pitch: 1.42 + drift * 0.095, roll: motion ? Math.sin(motion * 5.7 + (fish.id ?? 0)) * 0.16 : 0 };
  }

  function postureFor(fish, view) {
    if (fish.hanging) return hangingPose(fish, view);
    if (!fish.swim) return null;
    const style = swimStyles[fish.species] ?? swimStyles.carp;
    const { turn = 0, pitch = 0, effort = 0, speed = 0, phase = 0 } = fish.swim;
    const turnShare = clamp(turn / 3.8, -1, 1);
    const drive = clamp(effort * .76 + speed / 32 * .24, 0, 1);
    return {
      style, phase, drive, turnShare,
      pitch: clamp(pitch, -.48, .48),
      roll: -turnShare * style.banking,
      sweep: view.reducedMotion ? 0 : style.sweep * mix(.22, 1, drive),
    };
  }

  function bodyBend(fish, view, pose) {
    if (pose?.style) {
      const { phase, sweep, style, turnShare } = pose;
      return along => {
        const share = Math.max(0, (style.shoulder - along) / (style.shoulder + .705));
        return share * share * (turnShare * .105 + (sweep ? sweep * Math.sin(phase + along * style.lag) : 0));
      };
    }
    const speed = fish.hanging ? 8.2 : fish.mode === 'run' || fish.mode === 'reeds' ? 13.4 : 5.6;
    const phase = (view.time || 0) * speed + (fish.id || 0) * 1.73;
    const wag = view.reducedMotion ? 0 : fish.hanging ? 0.048 + Math.max(0, Math.sin(phase * 0.31)) ** 5 * 0.12
      : fish.mode === 'run' ? .156 : .104;
    return along => {
      const share = Math.max(0, (.23 - along) / .96);
      return Math.sin(phase + along * 5.5) * share * share * wag;
    };
  }

  function bodyTransform(fish, z, length, posture, options) {
    const heading = fish.angle || 0;
    const pitch = options.pitch ?? posture?.pitch ?? jumpingPitch(fish);
    const roll = options.roll ?? posture?.roll ?? 0;
    const cos = Math.cos(heading), sin = Math.sin(heading);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const place = (along, side, up) => {
      const py = side * cr - up * sr;
      const rollZ = side * sr + up * cr;
      const px = along * cp - rollZ * sp;
      return { x: fish.x + (px * cos - py * sin) * length,
        y: fish.y + (px * sin + py * cos) * length, z: z + (along * sp + rollZ * cp) * length };
    };
    return { place, cos, sin, cp, sp, cr, sr };
  }

  function mouth(fish, z = -Math.max(0, fish.depth || 0) * DEPTH_SCALE, options = {}) {
    const model = modelFor(fish.species);
    const { place } = bodyTransform(fish, z, fishLength(model, fish), postureFor(fish, options), options);
    return place(.525, 0, model.jaw);
  }

  function tail(fish, z = -Math.max(0, fish.depth || 0) * DEPTH_SCALE, options = {}) {
    const model = modelFor(fish.species);
    const posture = postureFor(fish, options);
    const { place } = bodyTransform(fish, z, fishLength(model, fish), posture, options);
    const bend = bodyBend(fish, options, posture);
    return place(-.645, bend(-.645), .004);
  }

  function pectoralStrokes(pose, view, pixels) {
    if (!pose?.style || view.reducedMotion || pixels <= 24) return null;
    const visibility = Math.min(1, (pixels - 24) / 16);
    const stroke = pose.style.finStroke * mix(1, .36, pose.drive);
    return [-1, 1].map(side => {
      const angle = visibility * side * (stroke * Math.sin(pose.phase * 1.4 + side * 1.12) - pose.turnShare * side * .09);
      return { cos: Math.cos(angle), sin: Math.sin(angle) };
    });
  }

  function planeIncludes(point, plane) {
    return plane.wet ? point.z <= plane.z : point.z >= plane.z;
  }

  function clippedFace(points, plane, project) {
    const projected = [];
    let previous = points.at(-1);
    let inside = planeIncludes(previous, plane);
    for (const point of points) {
      const include = planeIncludes(point, plane);
      if (inside !== include) {
        const amount = (plane.z - previous.z) / (point.z - previous.z);
        projected.push(project(mix(previous.x, point.x, amount), mix(previous.y, point.y, amount), plane.z));
      }
      if (include) projected.push(project(point.x, point.y, point.z));
      previous = point;
      inside = include;
    }
    return projected;
  }

  function draw(context, fish, view, options = {}) {
    const { camera, project } = view;
    const depth = Math.max(0, fish.depth || 0);
    const z = options.z ?? -depth * (options.surfaceScale ?? DEPTH_SCALE);
    const center = options.center ?? project(fish.x, fish.y, z);
    const plane = options.plane;
    const wet = plane ? plane.wet : z < .05;
    const alpha = visibility(fish, view, options, center, wet ? depth : 0, z);
    if (alpha < .065) return false;
    const length = fishLength(modelFor(fish.species), fish);
    const pixels = length * (camera.focal || view.width * .65) / center.depth;
    if (pixels < 1.7) return false;
    const detail = pixels >= 82 ? 'near' : pixels < 19 ? 'far' : 'middle';
    const mesh = meshFor(fish.species, detail);
    const { vertices, faces, markings, model } = mesh;

    const posture = postureFor(fish, view);
    const { place, cos, sin, cp, sp, cr, sr } = bodyTransform(fish, z, length, posture, options);
    const bend = bodyBend(fish, view, posture);
    const strokes = pectoralStrokes(posture, view, pixels);

    const world = Array(vertices.length);
    const screen = Array(vertices.length);
    const projectedAt = index => {
      if (world[index]) return screen[index];
      const point = vertices[index];
      let { y, z: up } = point;
      if (strokes && point.pectoral) {
        const hinge = point.pectoral;
        const stroke = strokes[y > 0 ? 1 : 0];
        const span = y - hinge.y;
        const dip = up - hinge.z;
        y = hinge.y + span * stroke.cos - dip * stroke.sin;
        up = hinge.z + span * stroke.sin + dip * stroke.cos;
      }
      const transformed = place(point.x, y + bend(point.x), up);
      world[index] = transformed;
      return screen[index] = project(transformed.x, transformed.y, transformed.z);
    };
    const opticalTint = view.submerged ? sightDistance(fish, view, z) * .11 + .08 : depth * .32;
    const water = (plane ? !plane.wet : z > .08) ? 0 : clamp(options.turbidity ?? opticalTint, 0, .62);
    const palette = paletteFor(mesh);
    const lightForward = lighting[0] * cos + lighting[1] * sin;
    const lightSide = -lighting[0] * sin + lighting[1] * cos;
    const lightUp = lighting[2] * cp - lightForward * sp;
    const sideLight = lightSide * cr + lightUp * sr;
    const upLight = lightUp * cr - lightSide * sr;
    const queue = [];
    for (const face of faces) {
      let shape = face.indices.map(projectedAt);
      let edges = face.edges;
      const positions = face.indices.map(index => world[index]);
      if (plane && !positions.every(point => planeIncludes(point, plane))) {
        shape = clippedFace(positions, plane, project);
        edges = null;
      }
      if (shape.length < 3 || shape.some(point => !point)) continue;
      const [a, b, c] = positions;
      const n = normal(a, b, c);
      const gaze = n.x * (camera.x - a.x) + n.y * (camera.y - a.y) + n.z * (camera.z - a.z);
      if (gaze <= 0 && !face.thin) continue;
      const reflection = (n.x * lighting[0] + n.y * lighting[1] + n.z * lighting[2]) * (gaze < 0 ? -1 : 1);
      const caustic = water > 0 && depth < .8 && !view.reducedMotion
        ? Math.max(0, Math.sin(a.x * .24 + a.y * .15 + (view.time || 0) * 1.4)) ** 5 * .09 * (.8 - depth) : 0;
      const light = .81 + Math.max(-.55, reflection) * .28 + caustic;
      const range = shape.reduce((sum, point) => sum + point.depth, 0) / shape.length;
      queue.push({ shape, material: face.material, light, caustic, range, thin: face.thin, edges });
    }
    if (pixels > 9) {
      const localSide = (camera.y - fish.y) * cos - (camera.x - fish.x) * sin;
      const eyeAbove = (camera.z - z) * sr;
      const side = localSide * cr + eyeAbove >= 0 ? 1 : -1;
      for (const marking of markings) {
        if (marking.side !== side || marking.kind === 'spot' && pixels < 19 || marking.kind === 'scale' && pixels < 38) continue;
        const shape = marking.points.map(projectedAt);
        if (shape.some(point => !point) || (plane && !marking.points.every(index => planeIncludes(world[index], plane)))) continue;
        const range = shape.reduce((sum, point) => sum + point.depth, 0) / shape.length;
        queue.push({ shape, marking, range: range - length * .07 });
      }
    }
    if (!queue.length) return false;
    queue.sort((a, b) => b.range - a.range);

    const layer = detail === 'near' && alpha < .97 && context.drawImage ? createNearLayer(queue, view) : null;
    const target = layer?.context ?? context;
    target.save();
    for (const item of queue) {
      target.globalAlpha = (layer ? 1 : alpha) * (item.thin ? .84 : 1);
      if (item.marking) {
        drawMarking(target, item, model, pixels, water);
        continue;
      }
      const [first, ...rest] = item.shape;
      target.beginPath();
      target.moveTo(first.x, first.y);
      for (const point of rest) target.lineTo(point.x, point.y);
      target.closePath();
      target.fillStyle = item.edges && target.createLinearGradient
        ? skinGradient(target, item, sideLight, upLight, water, palette)
        : paintColor(item.material, item.light, water, palette);
      target.fill();
    }
    target.restore();
    if (layer) {
      const { canvas, x, y, width, height } = layer;
      context.save();
      context.globalAlpha *= alpha;
      context.drawImage(canvas, 0, 0, width, height, x, y, width, height);
      context.restore();
    }
    return true;
  }

  function createNearLayer(queue, view) {
    if (!globalThis.OffscreenCanvas && !globalThis.document) return null;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { shape } of queue) {
      for (const point of shape) {
        left = Math.min(left, point.x);
        top = Math.min(top, point.y);
        right = Math.max(right, point.x);
        bottom = Math.max(bottom, point.y);
      }
    }
    const x = Math.max(0, Math.floor(left) - 6);
    const y = Math.max(0, Math.floor(top) - 6);
    const width = Math.min(view.width, Math.ceil(right) + 6) - x;
    const height = Math.min(view.height, Math.ceil(bottom) + 6) - y;
    if (width < 1 || height < 1) return null;
    nearSurface ??= globalThis.OffscreenCanvas ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
    if (nearSurface.width < width) nearSurface.width = Math.ceil(width / 32) * 32;
    if (nearSurface.height < height) nearSurface.height = Math.ceil(height / 32) * 32;
    const context = nearSurface.getContext('2d');
    if (!context) return null;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    context.setTransform(1, 0, 0, 1, -x, -y);
    return { canvas: nearSurface, context, x, y, width, height };
  }

  function skinGradient(context, item, sideLight, upLight, water, palette) {
    const [a, b, c, d] = item.shape;
    const x0 = (a.x + b.x) * .5, y0 = (a.y + b.y) * .5;
    const x1 = (c.x + d.x) * .5, y1 = (c.y + d.y) * .5;
    if (Math.abs(x1 - x0) + Math.abs(y1 - y0) < .45) return paintColor(item.material, item.light, water, palette);
    const gradient = context.createLinearGradient(x0, y0, x1, y1);
    item.edges.forEach(({ color, normal }, index) => {
      const light = .81 + Math.max(-.55, normal.y * sideLight + normal.z * upLight) * .28 + item.caustic;
      gradient.addColorStop(index, paintColor(color, light, water, palette));
    });
    return gradient;
  }

  function drawMarking(context, { shape, marking }, model, pixels, water) {
    const { kind } = marking;
    const [first, ...rest] = shape;
    const small = clamp(pixels * .015, .38, 1.8);
    context.beginPath();
    if (kind === 'eye') {
      const radius = small * 1.44;
      context.arc(first.x, first.y, radius, 0, TAU);
      context.fillStyle = water < .08 ? '#c4a46b' : '#91a88d';
      context.fill();
      context.beginPath();
      context.arc(first.x + radius * .09, first.y, radius * .57, 0, TAU);
      context.fillStyle = '#16221f';
      context.fill();
      if (pixels > 37) {
        context.beginPath();
        context.arc(first.x - radius * .28, first.y - radius * .32, radius * .24, 0, TAU);
        context.fillStyle = '#e3e8d8';
        context.fill();
      }
    } else if (kind === 'spot') {
      context.arc(first.x, first.y, small * marking.radius * 1.75, 0, TAU);
      context.fillStyle = model.pattern === 'spots' ? '#675039' : '#535a42';
      context.fill();
    } else {
      context.moveTo(first.x, first.y);
      for (const point of rest) context.lineTo(point.x, point.y);
      if (kind === 'scale') context.globalAlpha *= .29;
      context.strokeStyle = kind === 'scale' ? '#dacd9f' : kind === 'barbel' ? '#b5ad79' : '#495346';
      context.lineWidth = small * (kind === 'gill' ? .70 : .55);
      context.stroke();
    }
  }

  function bedShadow(context, fish, view, bottom, scale, alpha) {
    const separation = bottom - fish.depth;
    if (!(separation >= 0 && separation < 0.62)) return;
    const model = modelFor(fish.species);
    const half = fishLength(model, fish) * 0.46;
    const x = fish.x + separation * 3.5;
    const y = fish.y + separation * 5.5;
    const z = -bottom * scale;
    const center = view.project(x, y, z);
    const heading = fish.angle ?? 0;
    const end = view.project(x + Math.cos(heading) * half, y + Math.sin(heading) * half, z);
    if (!center || !end) return;
    const dx = end.x - center.x;
    const dy = end.y - center.y;
    const width = Math.hypot(dx, dy);
    if (width < 2) return;
    context.beginPath();
    context.ellipse(center.x, center.y, width, Math.max(1, width * model.width * 1.5), Math.atan2(dy, dx), 0, TAU);
    context.fillStyle = `rgba(18,43,33,${alpha * 0.48 * (1 - separation / 0.72)})`;
    context.fill();
  }

  function drawSchool(context, population, view, options = {}) {
    const activeFish = options.activeFish;
    if (!population?.length && !activeFish) return 0;
    const clarity = options.clarity ?? .78;
    const scale = options.surfaceScale ?? DEPTH_SCALE;
    function prepare(fish) {
      if (fish.id != null && fish.id === options.excludeId || !Number.isFinite(fish.depth)
        || !view.submerged && fish.depth > 1.35 + clarity * .85) return;
      const z = -fish.depth * scale;
      const center = view.project(fish.x, fish.y, z);
      const alpha = visibility(fish, view, options, center, fish.depth, z);
      if (alpha < .10 || view.occluded?.(fish.x, fish.y, z)) return;
      const bottom = options.groundDepth?.(fish.x, fish.y);
      if (Number.isFinite(bottom) && (bottom <= .07 || fish.depth > bottom)) return;
      return { fish, center, z, alpha, bottom };
    }
    const visible = [];
    for (const fish of population ?? []) {
      if (!fish || fish.status === 'hooked' || fish === activeFish || fish.id != null && fish.id === activeFish?.id) continue;
      const entry = prepare(fish);
      if (entry) visible.push(entry);
    }
    const active = activeFish && prepare(activeFish);
    visible.sort((a, b) => b.center.depth - a.center.depth);
    const closest = visible.slice(active ? -11 : -12);
    if (active) {
      const before = closest.findIndex(entry => entry.center.depth < active.center.depth);
      closest.splice(before < 0 ? closest.length : before, 0, active);
    }
    for (const { fish, bottom, alpha } of closest) bedShadow(context, fish, view, bottom, scale, alpha);
    let drawn = 0;
    for (const { fish, center, z, alpha } of closest) {
      options.paintBefore?.(center.depth);
      if (draw(context, fish, view, { ...options, center, z, alpha })) drawn += 1;
    }
    return drawn;
  }

  globalThis.FishingFishMesh = { draw, drawSchool, mouth, tail, hangingPose };
})();

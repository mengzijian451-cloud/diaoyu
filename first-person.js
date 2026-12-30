(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const EYE_HEIGHT = 43;
  const NEAR = 6;
  const ATLAS_STEP = 2.6;
  const WATER_DEPTH_SCALE = 23;
  const FIELD_OF_VIEW = 98 * Math.PI / 180;
  const BOOT_TREAD = [
    [[2.9, -0.8], [3.2, 0.35], [2.0, 1.45], [-0.35, 1.06], [-0.64, -0.94], [1.8, -1.26]],
    [[-1.19, -0.88], [-1.20, 0.92], [-2.56, 1.05], [-3.10, 0.14], [-2.82, -0.96]],
  ];
  const REEF_SHELVES = [
    { x: 575, y: 279, spread: 46, width: 43, height: 15 },
    { x: 612, y: 235, spread: 49, width: 53, height: 17 },
    { x: 549, y: 397, spread: 31, width: 38, height: 12 },
    { x: 592, y: 426, spread: 56, width: 47, height: 18 },
    { x: 626, y: 458, spread: 49, width: 67, height: 12 },
  ];
  const clamp = (number, low, high) => Math.min(high, Math.max(low, number));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const dawn = {
    sky: ['#557f91', '#82a2aa', '#d2c6a1', '#e7cea1'],
    ridges: ['#8ca4a0', '#697f7a', '#455c55'],
    land: [62, 77, 45], stone: [120, 117, 83], shallow: [104, 129, 102], deep: [18, 58, 53],
    haze: [166, 175, 151], waterHaze: [124, 155, 143], horizonFog: '#e4d8ac',
    sunAngle: -0.47, sunHeight: 0.108, sunColor: '255,224,150', sunGain: 1,
    relief: 1.05, density: 0.8, tides: false, clarity: 0.74,
  };
  const atmospheres = {
    pond: { ...dawn, sunAngle: -0.28, sunHeight: 0.14, sunGain: 1.2, detailedShore: true,
      relief: 0.84, density: 0.91, horizonStrip: [0.411, 0.556, 0.11, 0.37] },
    creek: { ...dawn, sky: ['#56879c', '#8eaeb4', '#c9d6c5', '#d7debc'],
      ridges: ['#879ea3', '#587775', '#3e6259'], land: [65, 86, 52], stone: [126, 127, 102],
      shallow: [101, 148, 139], deep: [22, 74, 72], haze: [163, 181, 167], waterHaze: [126, 174, 162],
      horizonFog: '#c5dfd0', sunAngle: -0.20, sunGain: 0.82, relief: 1.25, density: 1.15, clarity: 1,
      horizonStrip: [0, 0.304, 0.29, 0.31] },
    lake: { ...dawn, sky: ['#596582', '#a58482', '#e6ae84', '#edb489'],
      ridges: ['#a89c9f', '#7c8291', '#465961'], shallow: [107, 133, 128], deep: [24, 57, 63],
      haze: [173, 151, 137], waterHaze: [151, 142, 130], horizonFog: '#efad7f', sunColor: '255,190,117',
      sunAngle: 0.32, sunHeight: 0.124, relief: 1.53, density: 0.73, clarity: 0.82,
      horizonStrip: [0.638, 0.793, 0.135, 0.49] },
    sea: { ...dawn, sky: ['#376b8e', '#739fae', '#b7c8c7', '#d8d5b8'],
      ridges: ['#94acb4', '#748e9b', '#577780'], land: [76, 77, 67], stone: [103, 107, 106],
      shallow: [60, 123, 131], deep: [19, 62, 80], haze: [158, 179, 181], waterHaze: [110, 150, 161],
      horizonFog: '#cadbbf', sunAngle: -0.55, sunHeight: 0.25, sunGain: 0.72, relief: 0.30, density: 0.22,
      tides: true, clarity: 0.57,
      horizonStrip: [0.863, 0.958, 0.088, 0.67] },
  };

  const pondLighting = {
    noon: {
      ...atmospheres.pond, daypart: 'noon',
      sky: ['#497fae', '#83b0c5', '#bbced0', '#d7dec8'],
      land: [73, 87, 55], stone: [135, 129, 98], shallow: [112, 148, 114], deep: [23, 74, 67],
      haze: [165, 190, 181], waterHaze: [127, 169, 155],
      reflectedHorizon: [163, 191, 191], reflectedZenith: [96, 148, 164],
      sunAngle: 1.14, sunHeight: 0.85, sunColor: '255,241,198', sunGain: 1.05,
      clarity: .80, bedLight: [1.04, 1.07, 1.06], underwaterLight: 1.05,
      solidLight: [1.08, 1.08, 1.04], spriteGain: 1.09, shadow: .22,
      sunCore: '#fffbe1', sunHalo: '#fff8da30', reflectionSpan: .83,
      sunTrack: ['#ddedd048', '#f0f5d278', '#fff8deaf'],
    },
    dusk: {
      ...atmospheres.pond, daypart: 'dusk',
      sky: ['#484e73', '#75647c', '#c3877d', '#efb083'],
      ridges: ['#897787', '#6c5d71', '#505263'],
      land: [51, 60, 43], stone: [105, 94, 75], shallow: [100, 111, 94], deep: [19, 49, 54],
      haze: [146, 135, 134], waterHaze: [121, 126, 131],
      reflectedHorizon: [176, 145, 140], reflectedZenith: [68, 89, 112],
      sunAngle: 2.88, sunHeight: 0.10, sunColor: '255,165,103', sunGain: .85,
      clarity: .69, clarityScale: .86, bedLight: [.88, .80, .81], underwaterLight: .78,
      solidLight: [.89, .79, .75], spriteGain: .79, spriteTint: '#e7ad7625', shadow: .24, horizonGain: .78,
      sunCore: '#ffe1a3', sunHalo: '#ffd19345', reflectionSpan: .50,
      sunTrack: ['#f3ac7640', '#ffd19c83', '#ffdeb3b8'],
    },
  };

  const reflectedHorizon = [151, 174, 164];
  const reflectedZenith = [91, 127, 133];

  function atmosphere(world) {
    const field = world.info?.id || world.id;
    return (field === 'pond' ? pondLighting[world.daypart?.id] : undefined) ?? atmospheres[field] ?? atmospheres.pond;
  }

  function conditionAtmosphere(world) {
    const base = atmosphere(world);
    const condition = world.condition;
    if (!condition || condition.id === 'clear') return base;
    const cloud = clamp(condition.cloud ?? 0, 0, 1);
    const rain = clamp(condition.rain ?? 0, 0, 1);
    const wind = clamp(condition.windStrength ?? 0, 0, 1);
    const windX = condition.windX ?? 0;
    const windY = condition.windY ?? 0;
    const magnitude = Math.hypot(windX, windY) || 1;
    const clarityScale = clamp(condition.clarity ?? 1, 0.25, 1);
    const overcast = [[94, 112, 123], [118, 137, 145], [166, 179, 179], [167, 178, 176]];
    const shade = (color, index) => {
      const value = parseInt(color.slice(1), 16);
      const rgb = [value >> 16, (value >> 8) & 255, value & 255];
      return `rgb(${rgb.map((part, channel) => Math.round(mix(part, overcast[index][channel], cloud))).join(',')})`;
    };
    return { ...base, cloud, rain, wind, windX, windY, windDirX: windX / magnitude, windDirY: windY / magnitude,
      clarity: base.clarity * clarityScale, clarityScale: (base.clarityScale ?? 1) * clarityScale,
      sky: cloud ? base.sky.map(shade) : base.sky,
      sunGain: base.sunGain * (1 - cloud * 0.94), sunTransmission: (1 - cloud) ** 2.5,
      haze: base.haze.map((part, channel) => mix(part, [145, 161, 164][channel], cloud)),
      waterHaze: base.waterHaze.map((part, channel) => mix(part, [100, 137, 137][channel], cloud)),
    };
  }

  function seeded(seed) {
    let value = seed >>> 0;
    return () => {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function surface(document, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function renderLayer(document) {
    const canvas = surface(document, 1, 1);
    return { canvas, context: canvas.getContext('2d'), projection: null, tick: -1 };
  }

  function beginLayer(layer, width, height, scale) {
    const { canvas, context: ctx } = layer;
    const pixelsWide = Math.max(1, Math.round(width * scale));
    const pixelsHigh = Math.max(1, Math.round(height * scale));
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
    ctx.setTransform(pixelsWide / width, 0, 0, pixelsHigh / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return ctx;
  }

  const assetsByDocument = new WeakMap();
  const proceduralSpritesByDocument = new WeakMap();
  const mirroredSprites = new WeakMap();
  const dimSprites = new WeakMap();
  const shadedColors = new WeakMap();
  const shoreFadeSeconds = 0.75;
  const shoreFadeSteps = 12;
  const defaultSprite = prop => prop.sprite;

  function lightPaint(color, light) {
    if (!light) return color;
    let palette = shadedColors.get(light);
    if (!palette) {
      palette = new Map();
      shadedColors.set(light, palette);
    }
    if (palette.has(color)) return palette.get(color);
    const match = /^#([0-9a-f]{6})$/i.exec(color);
    const channels = match ? [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
      : /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color)?.slice(1).map(Number);
    const shaded = channels ? `rgb(${channels.map((value, c) => Math.round(clamp(value * light[c], 0, 255))).join(',')})` : color;
    palette.set(color, shaded);
    return shaded;
  }

  function imageFrom(document, path) {
    return new Promise((resolve) => {
      const image = document.createElement('img');
      image.addEventListener('load', () => resolve(image), { once: true });
      image.addEventListener('error', () => resolve(null), { once: true });
      image.src = path;
    });
  }

  function mirroredSprite(sprite) {
    if (mirroredSprites.has(sprite)) return mirroredSprites.get(sprite);
    const flipped = surface(sprite.ownerDocument, sprite.width, sprite.height);
    const ctx = flipped.getContext('2d');
    ctx.translate(0, sprite.height);
    ctx.scale(1, -1);
    ctx.drawImage(sprite, 0, 0);
    mirroredSprites.set(sprite, flipped);
    return flipped;
  }

  function weatherSprites(sprite, climate) {
    const amount = Math.round((climate.cloud ?? 0) * 10);
    const daypart = climate.daypart;
    if (!amount && !daypart) return sprite;
    const key = daypart ? `${daypart}-${amount}` : amount;
    let byCloud = dimSprites.get(sprite);
    if (!byCloud) {
      byCloud = new Map();
      dimSprites.set(sprite, byCloud);
    }
    if (byCloud.has(key)) return byCloud.get(key);
    const shaded = surface(sprite.ownerDocument, sprite.width, sprite.height);
    const ctx = shaded.getContext('2d');
    ctx.filter = `saturate(${1 - amount * 0.035}) brightness(${(1 - amount * 0.023) * (climate.spriteGain ?? 1)})`;
    ctx.drawImage(sprite, 0, 0);
    if (climate.spriteTint) {
      ctx.filter = 'none';
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = climate.spriteTint;
      ctx.fillRect(0, 0, sprite.width, sprite.height);
    }
    byCloud.set(key, shaded);
    return shaded;
  }

  function materialFrom(document) {
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'assets/shore-material-data.js';
      script.addEventListener('load', () => resolve(document.defaultView.FishingShoreMaterialData), { once: true });
      script.addEventListener('error', () => resolve(null), { once: true });
      document.head.append(script);
    }).then(pack => {
      const size = pack?.tileSize;
      if (!Number.isSafeInteger(size) || size < 1) return null;
      const data = Uint8Array.from(atob(pack.luminance), (value) => value.charCodeAt(0));
      return data.length === size * size * 4 ? { data, size } : null;
    }).catch(() => null);
  }

  function naturalAssets(document) {
    if (assetsByDocument.has(document)) return assetsByDocument.get(document);
    const result = {
      ground: materialFrom(document),
      horizon: imageFrom(document, 'assets/shore-horizons.webp'),
      sprites: imageFrom(document, 'assets/shore-props.webp').then(image => image && cutShoreSprites(document, image)).catch(() => null),
    };
    assetsByDocument.set(document, result);
    return result;
  }

  function cutShoreSprites(document, image) {
    const bounds = [
      [0.031, 0.001, 0.40, 0.553], [0.496, 0.001, 0.495, 0.553],
      [0.016, 0.598, 0.408, 0.365], [0.431, 0.737, 0.563, 0.205],
    ];
    const sizes = [[250, 350], [312, 350], [230, 212], [330, 121]];
    return bounds.map(([sx, sy, width, height], index) => {
      const [w, h] = sizes[index];
      return [-1, 1].map(direction => {
        const icon = surface(document, w, h);
        const ctx = icon.getContext('2d');
        ctx.translate(direction < 0 ? w : 0, 0);
        ctx.scale(direction, 1);
        ctx.drawImage(image, sx * image.width, sy * image.height, width * image.width, height * image.height, 0, 0, w, h);
        return icon;
      });
    });
  }

  function shoreSpriteView(sprites, mixAmount) {
    if (!sprites || mixAmount === 0) return defaultSprite;
    const blended = new WeakMap();
    return prop => {
      const variants = sprites[prop.spriteGroup];
      if (!variants) return prop.sprite;
      const detail = variants[(prop.spriteRoll * variants.length) | 0];
      if (mixAmount === 1) return detail;
      let sources = blended.get(detail);
      if (!sources) blended.set(detail, sources = new WeakMap());
      if (sources.has(prop.sprite)) return sources.get(prop.sprite);
      const { width, height } = detail;
      const image = surface(detail.ownerDocument, width, height);
      const ctx = image.getContext('2d');
      ctx.globalAlpha = 1 - mixAmount;
      ctx.drawImage(prop.sprite, 0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = mixAmount;
      ctx.drawImage(detail, 0, 0);
      sources.set(prop.sprite, image);
      return image;
    };
  }

  function ellipse(ctx, x, y, rx, ry, color) {
    if (rx <= 0 || ry <= 0) return;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function makeCamera(width, height, x, y, z, yaw, pitch) {
    const focal = Math.max(width / 2, height * 0.64) / Math.tan(FIELD_OF_VIEW / 2);
    return {
      x, y, z, yaw, pitch, focal, width, height,
      cx: width / 2, cy: height / 2,
      forwardX: Math.cos(yaw), forwardY: Math.sin(yaw),
      cosPitch: Math.cos(pitch), sinPitch: Math.sin(pitch),
    };
  }

  function nearWaterline(camera, time, wind, reducedMotion) {
    const { width, height, cy, focal, pitch, z } = camera;
    const range = WATER_DEPTH_SCALE * 0.10;
    if (Math.abs(z) >= range) return null;
    const heading = clamp(focal * Math.tan(pitch), -height * 0.27, height * 0.27);
    const center = cy + heading + z / range * height * 0.83;
    const ripple = reducedMotion ? 0 : Math.min(6, height * 0.008) * (0.44 + (wind ?? 0) * 0.23);
    const points = [];
    let min = Infinity, max = -Infinity, wet = 0;
    for (let segment = 0; segment <= 16; segment++) {
      const u = segment / 16;
      const y = center + ripple * (0.64 * Math.sin(u * 9.1 + time * 4.1)
        + 0.36 * Math.sin(u * 19.4 - time * 2.8 + camera.y * 0.065));
      points.push({ x: u * width, y });
      min = Math.min(min, y);
      max = Math.max(max, y);
      wet += clamp(1 - y / height, 0, 1) * (segment === 0 || segment === 16 ? 0.5 : 1);
    }
    return min < height && max > 0 ? { points, min, max, center, wet: wet / 16 } : null;
  }

  function waterlinePath(ctx, points) {
    ctx.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index++) ctx.lineTo(points[index].x, points[index].y);
  }

  function clipAtWaterline(ctx, { points }, width, edge) {
    ctx.beginPath();
    waterlinePath(ctx, points);
    ctx.lineTo(width, edge);
    ctx.lineTo(0, edge);
    ctx.closePath();
    ctx.clip();
  }

  function fishBelowWaterline(view, fish) {
    if (!Number.isFinite(fish.depth) || !Number.isFinite(fish.x) || !Number.isFinite(fish.y)) return false;
    const center = view.project(fish.x, fish.y, -fish.depth * WATER_DEPTH_SCALE);
    if (!center) return false;
    const { points } = view.waterline;
    const sample = clamp(center.x / view.width, 0, 1) * (points.length - 1);
    const index = Math.min(Math.floor(sample), points.length - 2);
    return center.y >= mix(points[index].y, points[index + 1].y, sample - index);
  }

  function drawNearWaterline(ctx, waterline, view) {
    if (view.reducedMotion) return;
    const { points, min, max, center, wet } = waterline;
    const opacity = clamp(Math.min(wet, 1 - wet) * 12, 0, 1);
    const band = Math.min(15, view.height * 0.025);
    const gloss = ctx.createLinearGradient(0, min - 1, 0, max + band);
    gloss.addColorStop(0, 'rgba(213,236,224,0)');
    gloss.addColorStop(0.32, `rgba(197,227,209,${0.22 * opacity})`);
    gloss.addColorStop(1, 'rgba(27,84,80,0)');
    ctx.save();
    ctx.beginPath();
    waterlinePath(ctx, points);
    for (let index = points.length - 1; index >= 0; index--) {
      const { x, y } = points[index];
      ctx.lineTo(x, y + band);
    }
    ctx.closePath();
    ctx.fillStyle = gloss;
    ctx.fill();
    ctx.beginPath();
    waterlinePath(ctx, points);
    ctx.strokeStyle = `rgba(227,244,228,${0.35 * opacity})`;
    ctx.lineWidth = 1 + clamp(Math.abs(center - view.height * 0.5) / view.height, 0, 0.5);
    ctx.stroke();
    ctx.restore();
  }

  function sameView(previous, camera) {
    return previous?.x === camera.x && previous.y === camera.y && previous.z === camera.z
      && previous.yaw === camera.yaw && previous.pitch === camera.pitch
      && previous.width === camera.width && previous.height === camera.height;
  }

  function cameraDepth(camera, x, y, z) {
    const forward = (x - camera.x) * camera.forwardX + (y - camera.y) * camera.forwardY;
    return forward * camera.cosPitch + (z - camera.z) * camera.sinPitch;
  }

  function project(camera, x, y, z = 0) {
    const dx = x - camera.x;
    const dy = y - camera.y;
    const rise = z - camera.z;
    const forward = dx * camera.forwardX + dy * camera.forwardY;
    const depth = forward * camera.cosPitch + rise * camera.sinPitch;
    if (depth < NEAR) return null;
    const across = dy * camera.forwardX - dx * camera.forwardY;
    const up = rise * camera.cosPitch - forward * camera.sinPitch;
    return { x: camera.cx + camera.focal * across / depth, y: camera.cy - camera.focal * up / depth, depth };
  }

  function projectUnderwater(camera, x, y, z = 0) {
    if (z >= 0 || camera.z <= 0) return project(camera, x, y, z);
    return project(camera, x, y, z * refractionBend(camera, x, y));
  }

  function refractionBend(camera, x, y) {
    const distance = Math.hypot(x - camera.x, y - camera.y);
    const normal = camera.z / Math.hypot(distance, camera.z);
    return 0.75 * normal / Math.sqrt(0.4375 + 0.5625 * normal * normal);
  }

  function surfacePoint(camera, u, v) {
    if (!camera || !Number.isFinite(u) || !Number.isFinite(v)) return null;
    const up = (camera.cy - v * camera.height) / camera.focal;
    const across = (u * camera.width - camera.cx) / camera.focal;
    const rise = camera.sinPitch + up * camera.cosPitch;
    if (Math.abs(rise) < 0.001) return null;
    const amount = -camera.z / rise;
    if (amount <= 0) return null;
    const forward = amount * (camera.cosPitch - up * camera.sinPitch);
    return {
      x: camera.x + camera.forwardX * forward - camera.forwardY * across * amount,
      y: camera.y + camera.forwardY * forward + camera.forwardX * across * amount,
    };
  }

  function grainAt(x, y) {
    const raw = Math.imul(x | 0, 1597334677) ^ Math.imul(y | 0, 3812015801);
    return ((Math.imul(raw ^ (raw >>> 16), 2246822519) >>> 0) / 4294967295) - 0.5;
  }

  function materialLight(materials, tile, x, y, span) {
    if (!materials) return 0;
    const { data, size } = materials;
    const u = ((x + y * 0.173) % span + span) % span;
    const v = ((y - x * 0.139) % span + span) % span;
    const row = (tile >> 1) * size + Math.floor(v / span * size);
    const column = (tile & 1) * size + Math.floor(u / span * size);
    return (data[row * size * 2 + column] - 120) * 0.35;
  }

  function rockPattern(document, context, materials) {
    const { data, size } = materials;
    const tile = surface(document, size, size);
    const draw = tile.getContext('2d');
    const pixels = draw.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const value = data[(y + size) * size * 2 + x + size];
        const shade = value < 133 ? 20 : 190;
        const index = (y * size + x) * 4;
        pixels.data[index] = shade;
        pixels.data[index + 1] = shade;
        pixels.data[index + 2] = shade;
        pixels.data[index + 3] = clamp(Math.abs(value - 133) * 1.68, 0, 222);
      }
    }
    draw.putImageData(pixels, 0, 0);
    return context.createPattern(tile, 'repeat');
  }

  function elevation(world, x, y, ground = world.sample(x, y)) {
    if (ground.terrain === 'deck') return 3.2;
    if (ground.wet) return 0;
    const distance = Math.max(0, -ground.bank - 12);
    const climb = 1 - Math.exp(-distance / 104);
    const field = world.info?.id || world.id;
    const type = field === 'creek' ? 24 : field === 'sea' ? 13 : 8;
    const folds = 0.71 + 0.19 * Math.sin(x * 0.012 + y * 0.008) + 0.10 * Math.cos(y * 0.029);
    return climb * climb * folds * type;
  }

  function bedTexture(x, y, gravel) {
    const sand = Math.sin(x * 0.28 + y * 0.06 + Math.sin(y * 0.22) * 1.4) * 4.8;
    const size = gravel ? 11 : 8;
    const column = Math.floor(x / size);
    const row = Math.floor(y / size);
    let stone = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const gx = column + dx;
        const gy = row + dy;
        const seed = grainAt(gx, gy) + 0.5;
        if (seed < (gravel ? 0.22 : 0.72)) continue;
        const across = x / size - (gx + 0.5 + grainAt(gx + 99, gy) * 0.54);
        const depth = y / size - (gy + 0.5 + grainAt(gx, gy + 93) * 0.59);
        const radius = 0.24 + seed * 0.28;
        const bend = grainAt(gx + 67, gy + 31) * 0.61;
        const distance = Math.hypot((across + depth * bend) * 0.92, depth * 1.28) / radius;
        if (distance >= 1.3) continue;
        const light = (12 + seed * 26 - (across + depth) / radius * 10) * (1 - distance * 0.39);
        stone += distance >= 1.02 ? -19 * (1.3 - distance) / 0.28 : light * clamp((1.06 - distance) / 0.16, 0, 1);
      }
    }
    return sand + stone;
  }

  function bankShadowMap(world, props, climate, columns, rows) {
    if (!climate.shadow || !props?.length) return null;
    const shade = climate.shadow * (1 - (world.condition?.cloud ?? 0)) ** 2;
    if (shade < .025) return null;
    const result = new Uint8Array(columns * rows);
    const sunX = -Math.cos(climate.sunAngle), sunY = -Math.sin(climate.sunAngle);
    const slant = .65 / Math.tan(climate.sunHeight);
    for (const prop of props) {
      if (prop.kind !== 'tree') continue;
      const length = Math.min(230, prop.h * slant);
      const along = (length * .53 + prop.w * .10) / ATLAS_STEP;
      const across = Math.max(7, prop.w * .24) / ATLAS_STEP;
      const reachX = Math.hypot(sunX * along, sunY * across);
      const reachY = Math.hypot(sunY * along, sunX * across);
      const centerX = (prop.x + sunX * length * .52) / ATLAS_STEP;
      const centerY = (prop.y + sunY * length * .52) / ATLAS_STEP;
      const left = Math.max(0, Math.floor(centerX - reachX));
      const top = Math.max(0, Math.floor(centerY - reachY));
      const right = Math.min(columns - 1, Math.ceil(centerX + reachX));
      const bottom = Math.min(rows - 1, Math.ceil(centerY + reachY));
      for (let row = top; row <= bottom; row++) {
        const dy = row + .5 - centerY;
        for (let column = left; column <= right; column++) {
          const dx = column + .5 - centerX;
          const radius = ((dx * sunX + dy * sunY) / along) ** 2 + ((dy * sunX - dx * sunY) / across) ** 2;
          if (radius >= 1) continue;
          const index = row * columns + column;
          const weight = shade * clamp((1 - radius) * 2.3, 0, 1);
          result[index] = Math.max(result[index], Math.round(weight * 255));
        }
      }
    }
    return result;
  }

  function* bakeGroundRows(world, materials, props) {
    const columns = Math.ceil(world.width / ATLAS_STEP);
    const rows = Math.ceil(world.height / ATLAS_STEP);
    const texels = new Uint8ClampedArray(columns * rows * 4);
    const bedDepths = new Uint16Array(columns * rows);
    const bedColors = new Uint8ClampedArray(columns * rows * 3);
    const climate = atmosphere(world);
    const bankShadows = bankShadowMap(world, props, climate, columns, rows);
    const bedLight = climate.bedLight;
    const random = seeded(248297);
    for (let row = 0; row < rows; row++) {
      const y = (row + 0.5) * ATLAS_STEP;
      for (let column = 0; column < columns; column++) {
        const x = (column + 0.5) * ATLAS_STEP;
        const ground = world.sample(x, y);
        const noise = Math.sin(x * 0.058 + y * 0.051) * 2.3 + Math.cos(y * 0.093 - x * 0.063) * 2.6;
        const grain = grainAt(column, row) * (ground.wet ? 5 : 20) + (random() - 0.5) * 4;
        const index = (row * columns + column) * 4;
        const bedIndex = (index / 4) * 3;
        const material = climate.tides ? 3 : ground.bottom === 'silt' ? 2 : 1;
        let bedRed, bedGreen, bedBlue;
        if (ground.terrain === 'deck') {
          const seam = (y + 900) % 5.4 < 0.85;
          const rings = Math.sin(x * 0.031 + Math.sin(y * 1.68) * 2) * 10 + Math.sin(y * 2.34 + noise) * 7;
          const worn = seam ? -38 : 0;
          texels[index] = 124 + rings + worn;
          texels[index + 1] = 99 + rings + worn;
          texels[index + 2] = 70 + rings * 0.6 + worn;
        } else if (ground.wet) {
          bedDepths[index / 4] = Math.min(65535, ground.depth * 256);
          const dark = climate.tides ? clamp(0.35 + ground.bank / 410, 0.38, 1) : 1 - Math.exp(-ground.depth / (0.53 + climate.clarity));
          const silt = clamp((0.32 - ground.grip) / 0.19, 0, 1) * (1 - dark * 0.75);
          const vegetation = (ground.cover ?? 0) * (1 - dark);
          const outerShelf = clamp((ground.depth - 0.52) / 0.28, 0, 1) * (1 - clamp((ground.depth - 0.94) / 0.85, 0, 1));
          const wetShore = clamp((10 - ground.bank) / 10, 0, 1);
          const algae = climate.detailedShore ? wetShore * clamp(vegetation * 0.58 + 0.29 + noise * 0.055, 0, 0.68) : 0;
          const visibleBed = clamp(1 - ground.depth / (1.2 + climate.clarity), 0, 1);
          const bed = visibleBed ? bedTexture(x, y, ground.bottom === 'gravel' || climate.clarity > 0.95 || ground.terrain === 'shoal') : 0;
          const pattern = materialLight(materials, material, x, y, 79) * 0.98 + bed * 1.27;
          const bottom = pattern * visibleBed;
          const grit = noise + grain + pattern + grainAt(column >> 1, row >> 1) * 10;
          const cover = (ground.cover ?? 0) * 22;
          bedRed = 118 + grit - silt * 11 - cover;
          bedGreen = 131 + grit - silt * 18;
          bedBlue = 103 + grit * 0.82 - cover * 0.49;
          const variation = noise + grain + bottom;
          texels[index] = mix(climate.shallow[0], climate.deep[0], dark) + silt * 21 - vegetation * 21 - outerShelf * 10 + wetShore * 9 + variation - algae * 19;
          texels[index + 1] = mix(climate.shallow[1], climate.deep[1], dark) - silt * 22 - vegetation * 9 - outerShelf * 9 + wetShore * 8 + variation - algae * 6;
          texels[index + 2] = mix(climate.shallow[2], climate.deep[2], dark) - silt * 26 - outerShelf * 4 + variation - algae * 17;
          texels[index + 3] = 255;
        } else {
          const trailX = 263 + Math.sin(y * 0.0102 - 1) * 26;
          const trail = clamp((22 - Math.abs(x - trailX)) / 14, 0, 1);
          const dryBank = clamp((ground.bank + 22) / 22, 0, 1);
          const pathCenter = 30 + Math.sin(y * 0.063) * 4;
          const pathAlongBank = clamp((19 - Math.abs(-ground.bank - pathCenter)) / 15, 0, 1);
          const westernBank = clamp((570 - x) / 100, 0, 1) * clamp((y - 154) / 72, 0, 1) * clamp((614 - y) / 72, 0, 1);
          const worn = pathAlongBank * westernBank * 0.66;
          const bare = Math.max(trail * 0.75, dryBank * 0.51, worn, ground.terrain === 'gravel' ? 0.74 : 0, climate.tides ? 0.73 : 0);
          const mud = ground.terrain === 'mud' ? dryBank * 0.85 : 0;
          const mottling = Math.sin(x * 0.033) * Math.cos(y * 0.029) * 8;
          const dampWidth = 8.6 + noise * 0.67 + mottling * 0.29;
          const damp = climate.detailedShore ? clamp((ground.bank + dampWidth) / dampWidth, 0, 1) : 0;
          const texture = materialLight(materials, climate.tides ? 3 : mud + damp > 0.48 ? 2 : bare > 0.43 ? 1 : 0, x, y, 124);
          const grit = damp > 0 ? bedTexture(x, y, ground.terrain === 'gravel') * damp * 0.46 : 0;
          const local = noise + grain + mottling + texture + grit;
          texels[index] = mix(climate.land[0], climate.stone[0], bare) + local - mud * 10 - damp * 19;
          texels[index + 1] = mix(climate.land[1], climate.stone[1], bare) + local - mud * 15 - damp * 22;
          texels[index + 2] = mix(climate.land[2], climate.stone[2], bare) + local - mud * 12 - damp * 14;
          if (bankShadows) {
            const shade = bankShadows[index / 4] / 255;
            texels[index] *= 1 - shade * 1.04;
            texels[index + 1] *= 1 - shade;
            texels[index + 2] *= 1 - shade * .80;
          }
        }
        bedColors[bedIndex] = (bedRed ?? texels[index]) * (bedLight?.[0] ?? 1);
        bedColors[bedIndex + 1] = (bedGreen ?? texels[index + 1]) * (bedLight?.[1] ?? 1);
        bedColors[bedIndex + 2] = (bedBlue ?? texels[index + 2]) * (bedLight?.[2] ?? 1);
      }
      if (row % 6 === 5) yield;
    }
    return { columns, rows, texels, bedDepths, bedColors, climate, step: ATLAS_STEP, depthScale: WATER_DEPTH_SCALE };
  }

  function bakeGround(world, materials, props) {
    const work = bakeGroundRows(world, materials, props);
    let result = work.next();
    while (!result.done) result = work.next();
    return result.value;
  }

  function blendGroundTiles(before, after, amount, tiles) {
    const texels = tiles?.texels ?? new Uint8ClampedArray(after.texels.length);
    const bed = tiles?.bedColors ?? new Uint8ClampedArray(after.bedColors.length);
    const fromSurface = before.texels, toSurface = after.texels;
    const fromBed = before.bedColors, toBed = after.bedColors;
    for (let index = 0; index < texels.length; index++) texels[index] = mix(fromSurface[index], toSurface[index], amount);
    for (let index = 0; index < bed.length; index++) bed[index] = mix(fromBed[index], toBed[index], amount);
    return { ...after, texels, bedColors: bed };
  }

  function samplePlane(atlas, raster, layer, camera, climate = atlas.climate, stop = raster.height) {
    const { width, height, data } = raster;
    const { columns, rows, texels, bedDepths } = atlas;
    const { haze: airColor, waterHaze, land, deep: seaColor } = climate;
    const acrossStep = camera.width / (camera.focal * width);
    const firstAcross = acrossStep * (0.5 - width / 2);
    const cloud = climate.cloud ?? 0;
    const clarity = climate.clarityScale ?? 1;
    const horizon = climate.reflectedHorizon ?? reflectedHorizon;
    const zenith = climate.reflectedZenith ?? reflectedZenith;
    const sunward = Math.max(0, Math.cos(climate.sunAngle - camera.yaw)) ** 7 * (1 - cloud);
    for (let y = 0; y < stop; y++) {
      const vertical = (camera.cy - (y + 0.5) * camera.height / height) / camera.focal;
      const rise = camera.sinPitch + vertical * camera.cosPitch;
      const depth = -camera.z / rise;
      const first = y * width * 4;
      const last = first + width * 4;
      if (rise >= -0.001 || depth > 4400) {
        data.fill(0, first, last);
        continue;
      }
      const forwardFraction = camera.cosPitch - vertical * camera.sinPitch;
      const forward = depth * forwardFraction;
      const fog = clamp((depth - 110) / (1510 - cloud * 450), 0, 0.95);
      const reflection = clamp((depth - 28) / 860, 0, 0.37);
      const groundGain = 1 - fog;
      const waterGain = 1 - Math.max(fog * 0.76, reflection);
      const incidence = clamp(-rise / Math.hypot(1, vertical), 0, 1);
      const fresnel = climate.detailedShore ? 0.022 + 0.67 * (1 - incidence) ** 5 : 0;
      const reflectedR = mix(horizon[0], zenith[0], incidence) + sunward * (31 - incidence * 20) - cloud * 14;
      const reflectedG = mix(horizon[1], zenith[1], incidence) + sunward * 7 - cloud * 10;
      const reflectedB = mix(horizon[2], zenith[2], incidence) - sunward * (16 - incidence * 9) + cloud * 2;
      const through = 1 - fresnel;
      const waterDepthGain = waterGain * through * clarity;
      const waterFog = through - waterDepthGain;
      const waterRed = waterHaze[0] * waterFog + reflectedR * fresnel;
      const waterGreen = waterHaze[1] * waterFog + reflectedG * fresnel;
      const waterBlue = waterHaze[2] * waterFog + reflectedB * fresnel;
      const bankRed = airColor[0] * fog - cloud * 12;
      const bankGreen = airColor[1] * fog - cloud * 8;
      const bankBlue = airColor[2] * fog - cloud * 3;
      const depthScale = depth / ATLAS_STEP;
      const stepX = -camera.forwardY * acrossStep * depthScale;
      const stepY = camera.forwardX * acrossStep * depthScale;
      let x = (camera.x + camera.forwardX * forward) / ATLAS_STEP - camera.forwardY * depthScale * firstAcross;
      let row = (camera.y + camera.forwardY * forward) / ATLAS_STEP + camera.forwardX * depthScale * firstAcross;
      for (let offset = first; offset < last; offset += 4) {
        if (x >= 0 && row >= 0 && x < columns && row < rows) {
          const source = ((row | 0) * columns + (x | 0)) * 4;
          const water = texels[source + 3] > 0;
          const gain = water ? waterDepthGain : groundGain;
          let r = texels[source];
          let g = texels[source + 1];
          let b = texels[source + 2];
          let bx = x;
          let by = row;
          const bedDepth = water ? bedDepths[source / 4] / 256 : 0;
          if (bedDepth > 0.04 && bedDepth < 1.38 && depth < 245) {
            const across = firstAcross + (offset - first) * acrossStep * 0.25;
            const fade = clamp((1.38 - bedDepth) / 0.36, 0, 1) * clamp((233 - depth) / 55, 0, 1);
            const belowSurface = bedDepth * WATER_DEPTH_SCALE / ATLAS_STEP * fade;
            const bend = 0.75 / Math.sqrt(rise * rise + 0.4375 * (forwardFraction * forwardFraction + across * across));
            const tx = x + (camera.forwardX * forwardFraction - camera.forwardY * across) * belowSurface * bend;
            const ty = row + (camera.forwardY * forwardFraction + camera.forwardX * across) * belowSurface * bend;
            if (tx >= 0 && ty >= 0 && tx < columns && ty < rows && bedDepths[(ty | 0) * columns + (tx | 0)] > 0) {
              bx = tx;
              by = ty;
            }
          }
          if (depth < 233 && bx >= 0.5 && by >= 0.5 && bx < columns - 0.5 && by < rows - 0.5) {
            const sampleX = bx - 0.5;
            const sampleY = by - 0.5;
            const column = sampleX | 0;
            const band = sampleY | 0;
            const fx = sampleX - column;
            const fy = sampleY - band;
            const top = (band * columns + column) * 4;
            const bottom = top + columns * 4;
            r = mix(mix(texels[top], texels[top + 4], fx), mix(texels[bottom], texels[bottom + 4], fx), fy);
            g = mix(mix(texels[top + 1], texels[top + 5], fx), mix(texels[bottom + 1], texels[bottom + 5], fx), fy);
            b = mix(mix(texels[top + 2], texels[top + 6], fx), mix(texels[bottom + 2], texels[bottom + 6], fx), fy);
          }
          data[offset] = r * gain + (water ? waterRed : bankRed);
          data[offset + 1] = g * gain + (water ? waterGreen : bankGreen);
          data[offset + 2] = b * gain + (water ? waterBlue : bankBlue);
        } else {
          const openSea = climate.tides && x >= 512 / ATLAS_STEP;
          const far = openSea ? seaColor : land;
          const gain = openSea ? waterGain : groundGain;
          const fogColor = openSea ? waterHaze : airColor;
          data[offset] = mix(fogColor[0], far[0], gain);
          data[offset + 1] = mix(fogColor[1], far[1], gain);
          data[offset + 2] = mix(fogColor[2], far[2], gain);
        }
        data[offset + 3] = 255;
        x += stepX;
        row += stepY;
      }
    }
    if (stop === height) layer.putImageData(raster, 0, 0);
    else layer.putImageData(raster, 0, 0, 0, 0, width, stop);
  }

  const underwaterNearRange = 127;
  const underwaterClarityRange = 177;
  const underwaterSteps = (() => {
    const steps = [];
    for (let hit = 5; hit <= underwaterNearRange + underwaterClarityRange; hit += 5 + hit * 0.105) steps.push(hit);
    return steps;
  })();
  const underwaterFrames = new WeakMap();
  const underwaterTiles = new WeakMap();
  const underwaterTileShift = 3;
  const underwaterWaveCount = 4096;
  const underwaterWaveMask = underwaterWaveCount - 1;
  const underwaterWaveQuarter = underwaterWaveCount / 4;
  const underwaterWaveScale = underwaterWaveCount / TAU;
  const underwaterWaveCurve = Float64Array.from({ length: underwaterWaveCount },
    (_, sample) => Math.sin(sample / underwaterWaveScale));

  function underwaterWave(angle, phase = 0) {
    const position = angle * underwaterWaveScale + phase;
    const base = Math.floor(position);
    const first = underwaterWaveCurve[base & underwaterWaveMask];
    const next = underwaterWaveCurve[(base + 1) & underwaterWaveMask];
    return mix(first, next, position - base);
  }

  function underwaterTileLevels(atlas) {
    const { columns, rows, bedDepths } = atlas;
    const saved = underwaterTiles.get(bedDepths);
    if (saved) return saved;
    const side = 1 << underwaterTileShift;
    const stride = Math.ceil(columns / side);
    const highest = new Float32Array(stride * Math.ceil(rows / side)).fill(-Infinity);
    for (let y = 0; y < rows; y++) {
      const tileRow = (y >> underwaterTileShift) * stride;
      for (let x = 0; x < columns; x++) {
        const index = tileRow + (x >> underwaterTileShift);
        const bedZ = -bedDepths[y * columns + x] * WATER_DEPTH_SCALE / 256;
        if (bedZ > highest[index]) highest[index] = bedZ;
      }
    }
    const levels = { stride, highest };
    underwaterTiles.set(bedDepths, levels);
    return levels;
  }

  function clearUnderwaterSpan(atlas, tiles, x0, y0, x1, y1, z) {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);
    if (left < 0 || top < 0 || right >= atlas.columns || bottom >= atlas.rows) return false;
    const startX = left >> underwaterTileShift;
    const endX = right >> underwaterTileShift;
    const startY = top >> underwaterTileShift;
    const endY = bottom >> underwaterTileShift;
    if ((endX - startX + 1) * (endY - startY + 1) > 20) return false;
    for (let row = startY; row <= endY; row++) {
      const start = row * tiles.stride;
      for (let column = startX; column <= endX; column++) {
        if (z <= tiles.highest[start + column]) return false;
      }
    }
    return true;
  }

  function sampleUnderwater(atlas, raster, layer, camera, time, climate = atlas.climate, firstRow = 0) {
    const prior = underwaterFrames.get(raster);
    if (prior?.atlas === atlas && prior.layer === layer && prior.climate === climate
      && prior.time === time && prior.firstRow === firstRow && sameView(prior.camera, camera)) return;
    const { width, height, data } = raster;
    const { columns, rows, bedDepths, bedColors } = atlas;
    const { deep, shallow, clarity, tides } = climate;
    const eyeDepth = -camera.z / WATER_DEPTH_SCALE;
    const range = underwaterNearRange + clarity * underwaterClarityRange;
    const extinction = 0.0046 + (1 - clarity) * 0.006;
    const daylight = Math.exp(-eyeDepth * (0.17 + (1 - clarity) * 0.25)) * (climate.underwaterLight ?? 1);
    const waterR = deep[0] * 0.83;
    const waterG = deep[1] * (0.50 + daylight * 0.31);
    const waterB = deep[2] * (0.56 + daylight * 0.28);
    const bluePigment = tides ? 1.32 : 1.02;
    const surfaceX = camera.x / ATLAS_STEP;
    const surfaceY = camera.y / ATLAS_STEP;
    const floorZ = -lerpBedDepth(bedDepths, columns, rows, surfaceX, surfaceY) * WATER_DEPTH_SCALE / 256;
    const nearFloor = camera.z - floorZ < WATER_DEPTH_SCALE * 0.24;
    const acrossStep = camera.width / (camera.focal * width);
    const firstAcross = acrossStep * (0.5 - width / 2);
    const tiles = underwaterTileLevels(atlas);
    const frame = prior ?? {
      raySteps: new Float64Array(underwaterSteps.length),
      rayLevels: new Float64Array(underwaterSteps.length),
      rayStarts: new Float64Array(underwaterSteps.length),
      acrossRays: new Float64Array(width),
      lateralX: new Float64Array(width),
      lateralY: new Float64Array(width),
    };
    const { raySteps, rayLevels, rayStarts, acrossRays, lateralX, lateralY } = frame;
    for (let column = 0; column < width; column++) {
      const across = firstAcross + column * acrossStep;
      acrossRays[column] = across;
      lateralX[column] = camera.forwardY * across;
      lateralY[column] = camera.forwardX * across;
    }
    for (let row = firstRow; row < height; row++) {
      const vertical = (camera.cy - (row + 0.5) * camera.height / height) / camera.focal;
      const forward = camera.cosPitch - vertical * camera.sinPitch;
      const rise = camera.sinPitch + vertical * camera.cosPitch;
      const surfaceDistance = rise > 0.001 ? -camera.z / rise : Infinity;
      const end = Math.min(surfaceDistance, range);
      const facingX = camera.forwardX * forward;
      const facingY = camera.forwardY * forward;
      const seesSurface = surfaceDistance <= range;
      const surfaceTransmission = seesSurface ? Math.exp(-surfaceDistance * extinction * 0.68) : 0;
      const haze = clamp(0.45 + rise * 0.92, 0, 1) * 0.15 * daylight;
      const hazeR = mix(waterR, shallow[0], haze);
      const hazeG = mix(waterG, shallow[1], haze);
      const hazeB = mix(waterB, shallow[2], haze);
      const leftX = (facingX - lateralX[0]) / ATLAS_STEP;
      const rightX = (facingX - lateralX[width - 1]) / ATLAS_STEP;
      const leftY = (facingY + lateralY[0]) / ATLAS_STEP;
      const rightY = (facingY + lateralY[width - 1]) / ATLAS_STEP;
      let stepCount = 0;
      let precedingDistance = 0;
      for (let step = 0; step < underwaterSteps.length; step++) {
        const distance = step === 0 ? Math.min(5, end) : underwaterSteps[step];
        if (distance > end) break;
        const z = camera.z + rise * distance;
        // Downward rays close to the floor usually hit before coarse rejection can help.
        // All other rays in this row pass between these endpoints at this depth.
        if ((nearFloor && rise <= 0.07) || !clearUnderwaterSpan(atlas, tiles, surfaceX + leftX * distance, surfaceY + leftY * distance,
          surfaceX + rightX * distance, surfaceY + rightY * distance, z)) {
          raySteps[stepCount] = distance;
          rayStarts[stepCount] = precedingDistance;
          rayLevels[stepCount++] = z;
        }
        precedingDistance = distance;
      }
      for (let column = 0, offset = row * width * 4; column < width; column++, offset += 4) {
        const dx = (facingX - lateralX[column]) / ATLAS_STEP;
        const dy = (facingY + lateralY[column]) / ATLAS_STEP;
        let foundBed = false;
        let hit = raySteps[0];
        let last = 0;
        for (let step = 0; step < stepCount; step++) {
          hit = raySteps[step];
          const x = surfaceX + dx * hit;
          const y = surfaceY + dy * hit;
          if (x < 0 || y < 0 || x >= columns || y >= rows) break;
          const sample = (y | 0) * columns + (x | 0);
          if (rayLevels[step] <= -bedDepths[sample] * WATER_DEPTH_SCALE / 256) {
            foundBed = true;
            last = rayStarts[step];
            break;
          }
        }
        if (foundBed) {
          const closeBed = hit < 62;
          if (closeBed) hit = Math.min(end, hit + ATLAS_STEP * 0.7);
          const refinements = closeBed ? 2 : 3;
          for (let split = 0; split < refinements; split++) {
            const edge = (hit + last) / 2;
            const x = surfaceX + dx * edge;
            const y = surfaceY + dy * edge;
            const depth = closeBed ? lerpBedDepth(bedDepths, columns, rows, x, y) : bedDepths[(y | 0) * columns + (x | 0)];
            if (camera.z + rise * edge > -depth * WATER_DEPTH_SCALE / 256) last = edge;
            else hit = edge;
          }
          const nx = surfaceX + dx * hit;
          const ny = surfaceY + dy * hit;
          // Interpolate wave phases without changing where this ray hits the bed.
          const ripple = underwaterWave(nx * 0.47 + ny * 0.28 + time * 1.7)
            * underwaterWave(ny * 0.42 - time * 1.24, underwaterWaveQuarter);
          const stonePores = hit < 100
            ? underwaterWave(nx * 7.1 + ny * 4.17) * underwaterWave(ny * 7.6 - nx * 1.61, underwaterWaveQuarter) * (1 - hit / 100)
            : 0;
          const crest = Math.max(0, ripple);
          const crestSquared = crest * crest;
          const light = (0.77 + crestSquared * crestSquared * 0.40 * daylight + stonePores * 0.053) * daylight;
          const transmission = Math.exp(-hit * extinction);
          const bedX = clamp(nx - 0.5, 0, columns - 1.001);
          const bedY = clamp(ny - 0.5, 0, rows - 1.001);
          const tx = bedX | 0, ty = bedY | 0;
          const start = (ty * columns + tx) * 3;
          const next = start + columns * 3;
          const u = bedX - tx, v = bedY - ty;
          const red = mix(mix(bedColors[start], bedColors[start + 3], u), mix(bedColors[next], bedColors[next + 3], u), v);
          const green = mix(mix(bedColors[start + 1], bedColors[start + 4], u), mix(bedColors[next + 1], bedColors[next + 4], u), v);
          const blue = mix(mix(bedColors[start + 2], bedColors[start + 5], u), mix(bedColors[next + 2], bedColors[next + 5], u), v);
          data[offset] = mix(waterR, red * light * 0.87, transmission);
          data[offset + 1] = mix(waterG, green * light * 1.08, transmission);
          data[offset + 2] = mix(waterB, blue * light * bluePigment, transmission);
        } else if (seesSurface) {
          const across = acrossRays[column];
          const x = surfaceX + dx * surfaceDistance;
          const y = surfaceY + dy * surfaceDistance;
          const normal = rise / Math.sqrt(forward * forward + across * across + rise * rise);
          const wave = underwaterWave(x * 0.38 + underwaterWave(y * 0.35 + time) * 1.1 + time * 1.7);
          const waveCross = underwaterWave(y * 0.55 + x * 0.41 - time * 1.2, underwaterWaveQuarter);
          const window = clamp((normal - 0.62 + 0.075 * wave) * 6, 0, 1);
          const crest = Math.max(0, wave);
          const crestSquared = crest * crest;
          const glint = (0.52 + (wave * waveCross) * 0.39 + crestSquared * crestSquared * crestSquared * crest * 0.28) * daylight;
          data[offset] = mix(waterR, shallow[0] * glint + window * 70, surfaceTransmission);
          data[offset + 1] = mix(waterG, shallow[1] * glint + window * 89, surfaceTransmission);
          data[offset + 2] = mix(waterB, shallow[2] * glint + window * 93, surfaceTransmission);
        } else {
          data[offset] = hazeR;
          data[offset + 1] = hazeG;
          data[offset + 2] = hazeB;
        }
        data[offset + 3] = 255;
      }
    }
    if (firstRow === 0) layer.putImageData(raster, 0, 0);
    else layer.putImageData(raster, 0, 0, 0, firstRow, width, height - firstRow);
    Object.assign(frame, { atlas, layer, camera, time, climate, firstRow });
    if (!prior) underwaterFrames.set(raster, frame);
  }

  function lerpBedDepth(depths, columns, rows, x, y) {
    const px = clamp(x - 0.5, 0, columns - 1.001);
    const py = clamp(y - 0.5, 0, rows - 1.001);
    const tx = px | 0;
    const ty = py | 0;
    const start = ty * columns + tx;
    const next = start + columns;
    const blend = px - tx;
    return mix(mix(depths[start], depths[start + 1], blend), mix(depths[next], depths[next + 1], blend), py - ty);
  }

  function drawSubmergedParticles(ctx, camera, world, time, reducedMotion) {
    const cellSize = 44;
    const left = Math.floor(camera.x / cellSize);
    const top = Math.floor(camera.y / cellSize);
    const depthLayer = Math.floor(camera.z / cellSize);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const ix = left + dx;
        const iy = top + dy;
        const seed = seeded(704127 ^ Math.imul(ix, 149329) ^ Math.imul(iy, 789271) ^ Math.imul(depthLayer, 24517));
        for (let particle = 0; particle < 7; particle++) {
          const x = (ix + seed()) * cellSize + Math.sin(time * 0.41 + particle) * 2.1;
          const y = (iy + seed()) * cellSize + Math.cos(time * 0.49 + particle) * 1.7;
          const z = (depthLayer + seed() * 2.2 - 0.6) * cellSize;
          const size = seed();
          if (z >= -0.6) continue;
          const point = project(camera, x, y, z);
          if (!point || point.depth > 160 || point.x < -2 || point.y < -2 || point.x > camera.width + 2 || point.y > camera.height + 2) continue;
          const sample = world.sample(x, y);
          if (!sample.wet || z < -sample.depth * WATER_DEPTH_SCALE) continue;
          const opacity = (1 - point.depth / 170) * (0.13 + size * 0.28);
          const radius = clamp(camera.focal * (0.065 + size * 0.23) / point.depth, 0.45, 2.4);
          ellipse(ctx, point.x, point.y, radius, radius * 0.63, `rgba(202,230,207,${opacity})`);
        }
      }
    }
    if (reducedMotion) return;
    const drift = seeded(409831);
    for (let index = 0; index < 12; index++) {
      const age = (time * 0.92 + drift() * 2.4) % 2.4;
      const place = camera.z + age * 14 - 4;
      const ahead = 8 + age * 9 + drift() * 6;
      const across = (drift() - 0.5) * (6 + age * 4);
      if (place > -0.6 || age > 1.3) continue;
      const bubble = project(camera, camera.x + camera.forwardX * ahead - camera.forwardY * across,
        camera.y + camera.forwardY * ahead + camera.forwardX * across, place);
      if (!bubble || bubble.y < 0 || bubble.y > camera.height || bubble.x < 0 || bubble.x > camera.width) continue;
      const radius = clamp(camera.focal * (0.15 + age * 0.12) / bubble.depth, 0.9, 7);
      ctx.beginPath();
      ctx.ellipse(bubble.x, bubble.y, radius, radius * 1.14, 0, 0.3, TAU - 0.6);
      ctx.strokeStyle = `rgba(200,238,221,${(1 - age / 1.4) * 0.60})`;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
  }

  function underwaterSightline(atlas, camera, x, y, z) {
    const { columns, rows, bedDepths } = atlas;
    let startX = camera.x, startY = camera.y, startZ = camera.z;
    if (startZ > 0) {
      if (z >= 0) return true;
      const entry = startZ / (startZ - z * refractionBend(camera, x, y));
      startX = mix(startX, x, entry);
      startY = mix(startY, y, entry);
      startZ = 0;
    } else if (z >= 0) {
      const rise = z - startZ;
      if (!rise || rise / Math.hypot(x - startX, y - startY, rise) < Math.sqrt(0.4375)) return false;
      const exit = -startZ / rise;
      x = mix(startX, x, exit);
      y = mix(startY, y, exit);
      z = 0;
    }
    const steps = Math.max(2, Math.ceil(Math.hypot(x - startX, y - startY) / (ATLAS_STEP * 0.22)));
    for (let step = 1; step < steps; step++) {
      const share = step / steps;
      const tx = mix(startX, x, share) / ATLAS_STEP;
      const ty = mix(startY, y, share) / ATLAS_STEP;
      if (tx < 0 || ty < 0 || tx >= columns || ty >= rows) continue;
      const bed = -lerpBedDepth(bedDepths, columns, rows, tx, ty) * WATER_DEPTH_SCALE / 256;
      if (mix(startZ, z, share) < bed - 0.35) return false;
    }
    return true;
  }

  function sunPosition(camera, climate) {
    const relative = Math.atan2(Math.sin(climate.sunAngle - camera.yaw), Math.cos(climate.sunAngle - camera.yaw));
    return {
      x: camera.cx + Math.tan(clamp(relative, -1.15, 1.15)) * camera.focal,
      y: camera.cy + Math.tan(camera.pitch - climate.sunHeight) * camera.focal,
      visible: Math.abs(relative) < 1.49,
    };
  }

  function drawSky(ctx, camera, time, climate) {
    const { cy, width, height, focal, pitch, yaw } = camera;
    const horizon = cy + focal * Math.tan(pitch);
    const sky = ctx.createLinearGradient(0, horizon - height * 0.6, 0, horizon + height * 0.06);
    sky.addColorStop(0, climate.sky[0]);
    sky.addColorStop(0.46, climate.sky[1]);
    sky.addColorStop(0.82, climate.sky[2]);
    sky.addColorStop(1, climate.sky[3]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    const sun = sunPosition(camera, climate);
    const sunlight = climate.sunTransmission ?? 1;
    if (sun.visible && sunlight > 0.045) {
      const light = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, Math.max(width, height) * 0.44);
      light.addColorStop(0, `rgba(${climate.sunColor},${0.87 * sunlight})`);
      light.addColorStop(0.14, `rgba(${climate.sunColor},${0.38 * sunlight})`);
      light.addColorStop(0.48, `rgba(${climate.sunColor},${0.17 * sunlight})`);
      light.addColorStop(1, `rgba(${climate.sunColor},0)`);
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, width, height);
      const disk = Math.max(4, focal * 0.0125);
      if (sunlight > 0.30) {
        ctx.globalAlpha = sunlight;
        ellipse(ctx, sun.x, sun.y, disk * 1.5, disk * 1.47, climate.sunHalo ?? '#fff2d028');
        ellipse(ctx, sun.x, sun.y, disk, disk * 0.96, climate.sunCore ?? '#fff7d9');
        ctx.globalAlpha = 1;
      }
    }

    const random = seeded(98911);
    const overcast = (climate.cloud ?? 0) >= 0.35;
    for (let patch = 0; patch < (overcast ? 20 : 14); patch++) {
      const bearing = random() * TAU;
      const drift = Math.cos(bearing) * (climate.windY ?? 0) - Math.sin(bearing) * (climate.windX ?? 0);
      const direction = bearing + time * (0.001 + drift * 0.005);
      const angle = Math.atan2(Math.sin(direction - yaw), Math.cos(direction - yaw));
      const high = 0.14 + random() * 0.34;
      const span = 0.12 + random() * 0.28;
      if (Math.abs(angle) > 1.24) continue;
      const x = camera.cx + Math.tan(angle) * focal;
      const y = cy + Math.tan(pitch - high) * focal;
      const haze = ctx.createRadialGradient(0, 0, 0.02, 0, 0, 1);
      haze.addColorStop(0, overcast ? '#677d855f' : '#faf1dc65');
      haze.addColorStop(0.55, overcast ? '#8ea0a568' : '#f9f4e32e');
      haze.addColorStop(1, overcast ? '#a6b6bd00' : '#f9f4e300');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(focal * span * (overcast ? 1.45 : 1), focal * span * (overcast ? 0.36 : 0.16));
      ellipse(ctx, 0, 0, 1, 1, haze);
      ctx.restore();
    }
  }

  function drawHills(ctx, camera, climate) {
    const { focal, cx, cy, width, height, yaw, pitch } = camera;
    const ridgeColors = climate.ridges;
    for (let layer = 0; layer < ridgeColors.length; layer++) {
      ctx.beginPath();
      ctx.moveTo(-4, height);
      for (let x = -4; x <= width + 8; x += 4) {
        const angle = yaw + Math.atan((x - cx) / focal);
        const jagged = Math.abs(Math.sin(angle * (5 + layer) + layer * 0.86)) ** 1.9;
        const elevation = ((0.116 - layer * 0.026) + jagged * (0.103 - layer * 0.018)
          + Math.sin(angle * (11 + layer * 3) + 1.3) * (0.018 - layer * 0.002)
          + Math.cos(angle * (21 + layer * 5)) * (0.009 + layer * 0.001)) * climate.relief;
        const y = cy + focal * Math.tan(pitch - elevation);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width + 8, height);
      ctx.closePath();
      const top = cy + focal * Math.tan(pitch - 0.25 * climate.relief);
      const bottom = Math.max(top + 1, cy + focal * Math.tan(pitch));
      const cloud = ctx.createLinearGradient(0, top, 0, bottom);
      cloud.addColorStop(0, ridgeColors[layer]);
      cloud.addColorStop(0.62, ridgeColors[layer]);
      cloud.addColorStop(1, layer === 2 ? '#7f948475' : '#cbd0b86e');
      ctx.fillStyle = cloud;
      ctx.fill();
    }
  }

  function drawDistantTerrain(ctx, camera, climate, image, blend) {
    if (!image || blend === 0) return drawHills(ctx, camera, climate);
    if (blend < 1) {
      ctx.save();
      ctx.globalAlpha *= 1 - blend;
      drawHills(ctx, camera, climate);
      ctx.restore();
    }
    const { focal, cx, cy, width, pitch, yaw } = camera;
    const [top, bottom, height, bearing] = climate.horizonStrip;
    const y = cy + focal * Math.tan(pitch) + focal * (climate.tides ? 0.008 : 0.034);
    const sourceY = top * image.height;
    const sourceHeight = (bottom - top) * image.height;
    const projectedHeight = height * focal;
    const shift = (camera.y - 350) * 0.00008;
    const panoramaX = (x) => (bearing + (yaw + Math.atan((x - cx) / focal) + shift) / TAU) * image.width;
    ctx.save();
    ctx.globalAlpha *= blend * (climate.tides ? 0.7 : 0.92) * (1 - (climate.cloud ?? 0) * 0.31) * (climate.horizonGain ?? 1);
    const segment = Math.max(24, Math.ceil(width / 38));
    for (let x = 0; x < width; x += segment) {
      const span = Math.min(segment, width - x);
      const start = panoramaX(x);
      const distance = panoramaX(x + span) - start;
      const sourceX = (start % image.width + image.width) % image.width;
      const slice = Math.min(distance, image.width - sourceX);
      const visible = slice / distance * span;
      ctx.drawImage(image, sourceX, sourceY, slice, sourceHeight, x, y - projectedHeight, visible + 0.35, projectedHeight);
      if (slice < distance) ctx.drawImage(image, 0, sourceY, distance - slice, sourceHeight,
        x + visible, y - projectedHeight, span - visible + 0.35, projectedHeight);
    }
    ctx.restore();
  }

  function treeSprite(document, seed, variant) {
    const sprite = surface(document, 168, 200);
    const ctx = sprite.getContext('2d');
    const random = seeded(seed);
    const trunk = ctx.createLinearGradient(63, 0, 103, 0);
    trunk.addColorStop(0, '#303c2c');
    trunk.addColorStop(0.48, '#6c6543');
    trunk.addColorStop(1, '#3c4a34');
    ctx.beginPath();
    ctx.moveTo(70, 197);
    ctx.bezierCurveTo(82, 161, 74, 117, 79, 83);
    ctx.lineTo(90, 91);
    ctx.bezierCurveTo(87, 132, 89, 167, 102, 197);
    ctx.quadraticCurveTo(83, 194, 70, 197);
    ctx.fillStyle = trunk;
    ctx.fill();
    ctx.strokeStyle = '#475139';
    ctx.lineCap = 'round';
    for (let branch = 0; branch < 5; branch++) {
      const side = branch % 2 ? 1 : -1;
      const endX = 84 + side * (19 + random() * 32);
      const endY = 46 + random() * 70;
      ctx.beginPath();
      ctx.moveTo(85, 141 - branch * 5);
      ctx.quadraticCurveTo(85 + side * 19, 110 - branch * 4, endX, endY);
      ctx.lineWidth = 3 + random() * 5;
      ctx.stroke();
    }
    const palette = variant % 3 === 0 ? ['#49664a', '#6c8c51', '#b3bf71']
      : variant % 3 === 1 ? ['#3d604c', '#658758', '#a3b876'] : ['#526647', '#7a915a', '#c1c779'];
    const bunches = [];
    for (let index = 0; index < 36; index++) {
      const angle = random() * TAU;
      const spread = Math.sqrt(random());
      const x = 83 + Math.cos(angle) * spread * 58;
      const y = 74 + Math.sin(angle) * spread * (variant % 2 ? 39 : 55);
      bunches.push({ x, y, radius: 12 + random() * 14 });
    }
    for (const { x, y, radius } of [...bunches].sort((a, b) => b.y - a.y)) {
      const paint = ctx.createRadialGradient(x - radius * 0.25, y - radius * 0.40, 2, x, y, radius);
      paint.addColorStop(0, y < 62 ? palette[2] : palette[1]);
      paint.addColorStop(0.62, palette[1]);
      paint.addColorStop(1, palette[0]);
      ellipse(ctx, x, y, radius, radius * 0.88, paint);
    }
    const leaves = ['#d8d98253', '#b0c38461', '#516f4b5f', '#354e395a', '#94a85a60'];
    for (let index = 0; index < 840; index++) {
      const bunch = bunches[(random() * bunches.length) | 0];
      const angle = random() * TAU;
      const distance = Math.sqrt(random()) * bunch.radius * 0.93;
      const x = bunch.x + Math.cos(angle) * distance;
      const y = bunch.y + Math.sin(angle) * distance * 0.85;
      ellipse(ctx, x, y, 0.8 + random() * 3.1, 0.35 + random() * 1.7, leaves[index % leaves.length]);
    }
    return sprite;
  }

  function reedSprite(document, seed, tall) {
    const sprite = surface(document, 93, 108);
    const ctx = sprite.getContext('2d');
    const random = seeded(seed);
    const strokes = tall ? 18 : 12;
    const colors = tall ? ['#5f7d45', '#779652', '#9aab61', '#9c9f54', '#c9bc73']
      : ['#657641', '#81954c', '#93a362', '#b1b36a'];
    for (let index = 0; index < strokes; index++) {
      const root = 31 + random() * 31;
      const peak = 7 + random() * 57;
      const leaning = (random() - 0.5) * 59;
      const color = colors[index % colors.length];
      ctx.beginPath();
      ctx.moveTo(root - 1.9, 105);
      ctx.quadraticCurveTo(root + leaning * 0.16, 45 + peak * 0.32, root + leaning, peak);
      ctx.quadraticCurveTo(root + leaning * 0.43 + 1, 53 + peak * 0.32, root + 1.2, 105);
      ctx.fillStyle = color;
      ctx.fill();
      if (tall && index % 4 === 0) {
        ellipse(ctx, root + leaning, peak + 4, 2.25, 7.6, '#6a5237');
        ellipse(ctx, root + leaning - 0.6, peak + 1, 0.75, 4.5, '#ad8855');
      }
    }
    return sprite;
  }

  function stoneSprite(document, seed) {
    const sprite = surface(document, 58, 35);
    const ctx = sprite.getContext('2d');
    const random = seeded(seed);
    const crest = 4 + random() * 6;
    const stone = ctx.createLinearGradient(13, 4, 43, 33);
    stone.addColorStop(0, '#d1cfad');
    stone.addColorStop(0.4, '#a1a38a');
    stone.addColorStop(0.8, '#777d6a');
    stone.addColorStop(1, '#536453');
    ellipse(ctx, 30, 29, 26, 5.8, '#283c31a0');
    ctx.beginPath();
    ctx.moveTo(5, 27);
    ctx.quadraticCurveTo(10, 15, 18, crest + 4);
    ctx.quadraticCurveTo(30, crest - 3, 42, crest + 3);
    ctx.quadraticCurveTo(48, 12, 54, 25);
    ctx.quadraticCurveTo(34, 36, 5, 27);
    ctx.fillStyle = stone;
    ctx.fill();
    ctx.strokeStyle = '#e9e4c36e';
    ctx.beginPath();
    ctx.moveTo(13, 16);
    ctx.lineTo(21, crest + 3);
    ctx.lineTo(36, crest + 4);
    ctx.stroke();
    return sprite;
  }

  function pondMargins(world, props) {
    const random = seeded(87913);
    const waves = [];
    const leaves = [];
    for (let index = 0; index < world.pond.length; index++) {
      const start = world.pond[index];
      const end = world.pond[(index + 1) % world.pond.length];
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      if (length < 1.4) continue;
      const tx = (end.x - start.x) / length;
      const ty = (end.y - start.y) / length;
      const orientation = world.sample((end.x + start.x) / 2 - ty * 2,
        (end.y + start.y) / 2 + tx * 2).wet ? 1 : -1;
      const nx = -ty * orientation;
      const ny = tx * orientation;
      for (let step = 3 + random() * 7; step < length; step += 8 + random() * 13) {
        const x = start.x + tx * step;
        const y = start.y + ty * step;
        const shallows = world.sample(x + nx * 6, y + ny * 6);
        if (!shallows.wet || shallows.depth > 0.54) continue;
        const shelter = clamp(1 - (shallows.cover ?? 0) * 0.7, 0.32, 1);
        waves.push({ x, y, nx, ny, tx, ty, span: 3 + random() * 8, phase: random(), shelter });
        if (random() > 0.60) continue;
        const inset = 2 + random() * 8;
        const dryX = x - nx * inset;
        const dryY = y - ny * inset;
        const footing = world.sample(dryX, dryY);
        if (footing.wet || footing.terrain === 'deck') continue;
        const h = 8 + random() ** 1.7 * 21;
        const blades = Array.from({ length: 6 + (index % 4) }, () => {
          const angle = random() * TAU;
          return { x: Math.cos(angle), y: Math.sin(angle), height: h * (0.36 + 0.64 * random()), width: 0.22 + random() * 0.29, phase: random() * TAU };
        });
        props.push({ x: dryX, y: dryY, z: elevation(world, dryX, dryY, footing), w: h * 0.92, h, kind: 'rush', blades,
          windExposure: shallows.windExposure ?? 0.7 });
      }
    }
    for (const reed of world.reeds) {
      for (let patch = 0; patch < 15; patch++) {
        const angle = random() * TAU;
        const distance = reed.radius * (0.75 + random() * 0.72);
        const x = reed.x + Math.cos(angle) * distance;
        const y = reed.y + Math.sin(angle) * distance;
        const sample = world.sample(x, y);
        if (!sample.wet || sample.depth > 0.92 || (sample.cover ?? 0) < 0.14) continue;
        const spread = 2.5 + random() * 5.5;
        const chips = Array.from({ length: 5 + Math.floor(random() * 6) }, () => ({
          x: (random() - 0.5) * spread * 2, y: (random() - 0.5) * spread * 1.45, size: 0.44 + random() * 1.13,
          tilt: random() * TAU, tone: Math.floor(random() * 3),
        }));
        leaves.push({ x, y, phase: random() * TAU, flow: sample.current ?? { x: 0, y: 0 }, surfaceFlow: sample.surfaceCurrent, chips });
      }
    }
    return { waves, leaves };
  }

  function proceduralSprites(document) {
    if (!proceduralSpritesByDocument.has(document)) {
      proceduralSpritesByDocument.set(document, {
        trees: [0, 1, 2, 3, 4, 5].map(index => treeSprite(document, 79217 + index * 5167, index)),
        grasses: [0, 1, 2].map(index => reedSprite(document, 7934 + index * 962, false)),
        sedges: [0, 1, 2, 3].map(index => reedSprite(document, 33009 + index * 62, true)),
        stones: [0, 1, 2, 3].map(index => stoneSprite(document, 73696 + index * 1538)),
      });
    }
    return proceduralSpritesByDocument.get(document);
  }

  function decorate(world, document) {
    const climate = atmosphere(world);
    const field = world.info?.id || world.id || 'pond';
    const random = seeded(47752 + field.length * 571);
    const { trees, grasses, sedges, stones } = proceduralSprites(document);
    const props = [];
    function add(x, y, w, h, kind, sprites, phase = 0, spriteGroup) {
      const ground = world.sample(x, y);
      const spriteRoll = random();
      props.push({ x, y, z: elevation(world, x, y, ground), w, h, kind, sprite: sprites[(spriteRoll * sprites.length) | 0], phase, spriteGroup, spriteRoll,
        flow: ground.current ?? { x: 0, y: 0 }, windExposure: ground.wet ? ground.windExposure ?? 0.72 : 0.58 });
    }

    const starts = Object.values(world.starts);
    for (let index = 0; index < 520 * climate.density; index++) {
      const x = -112 + random() * (world.width + (climate.tides ? 0 : 305));
      const y = -165 + random() * (world.height + 370);
      const ground = world.sample(x, y);
      if (ground.bank > -27 || ground.terrain === 'deck' || starts.some((start) => Math.hypot(x - start.x, y - start.y) < 57)) continue;
      if ((climate.tides && x > world.width * 0.37) || (x > world.width * 0.83 && Math.abs(y - world.height * 0.42) < 72 && random() > 0.18)) continue;
      const size = 58 + random() ** 1.43 * 132;
      const conifer = random() < (field === 'creek' || field === 'lake' ? 0.68 : 0.29);
      add(x, y, size * ((conifer ? 0.61 : 0.81) + random() * 0.20), size, 'tree', trees, 0, conifer ? 0 : 1);
    }

    for (let index = 0; index < 575; index++) {
      const x = random() * world.width;
      const y = random() * world.height;
      const ground = world.sample(x, y);
      if (ground.deep || ground.terrain === 'deck') continue;
      const nearGravel = ground.terrain === 'gravel' || climate.tides;
      if (ground.wet && random() > 0.36) continue;
      if (nearGravel || random() < 0.34) {
        const size = 1.5 + random() ** 2.05 * (nearGravel ? 15 : 9);
        add(x, y, size * 2.14, size * 0.68, 'stone', stones, 0, 3);
      } else {
        const size = 4 + random() * (ground.wet ? 10 : 11);
        add(x, y, size * 0.94, size, 'grass', grasses, random() * TAU);
      }
    }

    for (let index = 0; index < world.pond.length; index++) {
      const point = world.pond[index];
      const other = world.pond[(index + 1) % world.pond.length];
      if (climate.tides && Math.max(point.x, other.x) > world.width) continue;
      const dx = other.x - point.x;
      const dy = other.y - point.y;
      const length = Math.hypot(dx, dy);
      for (let offset = 1 + random() * 5; offset < length; offset += 4 + random() * 13) {
        const outward = 3 + random() * 10;
        const x = point.x + (dx * offset + dy * outward) / length;
        const y = point.y + (dy * offset - dx * outward) / length;
        const ground = world.sample(x, y);
        if (ground.terrain === 'deck') continue;
        const tuft = 4 + random() * 11;
        if (ground.terrain === 'gravel' || ground.terrain === 'mud' || climate.tides) add(x, y, tuft * 1.7, tuft * 0.72, 'stone', stones, 0, 3);
        else add(x, y, tuft, tuft, 'grass', grasses, random() * TAU);
      }
    }

    for (const patch of world.reeds) {
      for (let index = 0; index < 22; index++) {
        const direction = random() * TAU;
        const radius = Math.sqrt(random()) * patch.radius * 0.81;
        const x = patch.x + Math.cos(direction) * radius;
        const y = patch.y + Math.sin(direction) * radius;
        const h = 10 + random() * 27;
        add(x, y, h * (0.51 + random() * 0.37), h, 'reed', sedges, random() * TAU, 2);
      }
    }

    const ripples = [];
    const submerged = [];
    for (let index = 0; index < 1750; index++) {
      const x = random() * world.width;
      const y = random() * world.height;
      const ground = world.sample(x, y);
      if (!ground.wet || ground.bank < 4) continue;
      const flow = ground.current ?? { x: 0, y: 0 };
      const phase = random();
      const angle = Math.atan2(flow.y + 0.21, flow.x + 0.18) + random() * 0.9 - 0.45;
      const height = ground.depth * WATER_DEPTH_SCALE;
      ripples.push({ x, y, length: 4 + random() ** 1.25 * (climate.tides ? 24 : field === 'creek' ? 19 : 12),
        phase, period: 4.2 + random() * 6.7, flow, along: Math.cos(angle), across: Math.sin(angle),
        surfaceFlow: ground.surfaceCurrent, windExposure: ground.windExposure ?? 0.72,
        band: index % 3, bedZ: ground.depth < 1.05 ? -height : 0 });
      if (ground.depth > 0.17 && ground.depth < 0.86 && !climate.tides && index % 5 === 0) {
        const blades = Array.from({ length: 4 + (index % 4) }, () => ({
          offset: (random() - 0.5) * 6, angle: random() * TAU, height: height * (0.28 + random() * 0.58), phase: random() * TAU,
        }));
        submerged.push({ x, y, flow, groundZ: -height, blades });
      }
    }
    const margins = climate.detailedShore ? pondMargins(world, props) : null;
    return { props, ripples, submerged, margins };
  }

  function waterOutline(world, camera) {
    const original = world.pond;
    const outline = atmosphere(world).tides ? [{ x: original[0].x, y: -5200 }, { x: 5200, y: -5200 },
      { x: 5200, y: 5200 }, { x: original[3].x, y: 5200 }, ...original.slice(3), original[0]] : original;
    const near = NEAR + 0.06;
    const polygon = [];
    for (let index = 0; index < outline.length; index++) {
      const next = outline[index];
      const previous = outline[(index + outline.length - 1) % outline.length];
      const a = cameraDepth(camera, previous.x, previous.y, 0);
      const b = cameraDepth(camera, next.x, next.y, 0);
      if ((a >= near) !== (b >= near)) {
        const crossing = (near - a) / (b - a);
        polygon.push(project(camera, mix(previous.x, next.x, crossing), mix(previous.y, next.y, crossing), 0));
      }
      if (b >= near) polygon.push(project(camera, next.x, next.y, 0));
    }
    if (polygon.length < 3) return null;
    const path = new Path2D();
    polygon.forEach(({ x, y }, index) => index ? path.lineTo(x, y) : path.moveTo(x, y));
    path.closePath();
    return path;
  }

  function clipWater(ctx, world, camera) {
    if (camera.waterClip === undefined) camera.waterClip = waterOutline(world, camera);
    if (!camera.waterClip) return false;
    ctx.clip(camera.waterClip);
    return true;
  }

  function visibleProps(props, camera) {
    const visible = [];
    for (const prop of props) {
      const base = project(camera, prop.x, prop.y, prop.z + 0.08);
      if (!base) continue;
      const top = project(camera, prop.x, prop.y, prop.z + prop.h);
      if (!top) continue;
      const width = prop.w * camera.focal / base.depth;
      const height = base.y - top.y;
      if (width < 1 || height < 1 || base.x < -width || base.x > camera.width + width) continue;
      if (base.y < -3 || top.y > camera.height + height * 0.2) continue;
      visible.push({ prop, base, top, width, height });
    }
    return visible.sort((a, b) => b.base.depth - a.base.depth);
  }

  function plantBend(prop, top, camera, time, climate = dawn) {
    const pulse = Math.sin(prop.x * 0.073 + prop.y * 0.081 - time * 1.58 + prop.phase * 0.42);
    const flow = 0.92 + pulse * 0.31;
    const wind = climate.wind ?? 0;
    const gust = wind * (0.32 + prop.windExposure * 0.68) * (6.8 + 3.8 * pulse);
    const upper = project(camera, prop.x + (prop.flow.x * flow + pulse * 1.11 + (climate.windDirX ?? 0) * gust) * prop.h / 16,
      prop.y + (prop.flow.y * flow + pulse * 0.68 + (climate.windDirY ?? 0) * gust) * prop.h / 16, prop.z + prop.h);
    return upper ? clamp(upper.x - top.x, -prop.w * 3.1, prop.w * 3.1) : 0;
  }

  function drawReflections(ctx, camera, world, visible, time, climate, spriteView) {
    ctx.save();
    if (!clipWater(ctx, world, camera)) {
      ctx.restore();
      return;
    }
    const pond = climate.detailedShore;
    for (const { prop, base, top, width, height } of visible) {
      if (prop.kind !== 'tree' && prop.kind !== 'reed') continue;
      const mirror = project(camera, prop.x, prop.y, -(prop.z + prop.h) * 0.82);
      if (!mirror || base.y > camera.height || mirror.y <= base.y) continue;
      const size = Math.min(height * 1.31, mirror.y - base.y);
      if (width < 1.5 || size < 1.4) continue;
      const strips = size < 14 ? 1 : size < 50 || camera.z < 11 ? 2 : size < 130 ? 3 : 5;
      const bend = prop.kind === 'reed' ? plantBend(prop, top, camera, time, climate) : 0;
      const flipped = mirroredSprite(weatherSprites(spriteView(prop), climate));
      const sourceHeight = flipped.height / strips;
      for (let band = 0; band < strips; band++) {
        const row = band / strips;
        const ruffle = (climate.wind ?? 0) * prop.windExposure;
        const wobble = bend * (row + 0.5 / strips) + Math.sin(band * 2.2 + prop.x * 0.037 + prop.y * 0.029 - time * (1.86 + ruffle * 1.1))
          * (0.48 + row * (4.4 + ruffle * 9.8));
        const vertical = (camera.cy - base.y - (row + 0.5 / strips) * size) / camera.focal;
        const incidence = clamp(-(camera.sinPitch + vertical * camera.cosPitch) / Math.hypot(1, vertical), 0, 1);
        const fresnel = pond ? 0.09 + 0.60 * (1 - incidence) ** 5 : clamp(0.12 + base.depth * 0.00024, 0.13, 0.35);
        ctx.globalAlpha = fresnel * (1 - row * 0.36) * (1 - (climate.rain ?? 0) * 0.43);
        const x = base.x + wobble - width / 2;
        const y = base.y + row * size - 0.6;
        const bandHeight = size / strips + 0.6;
        if (x + width <= 0 || x >= camera.width || y + bandHeight <= 0 || y >= camera.height) continue;
        ctx.drawImage(flipped, 0, band * sourceHeight, flipped.width, sourceHeight, x, y, width, bandHeight);
      }
    }
    ctx.restore();
  }

  function drawSwimWake(ctx, world, camera, player, time, reducedMotion) {
    const speed = Math.hypot(player.swimVX ?? 0, player.swimVY ?? 0);
    if (camera.z > 10 || speed < 5 && player.waterMode !== 'sinking') return;
    ctx.save();
    if (!clipWater(ctx, world, camera)) {
      ctx.restore();
      return;
    }
    const heading = Math.atan2(player.swimVY ?? 0, player.swimVX ?? 0);
    const outX = Math.cos(heading), outY = Math.sin(heading);
    for (let ring = 0; ring < 3; ring++) {
      const phase = reducedMotion ? (ring + 1) / 4 : (time * 1.22 + ring / 3) % 1;
      const radius = 9 + phase * 20;
      const centerX = player.x - outX * phase * speed * 0.15;
      const centerY = player.y - outY * phase * speed * 0.15;
      ctx.beginPath();
      let started = false;
      for (let segment = 0; segment <= 33; segment++) {
        const angle = segment / 33 * TAU;
        const across = Math.sin(angle) * radius;
        const forward = Math.cos(angle) * radius * 0.78;
        const point = project(camera, centerX + outX * forward - outY * across,
          centerY + outY * forward + outX * across, 0.06);
        if (!point) {
          started = false;
        } else if (started) {
          ctx.lineTo(point.x, point.y);
        } else {
          ctx.moveTo(point.x, point.y);
          started = true;
        }
      }
      ctx.strokeStyle = `rgba(222,242,224,${(1 - phase) * 0.34})`;
      ctx.lineWidth = 0.85 + (1 - phase) * 0.61;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFishWakes(ctx, world, camera, { fishWakes, elapsed }, reducedMotion) {
    if (!fishWakes?.length) return;
    ctx.save();
    if (!clipWater(ctx, world, camera)) {
      ctx.restore();
      return;
    }
    for (const wake of fishWakes) {
      const age = elapsed - wake.at;
      if (age < 0 || elapsed >= wake.fadeAt) continue;
      const { intensity, angle } = wake;
      const chargeTime = wake.mode === 'charge' ? wake.charge?.endsAt - wake.at : 0;
      const charging = chargeTime > 0;
      const gathering = charging ? clamp(age / chargeTime, 0, 1) : 0;
      const trail = (1 - age / (wake.fadeAt - wake.at)) ** 1.45;
      const alpha = charging ? intensity * (.37 + .29 * gathering) * (1 - clamp((age - chargeTime) /
        Math.max(.04, wake.fadeAt - wake.at - chargeTime), 0, 1)) : trail * intensity * .68;
      if (alpha < .025) continue;
      const tail = globalThis.FishingFishMesh?.tail?.(wake, undefined, { reducedMotion }) ?? wake;
      const forwardX = Math.cos(angle);
      const forwardY = Math.sin(angle);
      const spread = reducedMotion ? .24 : age;
      const x = tail.x + wake.currentX * age * .55 - forwardX * spread * 2.2;
      const y = tail.y + wake.currentY * age * .55 - forwardY * spread * 2.2;
      const crest = project(camera, x, y, .07);
      if (!crest || crest.depth > 320 || crest.x < -54 || crest.x > camera.width + 54
        || crest.y < -34 || crest.y > camera.height + 34) continue;
      const along = 3.0 + intensity * 2.6 + spread * 6.8 + (charging ? 2.85 : 0);
      const across = .9 + intensity * 1.8 + spread * 4.0 + (charging ? .90 : 0);
      const wavePoint = (back, side) => project(camera, x - forwardX * back - forwardY * side,
        y - forwardY * back + forwardX * side, .07);
      const traceWake = (back, extent) => {
        ctx.beginPath();
        for (const side of [-1, 1]) {
          const start = wavePoint(back + .45, side * .18);
          const curve = wavePoint(back + along * extent * .52, side * across * extent * .28);
          const end = wavePoint(back + along * extent, side * across * extent);
          if (!start || !curve || !end) continue;
          ctx.moveTo(start.x, start.y);
          ctx.quadraticCurveTo(curve.x, curve.y, end.x, end.y);
        }
      };
      traceWake(0, 1);
      const width = charging ? clamp(camera.focal / crest.depth * .16, .80, 1.65) : clamp(camera.focal / crest.depth * .11, .46, 1.55);
      ctx.lineWidth = width + .65;
      ctx.strokeStyle = `rgba(23,68,61,${alpha * .56})`;
      ctx.stroke();
      ctx.lineWidth = width;
      ctx.strokeStyle = `rgba(224,245,223,${alpha})`;
      ctx.stroke();
      if (charging) {
        traceWake(3.2 + spread * 2, .79);
        ctx.lineWidth = width * .66;
        ctx.strokeStyle = `rgba(224,245,223,${alpha * .47})`;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function openWaterWave(ctx, camera, impact, radius, flatten, z) {
    ctx.beginPath();
    let penDown = false;
    const drift = impact.id * 2.39996;
    for (let i = 0; i <= 24; i++) {
      const angle = i / 24 * TAU;
      const shape = radius * (1 + Math.sin(angle * 3 + drift) * .055);
      const point = project(camera, impact.x + Math.cos(angle) * shape, impact.y + Math.sin(angle) * shape * flatten, z);
      if (!point) penDown = false;
      else if (penDown) ctx.lineTo(point.x, point.y);
      else {
        ctx.moveTo(point.x, point.y);
        penDown = true;
      }
    }
  }

  function drawImpactSpray(ctx, camera, impact, age) {
    const { id, x, y, intensity, kind, dx = 0, dy = 0 } = impact;
    if (age > .55 || intensity < .14) return;
    const small = kind === 'cast-entry' ? .64 : kind === 'net-entry' ? .80 : kind === 'fish-release' ? .60 : 1;
    const random = seeded(Math.imul(id, 391193) ^ 523917);
    const particles = Math.round((3 + intensity * 10) * small);
    const direction = Math.atan2(dy, dx);
    for (let i = 0; i < particles; i++) {
      const sprayAge = age - random() * .065;
      const angle = direction + (random() - .5) * 4.65 + (i % 2) * 1.65;
      const lift = (11 + random() * 14) * (.48 + intensity * .75) * small;
      const spread = (5 + random() * 17) * (.54 + intensity * .56) * small;
      const grain = .07 + random() * .08;
      const z = (lift - sprayAge * 52) * sprayAge;
      if (sprayAge <= 0 || z <= .08) continue;
      const point = project(camera, x + (Math.cos(angle) * spread + dx * 5) * sprayAge,
        y + (Math.sin(angle) * spread + dy * 5) * sprayAge, z);
      if (!point || point.x < -3 || point.x > camera.width + 3 || point.y < -3 || point.y > camera.height + 3) continue;
      const radius = clamp(camera.focal / point.depth * grain, .42, 2.8);
      const alpha = clamp((1 - sprayAge * 1.25) * (.30 + intensity * .50), 0, .82);
      ellipse(ctx, point.x, point.y, radius, radius * 1.60, `rgba(227,246,229,${alpha})`);
    }
  }

  function drawSurfaceImpacts(ctx, world, camera, { surfaceImpacts, elapsed }, reducedMotion) {
    if (!surfaceImpacts?.length) return;
    ctx.save();
    if (clipWater(ctx, world, camera)) {
      for (const impact of surfaceImpacts) {
        const age = elapsed - impact.at;
        const { kind, intensity } = impact;
        const small = kind === 'cast-entry' || kind === 'fish-release';
        const life = small ? .76 : kind === 'wade' || kind === 'net-entry' ? .9 : 1.32;
        if (age < 0 || age >= life) continue;
        const center = project(camera, impact.x, impact.y, .10);
        const margin = center && Math.min(360, camera.focal / center.depth * 24);
        if (!center || center.x < -margin || center.x > camera.width + margin || center.y < -margin || center.y > camera.height + margin) continue;
        const waves = intensity > .55 ? 3 : 2;
        for (let wave = 0; wave < waves; wave++) {
          const progress = (age - wave * .10) / life;
          if (progress < 0) continue;
          const spread = reducedMotion ? .32 + wave * .18 : progress;
          const radius = (2.0 + spread * (8.9 + intensity * 13.6)) * (1 - wave * .12) * (small ? .68 : 1);
          const alpha = (1 - progress) ** 1.9 * (.14 + intensity * .51) * (1 - wave * .26);
          if (alpha < .035) continue;
          const width = clamp(camera.focal / center.depth * .17, .72, 2.0);
          openWaterWave(ctx, camera, impact, radius, .95, .10);
          ctx.lineWidth = width + .9;
          ctx.strokeStyle = `rgba(27,66,61,${alpha * .58})`;
          ctx.stroke();
          ctx.lineWidth = width;
          ctx.strokeStyle = `rgba(223,244,224,${alpha})`;
          ctx.stroke();
        }
      }
    }
    ctx.restore();
    if (reducedMotion) return;
    for (const impact of surfaceImpacts) {
      const age = elapsed - impact.at;
      if (age >= 0 && age <= .55) drawImpactSpray(ctx, camera, impact, age);
    }
  }

  const siltSprites = new WeakMap();
  const siltSources = new WeakMap();

  function siltSprite(document) {
    if (siltSprites.has(document)) return siltSprites.get(document);
    const canvas = surface(document, 64, 64);
    const ctx = canvas.getContext('2d');
    for (const [x, y, radius, opacity] of [[32, 33, 26, .65], [25, 29, 19, .33], [41, 30, 17, .24], [31, 40, 17, .24]]) {
      const fog = ctx.createRadialGradient(x, y, 0, x, y, radius);
      fog.addColorStop(0, `rgba(144,120,81,${opacity})`);
      fog.addColorStop(.50, `rgba(147,129,92,${opacity * .61})`);
      fog.addColorStop(1, 'rgba(154,139,104,0)');
      ctx.fillStyle = fog;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    siltSprites.set(document, canvas);
    return canvas;
  }

  function suspendedSilt(world, state, reducedMotion) {
    const clouds = [];
    if (!state.surfaceImpacts?.length) return clouds;
    for (const impact of state.surfaceImpacts) {
      const age = state.elapsed - impact.at;
      if (!(impact.sediment > .045) || age < 0 || age > 4.9) continue;
      const opacity = clamp(age / .24, 0, 1) * (1 - age / 4.9) ** 1.35 * impact.sediment;
      if (opacity < .018) continue;
      let source = siltSources.get(impact);
      if (!source) {
        source = world.sample(impact.x, impact.y);
        siltSources.set(impact, source);
      }
      if (!source.wet) continue;
      const spread = reducedMotion ? .9 : age;
      const x = impact.x + (source.current?.x ?? 0) * spread * .56;
      const y = impact.y + (source.current?.y ?? 0) * spread * .56;
      const rise = Math.min(source.depth * .58, .045 + spread * .065);
      const z = -(source.depth - rise) * WATER_DEPTH_SCALE;
      const radius = 5.0 + spread * 2.5 + impact.sediment * 3.4;
      const height = Math.min(Math.abs(z) * .9, radius * (.36 + spread * .055));
      clouds.push({ x, y, z, radius, height, opacity });
    }
    return clouds;
  }

  function siltTransmission(clouds, camera, fish, z) {
    if (z >= 0) return 1;
    let startX = camera.x, startY = camera.y, startZ = camera.z;
    if (startZ > 0) {
      const entry = startZ / (startZ - z * refractionBend(camera, fish.x, fish.y));
      startX = mix(startX, fish.x, entry);
      startY = mix(startY, fish.y, entry);
      startZ = 0;
    }
    let density = 0;
    for (const cloud of clouds) {
      const dx = (fish.x - startX) / cloud.radius, dy = (fish.y - startY) / cloud.radius, dz = (z - startZ) / cloud.height;
      const cx = (cloud.x - startX) / cloud.radius, cy = (cloud.y - startY) / cloud.radius, cz = (cloud.z - startZ) / cloud.height;
      const length = Math.hypot(dx, dy, dz);
      if (length < .01) continue;
      const along = (cx * dx + cy * dy + cz * dz) / (length * length);
      const distance = (cx - along * dx) ** 2 + (cy - along * dy) ** 2 + (cz - along * dz) ** 2;
      if (distance >= 1) continue;
      const halfSpan = Math.sqrt(1 - distance) / length;
      const passage = clamp(along + halfSpan, 0, 1) - clamp(along - halfSpan, 0, 1);
      density += passage * length * cloud.opacity * 1.25;
    }
    return Math.exp(-density);
  }

  function drawSuspendedSilt(ctx, clouds, view) {
    if (!clouds.length) return;
    const { camera, submerged, project, occluded } = view;
    ctx.save();
    for (const { x, y, z, radius, height, opacity } of clouds) {
      const point = project(x, y, z);
      if (!point || point.depth > 260 || occluded?.(x, y, z)) continue;
      const size = radius * camera.focal / point.depth;
      if (size < 2 || point.x < -size || point.x > camera.width + size || point.y < -size || point.y > camera.height + size) continue;
      const plumeHeight = height * camera.focal / point.depth + size * Math.min(.24, Math.abs(camera.z - z) / point.depth * .19);
      ctx.globalAlpha = opacity * (submerged ? .88 : .65);
      ctx.drawImage(siltSprite(ctx.canvas.ownerDocument), point.x - size, point.y - plumeHeight, size * 2, plumeHeight * 2);
    }
    ctx.restore();
  }

  function drawSurfacingWater(ctx, view, age) {
    if (age < 0 || age > 0.72 || view.reducedMotion) return;
    const { width, height } = view;
    const veil = clamp(1 - age / 0.72, 0, 1) ** 2;
    const wash = ctx.createLinearGradient(0, height * 0.45, 0, height);
    wash.addColorStop(0, '#ceded600');
    wash.addColorStop(1, `rgba(165,202,190,${veil * 0.15})`);
    ctx.fillStyle = wash;
    ctx.fillRect(0, height * 0.45, width, height * 0.55);
    const drops = seeded(293547);
    const scale = clamp(height / 730, 0.65, 1.3);
    for (let mark = 0; mark < 9; mark++) {
      const x = (0.05 + drops() * 0.90) * width;
      const radius = (1.3 + drops() ** 2 * 4.6) * scale;
      const y = (0.17 + drops() * 0.59 + age ** 2 * (0.14 + radius * 0.038)) * height;
      const angle = (drops() - 0.5) * 0.31;
      if (y > height) continue;
      const elongation = radius * (1.3 + age * 1.3);
      const bead = ctx.createLinearGradient(x, y - elongation, x, y + elongation);
      bead.addColorStop(0, `rgba(241,250,235,${veil * 0.38})`);
      bead.addColorStop(0.28, `rgba(182,218,203,${veil * 0.13})`);
      bead.addColorStop(0.73, `rgba(53,103,95,${veil * 0.18})`);
      bead.addColorStop(1, `rgba(198,232,214,${veil * 0.32})`);
      ellipse(ctx, x, y, radius, elongation, bead);
      ctx.beginPath();
      ctx.ellipse(x, y, radius * 0.87, elongation * 0.91, angle, 3.7, 5.1);
      ctx.lineWidth = Math.max(0.45, radius * 0.15);
      ctx.strokeStyle = `rgba(241,251,234,${veil * 0.40})`;
      ctx.stroke();
    }
  }

  function drawWater(ctx, world, scenery, camera, time, climate, shower) {
    ctx.save();
    if (!clipWater(ctx, world, camera)) {
      ctx.restore();
      return;
    }
    const horizon = camera.cy + camera.focal * Math.tan(camera.pitch);
    const light = ctx.createLinearGradient(0, horizon, 0, horizon + camera.height * 0.72);
    light.addColorStop(0, climate.rain ? '#a9c7c332' : climate.detailedShore ? '#dae7d01f' : climate.tides ? '#b9d2da4a' : '#dae7d05a');
    light.addColorStop(0.20, climate.rain ? '#9dbfba13' : climate.detailedShore ? '#c8e7d30b' : climate.tides ? '#a7d7eb25' : '#c8e7d320');
    light.addColorStop(0.52, '#a9cbc508');
    light.addColorStop(1, '#081b1e04');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, camera.width, camera.height);

    drawSurfaceRipples(ctx, scenery.ripples, camera, time, climate);
    if (climate.wind > 0) drawWindBands(ctx, scenery.ripples, camera, time, climate);
    drawObstacleWakes(ctx, world, camera, time);
    if (climate.tides) {
      drawSwells(ctx, world, camera, time);
      drawReefBreakers(ctx, camera, time);
    }
    if (scenery.margins) {
      drawPondSunTrack(ctx, camera, climate, time);
      drawPondSurface(ctx, scenery.margins, camera, time, climate);
    } else drawSunTrack(ctx, camera, climate, time);
    if (shower) {
      ctx.strokeStyle = 'rgba(215,235,229,0.38)';
      ctx.lineWidth = 0.8;
      ctx.stroke(shower.impacts);
      ctx.fillStyle = 'rgba(229,245,240,0.75)';
      ctx.fill(shower.beads);
    }
    ctx.restore();
  }

  function prepareRain(world, camera, time, climate) {
    if (!(climate.rain > 0)) return null;
    const shower = { near: new Path2D(), far: new Path2D(), impacts: new Path2D(), beads: new Path2D() };
    const cellSize = 47;
    const cellX = Math.floor(camera.x / cellSize);
    const cellY = Math.floor(camera.y / cellSize);
    const drops = Math.round(3 + climate.rain * 9);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const gx = cellX + dx;
        const gy = cellY + dy;
        const random = seeded(Math.imul(gx, 195329) ^ Math.imul(gy, 71807) ^ 621479);
        for (let i = 0; i < drops; i++) {
          const x = (gx + random()) * cellSize;
          const y = (gy + random()) * cellSize;
          const period = 1.18 + random() * 1.21;
          const age = (time + period * random()) % period;
          const speed = 58 + random() * 33;
          const grain = random();
          if (age < 0.42) {
            const touch = project(camera, x, y, 0.08);
            if (!touch || touch.depth < 11 || touch.depth > 229 || touch.x < 0 || touch.x > camera.width || touch.y < 0 || touch.y > camera.height) continue;
            const surface = world.sample(x, y);
            if (!surface.wet || surface.terrain === 'deck') continue;
            const radius = 0.45 + age * (4.0 + 6.1 * grain);
            const width = clamp(camera.focal * radius / touch.depth, 0.60, 13);
            const height = Math.max(0.36, width * clamp(camera.z / Math.hypot(touch.depth, camera.z), 0.1, 0.88));
            if (age > 0.045) {
              const start = age * 4.3;
              shower.impacts.moveTo(touch.x + Math.cos(start) * width, touch.y + Math.sin(start) * height);
              shower.impacts.ellipse(touch.x, touch.y, width, height, 0, start, start + TAU * (1 - age * 1.31));
            }
            if (age < 0.13 && grain > 0.33) {
              const bead = project(camera, x + grain * age, y, 0.19 + Math.sin(age / 0.13 * Math.PI) * (0.76 + grain));
              if (bead) {
                const size = clamp(camera.focal / touch.depth * 0.13, 0.58, 1.65);
                shower.beads.moveTo(bead.x + size, bead.y);
                shower.beads.ellipse(bead.x, bead.y, size, size * 0.72, 0, 0, TAU);
              }
            }
            continue;
          }
          const z = (period - age) * speed;
          const windX = climate.windX * 0.16;
          const windY = climate.windY * 0.16;
          const near = project(camera, x - windX * z, y - windY * z, z);
          if (!near || near.depth < 9 || near.depth > 213 || near.x < -7 || near.x > camera.width + 7 || near.y < -5 || near.y > camera.height + 10) continue;
          if (z < 9) {
            const land = world.sample(x, y);
            if (!land.wet && z < elevation(world, x, y, land)) continue;
          }
          const tail = z + 1.6 + grain * 3.0;
          const far = project(camera, x - windX * tail, y - windY * tail, tail);
          if (!far) continue;
          const path = near.depth < 75 ? shower.near : shower.far;
          path.moveTo(near.x, near.y);
          path.lineTo(far.x, far.y);
        }
      }
    }
    return shower;
  }

  function drawRain(ctx, path, nearby, strength) {
    ctx.save();
    ctx.strokeStyle = `rgba(221,238,235,${(nearby ? 0.20 : 0.12) + strength * 0.28})`;
    ctx.lineWidth = nearby ? 0.92 : 0.59;
    ctx.lineCap = 'round';
    ctx.stroke(path);
    ctx.restore();
  }

  function drawWindBands(ctx, ripples, camera, time, climate) {
    const { wind, windDirX: dx, windDirY: dy } = climate;
    const glints = new Path2D(), shade = new Path2D();
    for (let i = 0; i < ripples.length; i += 3) {
      const mark = ripples[i];
      const exposure = wind * mark.windExposure;
      if (exposure < 0.09) continue;
      const stripe = (mark.x * dx + mark.y * dy) * 0.117 - time * (1.55 + exposure * 1.12);
      const crest = Math.sin(stripe + Math.sin((mark.x * dy - mark.y * dx) * 0.052) * 0.63);
      if (crest < 0.42) continue;
      const drift = (crest - 0.72) * 9.5;
      const x = mark.x + dx * drift;
      const y = mark.y + dy * drift;
      const center = project(camera, x, y, 0.13);
      if (!center || center.depth > 456 || center.x < -82 || center.x > camera.width + 82 || center.y < 0 || center.y > camera.height + 10) continue;
      const span = (5 + mark.length * 0.82) * exposure * (1 + crest * 1.13);
      const a = project(camera, x - dy * span, y + dx * span, 0.105);
      const b = project(camera, x + dy * span, y - dx * span, 0.105);
      if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) > 115) continue;
      const curl = Math.min(1.7, camera.focal / center.depth * exposure * 1.25);
      glints.moveTo(a.x, a.y);
      glints.quadraticCurveTo(center.x, center.y - curl, b.x, b.y);
      shade.moveTo(a.x, a.y + 1);
      shade.quadraticCurveTo(center.x, center.y + curl + 1, b.x, b.y + 1);
    }
    ctx.strokeStyle = `rgba(38,71,61,${0.32 + wind * 0.21})`;
    ctx.lineWidth = 1.32;
    ctx.stroke(shade);
    ctx.strokeStyle = `rgba(199,220,206,${0.39 + wind * 0.20})`;
    ctx.lineWidth = 0.91;
    ctx.stroke(glints);
  }

  function drawPondSurface(ctx, margins, camera, time, climate) {
    const backwash = new Path2D();
    const crests = new Path2D();
    for (const wave of margins.waves) {
      const phase = (time * 0.46 + wave.phase) % 1;
      const drift = 0.82 + (1 - phase) * (1.9 + wave.shelter * 3.2);
      const x = wave.x + wave.nx * drift;
      const y = wave.y + wave.ny * drift;
      const center = project(camera, x - wave.nx * 0.75, y - wave.ny * 0.75, 0.035);
      if (!center || center.depth > 380 || center.x < -92 || center.x > camera.width + 92 || center.y > camera.height + 45) continue;
      const span = wave.span * (0.42 + 0.58 * Math.sin(phase * Math.PI));
      const a = project(camera, x - wave.tx * span, y - wave.ty * span, 0.045);
      const b = project(camera, x + wave.tx * span, y + wave.ty * span, 0.045);
      if (!a || !b) continue;
      backwash.moveTo(a.x, a.y + 1.1);
      backwash.quadraticCurveTo(center.x, center.y + 1.4, b.x, b.y + 1.1);
      if (phase > 0.12 && phase < 0.86 && wave.shelter > 0.52) {
        crests.moveTo(a.x, a.y);
        crests.quadraticCurveTo(center.x, center.y, b.x, b.y);
      }
    }
    ctx.strokeStyle = '#173c393f';
    ctx.lineWidth = 1.7;
    ctx.stroke(backwash);
    ctx.strokeStyle = '#dce5bd66';
    ctx.lineWidth = 0.78;
    ctx.stroke(crests);

    const colors = ['#556933', '#70804a', '#899359'];
    const leaves = colors.map(() => new Path2D());
    const dark = new Path2D();
    for (const patch of margins.leaves) {
      const bob = time * 0.71 + patch.phase;
      const flow = climate.wind ? patch.surfaceFlow ?? patch.flow : patch.flow;
      const x = patch.x + Math.sin(bob) * (0.6 + flow.x * 0.45);
      const y = patch.y + Math.cos(bob * 0.83) * (0.52 + flow.y * 0.39);
      const center = project(camera, x, y, 0.045);
      if (!center || center.depth > 340 || center.x < -32 || center.x > camera.width + 32 || center.y > camera.height + 12) continue;
      for (const chip of patch.chips) {
        const px = x + chip.x;
        const py = y + chip.y;
        const height = 0.08 + Math.sin(bob + chip.tilt) * 0.045;
        const point = project(camera, px, py, height);
        if (!point) continue;
        const span = clamp(camera.focal / point.depth * chip.size, 0.52, 10);
        const flatten = clamp(camera.z / Math.hypot(point.depth, camera.z), 0.12, 0.83);
        const turn = Math.sin(chip.tilt - camera.yaw + bob * 0.10) * 0.27;
        const edge = Math.max(0.38, span * flatten * 0.75);
        dark.moveTo(point.x + span * 1.1, point.y + 0.56);
        dark.ellipse(point.x, point.y + 0.56, span * 1.1, edge * 1.08, -turn, 0, TAU);
        const color = leaves[chip.tone];
        color.moveTo(point.x + span, point.y);
        color.ellipse(point.x, point.y, span, edge, -turn, 0, TAU);
      }
    }
    ctx.fillStyle = '#293c2d90';
    ctx.fill(dark);
    for (let tone = 0; tone < colors.length; tone++) {
      ctx.fillStyle = colors[tone];
      ctx.fill(leaves[tone]);
    }
  }

  function drawPondSunTrack(ctx, camera, climate, time) {
    const transmission = climate.sunTransmission ?? 1;
    if (transmission < 0.08) return;
    const sun = sunPosition(camera, climate);
    if (!sun.visible || sun.x < -camera.width * 0.16 || sun.x > camera.width * 1.16) return;
    const bearingX = Math.cos(climate.sunAngle);
    const bearingY = Math.sin(climate.sunAngle);
    const spanScale = climate.reflectionSpan ?? 1;
    ctx.save();
    ctx.globalAlpha *= transmission;
    const focus = Math.max(17, camera.z / Math.tan(climate.sunHeight));
    const reflect = project(camera, camera.x + bearingX * focus, camera.y + bearingY * focus, 0.05);
    if (reflect) {
      const glow = ctx.createRadialGradient(0, 0, 0.03, 0, 0, 1);
      glow.addColorStop(0, climate.daypart ? `rgba(${climate.sunColor},0.24)` : '#ffe2a540');
      glow.addColorStop(0.39, climate.daypart ? `rgba(${climate.sunColor},0.16)` : '#ffdc9730');
      glow.addColorStop(0.75, climate.daypart ? `rgba(${climate.sunColor},0.06)` : '#fbce8411');
      glow.addColorStop(1, climate.daypart ? `rgba(${climate.sunColor},0)` : '#fbd49900');
      ctx.save();
      ctx.translate(reflect.x, reflect.y);
      ctx.scale(camera.width * 0.095 * spanScale, camera.height * 0.21);
      ellipse(ctx, 0, 0, 1.14, 1.0, glow);
      ctx.restore();
    }

    const shades = climate.sunTrack ?? ['#f4d69b46', '#ffe5ab80', '#fff3c8be'];
    const bands = shades.map(() => new Path2D());
    const wiggle = seeded(57613);
    for (let index = 0; index < 171; index++) {
      const distance = focus * (0.26 + wiggle() ** 1.65 * 3.0);
      const offset = (wiggle() - 0.5) * 2;
      const size = 1.2 + wiggle() * 11;
      const flicker = Math.sin(distance * 0.073 - time * 1.57 + index * 0.63);
      const spread = (4.8 + distance * 0.10) * spanScale;
      const shift = offset * spread + flicker * 1.55 * spanScale;
      const x = camera.x + bearingX * distance - bearingY * shift;
      const y = camera.y + bearingY * distance + bearingX * shift;
      const point = project(camera, x, y, 0.12);
      if (!point || point.x < -15 || point.x > camera.width + 15 || point.y < 0 || point.y > camera.height + 8) continue;
      const energy = Math.max(0, flicker * 0.42 + 0.59) * (1 - Math.abs(offset) ** 1.8)
        * clamp(1 - Math.abs(distance / focus - 1) * 0.47, 0.1, 1);
      if (energy < 0.15) continue;
      const radius = clamp(camera.focal * size / point.depth * (0.18 + energy * 0.71), 0.65, 27);
      const thin = clamp(radius * 0.11, 0.37, 1.58);
      const band = bands[energy > 0.62 ? 2 : energy > 0.38 ? 1 : 0];
      const angle = Math.sin(index * 2.46 + time * 0.57) * 0.08;
      band.moveTo(point.x + radius * Math.cos(angle), point.y + radius * Math.sin(angle));
      band.ellipse(point.x, point.y, radius, thin, angle, 0, TAU);
    }
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = shades[i];
      ctx.fill(bands[i]);
    }
    ctx.restore();
  }

  function drawObstacleWakes(ctx, world, camera, time) {
    ctx.beginPath();
    for (const obstacle of [...world.reeds, ...(world.snags ?? [])]) {
      const base = project(camera, obstacle.x, obstacle.y, 0);
      if (!base || base.depth > 470 || base.x < -110 || base.x > camera.width + 110) continue;
      const { current } = world.sample(obstacle.x, obstacle.y);
      const speed = Math.hypot(current?.x ?? 0, current?.y ?? 0);
      if (speed < 0.1) continue;
      const x = current.x / speed;
      const y = current.y / speed;
      const width = obstacle.radius * 0.76;
      for (let band = 0; band < 3; band++) {
        const phase = (time * (0.2 + speed * 0.07) + band * 0.33) % 1;
        const distance = width * (0.83 + phase * 1.65);
        const wing = width * (0.57 + phase * 0.91);
        const a = project(camera, obstacle.x + x * distance + y * wing, obstacle.y + y * distance - x * wing, 0.15);
        const b = project(camera, obstacle.x + x * (distance + wing * 0.83), obstacle.y + y * (distance + wing * 0.83), 0.18);
        const c = project(camera, obstacle.x + x * distance - y * wing, obstacle.y + y * distance + x * wing, 0.15);
        if (!a || !b || !c) continue;
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
      }
    }
    ctx.strokeStyle = '#d8e9d244';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  function drawSurfaceRipples(ctx, ripples, camera, time, climate) {
    const wind = climate.wind ?? 0;
    const rain = climate.rain ?? 0;
    const colors = rain > 0 ? ['#233c3d69', '#a8bdba62', '#d3e0db65'] : wind > 0.25 ? ['#183f396e', '#a2c5b566', '#e8edc47b']
      : climate.tides ? ['#163e504b', '#99cccd3c', '#d5edf343'] : climate.detailedShore
      ? ['#183f3966', '#9bbeb04e', '#e9eac159'] : ['#204c4943', '#9bc9c135', '#e2ead344'];
    const bands = colors.map(() => new Path2D());
    for (const ripple of ripples) {
      const exposure = wind * ripple.windExposure;
      const elapsed = (time * (1 + exposure * 0.71) + ripple.phase * ripple.period) % ripple.period;
      const life = elapsed / ripple.period;
      const birth = Math.sin(life * Math.PI);
      if (birth < 0.26) continue;
      const crestGain = (birth - 0.26) / 0.74;
      const advance = elapsed - ripple.period * 0.5;
      let along = ripple.along, across = ripple.across;
      if (exposure > 0.01) {
        const align = Math.min(0.88, exposure * (1.65 + ripple.phase * 0.28));
        along = mix(along, climate.windDirX, align);
        across = mix(across, climate.windDirY, align);
        const size = Math.hypot(along, across) || 1;
        along /= size;
        across /= size;
      }
      const flow = wind ? ripple.surfaceFlow ?? ripple.flow : ripple.flow;
      const x = ripple.x + (flow.x + along * (1.15 + exposure * 2.8)) * advance;
      const y = ripple.y + (flow.y + across * (1.15 + exposure * 2.8)) * advance;
      const center = project(camera, x, y, 0.11);
      if (!center || center.x < -38 || center.x > camera.width + 38 || center.y < 0 || center.y > camera.height + 20) continue;
      const width = ripple.length * crestGain * (1 + exposure * 1.23);
      const acrossX = -across * width;
      const acrossY = along * width;
      const a = project(camera, x - acrossX, y - acrossY, 0.09);
      const b = project(camera, x + acrossX, y + acrossY, 0.09);
      if (!a || !b || Math.abs(a.x - b.x) < 2.2) continue;
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      const centerX = (a.x + b.x) * 0.5;
      const centerY = (a.y + b.y) * 0.5;
      const length = Math.min(span, 25 + crestGain * 21 + exposure * 25, camera.width * (0.057 + exposure * 0.022));
      const ux = (b.x - a.x) / span;
      const uy = (b.y - a.y) / span;
      const curve = Math.min(1.8, length * 0.10) * (ripple.phase > 0.5 ? 1 : -1);
      const path = bands[ripple.band];
      path.moveTo(centerX - ux * length * 0.5, centerY - uy * length * 0.5);
      path.quadraticCurveTo(centerX - uy * curve, centerY + ux * curve, centerX + ux * length * 0.5, centerY + uy * length * 0.5);
      if (climate.detailedShore && ripple.band !== 0 && length > 8) {
        const shade = bands[0];
        const gap = 0.7 + crestGain * 1.25;
        shade.moveTo(centerX - ux * length * 0.43 - uy * gap, centerY - uy * length * 0.43 + ux * gap);
        shade.quadraticCurveTo(centerX - uy * (curve + gap), centerY + ux * (curve + gap),
          centerX + ux * length * 0.42 - uy * gap, centerY + uy * length * 0.42 + ux * gap);
      }
      if (ripple.phase > 0.60 && length > 10) {
        const echo = 1.8 + crestGain * 2.7;
        path.moveTo(centerX + ux * length * 0.07 - uy * echo, centerY + uy * length * 0.07 + ux * echo);
        path.quadraticCurveTo(centerX + ux * length * 0.32 - uy * echo, centerY + uy * length * 0.32 + ux * echo,
          centerX + ux * length * 0.51 - uy * echo, centerY + uy * length * 0.51 + ux * echo);
      }
    }
    for (let band = 0; band < bands.length; band++) {
      ctx.strokeStyle = colors[band];
      ctx.lineWidth = band === 1 ? 0.85 : 1.15;
      ctx.stroke(bands[band]);
    }
  }

  function submergedBlades(plants, { camera, project, time, clarity }) {
    const visible = [];
    for (const plant of plants) {
      const base = project(plant.x, plant.y, plant.groundZ);
      if (!base || base.depth > 185 || base.x < -40 || base.x > camera.width + 40 || base.y > camera.height + 48) continue;
      const distance = Math.hypot(plant.x - camera.x, plant.y - camera.y);
      const incidence = camera.z / Math.max(.01, Math.hypot(distance, camera.z));
      const waterNormal = Math.sqrt(.4375 + .5625 * incidence ** 2);
      for (const [index, blade] of plant.blades.entries()) {
        const sway = Math.sin(time * 1.65 - plant.x * 0.049 - plant.y * 0.061 + blade.phase * 0.39);
        const spreadX = Math.cos(blade.angle);
        const spreadY = Math.sin(blade.angle);
        const x = plant.x + spreadX * blade.offset;
        const y = plant.y + spreadY * blade.offset;
        const dx = spreadX * blade.height * 0.35 + plant.flow.x * (0.67 + 0.3 * sway) + sway * 1.25;
        const dy = spreadY * blade.height * 0.35 + plant.flow.y * (0.67 + 0.3 * sway);
        const root = project(x, y, plant.groundZ);
        const elbowZ = plant.groundZ + blade.height * 0.64;
        const elbow = project(x + dx * 0.21, y + dy * 0.21, elbowZ);
        const tip = project(x + dx, y + dy, plant.groundZ + blade.height);
        if (!root || !elbow || !tip || Math.hypot(tip.x - root.x, tip.y - root.y) < 1.4) continue;
        const waterTravel = camera.z > 0 ? -elbowZ / waterNormal : Math.hypot(distance, elbowZ - camera.z);
        const opacity = .94 * Math.exp(-waterTravel / WATER_DEPTH_SCALE * (1.1 - .58 * clarity))
          * clamp(1 - base.depth / 250, 0.22, 1);
        visible.push({ root, elbow, tip, opacity, shade: index % 3 });
      }
    }
    return visible.sort((a, b) => b.elbow.depth - a.elbow.depth);
  }

  function drawSubmergedBlade(ctx, { root, elbow, tip, opacity, shade }, camera) {
    const width = clamp(camera.focal / root.depth * 0.31, 0.35, 2.8);
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.moveTo(root.x - width * 0.28, root.y);
    ctx.quadraticCurveTo(elbow.x - width, elbow.y, tip.x, tip.y);
    ctx.quadraticCurveTo(elbow.x + width, elbow.y, root.x + width * 0.28, root.y);
    ctx.fillStyle = ['#285b41', '#547a3c', '#344d28'][shade];
    ctx.fill();
  }

  function drawCaustics(ctx, ripples, camera, time, climate) {
    if ((climate.cloud ?? 0) > 0.58) return;
    ctx.beginPath();
    for (const ripple of ripples) {
      if (!ripple.bedZ || ripple.band === 2) continue;
      const shift = time * (1.6 + ripple.phase * 0.3) - ripple.x * 0.105 - ripple.y * 0.087;
      const strength = Math.sin(shift + ripple.phase * TAU);
      if (strength < 0.2) continue;
      const x = ripple.x + Math.cos(shift) * 2.4 + ripple.flow.x * strength * 0.42;
      const y = ripple.y + Math.sin(shift) * 2.0 + ripple.flow.y * strength * 0.42;
      const a = projectUnderwater(camera, x, y, ripple.bedZ);
      if (!a || a.depth > 160 || a.x < -14 || a.x > camera.width + 14 || a.y > camera.height + 14) continue;
      const span = (2.3 + ripple.phase * 3.1) * strength;
      const b = projectUnderwater(camera, x + span * 0.7, y - span, ripple.bedZ);
      const c = projectUnderwater(camera, x + span * 1.6, y + span * 0.58, ripple.bedZ);
      if (!b || !c || Math.hypot(c.x - a.x, c.y - a.y) > 43) continue;
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
    }
    ctx.lineWidth = 0.92;
    ctx.strokeStyle = climate.clarity > 0.94 ? '#d7f0bb48' : '#e6e4a829';
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha *= Math.min(1, climate.underwaterLight ?? 1);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  function drawSwells(ctx, world, camera, time) {
    const span = 50;
    const seed = seeded(82673);
    for (let band = 0; band < 19; band++) {
      const advance = (span - (time * 13 % span)) % span;
      const baseX = 474 + band * span + advance;
      for (let index = 0; index < 32; index++) {
        const baseY = -750 + index * 77 + seed() * 36;
        const x = baseX + Math.sin(baseY * 0.035 + band * 1.23) * 9 + seed() * 12;
        const width = 12 + seed() * 37;
        const rise = x < 650 ? 0.92 + seed() * 2.1 : 0.45 + seed() * 1.62;
        const sunlit = seed() + 0.15 * Math.sin(band + time * 1.4);
        if (x < 604 && !world.sample(x, baseY).wet) continue;
        const start = project(camera, x - 4, baseY - width, 0.19);
        const crest = project(camera, x, baseY, rise);
        const end = project(camera, x + 5, baseY + width, 0.2);
        const trough = project(camera, x + 15, baseY + 4, -0.2);
        if (!start || !crest || !end || !trough || crest.y < 0 || crest.y > camera.height
          || crest.x < -160 || crest.x > camera.width + 160) continue;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.quadraticCurveTo(crest.x, crest.y, end.x, end.y);
        ctx.quadraticCurveTo(trough.x, trough.y, start.x, start.y);
        ctx.fillStyle = sunlit > 0.67 ? '#6fb9ba38' : '#123a5153';
        ctx.fill();
        if (sunlit < (x < 715 ? 0.52 : 0.77)) continue;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.quadraticCurveTo(crest.x, crest.y, end.x, end.y);
        ctx.strokeStyle = x < 715 ? '#e6f5df92' : '#d3ecf048';
        ctx.lineWidth = clamp(270 / crest.depth, 0.5, 4.2);
        ctx.stroke();
      }
    }
  }

  function drawReefBreakers(ctx, camera, time) {
    for (let index = 0; index < REEF_SHELVES.length; index++) {
      const patch = REEF_SHELVES[index];
      const breath = time * 0.56 + index * 0.31;
      const phase = breath - Math.floor(breath);
      const front = patch.x + patch.width * (1.74 - 1.26 * phase);
      const collapse = Math.sin(phase * Math.PI);
      const salt = seeded(754621 + index * 271);
      for (let crest = 0; crest < 13; crest++) {
        const width = 5 + salt() * 8;
        const side = crest / 12 * 2 - 1;
        const y = patch.y + side * patch.spread * 1.16;
        const x = front - Math.cos(side * Math.PI * 0.7) * patch.width * 0.26 + salt() * 6;
        const lift = (1.6 + salt() * 2.8) * collapse * (1 - Math.abs(side) * 0.53);
        const a = project(camera, x + 1.9, y - width, 0.33);
        const b = project(camera, x - 3, y, lift + 0.31);
        const c = project(camera, x + 3.2, y + width, 0.38);
        const wash = project(camera, x + 11 + (1 - phase) * 7, y, 0.24);
        if (!a || !b || !c || !wash || b.x < -100 || b.x > camera.width + 100 || b.y > camera.height + 70) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
        ctx.quadraticCurveTo(wash.x, wash.y, a.x, a.y);
        ctx.fillStyle = `rgba(151,220,201,${collapse * (0.43 - Math.abs(side) * 0.15)})`;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
        ctx.strokeStyle = `rgba(246,252,239,${collapse * (0.91 - Math.abs(side) * 0.43)})`;
        ctx.lineWidth = clamp((700 + collapse * 215) / b.depth, 0.7, 8);
        ctx.stroke();
      }
      for (let fleck = 0; fleck < 63; fleck++) {
        const spread = (salt() - 0.5) * 2;
        const drift = salt();
        const size = salt();
        const lifetime = 0.38 + salt() * 0.57;
        const age = (phase + salt() * 0.41) % 1;
        const x = front + drift * 34 - Math.cos(spread * 2) * patch.width * 0.27;
        const y = patch.y + spread * patch.spread * (0.80 + drift * 0.64);
        const z = drift < 0.19 ? Math.sin(age * Math.PI) * collapse * (1.3 + size * 3.4) : 0.13;
        const point = project(camera, x, y, z);
        if (!point || point.x < -12 || point.x > camera.width + 12 || point.y > camera.height + 8) continue;
        const opacity = clamp(1 - age / lifetime, 0, 1) * (1 - Math.abs(spread) * 0.57);
        const radius = clamp(camera.focal * (0.4 + 1.5 * size) / point.depth, 0.6, 8.5);
        ellipse(ctx, point.x, point.y, radius, radius * (z > 0.3 ? 0.41 : 0.23), `rgba(235,251,238,${opacity * 0.85})`);
      }
    }
  }

  function drawSunTrack(ctx, camera, climate, time) {
    const sun = sunPosition(camera, climate);
    if (!sun.visible) return;
    const bearingX = Math.cos(climate.sunAngle);
    const bearingY = Math.sin(climate.sunAngle);
    const seed = seeded(75209);
    for (let index = 0; index < 230; index++) {
      const away = 47 + seed() ** 1.36 * 1850;
      const swing = (seed() - 0.5) * 2;
      const glintSize = 2.3 + seed() * 9;
      const wave = Math.sin(index * 4.71 + time * (climate.tides ? 4.1 : 1.95));
      const across = swing * (away * 0.12 + 9) + wave * 2.7;
      const x = camera.x + bearingX * away - bearingY * across;
      const y = camera.y + bearingY * away + bearingX * across;
      const shine = project(camera, x, y, 0.17);
      if (!shine || shine.y > camera.height + 2 || shine.x < -20 || shine.x > camera.width + 20) continue;
      const width = clamp(camera.focal * glintSize / shine.depth, 1.8, 37);
      const alpha = (0.18 + Math.max(0, wave) * 0.43) * (1 - Math.abs(swing) * 0.87) * climate.sunGain;
      ellipse(ctx, shine.x, shine.y, width, clamp(width * 0.083, 0.4, 1.7), `rgba(${climate.sunColor},${alpha})`);
    }
  }

  function drawBankEdge(ctx, world, camera) {
    const path = world.pond;
    const climate = atmosphere(world);
    if (!climate.tides) return;
    ctx.beginPath();
    for (let index = 0; index < path.length; index++) {
      const first = path[index];
      const next = path[(index + 1) % path.length];
      if (Math.max(first.x, next.x) > world.width) continue;
      const a = project(camera, first.x, first.y, 0.21);
      const b = project(camera, next.x, next.y, 0.21);
      if (!a || !b) continue;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.strokeStyle = '#d6e7d885';
    ctx.lineWidth = 3.0;
    ctx.stroke();
    ctx.strokeStyle = '#f8f8dbb0';
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  function drawComparisonTarget(ctx, camera, target) {
    if (!target || !project(camera, target.x, target.y, 0)) return;
    ctx.save();
    ctx.strokeStyle = '#f4dca7ba';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    for (let sector = 0; sector < 4; sector++) {
      for (let part = 0; part <= 9; part++) {
        const angle = (sector * Math.PI / 2) + part / 9 * 1.07 + 0.25;
        const mark = project(camera, target.x + Math.cos(angle) * 9.5, target.y + Math.sin(angle) * 9.5, 0.19);
        if (!mark) continue;
        if (part === 0) ctx.moveTo(mark.x, mark.y);
        else ctx.lineTo(mark.x, mark.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function traceGroundShape(ctx, camera, mark, shape, z, closed = false) {
    ctx.beginPath();
    let open = false;
    for (const [forward, sideways] of shape) {
      const x = mark.x + mark.dx * forward - mark.dy * sideways;
      const y = mark.y + mark.dy * forward + mark.dx * sideways;
      const point = project(camera, x, y, z);
      if (closed && !point) return false;
      if (point) {
        if (open) ctx.lineTo(point.x, point.y);
        else ctx.moveTo(point.x, point.y);
      }
      open = Boolean(point);
    }
    if (closed) ctx.closePath();
    return open;
  }

  function drawStepTraces(ctx, world, camera, traces, time, reducedMotion, sharedWading) {
    if (!traces.length) return;

    ctx.save();
    for (const mark of traces) {
      if (mark.wet || mark.terrain === 'grass') continue;
      const age = time - mark.time;
      const fade = clamp(1 - age / (mark.terrain === 'mud' ? 2.5 : 1.65), 0, 1);
      if (!fade) continue;
      ctx.globalAlpha = fade;
      ctx.fillStyle = mark.terrain === 'mud' ? '#433a2965' : '#63584051';
      for (const tread of BOOT_TREAD) {
        if (traceGroundShape(ctx, camera, mark, tread, 0.12, true)) ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (!traces.some((trace) => trace.wet && (trace.slip || !sharedWading)) || !clipWater(ctx, world, camera)) {
      ctx.restore();
      return;
    }
    for (const mark of traces) {
      if (!mark.wet || sharedWading && !mark.slip) continue;
      const life = mark.slip ? 0.68 : 0.93;
      const progress = clamp((time - mark.time) / life, 0, 1);
      if (progress >= 1) continue;
      const expansion = reducedMotion ? 0.45 : progress;
      const radius = 2.8 + expansion * (mark.slip ? 12 : 13);
      const ring = [];
      for (let side = 0; side <= 28; side++) {
        const turn = side / 28 * TAU;
        ring.push([Math.cos(turn) * radius * (mark.slip ? 1.38 : 1), Math.sin(turn) * radius * 0.78]);
      }
      traceGroundShape(ctx, camera, mark, ring, 0.27);
      ctx.globalAlpha = (1 - progress) * (mark.slip ? 0.82 : 0.64);
      ctx.lineWidth = reducedMotion ? 0.75 : 1.2;
      ctx.strokeStyle = mark.slip ? '#efd9a9' : '#e4f2d5';
      ctx.stroke();
    }
    ctx.restore();
  }

  function meshOf(world) {
    const climate = atmosphere(world);
    const random = seeded(913767);
    const faces = [];
    const obstacles = [];
    const vertex = (x, y, z) => ({ x, y, z });
    const face = (points, color, opacity = 1, stone = false) => {
      const count = points.length;
      const x = points.reduce((sum, p) => sum + p.x, 0) / count;
      const y = points.reduce((sum, p) => sum + p.y, 0) / count;
      const z = points.reduce((sum, p) => sum + p.z, 0) / count;
      const radius = Math.max(...points.map(point => Math.hypot(point.x - x, point.y - y, point.z - z)));
      faces.push({ points, color, opacity, stone, radius, center: { x, y, z } });
    };
    const sculpturedBank = (a, b, c) => {
      if ([a, b, c].some((point) => point.wet || point.deck) || Math.max(a.z, b.z, c.z) < 2.4) return;
      const nx = (b.y - a.y) * (c.z - a.z) - (c.y - a.y) * (b.z - a.z);
      const ny = (b.z - a.z) * (c.x - a.x) - (c.z - a.z) * (b.x - a.x);
      const nz = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      const s = (nx * 0.42 - ny * 0.38 + Math.abs(nz) * 0.16) / (Math.hypot(nx, ny, nz) || 1);
      const stone = (a.gravel + b.gravel + c.gravel) / 3;
      const res = climate.land.map((part, channel) => clamp(mix(part, climate.stone[channel], stone * 0.64) + s * 38 + random() * 7, 0, 255) | 0);
      face([a, b, c], `rgb(${res.join(',')})`, 0.74);
    };
    const grid = [];
    const step = 39;
    for (let y = -100; y <= world.height + 108; y += step) {
      const row = [];
      for (let x = -65; x <= world.width + 165; x += step) {
        const sample = world.sample(x, y);
        row.push({ ...vertex(x, y, elevation(world, x, y, sample)), wet: sample.wet, deck: sample.terrain === 'deck',
          gravel: sample.terrain === 'gravel' || climate.tides ? 1 : 0 });
      }
      grid.push(row);
    }
    for (let y = 0; y < grid.length - 1; y++) {
      for (let x = 0; x < grid[y].length - 1; x++) {
        const a = grid[y][x], b = grid[y][x + 1], c = grid[y + 1][x + 1], d = grid[y + 1][x];
        sculpturedBank(a, b, c);
        sculpturedBank(a, c, d);
      }
    }

    function rock(center, radius, height, aspect = 0.66, shelf = false) {
      const bottom = [];
      const crown = [];
      const lean = (random() - 0.5) * radius * 0.65;
      const base = elevation(world, center.x, center.y);
      for (let index = 0; index < 7; index++) {
        const angle = index / 7 * TAU + 0.19;
        const extent = radius * (0.70 + random() * 0.42);
        bottom.push(vertex(center.x + Math.cos(angle) * extent, center.y + Math.sin(angle) * extent * aspect, base - 3));
        crown.push(vertex(center.x + lean + Math.cos(angle) * extent * (shelf ? 0.78 : 0.56),
          center.y + Math.sin(angle) * extent * aspect * (shelf ? 0.72 : 0.53), base + height * (0.68 + random() * 0.25)));
      }
      const apex = vertex(center.x + lean * 0.72, center.y - radius * 0.11, base + height);
      const colors = shelf ? ['#414c48', '#656758', '#84826d', '#586459', '#46554c', '#425451', '#344543']
        : ['#515852', '#787767', '#8c8a75', '#646d60', '#5d675d', '#535a56', '#333f3d'];
      for (let i = 0; i < crown.length; i++) {
        const next = (i + 1) % crown.length;
        face([bottom[i], bottom[next], crown[next], crown[i]], colors[i], 1, true);
        face([crown[i], crown[next], apex], colors[(i + 2) % colors.length], 1, true);
      }
    }

    function driftwood(snag) {
      const angle = snag.angle ?? 0;
      const length = snag.radius;
      const axisX = Math.cos(angle);
      const axisY = Math.sin(angle);
      const radius = length * 0.16;
      const bark = ['#5c5640', '#746549', '#806d51', '#594933', '#75624b', '#493f30', '#655437', '#58492f'];
      function tube(start, end, azimuth, startRadius, endRadius, torn = false) {
        const cos = Math.cos(azimuth);
        const sin = Math.sin(azimuth);
        const stations = [0, 0.24, 0.66, 1];
        const rings = stations.map((part, section) => {
          const center = vertex(mix(start.x, end.x, part), mix(start.y, end.y, part), mix(start.z, end.z, part));
          return bark.map((_, side) => {
            const angle = side / bark.length * TAU;
            const size = mix(startRadius, endRadius, part) * (0.83 + random() * 0.27);
            const out = Math.cos(angle) * size;
            const splinter = torn && section === stations.length - 1 ? (random() - 0.45) * endRadius * 2 : 0;
            return vertex(center.x + out * sin + cos * splinter, center.y - out * cos + sin * splinter,
              Math.max(0.03, center.z + Math.sin(angle) * size));
          });
        });
        for (let i = 1; i < rings.length; i++) {
          for (let side = 0; side < bark.length; side++) {
            const next = (side + 1) % bark.length;
            face([rings[i - 1][side], rings[i][side], rings[i][next], rings[i - 1][next]], bark[side], 1, true);
          }
        }
        face(rings[0], '#4f4632');
        const crossSection = rings.at(-1);
        for (let side = 0; side < bark.length; side++) {
          const next = (side + 1) % bark.length;
          const p = crossSection[side];
          const q = crossSection[next];
          const knot = vertex(end.x + sin * endRadius * 0.24, end.y - cos * endRadius * 0.24, end.z - 0.4);
          face([p, q, knot], side % 3 === 0 ? '#8d754c' : '#aa9064');
        }
      }
      const at = (distance, height) => vertex(snag.x + axisX * length * distance, snag.y + axisY * length * distance, height);
      tube(at(-1.06, 1.0), at(1.04, 1.6), angle, radius, radius * 0.83, true);
      const fork = at(0.19, radius * 0.53);
      const crown = angle + 1.18;
      tube(fork, vertex(fork.x + Math.cos(crown) * length * 0.67, fork.y + Math.sin(crown) * length * 0.67,
        radius * 2.4), crown, radius * 0.47, radius * 0.14, true);
      const broken = at(-0.22, radius * 0.89);
      const spur = angle - 0.98;
      tube(broken, vertex(broken.x + Math.cos(spur) * length * 0.35, broken.y + Math.sin(spur) * length * 0.35,
        radius * 1.78), spur, radius * 0.29, radius * 0.15, true);
    }

    function lowCanopy(comparison) {
      const bark = ['#574636', '#65523b', '#745d44', '#524738', '#72654c', '#696343', '#403c2d', '#504432'];
      const leafColors = ['#445632', '#586436', '#717345', '#586143', '#738251', '#555f34', '#788551'];
      const leaves = seeded(435978);
      function tube(start, end, startRadius, endRadius) {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const dz = end.z - start.z;
        const horizontal = Math.hypot(dx, dy);
        const length = Math.hypot(horizontal, dz);
        const acrossX = horizontal > 0.01 ? -dy / horizontal : 1;
        const acrossY = horizontal > 0.01 ? dx / horizontal : 0;
        const riseX = -dz * acrossY / length;
        const riseY = dz * acrossX / length;
        const riseZ = (dx * acrossY - dy * acrossX) / length;
        const rings = [0, 0.39, 0.72, 1].map((t) => bark.map((_, side) => {
          const angle = side / bark.length * TAU + 0.21;
          const barkNoise = 0.95 + leaves() * 0.12;
          const radius = mix(startRadius, endRadius, t) * barkNoise;
          const a = Math.cos(angle) * radius;
          const b = Math.sin(angle) * radius;
          return vertex(start.x + dx * t + acrossX * a + riseX * b,
            start.y + dy * t + acrossY * a + riseY * b, start.z + dz * t + riseZ * b);
        }));
        for (let section = 1; section < rings.length; section++) {
          for (let side = 0; side < bark.length; side++) {
            const next = (side + 1) % bark.length;
            face([rings[section - 1][side], rings[section - 1][next], rings[section][next], rings[section][side]], bark[side], 1, true);
          }
        }
        face(rings.at(-1), '#766449');
      }
      function foliage(tip, density, span) {
        const shoots = Math.max(3, Math.round(density / 7));
        for (let shoot = 0; shoot < shoots; shoot++) {
          const heading = (shoot / shoots + (leaves() - 0.5) * 0.12) * TAU;
          const length = span * (0.51 + leaves() * 0.49);
          const alongX = Math.cos(heading);
          const alongY = Math.sin(heading);
          const end = vertex(tip.x + alongX * length, tip.y + alongY * length, tip.z + length * (leaves() * 1.12 - 0.18));
          face([vertex(tip.x + alongY * 0.44, tip.y - alongX * 0.44, tip.z), end,
            vertex(tip.x - alongY * 0.44, tip.y + alongX * 0.44, tip.z + 0.31)], '#5c5738');
          const leafCount = Math.round(density / shoots);
          for (let index = 0; index < leafCount; index++) {
            const fraction = 0.33 + (index + 1) / leafCount * 0.65;
            const x = mix(tip.x, end.x, fraction);
            const y = mix(tip.y, end.y, fraction);
            const z = mix(tip.z, end.z, fraction);
            const side = index % 2 === 0 ? 1 : -1;
            const along = heading + side * (0.75 + leaves() * 0.42);
            const size = 0.87 + leaves() * 2.0;
            const dx = Math.cos(along) * size;
            const dy = Math.sin(along) * size;
            const lift = leaves() * 2.4 - 1.55;
            const spine = vertex(x + dx * 0.55, y + dy * 0.55, z + lift * 0.58 + 0.22);
            const base = vertex(x, y, z);
            const bladeTip = vertex(x + dx, y + dy, z + lift);
            const positive = vertex(spine.x - dy * 0.30, spine.y + dx * 0.30, spine.z - 0.29);
            const negative = vertex(spine.x + dy * 0.27, spine.y - dx * 0.27, spine.z - 0.18);
            const color = (index + shoot * 2) % leafColors.length;
            face([base, positive, bladeTip, spine], leafColors[color], 0.87);
            face([base, spine, bladeTip, negative], leafColors[(color + 2) % leafColors.length], 0.88);
          }
        }
      }
      const { trunk, canopy } = comparison;
      const trunkRadii = [11, 8.7, 6.5, 4.1, 1.8];
      for (let index = 1; index < trunk.length; index++) {
        tube(trunk[index - 1], trunk[index], trunkRadii[index - 1], trunkRadii[index]);
      }
      foliage(trunk.at(-1), 64, 28);
      foliage(trunk.at(-2), 36, 18);
      const base = trunk[0];
      obstacles.push({ x: base.x, y: base.y, halfX: 8.5, halfY: 8.5 });
      for (const branch of canopy) {
        tube(branch.start, branch.end, branch.startRadius, branch.endRadius);
        foliage(branch.end, 16, 7);
      }
    }

    if (world.comparison?.canopy?.length) {
      lowCanopy(world.comparison);
      const stones = [
        { x: 379, y: 398, r: 10, h: 2.6 }, { x: 380, y: 406, r: 7, h: 1.8 },
        { x: 380, y: 431, r: 13, h: 2.9 }, { x: 371, y: 440, r: 8, h: 2.1 },
        { x: 358, y: 437, r: 6, h: 1.5 }, { x: 349, y: 400, r: 7, h: 1.1 },
      ];
      for (const stone of stones) rock(stone, stone.r, stone.h, 0.72, true);
    }

    if (world.id === 'creek') {
      const cliff = [[812, -12, 122], [820, 57, 192], [843, 119, 224], [875, 176, 218], [925, 228, 246],
        [985, 285, 213], [1011, 347, 144], [1003, 410, 154], [971, 468, 210], [944, 515, 247],
        [910, 562, 207], [921, 615, 236], [912, 669, 173], [922, 733, 158], [959, 801, 135]];
      const strata = [[0, 0], [18, 0.13], [2, 0.22], [27, 0.42], [21, 0.51], [48, 0.73], [41, 0.84], [78, 1]];
      const ridge = cliff.map(([x, y, height], column) => strata.map(([inset, fraction], layer) => {
        const warp = (random() - 0.5) * 23 * (0.45 + fraction * 0.55);
        const lip = 7 * Math.sin(column * 2.23 + layer * 0.47) + warp;
        return vertex(x + inset + lip, y + (random() - 0.5) * 21, 3 + height * fraction + lip * 0.36);
      }));
      const palette = [[91, 99, 81], [91, 98, 90], [115, 120, 112], [91, 103, 97],
        [102, 110, 103], [130, 136, 122], [97, 104, 90]];
      for (let edge = 0; edge < ridge.length - 1; edge++) {
        const left = ridge[edge];
        const right = ridge[edge + 1];
        for (let layer = 0; layer < strata.length - 1; layer++) {
          const low = left[layer], near = right[layer], high = left[layer + 1], far = right[layer + 1];
          const inset = vertex(mix(low.x, far.x, 0.47) + random() * 12 - 6,
            mix(low.y, far.y, 0.47), mix(low.z, far.z, 0.48));
          const color = palette[layer];
          const shade = (value) => `rgb(${color.map(channel => Math.round(channel + value)).join(',')})`;
          const contrast = (random() - 0.5) * 12;
          face([low, near, inset], shade(contrast - 8), 1, true);
          face([near, far, inset], shade(contrast - 2), 1, true);
          face([far, high, inset], shade(contrast + 9), 1, true);
          face([high, low, inset], shade(contrast + 4), 1, true);
        }
        const top = left.at(-1), next = right.at(-1);
        face([top, next, vertex(next.x + 97, next.y, next.z - 12), vertex(top.x + 93, top.y, top.z - 9)], '#626c55');
      }
    }

    if (climate.tides) {
      for (const reef of REEF_SHELVES) {
        rock(reef, reef.width, reef.height, reef.spread / reef.width, true);
        for (let i = 0; i < 5; i++) {
          const angle = i / 5 * TAU + random() * 0.55;
          const x = reef.x + Math.cos(angle) * reef.width * 0.7;
          const y = reef.y + Math.sin(angle) * reef.spread * 0.76;
          if (world.sample(x, y).wet) rock({ x, y }, 11 + random() * 15, 3 + random() * 8, 0.73, true);
        }
      }
    }

    for (const item of world.snags ?? []) {
      if (item.kind === 'log') {
        driftwood(item);
        continue;
      }
      if (item.kind !== 'rock') continue;
      rock(item, item.radius * 0.92, item.height * 25);
      if (!world.sample(item.x, item.y).wet && item.height >= 0.46) {
        obstacles.push({ x: item.x, y: item.y, halfX: item.radius * 0.77, halfY: item.radius * 0.48 });
      }
    }

    function rectangle(x, y, width, depth, z) {
      return [vertex(x - width / 2, y - depth / 2, z), vertex(x + width / 2, y - depth / 2, z),
        vertex(x + width / 2, y + depth / 2, z), vertex(x - width / 2, y + depth / 2, z)];
    }

    function timber(x, y, width, depth, bottom, top, shades, closed = true) {
      const footing = rectangle(x, y, width, depth, bottom);
      const upper = rectangle(x, y, width, depth, top);
      for (let i = 0; i < upper.length; i++) {
        const next = (i + 1) % upper.length;
        face([footing[i], footing[next], upper[next], upper[i]], shades[i % shades.length]);
      }
      if (closed) face(upper, shades.at(-1));
      return upper;
    }

    for (const { x, y, width, height } of world.platforms ?? []) {
      const timberColors = ['#49392f', '#856f52', '#594736', '#735a41', '#b49a6d'];
      timber(x, y, width, height, -0.4, 2.9, timberColors, false);
      for (let dx = -width / 2 + 1.3; dx < width / 2; dx += 5.4) {
        const plank = rectangle(x + dx + 2, y, Math.min(5.05, width / 2 - dx), height - 0.95, 3.1);
        const grain = random() * 0.31 + 0.41;
        face(plank, `rgb(${Math.round(72 + 118 * grain)},${Math.round(55 + 105 * grain)},${Math.round(38 + 86 * grain)})`);
      }
      for (const dx of [-width * 0.36, width * 0.38]) for (const dy of [-height * 0.43, height * 0.43]) {
        timber(x + dx, y + dy, 4.5, 4.5, -7, 13.4, timberColors);
      }
    }

    if (!climate.tides && (world.id === 'pond' || world.id === 'lake' || !world.id)) {
      for (let i = 0; i < (world.id === 'lake' ? 1 : 2); i++) {
        const x = world.width * (0.95 - i * 0.075);
        const y = world.height * (0.35 - i * 0.105);
        if (world.sample(x, y).wet) continue;
        const base = elevation(world, x, y);
        const width = 68 - i * 13;
        const depth = 51 - i * 8;
        obstacles.push({ x, y, halfX: width / 2, halfY: depth / 2 });
        const eaves = timber(x, y, width, depth, base, base + 27 - i * 5,
          ['#857257', '#6d695b', '#897b63', '#554b3e', '#766759'], false);
        const ridgeA = vertex(x - width / 2 - 4, y, base + 42 - i * 4);
        const ridgeB = vertex(x + width / 2 + 4, y, base + 42 - i * 4);
        face([vertex(eaves[0].x - 4, eaves[0].y - 5, eaves[0].z), vertex(eaves[1].x + 4, eaves[1].y - 5, eaves[1].z), ridgeB, ridgeA], '#625a4d');
        face([ridgeA, ridgeB, vertex(eaves[2].x + 4, eaves[2].y + 5, eaves[2].z), vertex(eaves[3].x - 4, eaves[3].y + 5, eaves[3].z)], '#433f39');
        face([eaves[0], ridgeA, eaves[3]], '#766454');
        face([eaves[1], eaves[2], ridgeB], '#675b4c');
        const windowX = x - width / 2 - 0.18;
        face([vertex(windowX, y - 8, base + 7), vertex(windowX, y + 8, base + 7), vertex(windowX, y + 8, base + 19), vertex(windowX, y - 8, base + 19)], '#323a34');
      }
    }
    return { faces, obstacles };
  }

  function projectFace(surface, camera, stone) {
    const near = NEAR + 0.04;
    const points = [];
    function append(x, y, z) {
      const point = project(camera, x, y, z);
      if (!point) return;
      if (stone) {
        point.u = (y + 0.6 * x) * 2.5;
        point.v = (z - 0.48 * x + 0.22 * y) * 2.5;
      }
      points.push(point);
    }
    for (let index = 0; index < surface.length; index++) {
      const last = surface[(index + surface.length - 1) % surface.length];
      const next = surface[index];
      const a = cameraDepth(camera, last.x, last.y, last.z);
      const b = cameraDepth(camera, next.x, next.y, next.z);
      if ((a >= near) !== (b >= near)) {
        const t = (near - a) / (b - a);
        append(mix(last.x, next.x, t), mix(last.y, next.y, t), mix(last.z, next.z, t));
      }
      if (b >= near) append(next.x, next.y, next.z);
    }
    if (points.length < 3 || points.every((p) => p.x < -2) || points.every((p) => p.x > camera.width + 2)
      || points.every((p) => p.y < -2) || points.every((p) => p.y > camera.height + 2)) return null;
    return points;
  }

  function shadeRock(ctx, points, pattern, strength) {
    const [origin, second, third] = points;
    const u1 = second.u - origin.u, v1 = second.v - origin.v;
    const u2 = third.u - origin.u, v2 = third.v - origin.v;
    const determinant = u1 * v2 - u2 * v1;
    if (Math.abs(determinant) < 4) return;
    const x1 = second.x - origin.x, y1 = second.y - origin.y;
    const x2 = third.x - origin.x, y2 = third.y - origin.y;
    if (Math.abs(x1 * y2 - x2 * y1) < 105) return;
    const a = (x1 * v2 - x2 * v1) / determinant, c = (u1 * x2 - u2 * x1) / determinant;
    const b = (y1 * v2 - y2 * v1) / determinant, d = (u1 * y2 - u2 * y1) / determinant;
    pattern.setTransform({ a, b, c, d, e: origin.x - a * origin.u - c * origin.v, f: origin.y - b * origin.u - d * origin.v });
    ctx.globalAlpha *= 0.61 * strength;
    ctx.fillStyle = pattern;
    ctx.fill();
  }

  function drawPondRush(ctx, camera, prop, base, time, climate) {
    if (base.depth > 190) return;
    const colors = ['#4a5b39', '#6b7846', '#8b8e57', '#aaa471'];
    const gust = Math.sin(prop.x * 0.031 + prop.y * 0.05 - time * 1.72);
    const wind = (climate.wind ?? 0) * prop.windExposure * (0.30 + (gust + 1) * 0.11);
    const near = camera.focal / base.depth;
    ellipse(ctx, base.x, base.y, Math.max(1, near * prop.w * 0.35), Math.max(0.5, near * prop.w * 0.09), '#34442d55');
    for (let index = 0; index < prop.blades.length; index++) {
      const blade = prop.blades[index];
      const pulse = gust * 0.71 + Math.sin(time * 2.27 + blade.phase) * 0.29;
      const dx = blade.height * (blade.x * 0.38 + pulse * 0.16 + (climate.windDirX ?? 0) * wind);
      const dy = blade.height * (blade.y * 0.38 - pulse * 0.11 + (climate.windDirY ?? 0) * wind);
      const root = project(camera, prop.x + blade.x * 0.96, prop.y + blade.y * 0.96, prop.z + 0.08);
      const middle = project(camera, prop.x + dx * 0.31, prop.y + dy * 0.31, prop.z + blade.height * 0.65);
      const top = project(camera, prop.x + dx, prop.y + dy, prop.z + blade.height);
      if (!root || !middle || !top) continue;
      const width = clamp(blade.width * near, 0.34, 6.5);
      ctx.beginPath();
      ctx.moveTo(root.x - width * 0.23, root.y);
      ctx.quadraticCurveTo(middle.x - width, middle.y, top.x, top.y);
      ctx.quadraticCurveTo(middle.x + width, middle.y, root.x + width * 0.29, root.y);
      ctx.fillStyle = lightPaint(colors[index % colors.length], climate.solidLight);
      ctx.fill();
    }
  }

  function projectScenery(visible, camera, terrain, stonePattern) {
    const contents = [...visible];
    const fieldWidth = (camera.cx + 3) / camera.focal;
    const fieldHeight = (camera.cy + 3) / camera.focal;
    for (const face of terrain) {
      const { center, radius } = face;
      const x = center.x - camera.x, y = center.y - camera.y, z = center.z - camera.z;
      const forward = x * camera.forwardX + y * camera.forwardY;
      const depth = forward * camera.cosPitch + z * camera.sinPitch;
      const farSide = depth + radius;
      if (farSide < NEAR || depth - radius > 1500) continue;
      const across = y * camera.forwardX - x * camera.forwardY;
      const up = z * camera.cosPitch - forward * camera.sinPitch;
      if (Math.abs(across) - radius > farSide * fieldWidth || Math.abs(up) - radius > farSide * fieldHeight) continue;
      const textured = face.stone && stonePattern;
      const points = projectFace(face.points, camera, textured);
      if (points) contents.push({ base: { depth }, face, points, textured });
    }
    contents.sort((a, b) => b.base.depth - a.base.depth);
    return contents;
  }

  function drawProps(ctx, contents, camera, time, stonePattern, climate, spriteView, groundMix) {
    const transform = ctx.getTransform();
    for (const item of contents) {
      if (item.face) {
        ctx.beginPath();
        item.points.forEach(({ x, y }, index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.globalAlpha = item.face.opacity * (1 - clamp((item.base.depth - 260) / 2100, 0, 0.37));
        ctx.fillStyle = lightPaint(item.face.color, climate.solidLight);
        ctx.fill();
        if (item.textured && groundMix > 0) shadeRock(ctx, item.points, stonePattern, groundMix);
        ctx.globalAlpha = 1;
        continue;
      }
      const { prop, base, top, width, height } = item;
      if (prop.kind === 'rush') {
        drawPondRush(ctx, camera, prop, base, time, climate);
        continue;
      }
      const sway = prop.kind === 'grass' || prop.kind === 'reed' ? plantBend(prop, top, camera, time, climate) : 0;
      if (prop.kind === 'tree') ellipse(ctx, base.x, base.y - 0.1, width * 0.31, height * 0.043, '#273c3460');
      if (prop.kind === 'reed') ellipse(ctx, base.x, base.y - 0.3, width * 0.52, height * 0.047, '#3b553b6e');
      ctx.globalAlpha = 1 - clamp((base.depth - 330) / 2200, 0, 0.45);
      if (sway) ctx.transform(1, 0, -sway / height, 1, sway * base.y / height, 0);
      ctx.drawImage(weatherSprites(spriteView(prop), climate), base.x - width / 2, top.y, width, height);
      if (sway) ctx.setTransform(transform);
      ctx.globalAlpha = 1;
    }
  }

  function eyeHeight(world, player) {
    if (player.waterMode && player.waterMode !== 'land' && Number.isFinite(player.eyeOffsetM)) {
      return player.eyeOffsetM * WATER_DEPTH_SCALE;
    }
    const sample = world.sample(player.x, player.y);
    if (player.risingFromWater && Number.isFinite(player.eyeOffsetM)) {
      return player.eyeOffsetM * WATER_DEPTH_SCALE + elevation(world, player.x, player.y, sample);
    }
    return (player.resting ? 28 : EYE_HEIGHT - Math.min(9, sample.depth * 10)) + elevation(world, player.x, player.y, sample);
  }

  function swimming(player) {
    return player.waterMode === 'swim' || player.waterMode === 'dive' || player.waterMode === 'sinking';
  }

  function swimmingFightFish(state) {
    const { fish } = state;
    return state.phase === 'fight' && fish
      && !fish.hanging && (fish.air ?? 0) <= .12 && !state.netMotion?.capture && !state.netFinish?.capture ? fish : null;
  }

  class Renderer {
    constructor(canvas, world) {
      this.canvas = canvas;
      this.context = canvas.getContext('2d', { alpha: false });
      this.world = world;
      this.condition = world.condition;
      this.daypart = world.daypart;
      this.climate = conditionAtmosphere(world);
      this.scenery = decorate(world, canvas.ownerDocument);
      this.baseGround = bakeGround(world, undefined, this.scenery.props);
      this.atlas = this.baseGround;
      this.atlasMix = 0;
      this.artMix = { horizon: 0, sprites: 0, ground: 0 };
      this.artStarts = {};
      this.spriteView = defaultSprite;
      const { faces, obstacles } = meshOf(world);
      this.mesh = faces;
      world.obstacles3D = obstacles;
      const assets = naturalAssets(canvas.ownerDocument);
      this.artReady = Promise.all([
        assets.horizon.then(horizon => {
          if (!horizon) return;
          this.horizon = horizon;
          this.startShoreFade('horizon');
        }),
        assets.sprites.then(sprites => {
          if (!sprites) return;
          this.readySprites = sprites;
          this.startShoreFade('sprites');
        }),
        assets.ground.then(materials => {
          if (materials) this.materials = materials;
        }),
      ]);
      this.plane = surface(canvas.ownerDocument, 1, 1);
      this.planeContext = this.plane.getContext('2d');
      this.terrainPlaneGL = globalThis.FishingTerrainPlaneGL?.get(canvas.ownerDocument);
      this.planeSource = this.plane;
      this.reflectionLayer = renderLayer(canvas.ownerDocument);
      this.distantLayer = renderLayer(canvas.ownerDocument);
      this.belowPlane = surface(canvas.ownerDocument, 1, 1);
      this.belowContext = this.belowPlane.getContext('2d');
      this.belowFrame = null;
      this.raster = null;
      this.camera = null;
      this.lastPhase = '';
      this.fallStartedAt = 0;
      this.lastMotionTime = 0;
      this.lastActor = null;
      this.stepTraces = [];
      this.lastFootfall = 0;
      this.lastSlipTime = -Infinity;
      this.gaitStrength = 0;
      this.eyeDip = 0;
      this.smoothedEye = null;
      this.swimEffort = 0;
      this.swimStroke = 0;
      this.tackleVisual = {};
      this.lastVisualEye = null;
      this.surfacedAt = -Infinity;
    }

    startShoreFade(kind) {
      this.artStarts[kind] = this.hasRendered ? null : -Infinity;
    }

    updateShoreArt(time, reducedMotion) {
      if (this.materials && !this.detailedGround) {
        this.groundWork ??= bakeGroundRows(this.world, this.materials, this.scenery.props);
        // Spread the late material bake across frames while the original atlas is still on screen.
        const budgetEnd = performance.now() + 3;
        let result = this.groundWork.next();
        while (!result.done && (!this.hasRendered || performance.now() < budgetEnd)) result = this.groundWork.next();
        if (result.done) {
          this.detailedGround = result.value;
          this.groundWork = null;
          this.stonePattern = rockPattern(this.canvas.ownerDocument, this.context, this.materials);
          this.startShoreFade('ground');
        }
      }
      for (const kind of Object.keys(this.artStarts)) {
        if (this.artMix[kind] === 1) continue;
        const start = this.artStarts[kind] ??= time;
        const progress = reducedMotion ? 1 : clamp((time - start) / shoreFadeSeconds, 0, 1);
        const eased = progress * progress * (3 - 2 * progress);
        const amount = kind === 'horizon' ? eased : Math.round(eased * shoreFadeSteps) / shoreFadeSteps;
        if (amount <= this.artMix[kind]) continue;
        this.artMix[kind] = amount;
        if (kind === 'sprites') this.spriteView = shoreSpriteView(this.readySprites, amount);
      }
      const ground = this.artMix.ground;
      if (this.atlasMix !== ground) {
        this.atlas = ground === 0 ? this.baseGround : ground === 1 ? this.detailedGround
          : blendGroundTiles(this.baseGround, this.detailedGround, ground, this.groundBlend);
        this.groundBlend = ground > 0 && ground < 1 ? this.atlas : null;
        if (ground === 1) this.baseGround = null;
        this.atlasMix = ground;
        this.planeCamera = null;
        this.belowFrame = null;
      }
      this.hasRendered = true;
    }

    refreshCondition() {
      const dayChanged = this.daypart !== this.world.daypart;
      if (this.condition === this.world.condition && !dayChanged) return;
      this.condition = this.world.condition;
      this.daypart = this.world.daypart;
      this.climate = conditionAtmosphere(this.world);
      this.scenery = decorate(this.world, this.canvas.ownerDocument);
      if (dayChanged || this.climate.shadow) {
        this.groundWork = null;
        this.baseGround = this.artMix.ground === 1 ? null : bakeGround(this.world, undefined, this.scenery.props);
        if (this.detailedGround) this.detailedGround = bakeGround(this.world, this.materials, this.scenery.props);
        this.atlasMix = -1;
      }
      if (dayChanged) {
        const { faces, obstacles } = meshOf(this.world);
        this.mesh = faces;
        this.world.obstacles3D = obstacles;
      }
      this.planeCamera = null;
    }

    paintGroundPlane(camera, waterline) {
      const gpu = this.terrainPlaneGL;
      const sameCamera = sameView(this.planeCamera, camera);
      if (gpu?.available) {
        if (sameCamera && this.planeSource !== this.plane && this.planeRevision === gpu.revision) {
          this.context.drawImage(this.planeSource, 0, 0, camera.width, camera.height);
          return;
        }
        const rendered = gpu.render(this.atlas, this.raster, camera, this.climate);
        if (rendered) {
          this.planeSource = rendered;
          this.planeRevision = gpu.revision;
          this.planeCamera = camera;
          this.context.drawImage(rendered, 0, 0, camera.width, camera.height);
          return;
        }
      }
      const stop = waterline ? clamp(Math.ceil(waterline.max / camera.height * this.raster.height) + 2, 1, this.raster.height) : this.raster.height;
      if (!sameCamera || this.planeSource !== this.plane || this.planeStop !== stop) {
        samplePlane(this.atlas, this.raster, this.planeContext, camera, this.climate, stop);
        this.planeSource = this.plane;
        this.planeCamera = camera;
        this.planeStop = stop;
      }
      this.context.drawImage(this.plane, 0, 0, camera.width, camera.height);
    }

    geometryFor(camera) {
      const previous = this.geometry;
      if (previous?.scenery === this.scenery && previous.pattern === this.stonePattern && sameView(previous.camera, camera)) {
        camera.waterClip = previous.camera.waterClip;
        return previous;
      }
      const visible = visibleProps(this.scenery.props, camera);
      const contents = projectScenery(visible, camera, this.mesh, this.stonePattern);
      const boundary = contents.findIndex(item => item.base.depth < 137);
      const waterSpansView = [0.20, 0.50, 0.80].filter(u => {
        const point = surfacePoint(camera, u, 0.76);
        return point && this.world.sample(point.x, point.y).wet;
      }).length >= 2;
      this.geometry = { camera, scenery: this.scenery, pattern: this.stonePattern, visible, waterSpansView, contents,
        distant: boundary < 0 ? contents : contents.slice(0, boundary), near: boundary < 0 ? [] : contents.slice(boundary) };
      return this.geometry;
    }

    paintReflections(geometry, camera, time) {
      if (!geometry.waterSpansView) {
        drawReflections(this.context, camera, this.world, geometry.visible, time, this.climate, this.spriteView);
        return;
      }
      const layer = this.reflectionLayer;
      const tick = Math.floor(time * 24);
      if (layer.projection !== geometry || layer.tick !== tick || layer.spriteView !== this.spriteView) {
        const ctx = beginLayer(layer, camera.width, camera.height, Math.min(0.72, 890 / camera.width));
        drawReflections(ctx, camera, this.world, geometry.visible, time, this.climate, this.spriteView);
        layer.projection = geometry;
        layer.tick = tick;
        layer.spriteView = this.spriteView;
      }
      this.context.drawImage(layer.canvas, 0, 0, camera.width, camera.height);
    }

    paintScenery(geometry, camera, time) {
      const ground = this.artMix.ground;
      if (!geometry.waterSpansView) {
        drawProps(this.context, geometry.contents, camera, time, this.stonePattern, this.climate, this.spriteView, ground);
        return;
      }
      const layer = this.distantLayer;
      const tick = Math.floor(time * 18);
      if (layer.projection !== geometry || layer.tick !== tick || layer.spriteView !== this.spriteView || layer.ground !== ground) {
        const ctx = beginLayer(layer, camera.width, camera.height, Math.min(0.74, 920 / camera.width));
        drawProps(ctx, geometry.distant, camera, time, this.stonePattern, this.climate, this.spriteView, ground);
        layer.projection = geometry;
        layer.tick = tick;
        layer.spriteView = this.spriteView;
        layer.ground = ground;
      }
      this.context.drawImage(layer.canvas, 0, 0, camera.width, camera.height);
      drawProps(this.context, geometry.near, camera, time, this.stonePattern, this.climate, this.spriteView, ground);
    }

    resize(width, height, atWaterline, touch) {
      const ratio = Math.min(globalThis.devicePixelRatio || 1, touch ? 1.5 : 2);
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
        this.canvas.width = pixelWidth;
        this.canvas.height = pixelHeight;
      }
      this.context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);

      const planeWidth = Math.max(144, Math.min(atWaterline ? 520 : 690, Math.round(width * 0.66)));
      const planeHeight = Math.max(90, Math.round(planeWidth * height / width));
      if (!this.raster || this.plane.width !== planeWidth || this.plane.height !== planeHeight) {
        this.plane.width = planeWidth;
        this.plane.height = planeHeight;
        this.raster = this.planeContext.createImageData(planeWidth, planeHeight);
        this.planeCamera = null;
      }
      const belowWidth = Math.max(152, Math.min(340, Math.round(width * 0.36)));
      const belowHeight = Math.max(82, Math.round(belowWidth * height / width));
      if (!this.belowRaster || this.belowPlane.width !== belowWidth || this.belowPlane.height !== belowHeight) {
        this.belowPlane.width = belowWidth;
        this.belowPlane.height = belowHeight;
        this.belowRaster = this.belowContext.createImageData(belowWidth, belowHeight);
        this.belowFrame = null;
      }
      const detailWidth = Math.max(belowWidth, Math.min(440, Math.round(width * 0.56)));
      const detailHeight = Math.max(82, Math.round(detailWidth * height / width));
      if (this.belowDetail?.width !== detailWidth || this.belowDetail.height !== detailHeight) {
        this.belowDetail = { width: detailWidth, height: detailHeight };
      }
    }

    updateFooting(player, time, reducedMotion) {
      if (this.lastActor !== player) {
        this.lastActor = player;
        this.stepTraces = [];
        this.lastFootfall = 0;
        this.lastSlipTime = -Infinity;
        this.gaitStrength = 0;
        this.eyeDip = 0;
        this.lastMotionTime = time;
      }
      const dt = clamp(time - this.lastMotionTime, 0, 0.10);
      this.lastMotionTime = time;
      const mark = player.footfall;
      const afloat = swimming(player);
      if (mark && mark.index !== this.lastFootfall && !afloat) {
        this.lastFootfall = mark.index;
        this.stepTraces.push({ ...mark, time });
      }
      const slipSpeed = Math.hypot(player.slipX || 0, player.slipY || 0);
      if (player.wet && player.slipping && !afloat && slipSpeed > 8 && time - this.lastSlipTime >= 0.13) {
        this.lastSlipTime = time;
        this.stepTraces.push({ x: player.x, y: player.y, dx: player.slipX / slipSpeed, dy: player.slipY / slipSpeed, wet: true, slip: true, time });
      }
      this.stepTraces = this.stepTraces.filter((trace) => time - trace.time < 2.5).slice(-13);

      const walk = player.slipping || afloat ? 0 : clamp((player.walkSpeed || 0) / 80, 0, 1);
      const lean = player.slipping ? clamp(slipSpeed / 17, 0, 2.6) : 0;
      const ease = 1 - Math.exp(-dt * 13);
      this.gaitStrength = reducedMotion ? 0 : mix(this.gaitStrength, walk, ease);
      this.eyeDip = reducedMotion ? 0 : mix(this.eyeDip, lean, ease);
      if (!walk && this.gaitStrength < .002) this.gaitStrength = 0;
      if (!lean && this.eyeDip < .002) this.eyeDip = 0;
      const stride = globalThis.FishingAngler?.strideLength ?? 13.5;
      const gaitCycle = (player.stepDistance || 0) / stride * TAU;
      const bob = -Math.cos(gaitCycle) * this.gaitStrength * 0.82;
      return { bob, strength: this.gaitStrength, dt };
    }

    prepareUnderwater() {
      this.terrainPlaneGL?.prepareUnderwater?.(this.atlas);
    }

    paintUnderwaterPlane(camera, time, waterline) {
      const { terrainPlaneGL: gpu, atlas, climate, belowRaster } = this;
      const previous = this.belowFrame;
      let source = this.belowPlane;
      if (gpu?.available) {
        const raster = gpu.software === false ? (this.belowDetail ?? belowRaster) : belowRaster;
        if (previous?.revision === gpu.revision && previous.raster === raster && previous.atlas === atlas && previous.climate === climate
          && previous.time === time && sameView(previous.camera, camera)) {
          source = previous.source;
        } else {
          const rendered = gpu.renderUnderwater?.(atlas, raster, camera, time, climate);
          if (rendered) {
            source = rendered;
            this.belowFrame = { source, revision: gpu.revision, raster, atlas, climate, camera, time };
          }
        }
      }
      if (source === this.belowPlane) {
        this.belowFrame = null;
        const start = waterline ? clamp(Math.floor(waterline.min / camera.height * belowRaster.height) - 2, 0, belowRaster.height - 1) : 0;
        sampleUnderwater(atlas, belowRaster, this.belowContext, camera, time, climate, start);
      }
      this.context.drawImage(source, 0, 0, camera.width, camera.height);
    }

    seeThroughWater(camera, x, y, z) {
      return underwaterSightline(this.atlas, camera, x, y, z);
    }

    drawWaterLife(population, activeFish, view) {
      const { context: ctx } = this;
      const blades = submergedBlades(this.scenery.submerged, view);
      let index = 0;
      const paintBefore = depth => {
        const alpha = ctx.globalAlpha;
        while (index < blades.length && blades[index].elbow.depth >= depth) {
          drawSubmergedBlade(ctx, blades[index++], view.camera);
        }
        ctx.globalAlpha = alpha;
      };
      globalThis.FishingFishMesh?.drawSchool?.(ctx, population, view, {
        activeFish, paintBefore, clarity: view.clarity, surfaceScale: WATER_DEPTH_SCALE,
        plane: { z: 0, wet: true }, transmission: view.transmission,
        groundDepth: (x, y) => {
          const sample = view.world.sample(x, y);
          return sample.wet ? sample.depth : 0;
        },
      });
      paintBefore(-Infinity);
    }

    renderBelow(state, options, view, activeFish) {
      const { context: ctx } = this;
      const { camera, time, world, reducedMotion, waterline } = view;
      this.paintUnderwaterPlane(camera, time, waterline);
      drawCaustics(ctx, this.scenery.ripples, camera, time, this.climate);
      drawSuspendedSilt(ctx, view.silt, view);
      if (!options.survey) globalThis.FishingFirstPersonTackle?.drawBaitCloud?.(ctx, state, view);
      this.drawWaterLife(options.population, activeFish, view);
      if (!options.survey) globalThis.FishingFirstPersonTackle?.drawSubsurfaceLine?.(ctx, state, view);
    }

    drawUnderwaterAir(state, view) {
      const { context: ctx } = this;
      const { camera, time, width, height, world, reducedMotion, waterline } = view;
      if (waterline) {
        ctx.save();
        clipAtWaterline(ctx, waterline, width, height);
      }
      drawSubmergedParticles(ctx, camera, world, time, reducedMotion);
      const player = state.player;
      const sinking = player.waterMode === 'sinking';
      const airStrain = player.canBreathe === false ? clamp((3 - (player.breathSeconds ?? 3)) / 3, 0, 1) : 0;
      if (sinking || airStrain > 0) {
        const seconds = globalThis.FishingAngler?.water?.drownSeconds ?? 1.9;
        const exhaustion = clamp((player.submergedExhaustedSeconds ?? 0) / seconds, 0, 1);
        const fade = Math.max(exhaustion, airStrain * 0.67);
        const dim = ctx.createRadialGradient(width * 0.5, height * 0.49, height * 0.14, width * 0.5, height * 0.48, Math.hypot(width, height) * 0.55);
        dim.addColorStop(0, `rgba(8,29,35,${fade * 0.35})`);
        dim.addColorStop(1, `rgba(8,29,35,${(sinking ? 0.5 : 0.1) + fade * 0.44})`);
        ctx.fillStyle = dim;
        ctx.fillRect(0, 0, width, height);
      }
      if (waterline) ctx.restore();
    }

    renderAbove(state, options, view, activeFish) {
      const { context: ctx } = this;
      const { camera, world, time, width, height, reducedMotion, waterline } = view;
      const motion = reducedMotion ? 0 : time;
      drawSky(ctx, camera, motion, this.climate);
      drawDistantTerrain(ctx, camera, this.climate, this.horizon, this.artMix.horizon);
      this.paintGroundPlane(camera, waterline);
      const geometry = this.geometryFor(camera);
      ctx.save();
      if (clipWater(ctx, world, camera)) {
        const underwaterView = {
          world, camera, project: (x, y, z) => projectUnderwater(camera, x, y, z), time: motion, width, height, reducedMotion,
          clarity: this.climate.clarity, surfaceView: view, occluded: (x, y, z) => !this.seeThroughWater(camera, x, y, z),
          transmission: view.transmission,
        };
        drawCaustics(ctx, this.scenery.ripples, camera, motion, this.climate);
        drawSuspendedSilt(ctx, view.silt, underwaterView);
        if (!options.survey) globalThis.FishingFirstPersonTackle?.drawBaitCloud?.(ctx, state, underwaterView);
        if (!options.survey) globalThis.FishingFirstPersonTackle?.drawSubsurfaceLine?.(ctx, state, underwaterView);
        this.drawWaterLife(options.population, activeFish, underwaterView);
      }
      ctx.restore();
      this.paintReflections(geometry, camera, motion);
      const shower = prepareRain(world, camera, motion, this.climate);
      drawWater(ctx, world, this.scenery, camera, motion, this.climate, shower);
      drawFishWakes(ctx, world, camera, state, reducedMotion);
      drawSurfaceImpacts(ctx, world, camera, state, reducedMotion);
      if (view.afloat) drawSwimWake(ctx, world, camera, state.player, time, reducedMotion);
      if (view.showGuide !== false && state.phase === 'ready' && world.comparison) drawComparisonTarget(ctx, camera, world.comparison.target);
      drawBankEdge(ctx, world, camera);
      drawStepTraces(ctx, world, camera, this.stepTraces, time, reducedMotion, Boolean(state.surfaceImpacts));
      if (shower) drawRain(ctx, shower.far, false, this.climate.rain);
      this.paintScenery(geometry, camera, motion);
      if (shower) drawRain(ctx, shower.near, true, this.climate.rain);
    }

    render(state, options = {}) {
      const { canvas, context: ctx, world } = this;
      this.refreshCondition();
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width || world.width);
      const height = Math.max(1, rect.height || world.height);
      const { aim, preview, reducedMotion, looking, rodControl, showGuide } = options;
      const time = options.time ?? 0;
      this.updateShoreArt(time, reducedMotion);
      const motion = reducedMotion ? 0 : time;
      const player = state.player;
      const target = world.suggestedCast[state.scenario] ?? world.suggestedCast.shore;
      const eyeZ = eyeHeight(world, player) - (globalThis.FishingViewMotion?.releaseCrouch?.(state) ?? 0);
      const yaw = options.yaw ?? Math.atan2(target.y - player.y, target.x - player.x);
      const pitch = options.pitch ?? Math.atan2(-eyeZ, Math.hypot(target.x - player.x, target.y - player.y));
      if (state.phase !== this.lastPhase) {
        this.lastPhase = state.phase;
        if (state.phase === 'fallen') this.fallStartedAt = time;
      }
      const falling = !player.waterMode && state.phase === 'fallen' && !reducedMotion ? clamp((time - this.fallStartedAt) * 2.4, 0, 1) : 0;
      const sameActor = this.lastActor === player;
      const gait = this.updateFooting(player, time, reducedMotion);
      const afloat = swimming(player);
      if (!sameActor) {
        this.swimEffort = 0;
        this.swimStroke = 0;
        this.tackleVisual = {};
        this.lastVisualEye = null;
        this.surfacedAt = -Infinity;
      }
      const swimSpeed = afloat ? Math.hypot(player.swimVX ?? 0, player.swimVY ?? 0) : 0;
      const effort = afloat ? clamp(Math.max(player.swimStroke ?? 0, swimSpeed / 72), 0, 1) : 0;
      this.swimEffort = mix(this.swimEffort, effort, 1 - Math.exp(-gait.dt * 10));
      if (afloat) this.swimStroke = (this.swimStroke + gait.dt * (0.54 + 1.10 * this.swimEffort)) % 1;
      const waterHeight = player.risingFromWater || player.waterMode && player.waterMode !== 'land';
      const smoothHeight = sameActor && this.smoothedEye != null && (waterHeight || this.eyeTransition);
      this.smoothedEye = smoothHeight && !reducedMotion
        ? mix(this.smoothedEye, eyeZ, 1 - Math.exp(-gait.dt * 17)) : eyeZ;
      if (Math.abs(this.smoothedEye - eyeZ) < .006) this.smoothedEye = eyeZ;
      this.eyeTransition = waterHeight || Math.abs(this.smoothedEye - eyeZ) > 0.10;
      const wind = this.climate.wind ?? 0;
      const chop = Math.sin(motion * (this.climate.tides ? 3.6 : 2.8 + wind * 0.67)) * (0.31 + wind * 0.24);
      const stroke = Math.sin(this.swimStroke * TAU * (player.swimGrip === 'free' ? 2 : 1));
      const surfaceMotion = reducedMotion ? 0 : clamp((this.smoothedEye / WATER_DEPTH_SCALE + 0.10) / 0.29, 0, 1);
      const swimBob = afloat ? (chop + stroke * this.swimEffort * 0.33) * surfaceMotion : 0;
      const cameraZ = this.smoothedEye + (afloat ? swimBob : gait.bob - this.eyeDip - falling * 29);
      const camera = makeCamera(width, height, player.x, player.y, cameraZ, yaw, pitch - falling * 0.19);
      this.camera = camera;
      this.resize(width, height, afloat, options.touch);
      const submerged = camera.z < -0.03 && Boolean(player.waterMode);
      if ((afloat || player.risingFromWater) && camera.z > 0 && this.lastVisualEye !== null && this.lastVisualEye <= 0
        && time - this.surfacedAt > 0.42) this.surfacedAt = time;
      this.lastVisualEye = camera.z;
      this.waterline = afloat && world.sample(player.x, player.y).wet ? nearWaterline(camera, time, wind, reducedMotion) : null;
      const { waterline } = this;
      const activeFish = !options.survey && swimmingFightFish(state);
      const silt = suspendedSilt(world, state, reducedMotion);
      const makeView = (camera, submerged) => ({
        project: (x, y, z) => afloat && !submerged ? projectUnderwater(camera, x, y, z) : project(camera, x, y, z),
        projectHeld: (x, y, z) => project(camera, x, y, z),
        occluded: submerged ? (x, y, z) => !this.seeThroughWater(camera, x, y, z) : undefined,
        camera, width, height, time: submerged ? motion : time, poseTime: time, reducedMotion, waterline,
        aim, preview, looking, rodControl, showGuide, gait, tracking: options.tracking, lookSwing: options.lookSwing,
        swimStroke: this.swimStroke, swimEffort: this.swimEffort, tackleVisual: this.tackleVisual,
        world, afloat: afloat || submerged, submerged, sceneOwnsFightFish: Boolean(activeFish),
        sceneOwnsWetLine: submerged || Boolean(waterline),
        clipAboveWaterline: waterline ? context => clipAtWaterline(context, waterline, width, 0) : undefined,
        clarity: this.climate.clarity, silt,
        transmission: silt.length ? (fish, z) => siltTransmission(silt, camera, fish, z) : undefined,
      });
      const view = makeView(camera, submerged);
      let below = submerged ? view : null;
      if (waterline) {
        // Trace rays from either side of the surface during the short shared view.
        below = makeView({ ...camera, z: Math.min(-0.28, camera.z) }, true);
        const above = makeView({ ...camera, z: Math.max(0.28, camera.z) }, false);
        const lowerFish = [], upperFish = [];
        for (const fish of options.population ?? []) {
          if (fish) (fishBelowWaterline(below, fish) ? lowerFish : upperFish).push(fish);
        }
        const activeBelow = activeFish && fishBelowWaterline(below, activeFish);
        this.renderBelow(state, { ...options, population: lowerFish }, below, activeBelow ? activeFish : null);
        ctx.save();
        clipAtWaterline(ctx, waterline, width, 0);
        this.renderAbove(state, { ...options, population: upperFish }, above, activeBelow ? null : activeFish);
        ctx.restore();
      } else if (below) this.renderBelow(state, options, below, activeFish);
      else this.renderAbove(state, options, view, activeFish);

      if (!options.survey) globalThis.FishingFirstPersonTackle?.draw(ctx, state, view);
      if (below) this.drawUnderwaterAir(state, below);
      if (waterline) drawNearWaterline(ctx, waterline, view);
      if (!options.survey && !submerged) {
        if (waterline) {
          ctx.save();
          clipAtWaterline(ctx, waterline, width, 0);
        }
        drawSurfacingWater(ctx, view, time - this.surfacedAt);
        if (waterline) ctx.restore();
      }
    }

    screenToWorld(u, v) {
      return surfacePoint(this.camera, u, v);
    }

    worldToScreen(x, y, z = 0) {
      if (!this.camera) return null;
      const point = project(this.camera, x, y, z);
      if (!point) return null;
      return { u: point.x / this.camera.width, v: point.y / this.camera.height, depth: point.depth };
    }
  }

  globalThis.FishingFirstPerson = { Renderer, eyeHeight, makeCamera, project, nearWaterline };
})();

/* The pond is painted in world coordinates so every visible bank matches the simulation. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));

  function randomFrom(seed) {
    let state = seed;
    return () => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function ellipse(context, x, y, radiusX, radiusY, fill, rotation = 0) {
    context.beginPath();
    context.ellipse(x, y, radiusX, radiusY, rotation, 0, TAU);
    context.fillStyle = fill;
    context.fill();
  }

  function trace(context, points) {
    context.beginPath();
    points.forEach(({ x, y }, index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.closePath();
  }

  function stroke(context, color, width) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }

  function tuft(context, x, y, scale, hue, wind = 0) {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    ellipse(context, 1, 1, 5, 1.6, '#26391d25', -0.2);
    const blades = [[-5, 10, -2], [-3, 15, -3], [0, 18, -1], [4, 15, 1], [7, 9, 3]];
    for (const [tipX, height, footX] of blades) {
      context.beginPath();
      context.moveTo(footX - 0.9, 1);
      context.quadraticCurveTo(footX + wind * 0.3, -height * 0.6, tipX + wind, -height);
      context.quadraticCurveTo(tipX + wind * 0.5 + 2, -height * 0.55, footX + 1, 1);
      context.fillStyle = hue;
      context.fill();
    }
    context.restore();
  }

  function stone(context, x, y, size, random, wet = false) {
    context.save();
    context.translate(x, y);
    context.rotate((random() - 0.5) * 0.9);
    context.scale(size, size);
    ellipse(context, 3, 3, 10.5, 5.1, wet ? '#183b362b' : '#34443935');
    const surface = context.createLinearGradient(-6, -8, 6, 5);
    surface.addColorStop(0, wet ? '#b1bd9a' : '#c7cab0');
    surface.addColorStop(0.48, wet ? '#819783' : '#a3af8f');
    surface.addColorStop(1, wet ? '#546f67' : '#6b806e');
    context.beginPath();
    context.moveTo(-10, 1);
    context.quadraticCurveTo(-9, -5, -4, -7);
    context.lineTo(4, -7.8 + random() * 2);
    context.quadraticCurveTo(9, -6, 10, -2);
    context.lineTo(7, 3);
    context.quadraticCurveTo(-2, 7, -10, 1);
    context.fillStyle = surface;
    context.fill();
    context.beginPath();
    context.moveTo(-7, -4);
    context.lineTo(-2, -5.5);
    context.lineTo(3, -5.8);
    stroke(context, '#ebeac14f', 1);
    context.restore();
  }

  function drawCanopy(context, x, y, size, seed) {
    const random = randomFrom(seed);
    context.save();
    context.translate(x, y);
    context.scale(size, size);

    const shadow = context.createRadialGradient(14, 19, 6, 14, 19, 53);
    shadow.addColorStop(0, '#263b2f65');
    shadow.addColorStop(1, '#263b2f00');
    ellipse(context, 14, 19, 53, 49, shadow);
    context.beginPath();
    context.moveTo(1, 23);
    context.quadraticCurveTo(1, 1, -7, -12);
    stroke(context, '#495238', 5);

    const crown = context.createLinearGradient(-28, -45, 22, 31);
    crown.addColorStop(0, '#a4b768');
    crown.addColorStop(0.5, '#768e53');
    crown.addColorStop(1, '#4c693e');
    for (let index = 0; index < 23; index++) {
      const angle = random() * TAU;
      const radius = Math.sqrt(random()) * 36;
      const dx = Math.cos(angle) * radius;
      const dy = Math.sin(angle) * radius * 0.76;
      ellipse(context, dx, dy - 12, 10 + random() * 10, 7 + random() * 9, crown, angle);
    }
    const leaves = ['#b9c88075', '#9bb37065', '#6d8a4665', '#47684265', '#d6d79b65'];
    for (let index = 0; index < 145; index++) {
      const angle = random() * TAU;
      const radius = Math.sqrt(random()) * 41;
      const dx = Math.cos(angle) * radius;
      const dy = Math.sin(angle) * radius * 0.75;
      ellipse(context, dx, dy - 15, 1 + random() * 4, 0.6 + random() * 2, leaves[Math.floor(random() * leaves.length)], angle);
    }
    context.restore();
  }

  function drawLand(context, world, random) {
    const base = context.createLinearGradient(0, 0, world.width, world.height);
    base.addColorStop(0, '#bfc687');
    base.addColorStop(0.35, '#a5b278');
    base.addColorStop(0.66, '#7e9b6e');
    base.addColorStop(1, '#638865');
    context.fillStyle = base;
    context.fillRect(0, 0, world.width, world.height);

    const brush = ['#d9db9b23', '#e6d5a22b', '#7997582c', '#607b4727', '#364f2d17', '#f0ecc420'];
    for (let index = 0; index < 485; index++) {
      const x = random() * world.width;
      const y = random() * world.height;
      const size = 5 + random() * 63;
      const color = brush[index % brush.length];
      context.save();
      context.translate(x, y);
      context.rotate((random() - 0.5) * 1.4);
      context.scale(size, size * (0.24 + random() * 0.31));
      const paint = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      paint.addColorStop(0, color);
      paint.addColorStop(1, color.slice(0, 7) + '00');
      ellipse(context, 0, 0, 1, 1, paint);
      context.restore();
    }

    // A worn path winds past the dry fishing bank.
    context.save();
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(43, world.height + 15);
    context.bezierCurveTo(85, 529, 213, 564, 237, 453);
    context.bezierCurveTo(259, 355, 307, 273, 260, 172);
    context.quadraticCurveTo(227, 99, 275, -13);
    stroke(context, '#a5a2703d', 35);
    stroke(context, '#d9cea178', 21);
    stroke(context, '#e2d5ac31', 11);
    context.restore();

    for (let index = 0; index < 4700; index++) {
      const x = random() * world.width;
      const y = random() * world.height;
      const size = 0.35 + random() * 2.6;
      ellipse(context, x, y, size, size * (0.25 + random() * 0.3), brush[index % brush.length], random() * Math.PI);
    }
  }

  function paintBed(context, world) {
    const colorLayer = context.canvas.ownerDocument.createElement('canvas');
    const resolution = 4;
    colorLayer.width = Math.ceil(world.width / resolution);
    colorLayer.height = Math.ceil(world.height / resolution);
    const brush = colorLayer.getContext('2d');
    const image = brush.createImageData(colorLayer.width, colorLayer.height);
    for (let row = 0; row < colorLayer.height; row++) {
      const y = (row + 0.5) * resolution;
      for (let column = 0; column < colorLayer.width; column++) {
        const x = (column + 0.5) * resolution;
        const ground = world.sample(x, y);
        const { bank, cover, depth, grip, wet } = ground;
        const mottling = Math.sin(x * 0.039 + y * 0.06) * 0.55 + Math.sin(x * 0.18 - y * 0.07) * 0.45;
        const mud = wet ? clamp((0.33 - grip) / 0.19, 0, 1) : clamp((0.87 - grip) / 0.37, 0, 1);
        const drop = clamp(depth / 3.15, 0, 1);
        const bankFade = clamp((bank + 18) / 18, 0, 1);
        const gravel = wet ? 0 : clamp((ground.steepness - 0.12) * 5.5, 0, 1);
        const position = (row * colorLayer.width + column) * 4;
        if (wet) {
          const leaf = cover * (1 - drop);
          const lip = clamp(1 - Math.abs(depth - 0.67) / 0.065, 0, 1) * mud;
          image.data[position] = 147 - drop * 118 + (mud * 29 - leaf * 26) * (1 - drop) + mottling * 5;
          image.data[position + 1] = 181 - drop * 104 - mud * 30 - leaf * 9 + mottling * 5 - lip * 24;
          image.data[position + 2] = 143 - drop * 66 - mud * 54 - leaf * 19 + mottling * 3 - lip * 21;
          image.data[position + 3] = 203 + drop * 25;
        } else if (mud > 0.08 || gravel > 0.02) {
          image.data[position] = 192 - mud * 53 + mottling * 6;
          image.data[position + 1] = 177 - mud * 60 + mottling * 4;
          image.data[position + 2] = 133 - mud * 39 + mottling * 4;
          image.data[position + 3] = Math.max(gravel * 52, mud * bankFade * 128);
        }
      }
    }
    brush.putImageData(image, 0, 0);
    context.drawImage(colorLayer, 0, 0, world.width, world.height);
  }

  function drawPond(context, world, random) {
    const points = world.pond;
    context.lineJoin = 'round';
    trace(context, points);
    stroke(context, '#6c87554a', 15);
    context.save();
    context.clip();

    const water = context.createLinearGradient(388, 90, world.width, world.height);
    water.addColorStop(0, '#7da894');
    water.addColorStop(0.33, '#4b8380');
    water.addColorStop(0.72, '#326b70');
    water.addColorStop(1, '#28565e');
    context.fillStyle = water;
    context.fillRect(0, 0, world.width, world.height);

    for (let index = 0; index < 79; index++) {
      const x = 330 + random() * 860;
      const y = random() * world.height;
      const size = 12 + random() * 88;
      const glint = context.createRadialGradient(x, y, 1, x, y, size);
      glint.addColorStop(0, index % 3 === 0 ? '#bad8a722' : '#183f5b23');
      glint.addColorStop(1, '#70ada900');
      ellipse(context, x, y, size, size, glint);
    }
    context.restore();
    paintBed(context, world);
    context.save();
    trace(context, points);
    context.clip();

    for (let index = 0; index < 420; index++) {
      const x = 378 + random() * 282;
      const y = 190 + random() * 348;
      const bottom = world.sample(x, y);
      if (!bottom.wet || bottom.depth > 1.43) continue;
      if (bottom.bottom === 'vegetation') {
        const length = 4 + random() * bottom.cover * 13;
        context.beginPath();
        context.moveTo(x, y);
        context.quadraticCurveTo(x + length * 0.24, y - 1, x + length, y - length * 0.58);
        stroke(context, '#506b4561', 1.2 + random());
      } else {
        const size = 0.6 + random() * (bottom.bottom === 'silt' ? 2.6 : 3.1);
        ellipse(context, x, y, size, size * 0.55, bottom.bottom === 'silt' ? '#826b4543' : '#c7c6a44c', -0.46);
      }
    }

    for (let index = 0; index < 430; index++) {
      const x = 285 + random() * 950;
      const y = 30 + random() * (world.height - 60);
      const length = 3 + random() * 23;
      context.beginPath();
      context.moveTo(x, y);
      context.quadraticCurveTo(x + length * 0.54, y - 2, x + length, y - 0.5);
      stroke(context, index % 3 === 0 ? '#e9eabb40' : '#b9dfba22', 0.5 + random() * 0.7);
    }
    context.restore();

    trace(context, points);
    stroke(context, '#425b4888', 1.1);

    for (let index = 0; index < points.length; index++) {
      const a = points[index];
      const b = points[(index + 1) % points.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      const normalX = -dy / length;
      const normalY = dx / length;
      for (let offset = 5; offset < length - 7; offset += 8 + random() * 13) {
        const t = offset / length;
        const edgeX = a.x + t * dx;
        const edgeY = a.y + t * dy;
        const fleck = Math.min(length - offset - 2, 3 + random() * 8);
        context.beginPath();
        context.moveTo(edgeX + normalX * 3, edgeY + normalY * 3);
        context.lineTo(edgeX + normalX * 4 + dx / length * fleck, edgeY + normalY * 4 + dy / length * fleck);
        stroke(context, '#f1eac747', 1);
      }
    }
  }

  function drawShoreDetails(context, world, random) {
    const turf = ['#5e784b', '#879658', '#d5d3a0', '#a0a366', '#6b8655', '#a8b774'];
    for (let index = 0; index < 960; index++) {
      const x = random() * world.width;
      const y = random() * world.height;
      const ground = world.sample(x, y);
      if (ground.wet || ground.deep) continue;
      const scale = 0.1 + random() * 0.56;
      if (index % 12 === 0) stone(context, x, y, scale + 0.15, random);
      else tuft(context, x, y, scale, turf[index % turf.length]);
      if (index % 17 === 0) {
        ellipse(context, x + 2, y - 4 * scale, 1.8, 1.6, '#eee0a4');
        ellipse(context, x + 2.4, y - 4 * scale - 0.1, 0.6, 0.6, '#c38654');
      }
    }

    for (let index = 0; index < 310; index++) {
      const x = 300 + random() * 250;
      const y = 150 + random() * 440;
      const ground = world.sample(x, y);
      if (!ground.deep && (ground.terrain === 'gravel' || index % 4 === 0) && ground.terrain !== 'mud') {
        const size = 0.08 + Math.pow(random(), 2.9) * 0.45;
        stone(context, x, y, size, random, Boolean(ground.wet));
      }
    }

    const gravelBars = [[347, 367, 0.63], [379, 387, 0.49], [385, 429, 0.5], [321, 408, 0.8], [329, 418, 0.34]];
    for (const [x, y, scale] of gravelBars) stone(context, x, y, scale, random);

    const trees = [[24, 88, 1.35, 11], [93, 36, 1.48, 79], [149, 100, 1.07, 81],
      [57, 218, 1.07, 91], [8, 191, 1.2, 24], [79, 611, 1.24, 42], [8, 649, 1.69, 33],
      [176, 681, 1.42, 88], [247, 704, 0.96, 45], [1176, 36, 1.19, 95], [1095, 15, 0.92, 455],
      [1184, 686, 1.25, 15], [1114, 735, 1.47, 16]];
    for (const [x, y, scale, seed] of trees) {
      if (!world.sample(x, y).wet) drawCanopy(context, x, y, scale, seed);
    }
  }

  function drawLog(context, obstacle) {
    const { x, y, radius, angle = 0 } = obstacle;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    const shade = context.createRadialGradient(3, 6, 4, 3, 6, radius + 4);
    shade.addColorStop(0, '#182e2d80');
    shade.addColorStop(1, '#182e2d00');
    ellipse(context, 3, 6, radius + 4, radius * 0.7, shade);
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(-radius * 0.88, -3);
    context.bezierCurveTo(-radius * 0.38, 3, radius * 0.38, -2, radius * 0.79, 4);
    stroke(context, '#1b3937', 12);
    stroke(context, '#65503b', 7.5);
    context.beginPath();
    context.moveTo(-radius * 0.86, -5);
    context.bezierCurveTo(-radius * 0.37, 0, radius * 0.39, -4, radius * 0.76, 2);
    stroke(context, '#b39a66', 2.8);
    for (const [base, direction, reach] of [[-10, -1, 17], [2, 1, 18], [9, -1, 13]]) {
      context.beginPath();
      context.moveTo(base, 0);
      context.quadraticCurveTo(base + 4, reach * direction * 0.6, base + 13, reach * direction);
      stroke(context, '#4c4233', 3.8);
      stroke(context, '#917f51', 1.3);
    }
    ellipse(context, -radius * 0.89, -3, 2.7, 4.2, '#c4a56d', -0.12);
    context.restore();
  }

  function makeReeds(world) {
    const random = randomFrom(91412);
    return (world.reeds || []).map(({ x, y, radius }) => {
      const stems = [];
      for (let index = 0; index < 57; index++) {
        const angle = random() * TAU;
        const distance = Math.sqrt(random()) * radius * 0.93;
        stems.push({
          x: x + Math.cos(angle) * distance,
          y: y + Math.sin(angle) * distance * 0.8,
          scale: 0.43 + random() * 0.9,
          seed: random() * TAU,
          foreground: random() > 0.49,
          cattail: index % 6 === 0,
        });
      }
      return { x, y, radius, stems: stems.sort((first, second) => first.y - second.y) };
    });
  }

  function drawReeds(context, groups, time, front) {
    for (const { x, y, radius, stems } of groups) {
      if (!front) {
        ellipse(context, x, y, radius * 1.13, radius * 0.73, '#44684938');
        ellipse(context, x + 1, y + 4, radius * 0.82, radius * 0.52, '#314b3b65');
      }
      for (const stem of stems) {
        if (stem.foreground !== front) continue;
        const wind = Math.sin(time * 1.05 + stem.seed) * 1.6;
        tuft(context, stem.x, stem.y, stem.scale, front ? '#a4aa59' : '#527647', wind);
        if (!stem.cattail) continue;
        const tipX = stem.x + 0.9 * stem.scale + wind * stem.scale;
        const tipY = stem.y - 23 * stem.scale;
        context.beginPath();
        context.moveTo(stem.x, stem.y);
        context.quadraticCurveTo(stem.x + 1, tipY + 7, tipX, tipY);
        stroke(context, front ? '#bdad60' : '#7d8c48', stem.scale * 1.27);
        ellipse(context, tipX, tipY + 2, 1.35 * stem.scale, 4.1 * stem.scale, '#72513c', 0.12);
      }
    }
  }

  function ambientRipples(context, world, time) {
    const random = randomFrom(73319);
    context.save();
    trace(context, world.pond);
    context.clip();
    for (let index = 0; index < 75; index++) {
      const x = 330 + random() * 910;
      const y = random() * world.height;
      const offset = random() * TAU;
      const length = 10 + random() * 30;
      const alpha = (1 + Math.sin(time * 0.8 + offset)) * 0.11;
      const drift = Math.sin(time * 0.48 + offset) * 6;
      context.beginPath();
      context.moveTo(x + drift, y);
      context.bezierCurveTo(x + drift + length * 0.35, y - 2, x + drift + length * 0.55, y + 2, x + drift + length, y - 1);
      stroke(context, `rgba(225,244,219,${alpha})`, 1.1);
    }
    context.restore();
  }

  function drawRipple(context, x, y, radius, opacity, color = '230,246,220', flatter = 0.45) {
    context.beginPath();
    context.ellipse(x, y, radius, radius * flatter, 0, 0, TAU);
    stroke(context, `rgba(${color},${opacity})`, 1.5);
  }

  function drawAim(context, point, time, suggested) {
    if (!point) return;
    const { x, y, valid = true } = point;
    const color = !valid ? '#e6b389' : '#fff2bc';
    context.save();
    context.translate(x, y);
    const radius = suggested ? 14 + Math.sin(time * 2.8) * 2 : 13;
    context.globalAlpha = 0.28;
    ellipse(context, 0, 0, radius + 5, radius + 5, '#2c524c');
    context.globalAlpha = suggested ? 0.78 : 1;
    context.beginPath();
    context.arc(0, 0, radius, 0, TAU);
    if (suggested) context.setLineDash([3, 5]);
    stroke(context, color, 1.55);
    context.setLineDash([]);
    for (let index = 0; index < 4; index++) {
      context.rotate(Math.PI / 2);
      context.beginPath();
      context.moveTo(radius + 3, 0);
      context.lineTo(radius + 8, 0);
      stroke(context, color, 1.45);
    }
    ellipse(context, 0, 0, 2.3, 2.3, color);
    context.restore();
  }

  function callout(context, x, y, label, muted = false) {
    context.save();
    context.font = '600 11px "Microsoft YaHei", sans-serif';
    context.textBaseline = 'middle';
    context.textAlign = 'center';
    const width = context.measureText(label).width + 14;
    context.beginPath();
    context.roundRect(x - width / 2, y - 9, width, 18, 4);
    context.fillStyle = muted ? '#244741af' : '#183d34e0';
    context.fill();
    context.fillStyle = muted ? '#ede8c8' : '#fff3c9';
    context.fillText(label, x, y + 0.5);
    context.restore();
  }

  const bottomLabels = { gravel: '碎石', silt: '泥底', sand: '沙底', vegetation: '草底' };

  function drawCastDepth(context, target, world) {
    if (!target || target.valid === false) return;
    const bed = world.sample(target.x, target.y);
    if (!bed.wet) return;
    const bottom = bottomLabels[bed.bottom] || '水底';
    callout(context, target.x, target.y + 28, `${bed.depth.toFixed(1)} 米 · ${bottom}`);
  }

  function castPoint(motion) {
    if (!motion?.from || !motion?.to) return null;
    if (motion.flight && motion.point) {
      const { x, y, z } = motion.point;
      return { x, y, lift: z * .34, progress: motion.flightProgress, natural: true };
    }
    const progress = clamp(motion.progress ?? 0, 0, 1);
    if (motion.demo && globalThis.FishingSimulation?.demoFlightPoint) {
      const { x, y, z } = globalThis.FishingSimulation.demoFlightPoint(motion);
      return { x, y, lift: z * 0.68, progress };
    }
    const fromHeight = motion.from.z ?? 0;
    const x = motion.from.x + (motion.to.x - motion.from.x) * progress;
    const y = motion.from.y + (motion.to.y - motion.from.y) * progress;
    const lift = (1 - progress) * fromHeight * 0.34 + Math.sin(progress * Math.PI) * 32;
    return { x, y, lift, progress };
  }

  function drawCastFlight(context, flight) {
    if (!flight) return;
    const { x, y, lift, progress } = flight;
    ellipse(context, x + 1, y + 2, 3.6, 1.8, '#21484160');
    ellipse(context, x, y - lift, 3.5, 2.2, '#fff0c6', -0.14);
    ellipse(context, x - 1, y - lift + 0.2, 2.1, 1.6, '#d17149');
    if (!flight.natural && progress > 0.87) drawRipple(context, x, y, 4 + progress * 8, 0.7);
  }

  function drawBobber(context, bobber, bite, time, naturalElapsed = null) {
    const { x, y } = bobber;
    const signal = clamp(bobber.signal ?? (bite ? 0.87 : 0), 0, 1);
    const pulse = bobber.surfacePulse;
    if (naturalElapsed === null) {
      const phase = (time * (0.75 + signal * 2)) % 1;
      drawRipple(context, x, y, 4 + phase * (13 + signal * 14), (1 - phase) * (0.34 + signal * 0.57));
    } else if (pulse) {
      const age = naturalElapsed - pulse.at;
      if (age >= 0 && age < .58) drawRipple(context, pulse.x, pulse.y, 2 + age * (9 + pulse.strength * 12), (1 - age / .58) * pulse.strength);
    }
    const bob = naturalElapsed === null ? Math.sin(time * (4 + signal * 20)) * (0.65 + signal * 1.4) + signal * 7.5
      : (bobber.immersion ?? 0) * 8.2;
    ellipse(context, x, y + 1, 4.3, 2.2, '#204f4d73');
    context.save();
    context.beginPath();
    context.rect(x - 9, y - 17, 18, 18);
    context.clip();
    context.beginPath();
    context.moveTo(x, y + 0.8 + bob);
    context.lineTo(x, y - 8.2 + bob);
    stroke(context, '#f5eed5', 2.8);
    context.beginPath();
    context.moveTo(x, y - 5.2 + bob);
    context.lineTo(x, y - 9.7 + bob);
    stroke(context, '#f08b63', 3.15);
    context.restore();
  }

  function mapFishPose(fish, time, net) {
    const silver = fish.species === 'crucian';
    const size = fish.weight ? clamp(0.58 + Math.cbrt(fish.weight) * (silver ? 0.32 : 0.34), 0.68, 1.38) : 1;
    const hold = fish.hanging || net?.kind === 'air';
    const settled = net?.outcome === 'caught' && net.kind === 'air';
    const x = settled ? net.x : fish.x;
    const y = settled ? net.y : fish.y;
    const z = settled ? Math.max(.1, net.z - 2.8) : hold ? fish.air ?? 0 : 0;
    const angle = settled ? net.yaw : hold ? -Math.PI / 2 + Math.sin(time * 7.5) * .11 : fish.angle ?? 0;
    return { x, y: y - z * .34, angle, size, hold };
  }

  function drawFish(context, fish, time, canNet, caught, net) {
    if (!fish) return;
    const { x, y, depth = 0, angle = 0, mode, species } = fish;
    const silver = species === 'crucian';
    const pose = mapFishPose(fish, time, caught ? net : null);
    const swimmingFast = mode === 'run' || mode === 'reeds';
    const pulse = (time * (swimmingFast ? 2.2 : 1.2)) % 1;
    if (!caught && !pose.hold) {
      drawRipple(context, x, y, 7 + pulse * (swimmingFast ? 32 : 18), (1 - pulse) * 0.56);
      if (swimmingFast) {
        for (let index = 0; index < 5; index++) {
          const wake = (pulse + index * 0.19) % 1;
          const distance = 10 + wake * 37;
          const lateral = 5 + index * 2;
          const side = index % 2 === 0 ? 1 : -1;
          const offsetX = -Math.cos(angle) * distance - Math.sin(angle) * lateral * side;
          const offsetY = -Math.sin(angle) * distance + Math.cos(angle) * lateral * side;
          ellipse(context, x + offsetX, y + offsetY, 2.8 * (1 - wake), 1.4, '#eff7e8b8');
        }
      }
    }
    if (pose.hold) ellipse(context, x, y, 7.4 * pose.size, 3.3 * pose.size, '#294d4d46');
    if (canNet && !pose.hold) drawRipple(context, x, y, 19, 0.9, '246,224,158', 0.63);

    context.save();
    context.translate(pose.x, pose.y - (caught && !pose.hold ? 6 : 0));
    context.rotate(pose.angle);
    context.scale(pose.size * (silver ? 0.9 : 1), pose.size * (silver ? 1.12 : 1));
    context.globalAlpha = caught || canNet || pose.hold ? 1 : clamp(1 - depth * 0.4, 0.22, 0.86);
    const tail = Math.sin(time * (swimmingFast ? 18 : 8)) * 3.1;
    const body = context.createLinearGradient(0, -7, 0, 8);
    body.addColorStop(0, silver ? '#8d9f9c' : caught ? '#c99760' : '#b1ad6e');
    body.addColorStop(1, silver ? '#e2d7b5' : caught ? '#efc892' : '#dbc893');
    ellipse(context, 1, 3, 15, 6.3, '#24464264');
    context.beginPath();
    context.moveTo(-9, 0);
    context.lineTo(-22, -5 + tail);
    context.quadraticCurveTo(-18, 1, -22, 5 + tail);
    context.closePath();
    context.fillStyle = silver ? '#788f91d1' : '#a77f60d1';
    context.fill();
    context.beginPath();
    context.moveTo(15, 0);
    context.bezierCurveTo(8, -8, -3, -7, -13, 0);
    context.bezierCurveTo(-6, 7, 10, 7, 15, 0);
    context.fillStyle = body;
    context.fill();
    context.beginPath();
    context.moveTo(12, -0.6);
    context.quadraticCurveTo(0, -2.8, -10, 0.2);
    stroke(context, '#f0e0a380', 0.7);
    context.beginPath();
    context.moveTo(-3, 3);
    context.quadraticCurveTo(-4, 8, 3, 4);
    context.fillStyle = '#b18762';
    context.fill();
    ellipse(context, 10, -1.1, 1.3, 1.16, '#454d35');
    context.restore();
  }

  function drawNet(context, player, fish, caught, motion) {
    const angle = Math.atan2(fish.y - player.y, fish.x - player.x);
    const range = Math.max(0, Math.hypot(fish.x - player.x, fish.y - player.y) - (caught ? 0 : 7));
    const head = motion && Number.isFinite(motion.x) && Number.isFinite(motion.y)
      ? motion : { x: player.x + Math.cos(angle) * range, y: player.y + Math.sin(angle) * range };
    const center = { x: head.x, y: head.y - (head.kind === 'air' ? head.z * .34 : 0) };
    const open = caught || Boolean(motion);
    context.save();
    context.globalAlpha = open ? 1 : 0.55;
    context.beginPath();
    context.moveTo(player.x + 4, player.y - 16);
    context.lineTo(center.x - Math.cos(angle) * 12, center.y - Math.sin(angle) * 12);
    stroke(context, '#564e35', 4.5);
    stroke(context, '#cdbb86', 2.5);
    context.translate(center.x, center.y);
    context.rotate(angle);
    context.beginPath();
    context.ellipse(0, 0, 17, 12, 0, 0, TAU);
    context.fillStyle = '#c9d6b246';
    context.fill();
    stroke(context, '#f1ddb0', 2.2);
    context.clip();
    for (let line = -21; line < 21; line += 4.8) {
      context.beginPath();
      context.moveTo(-19, line);
      context.lineTo(19, line + 13);
      context.moveTo(-19, line);
      context.lineTo(19, line - 13);
      stroke(context, '#edf4cf84', 0.55);
    }
    context.restore();
    if (motion && !caught && motion.kind !== 'air') {
      const progress = clamp(motion.progress ?? 0, 0, 1);
      drawRipple(context, center.x, center.y, 10 + progress * 17, 0.65 * (1 - progress));
    }
  }

  function drawPlayer(context, player, yaw, time, walking) {
    const { x, y, bracing, slipping, wet, resting } = player;
    const balance = clamp(player.balance ?? 1, 0, 1);
    const lean = slipping ? Math.cos(yaw) * (6 + 4 * (1 - balance)) : bracing ? -Math.cos(yaw) * 3 : 0;
    const stance = bracing ? 8.5 : 4.7;
    const facing = Math.cos(yaw) >= 0 ? 1 : -1;
    const stride = walking && !slipping && !bracing && !resting ? Math.sin(time * 15) * 3.3 : 0;
    const slipBeat = slipping ? 2.2 * Math.sin(time * 13) : 0;
    const leftFoot = -stance + stride * 0.7 + slipBeat;
    const rightFoot = stance - stride * 0.7 - slipBeat;
    context.save();
    context.translate(x, y);
    ellipse(context, 3, 1, 15, 5.2, '#233c3247', -0.04);
    if (wet || slipping) {
      const phase = (time * (slipping ? 2.3 : 0.95)) % 1;
      drawRipple(context, 0, 0, 9 + phase * 16, (1 - phase) * 0.61);
    }
    if (slipping) {
      drawRipple(context, -facing * 5 - slipBeat, 4, 11 + (time * 14) % 8, 0.62, '249,222,157');
    }
    if (resting) {
      ellipse(context, -facing * 2, -3.5, 9, 3.4, '#695340');
      context.scale(1, 0.77);
    }

    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(-4 + lean, -10);
    context.lineTo(leftFoot, -0.6 + stride);
    context.moveTo(4 + lean, -10);
    context.lineTo(rightFoot, -0.6 - stride);
    stroke(context, '#273d3c', 5.1);
    context.beginPath();
    context.moveTo(leftFoot, stride);
    context.lineTo(leftFoot + facing * 2.8, stride + 0.7);
    context.moveTo(rightFoot, -stride);
    context.lineTo(rightFoot + facing * 2.8, -stride + 0.7);
    stroke(context, wet ? '#354e46' : '#463d30', 4.7);

    const coat = context.createLinearGradient(-7, -23, 8, -8);
    coat.addColorStop(0, '#94ada0');
    coat.addColorStop(0.5, '#5d837d');
    coat.addColorStop(1, '#325a5b');
    context.beginPath();
    context.moveTo(lean - 4, -26);
    context.quadraticCurveTo(lean - 8, -22, lean - 7.5, -16);
    context.lineTo(lean - 6, -9);
    context.quadraticCurveTo(lean + 1, -8, lean + 7, -11);
    context.lineTo(lean + 7, -23);
    context.quadraticCurveTo(lean + 2, -27, lean - 4, -26);
    context.fillStyle = coat;
    context.fill();
    stroke(context, '#315856', 0.9);
    context.beginPath();
    context.moveTo(lean - facing * 2, -23);
    context.lineTo(lean + facing * 2, -11);
    stroke(context, '#e5c791b9', 1.2);
    ellipse(context, lean + (facing * -5), -17, 3.9, 6.2, '#8a7554', -0.16 * facing);

    context.beginPath();
    context.moveTo(lean + facing * 4, -22);
    context.quadraticCurveTo(lean + facing * 8, -16, facing * 10, -18);
    stroke(context, '#527674', 4.5);
    ellipse(context, facing * 10, -18, 2.9, 2.7, '#ceab86');
    ellipse(context, lean + facing * 0.8, -29.4, 5.4, 6, '#b79372');
    ellipse(context, lean + facing * 1.6, -31.6, 8.4, 3.6, '#735c3b', 0.08);
    ellipse(context, lean + facing, -33.2, 7.3, 3.4, '#d0ae73', 0.09);
    ellipse(context, lean - facing * 0.4, -34.8, 4.8, 3.9, '#d9ba83');
    context.beginPath();
    context.moveTo(lean - facing * 3.5, -33.1);
    context.quadraticCurveTo(lean, -31.7, lean + facing * 4, -33.2);
    stroke(context, '#997b52', 0.9);
    context.restore();
  }

  function drawTackle(context, state, time) {
    const { player, rod, fish, bobber, phase } = state;
    if (!rod?.tip || !player) return;
    const flight = phase === 'casting' ? castPoint(state.castMotion) : null;
    const suspended = phase === 'fight' && fish?.hanging ? mapFishPose(fish, time) : null;
    const jawDistance = suspended ? suspended.size * (fish.species === 'crucian' ? 13.5 : 15) : 0;
    const raisedEnd = suspended ? { x: suspended.x + Math.cos(suspended.angle) * jawDistance,
      y: suspended.y + Math.sin(suspended.angle) * jawDistance } : null;
    const end = flight ? { x: flight.x, y: flight.y - flight.lift } : phase === 'fight' ? raisedEnd ?? fish : bobber;
    const x = rod.tip.x;
    const y = rod.tip.y - (rod.tip.z ?? 0) * 0.34;
    const tension = state.line?.tension || 0;
    const bend = clamp(rod.bend || 0, 0, 1);
    const handle = { x: player.x + (Math.cos(rod.yaw) >= 0 ? 10 : -10), y: player.y - (player.resting ? 14 : 18) };
    const baseLength = Math.max(1, Math.hypot(x - handle.x, y - handle.y));
    const flex = 2 + bend * 32;
    const direction = (end && ((x - handle.x) * (end.y - y) - (y - handle.y) * (end.x - x) >= 0)) ? 1 : -1;
    const controlX = (x + handle.x) * 0.5 + (y - handle.y) / baseLength * flex * direction;
    const controlY = (y + handle.y) * 0.5 - (x - handle.x) / baseLength * flex * direction;

    if (end) {
      const contact = state.line?.contact;
      context.beginPath();
      context.moveTo(x, y);
      if (contact) context.lineTo(contact.x, contact.y - (suspended ? (contact.z ?? 0) * .34 : 0));
      if (tension > 0.09 || contact || flight) context.lineTo(end.x, end.y);
      else context.quadraticCurveTo((x + end.x) * 0.53, (y + end.y) * 0.5 + 15, end.x, end.y);
      stroke(context, '#244b493d', 2.2);
      stroke(context, tension > 0.87 ? '#f5c293' : '#fff1c7d8', tension > 0.6 ? 1.6 : 1.1);
      if (contact) ellipse(context, contact.x, contact.y - (suspended ? (contact.z ?? 0) * .34 : 0), 3.3, 2.6, '#f8cd8e');
    }

    context.save();
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(handle.x, handle.y);
    context.quadraticCurveTo(controlX, controlY, x, y);
    stroke(context, '#333e35aa', 3.6);
    stroke(context, tension > 0.87 ? '#e7a270' : '#c1b180', 2.15);
    context.beginPath();
    context.moveTo(handle.x, handle.y);
    context.lineTo(handle.x + (controlX - handle.x) * 0.26, handle.y + (controlY - handle.y) * 0.26);
    stroke(context, '#64543c', 4.3);
    ellipse(context, x, y, 2.1, 2.1, tension > 0.87 ? '#f0b174' : '#ecdda1');
    context.restore();
    drawCastFlight(context, flight);
  }

  function drawSplash(context, x, y, age) {
    const fade = 1 - clamp(age / 1.4, 0, 1);
    if (fade <= 0) return;
    for (let ring = 0; ring < 3; ring++) {
      drawRipple(context, x, y, 9 + age * 30 + ring * 8, fade * (0.74 - ring * 0.17));
    }
    for (let index = 0; index < 11; index++) {
      const angle = index * 2.3;
      const radius = (12 + index % 4 * 5) * (0.45 + age);
      const dx = Math.cos(angle) * radius;
      const dy = Math.sin(angle) * radius * 0.6 - Math.sin(age * 2.6) * (6 + index % 3 * 3);
      ellipse(context, x + dx, y + dy, 1.3 + fade * 1.7, 1, `rgba(235,249,222,${fade})`);
    }
  }

  class Renderer {
    constructor(canvas, world) {
      this.canvas = canvas;
      this.world = world;
      this.context = canvas.getContext('2d', { alpha: false });
      this.reeds = makeReeds(world);
      this.phase = 'ready';
      this.previousPlayer = null;
      this.splash = null;
      this.viewName = null;
      this.viewport = { x: 0, y: 0, width: world.width, height: world.height };
      this.lastViewTime = 0;
      const landscape = canvas.ownerDocument.createElement('canvas');
      const resolution = 1.65;
      landscape.width = Math.round(world.width * resolution);
      landscape.height = Math.round(world.height * resolution);
      const paint = landscape.getContext('2d', { alpha: false });
      paint.scale(landscape.width / world.width, landscape.height / world.height);
      const random = randomFrom(222771);
      drawLand(paint, world, random);
      drawPond(paint, world, random);
      drawShoreDetails(paint, world, random);
      for (const log of world.snags || []) drawLog(paint, log);
      this.landscape = landscape;
    }

    screenToWorld(u, v) {
      const { x, y, width, height } = this.viewport;
      return { x: x + u * width, y: y + v * height };
    }

    worldToScreen(x, y) {
      const viewport = this.viewport;
      return { u: (x - viewport.x) / viewport.width, v: (y - viewport.y) / viewport.height };
    }

    followPlayer(state, view, time, reducedMotion) {
      const { world } = this;
      const zoom = view === 'map' ? 1 : 1.64;
      const width = world.width / zoom;
      const height = world.height / zoom;
      const player = state.player ?? world.starts.shore;
      const x = clamp(player.x - width * 0.42, 0, world.width - width);
      const y = clamp(player.y - height * 0.57, 0, world.height - height);
      const jump = state.scenario !== this.viewScenario || view !== this.viewName;
      const elapsed = clamp(time - this.lastViewTime, 0, 0.1);
      const follow = jump || reducedMotion ? 1 : 1 - Math.exp(-8 * elapsed);
      this.viewport = {
        width, height,
        x: this.viewport.x + (x - this.viewport.x) * follow,
        y: this.viewport.y + (y - this.viewport.y) * follow,
      };
      this.viewName = view;
      this.viewScenario = state.scenario;
      this.lastViewTime = time;
    }

    render(state, { aim, preview, time = 0, reducedMotion = false, showGuide = true, view = 'near' } = {}) {
      const { canvas, context, world } = this;
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
      const width = Math.round((rect.width || world.width) * ratio);
      const height = Math.round((rect.height || world.height) * ratio);
      if (width !== canvas.width || height !== canvas.height) {
        canvas.width = width;
        canvas.height = height;
      }
      this.followPlayer(state, view, time, reducedMotion);
      const viewport = this.viewport;
      const scaleX = width / viewport.width;
      const scaleY = height / viewport.height;
      context.setTransform(scaleX, 0, 0, scaleY, -viewport.x * scaleX, -viewport.y * scaleY);
      context.drawImage(this.landscape, 0, 0, world.width, world.height);
      const motion = reducedMotion ? 0 : time;
      ambientRipples(context, world, motion);
      drawReeds(context, this.reeds, motion, false);

      if (showGuide && (view === 'map' || state.phase === 'ready')) {
        for (const zone of world.zones || []) {
          const distantTarget = !aim || Math.hypot(zone.x - aim.x, zone.y - aim.y) > 58;
          const clearOfPlayer = state.player && Math.hypot(zone.x - state.player.x, zone.y - state.player.y) > 49;
          if (view === 'map' || (distantTarget && clearOfPlayer)) callout(context, zone.x, zone.y, zone.name, true);
        }
      }

      if (state.phase === 'ready') {
        const suggested = world.suggestedCast?.[state.scenario];
        const target = preview || aim || (showGuide ? suggested : null);
        drawAim(context, target, motion, target === suggested || !aim);
        if (showGuide) drawCastDepth(context, target, world);
      }
      if (state.bobber && (state.phase === 'waiting' || state.phase === 'bite')) {
        drawBobber(context, state.bobber, state.phase === 'bite', motion,
          state.mode === 'pond' && !state.comparison ? state.elapsed : null);
      }
      for (const impact of state.surfaceImpacts ?? []) {
        const age = state.elapsed - impact.at;
        if (!['cast-entry', 'net-entry', 'fish-release'].includes(impact.kind) || age < 0 || age > .76) continue;
        const spread = reducedMotion ? .24 : age;
        drawRipple(context, impact.x, impact.y, 2 + spread * 13, (1 - age / .76) * (.3 + impact.intensity));
      }
      if (['fight', 'caught'].includes(state.phase)) {
        const landedNet = state.netFinish?.kind === 'air' ? state.netFinish : null;
        if (state.fish && (state.canNet || state.netMotion || state.phase === 'caught')) {
          drawNet(context, state.player, state.fish, state.phase === 'caught', state.netMotion ?? landedNet);
        }
        drawFish(context, state.fish, motion, state.canNet, state.phase === 'caught', landedNet);
      }

      if (state.player && state.phase !== 'fallen') {
        const { x, y } = state.player;
        const walking = state.player.walkSpeed > 4 ||
          (this.previousPlayer && Math.hypot(x - this.previousPlayer.x, y - this.previousPlayer.y) > 0.2);
        drawPlayer(context, state.player, state.rod?.yaw || 0, motion, walking);
        this.previousPlayer = { x, y };
      }
      if (state.phase !== 'fallen') drawTackle(context, state, motion);
      drawReeds(context, this.reeds, motion, true);

      if (state.phase !== this.phase) {
        if (state.phase === 'fallen' && state.player) {
          this.splash = { x: state.player.x, y: state.player.y, start: time };
        }
        if (state.phase === 'ready') this.splash = null;
        this.phase = state.phase;
      }
      if (state.phase === 'fallen' && this.splash) {
        const age = reducedMotion ? 0.25 : time - this.splash.start;
        drawSplash(context, this.splash.x, this.splash.y, age);
      }
    }
  }

  globalThis.FishingScene = { Renderer };
})();

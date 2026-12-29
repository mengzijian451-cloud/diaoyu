(() => {
  'use strict';

  const planes = new WeakMap();
  const softwareRenderer = /swiftshader|llvmpipe|softpipe|software rasterizer|basic render driver|\bwarp\b|gdi generic/i;
  const reflectedHorizon = [151, 174, 164];
  const reflectedZenith = [91, 127, 133];
  const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

  const surfaceFragmentSource = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;

uniform sampler2D colors;
uniform usampler2D depths;
uniform ivec2 atlasSize;
uniform vec2 worldScale;
uniform vec2 rasterSize;
uniform vec2 screenScale;
uniform float centerHeight;
uniform vec3 eye;
uniform vec2 forward;
uniform vec2 pitch;
uniform float cloud;
uniform float clarity;
uniform float sunward;
uniform bool detailedShore;
uniform bool tides;
uniform vec3 haze;
uniform vec3 waterHaze;
uniform vec3 land;
uniform vec3 deep;
uniform vec3 reflectedHorizon;
uniform vec3 reflectedZenith;

out vec4 pixel;

bool inside(vec2 point) {
  return all(greaterThanEqual(point, vec2(0.0))) && all(lessThan(point, vec2(atlasSize)));
}

vec3 bedColor(vec2 point, float distanceToSurface) {
  if (distanceToSurface >= 233.0 || any(lessThan(point, vec2(0.5)))
    || any(greaterThanEqual(point, vec2(atlasSize) - 0.5))) {
    return texelFetch(colors, ivec2(point), 0).rgb * 255.0;
  }
  vec2 samplePosition = point - 0.5;
  ivec2 cell = ivec2(samplePosition);
  vec2 fraction = fract(samplePosition);
  vec3 north = mix(texelFetch(colors, cell, 0).rgb, texelFetch(colors, cell + ivec2(1, 0), 0).rgb, fraction.x);
  vec3 south = mix(texelFetch(colors, cell + ivec2(0, 1), 0).rgb, texelFetch(colors, cell + ivec2(1, 1), 0).rgb, fraction.x);
  return mix(north, south, fraction.y) * 255.0;
}

void main() {
  float across = (gl_FragCoord.x - rasterSize.x * 0.5) * screenScale.x;
  float vertical = centerHeight - (rasterSize.y - gl_FragCoord.y) * screenScale.y;
  float rise = pitch.x + vertical * pitch.y;
  if (rise >= -0.001) {
    pixel = vec4(0.0);
    return;
  }
  float distanceToSurface = -eye.z / rise;
  if (distanceToSurface > 4400.0) {
    pixel = vec4(0.0);
    return;
  }

  float forwardFraction = pitch.y - vertical * pitch.x;
  vec2 ray = forward * forwardFraction + vec2(-forward.y, forward.x) * across;
  vec2 position = (eye.xy + ray * distanceToSurface) / worldScale.x;
  float fog = clamp((distanceToSurface - 110.0) / (1510.0 - cloud * 450.0), 0.0, 0.95);
  float reflection = clamp((distanceToSurface - 28.0) / 860.0, 0.0, 0.37);
  float groundGain = 1.0 - fog;
  float waterGain = 1.0 - max(fog * 0.76, reflection);

  if (!inside(position)) {
    bool ocean = tides && position.x >= 512.0 / worldScale.x;
    vec3 farColor = mix(ocean ? waterHaze : haze, ocean ? deep : land, ocean ? waterGain : groundGain);
    pixel = vec4(farColor / 255.0, 1.0);
    return;
  }

  ivec2 cell = ivec2(position);
  bool water = texelFetch(colors, cell, 0).a > 0.0;
  vec3 color;
  if (water) {
    float depth = float(texelFetch(depths, cell, 0).r) / 256.0;
    if (depth > 0.04 && depth < 1.38 && distanceToSurface < 245.0) {
      float fade = clamp((1.38 - depth) / 0.36, 0.0, 1.0) * clamp((233.0 - distanceToSurface) / 55.0, 0.0, 1.0);
      float belowSurface = depth * worldScale.y / worldScale.x * fade;
      float bend = 0.75 / sqrt(rise * rise + 0.4375 * (forwardFraction * forwardFraction + across * across));
      vec2 refracted = position + ray * belowSurface * bend;
      if (inside(refracted) && texelFetch(depths, ivec2(refracted), 0).r > 0u) position = refracted;
    }
    float incidence = clamp(-rise / sqrt(1.0 + vertical * vertical), 0.0, 1.0);
    float fresnel = detailedShore ? 0.022 + 0.67 * pow(1.0 - incidence, 5.0) : 0.0;
    vec3 reflected = mix(reflectedHorizon, reflectedZenith, incidence);
    reflected += sunward * vec3(31.0 - incidence * 20.0, 7.0, -16.0 + incidence * 9.0);
    reflected += cloud * vec3(-14.0, -10.0, 2.0);
    float throughWeight = 1.0 - fresnel;
    float waterDepthGain = waterGain * throughWeight * clarity;
    color = bedColor(position, distanceToSurface) * waterDepthGain +
      waterHaze * (throughWeight - waterDepthGain) + reflected * fresnel;
  } else {
    color = bedColor(position, distanceToSurface) * groundGain + haze * fog - cloud * vec3(12.0, 8.0, 3.0);
  }
  pixel = vec4(color / 255.0, 1.0);
}`;

  const underwaterFragmentSource = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;

uniform sampler2D colors;
uniform usampler2D depths;
uniform ivec2 atlasSize;
uniform vec2 worldScale;
uniform vec2 rasterSize;
uniform vec2 screenScale;
uniform float centerHeight;
uniform vec3 eye;
uniform vec2 forward;
uniform vec2 pitch;
uniform vec3 water;
uniform vec3 shallow;
uniform float visibility;
uniform float extinction;
uniform float daylight;
uniform float bluePigment;
uniform float time;

out vec4 pixel;

bool inside(vec2 point) {
  return all(greaterThanEqual(point, vec2(0.0))) && all(lessThan(point, vec2(atlasSize)));
}

float depthAt(ivec2 cell) {
  return float(texelFetch(depths, cell, 0).r);
}

vec2 samplePosition(vec2 point) {
  return clamp(point - 0.5, vec2(0.0), vec2(atlasSize) - 1.001);
}

float smoothedDepth(vec2 point) {
  vec2 samplePoint = samplePosition(point);
  ivec2 cell = ivec2(samplePoint);
  vec2 fraction = fract(samplePoint);
  float north = mix(depthAt(cell), depthAt(cell + ivec2(1, 0)), fraction.x);
  float south = mix(depthAt(cell + ivec2(0, 1)), depthAt(cell + ivec2(1, 1)), fraction.x);
  return mix(north, south, fraction.y);
}

vec3 bedColor(vec2 point) {
  vec2 samplePoint = samplePosition(point);
  ivec2 cell = ivec2(samplePoint);
  vec2 fraction = fract(samplePoint);
  vec3 north = mix(texelFetch(colors, cell, 0).rgb, texelFetch(colors, cell + ivec2(1, 0), 0).rgb, fraction.x);
  vec3 south = mix(texelFetch(colors, cell + ivec2(0, 1), 0).rgb, texelFetch(colors, cell + ivec2(1, 1), 0).rgb, fraction.x);
  return mix(north, south, fraction.y) * 255.0;
}

void main() {
  float across = (gl_FragCoord.x - rasterSize.x * 0.5) * screenScale.x;
  float vertical = centerHeight - (rasterSize.y - gl_FragCoord.y) * screenScale.y;
  float rise = pitch.x + vertical * pitch.y;
  float forwardFraction = pitch.y - vertical * pitch.x;
  vec2 ray = (forward * forwardFraction + vec2(-forward.y, forward.x) * across) / worldScale.x;
  vec2 origin = eye.xy / worldScale.x;
  float waterSurface = rise > 0.001 ? -eye.z / rise : visibility + 1.0;
  float rayEnd = min(waterSurface, visibility);
  float depthScale = worldScale.y / 256.0;

  // Match the Canvas ray distances and stop on the first bank or bed sample.
  float previous = 0.0;
  float stepDistance = 5.0;
  float hit = min(stepDistance, rayEnd);
  bool hitBed = false;
  for (int step = 0; step < 24; step++) {
    if (hit > rayEnd) break;
    vec2 position = origin + ray * hit;
    if (!inside(position)) break;
    if (eye.z + rise * hit <= -depthAt(ivec2(position)) * depthScale) {
      hitBed = true;
      break;
    }
    previous = hit;
    stepDistance += 5.0 + stepDistance * 0.105;
    hit = stepDistance;
  }

  vec3 color;
  if (hitBed) {
    bool closeBed = hit < 62.0;
    if (closeBed) hit = min(rayEnd, hit + worldScale.x * 0.7);
    for (int split = 0; split < 3; split++) {
      if (closeBed && split == 2) break;
      float edge = (hit + previous) * 0.5;
      vec2 position = origin + ray * edge;
      float depth = closeBed ? smoothedDepth(position)
        : depthAt(clamp(ivec2(position), ivec2(0), atlasSize - 1));
      if (eye.z + rise * edge > -depth * depthScale) previous = edge;
      else hit = edge;
    }
    vec2 position = origin + ray * hit;
    float ripple = sin(dot(position, vec2(0.47, 0.28)) + time * 1.7) * cos(position.y * 0.42 - time * 1.24);
    float pores = hit < 100.0 ? sin(dot(position, vec2(7.1, 4.17))) *
      cos(dot(position, vec2(-1.61, 7.6))) * (1.0 - hit / 100.0) : 0.0;
    float light = (0.77 + pow(max(0.0, ripple), 4.0) * 0.40 * daylight + pores * 0.053) * daylight;
    color = mix(water, bedColor(position) * vec3(0.87, 1.08, bluePigment) * light, exp(-hit * extinction));
  } else if (waterSurface <= visibility) {
    vec2 position = origin + ray * waterSurface;
    float normal = rise / length(vec3(forwardFraction, across, rise));
    float wave = sin(position.x * 0.38 + sin(position.y * 0.35 + time) * 1.1 + time * 1.7);
    float waveCross = cos(dot(position, vec2(0.41, 0.55)) - time * 1.2);
    float window = clamp((normal - 0.62 + 0.075 * wave) * 6.0, 0.0, 1.0);
    float glint = (0.52 + wave * waveCross * 0.39 + pow(max(0.0, wave), 7.0) * 0.28) * daylight;
    color = mix(water, shallow * glint + window * vec3(70.0, 89.0, 93.0), exp(-waterSurface * extinction * 0.68));
  } else {
    float haze = clamp(0.45 + rise * 0.92, 0.0, 1.0) * 0.15 * daylight;
    color = mix(water, shallow, haze);
  }
  pixel = vec4(roundEven(clamp(color, 0.0, 255.0)) / 255.0, 1.0);
}`;

  const sharedUniforms = ['colors', 'depths', 'atlasSize', 'worldScale', 'rasterSize', 'screenScale', 'centerHeight',
    'eye', 'forward', 'pitch'];

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    const error = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(error || 'Unable to compile the terrain shader.');
  }

  function makeProgram(gl, source) {
    const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
    let fragment;
    let program;
    try {
      fragment = compile(gl, gl.FRAGMENT_SHADER, source);
      program = gl.createProgram();
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
      const error = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(error || 'Unable to link the terrain shaders.');
    } finally {
      gl.deleteShader(vertex);
      if (fragment) gl.deleteShader(fragment);
    }
  }

  function makePass(gl, source, names, colorUnit) {
    const program = makeProgram(gl, source);
    gl.useProgram(program);
    const uniforms = Object.fromEntries([...sharedUniforms, ...names].map((name) => [name, gl.getUniformLocation(program, name)]));
    gl.uniform1i(uniforms.colors, colorUnit);
    gl.uniform1i(uniforms.depths, 1);
    return { program, uniforms };
  }

  function texture(gl, unit) {
    const image = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return image;
  }

  function rendererName(gl) {
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? '';
  }

  class TerrainPlane {
    constructor(canvas, gl, renderer) {
      this.canvas = canvas;
      this.gl = gl;
      this.ready = true;
      this.revision = 0;
      this.renderer = renderer;
      this.software = softwareRenderer.test(this.renderer);
      this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      this.maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        if (this.ready) this.invalidate();
      });
      canvas.addEventListener('webglcontextrestored', () => { this.ready = true; });
    }

    get available() {
      if (this.ready && this.gl.isContextLost()) this.invalidate();
      return this.ready;
    }

    invalidate(error) {
      const gl = this.gl;
      if (error && !gl.isContextLost()) {
        gl.useProgram(null);
        if (this.surfacePass) gl.deleteProgram(this.surfacePass.program);
        if (this.underwaterPass) gl.deleteProgram(this.underwaterPass.program);
        if (this.colorTexture) gl.deleteTexture(this.colorTexture);
        if (this.depthTexture) gl.deleteTexture(this.depthTexture);
        if (this.bedTexture) gl.deleteTexture(this.bedTexture);
      }
      this.ready = false;
      this.error = error?.message;
      this.surfacePass = null;
      this.underwaterPass = null;
      this.underwaterError = null;
      this.colorTexture = null;
      this.depthTexture = null;
      this.bedTexture = null;
      this.atlas = null;
      this.bedAtlas = null;
      this.revision++;
    }

    ensureTextures() {
      const gl = this.gl;
      this.colorTexture = texture(gl, 0);
      this.depthTexture = texture(gl, 1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.disable(gl.DITHER);
    }

    uploadAtlas(atlas) {
      const gl = this.gl;
      const { columns, rows, texels, bedDepths } = atlas;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.colorTexture);
      const bytes = new Uint8Array(texels.buffer, texels.byteOffset, texels.byteLength);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.depthTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, columns, rows, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, bedDepths);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Unable to upload the terrain atlas.');
      this.atlas = atlas;
    }

    uploadBed(atlas) {
      const gl = this.gl;
      const { columns, rows, bedColors } = atlas;
      const bytes = new Uint8Array(bedColors.buffer, bedColors.byteOffset, bedColors.byteLength);
      if (!this.bedTexture) this.bedTexture = texture(gl, 2);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.bedTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, columns, rows, 0, gl.RGB, gl.UNSIGNED_BYTE, bytes);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Unable to upload the underwater colors.');
      this.bedAtlas = atlas;
    }

    fits(atlas, { width, height }) {
      return this.available && width <= this.maxViewport[0] && height <= this.maxViewport[1] &&
        atlas.columns <= this.maxTextureSize && atlas.rows <= this.maxTextureSize;
    }

    setView(pass, atlas, { width, height }, camera) {
      const { canvas, gl } = this;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      if (!this.colorTexture) this.ensureTextures();
      if (this.atlas !== atlas) this.uploadAtlas(atlas);
      gl.useProgram(pass.program);
      const u = pass.uniforms;
      gl.viewport(0, 0, width, height);
      gl.uniform2i(u.atlasSize, atlas.columns, atlas.rows);
      gl.uniform2f(u.worldScale, atlas.step ?? 2.6, atlas.depthScale ?? 23);
      gl.uniform2f(u.rasterSize, width, height);
      gl.uniform2f(u.screenScale, camera.width / (camera.focal * width), camera.height / (camera.focal * height));
      gl.uniform1f(u.centerHeight, camera.cy / camera.focal);
      gl.uniform3f(u.eye, camera.x, camera.y, camera.z);
      gl.uniform2f(u.forward, camera.forwardX, camera.forwardY);
      gl.uniform2f(u.pitch, camera.sinPitch, camera.cosPitch);
      return u;
    }

    render(atlas, raster, camera, climate = atlas.climate) {
      const { gl } = this;
      if (!this.fits(atlas, raster)) return null;

      try {
        this.surfacePass ??= makePass(gl, surfaceFragmentSource, [
          'cloud', 'clarity', 'sunward', 'detailedShore', 'tides', 'haze', 'waterHaze', 'land', 'deep',
          'reflectedHorizon', 'reflectedZenith',
        ], 0);
        const u = this.setView(this.surfacePass, atlas, raster, camera);
        const cloud = climate.cloud ?? 0;
        const sunward = Math.max(0, Math.cos(climate.sunAngle - camera.yaw)) ** 7 * (1 - cloud);
        gl.uniform1f(u.cloud, cloud);
        gl.uniform1f(u.clarity, climate.clarityScale ?? 1);
        gl.uniform1f(u.sunward, sunward);
        gl.uniform1i(u.detailedShore, Boolean(climate.detailedShore));
        gl.uniform1i(u.tides, Boolean(climate.tides));
        gl.uniform3fv(u.haze, climate.haze);
        gl.uniform3fv(u.waterHaze, climate.waterHaze);
        gl.uniform3fv(u.land, climate.land);
        gl.uniform3fv(u.deep, climate.deep);
        gl.uniform3fv(u.reflectedHorizon, climate.reflectedHorizon ?? reflectedHorizon);
        gl.uniform3fv(u.reflectedZenith, climate.reflectedZenith ?? reflectedZenith);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.revision++;
        return this.canvas;
      } catch (error) {
        this.invalidate(error);
        return null;
      }
    }

    prepareUnderwater(atlas) {
      if (!this.available || this.underwaterError || !atlas.bedColors ||
        atlas.columns > this.maxTextureSize || atlas.rows > this.maxTextureSize) return false;
      if (this.underwaterPass && this.bedAtlas === atlas) return true;
      const { gl } = this;
      try {
        if (!this.colorTexture) this.ensureTextures();
        this.underwaterPass ??= makePass(gl, underwaterFragmentSource, [
          'water', 'shallow', 'visibility', 'extinction', 'daylight', 'bluePigment', 'time',
        ], 2);
        if (this.bedAtlas !== atlas) this.uploadBed(atlas);
        return true;
      } catch (error) {
        this.underwaterError = error.message;
        if (!gl.isContextLost()) {
          if (this.underwaterPass) gl.deleteProgram(this.underwaterPass.program);
          if (this.bedTexture) gl.deleteTexture(this.bedTexture);
        }
        this.underwaterPass = null;
        this.bedTexture = null;
        this.bedAtlas = null;
        return false;
      }
    }

    renderUnderwater(atlas, raster, camera, time, climate = atlas.climate) {
      if (!this.fits(atlas, raster) || !this.prepareUnderwater(atlas)) return null;
      const { gl } = this;
      try {
        const u = this.setView(this.underwaterPass, atlas, raster, camera);
        const { clarity, deep, shallow, tides } = climate;
        const eyeDepth = -camera.z / (atlas.depthScale ?? 23);
        const daylight = Math.exp(-eyeDepth * (0.17 + (1 - clarity) * 0.25)) * (climate.underwaterLight ?? 1);
        gl.uniform3f(u.water, deep[0] * 0.83, deep[1] * (0.50 + daylight * 0.31), deep[2] * (0.56 + daylight * 0.28));
        gl.uniform3fv(u.shallow, shallow);
        gl.uniform1f(u.visibility, 127 + clarity * 177);
        gl.uniform1f(u.extinction, 0.0046 + (1 - clarity) * 0.006);
        gl.uniform1f(u.daylight, daylight);
        gl.uniform1f(u.bluePigment, tides ? 1.32 : 1.02);
        gl.uniform1f(u.time, time % (100 * Math.PI));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.revision++;
        return this.canvas;
      } catch (error) {
        this.invalidate(error);
        return null;
      }
    }
  }

  function get(document, { allowSoftware = false } = {}) {
    if (!planes.has(document) || (allowSoftware && planes.get(document) === false)) {
      let plane = null;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const gl = canvas.getContext('webgl2', {
          alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true,
          antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
        });
        if (gl) {
          const renderer = rendererName(gl);
          if (!allowSoftware && softwareRenderer.test(renderer)) {
            gl.getExtension('WEBGL_lose_context')?.loseContext();
            plane = false;
          } else {
            plane = new TerrainPlane(canvas, gl, renderer);
          }
        }
      } catch { /* The game can draw the same terrain through Canvas2D. */ }
      planes.set(document, plane);
    }
    const plane = planes.get(document);
    return plane?.available && (allowSoftware || !plane.software) ? plane : null;
  }

  globalThis.FishingTerrainPlaneGL = { get };
})();

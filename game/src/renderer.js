// The WebGL renderer: one lit, fogged, flat-colour pipeline for the whole
// world, plus a gradient sky dome with a dawn sun. No textures anywhere —
// every surface is a vertex colour, so the game loads nothing but its scripts.

import { PALETTE } from './config.js';
import { mat4Multiply } from './math.js';

const VERT = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uMvp;
uniform mat4 uModel;
uniform vec3 uSunDir;
varying vec3 vColor;
varying float vLight;
varying float vDist;
void main() {
  vec3 normal = normalize(mat3(uModel) * aNormal);
  vLight = max(dot(normal, uSunDir), 0.0);
  vColor = aColor;
  vec4 view = uMvp * vec4(aPosition, 1.0);
  vDist = -view.z;
  gl_Position = view;
}
`;

const FRAG = `
precision mediump float;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uEmissive;
uniform float uAlpha;
varying vec3 vColor;
varying float vLight;
varying float vDist;
void main() {
  vec3 lit = vColor * (uAmbient + uSunColor * vLight) + vColor * uEmissive;
  float fog = smoothstep(uFogNear, uFogFar, vDist);
  vec3 colour = mix(lit, uFogColor, fog);
  gl_FragColor = vec4(colour, uAlpha);
}
`;

const SKY_VERT = `
attribute vec3 aPosition;
uniform mat4 uMvp;
varying vec3 vDir;
void main() {
  vDir = aPosition;
  vec4 pos = uMvp * vec4(aPosition, 1.0);
  gl_Position = pos.xyww;
}
`;

const SKY_FRAG = `
precision mediump float;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSunDir;
uniform vec3 uSunTint;
varying vec3 vDir;
void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y * 1.6 + 0.12, 0.0, 1.0);
  vec3 colour = mix(uHorizon, uZenith, pow(h, 0.75));
  float sunAmount = pow(max(dot(dir, uSunDir), 0.0), 700.0);
  float glow = pow(max(dot(dir, uSunDir), 0.0), 8.0);
  colour += uSunTint * (sunAmount * 1.15 + glow * 0.2);
  gl_FragColor = vec4(colour, 1.0);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function program(gl, vert, frag) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vert));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`program: ${gl.getProgramInfoLog(p)}`);
  }
  return p;
}

/** A lat/long sphere for the sky dome, normals unused. */
function buildSkyDome(radius) {
  const positions = [];
  const index = [];
  const rings = 12;
  const sectors = 20;
  for (let j = 0; j <= rings; j += 1) {
    const phi = (j / rings) * Math.PI;
    for (let i = 0; i <= sectors; i += 1) {
      const theta = (i / sectors) * Math.PI * 2;
      positions.push(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta),
      );
    }
  }
  const row = sectors + 1;
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < sectors; i += 1) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  return { positions: new Float32Array(positions), index: new Uint32Array(index) };
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) throw new Error('WebGL is not available in this browser.');
  gl.getExtension('OES_element_index_uint');

  const lit = program(gl, VERT, FRAG);
  const sky = program(gl, SKY_VERT, SKY_FRAG);
  const litLoc = {
    position: gl.getAttribLocation(lit, 'aPosition'),
    normal: gl.getAttribLocation(lit, 'aNormal'),
    color: gl.getAttribLocation(lit, 'aColor'),
    mvp: gl.getUniformLocation(lit, 'uMvp'),
    model: gl.getUniformLocation(lit, 'uModel'),
    sunDir: gl.getUniformLocation(lit, 'uSunDir'),
    sunColor: gl.getUniformLocation(lit, 'uSunColor'),
    ambient: gl.getUniformLocation(lit, 'uAmbient'),
    fogColor: gl.getUniformLocation(lit, 'uFogColor'),
    fogNear: gl.getUniformLocation(lit, 'uFogNear'),
    fogFar: gl.getUniformLocation(lit, 'uFogFar'),
    emissive: gl.getUniformLocation(lit, 'uEmissive'),
    alpha: gl.getUniformLocation(lit, 'uAlpha'),
  };
  const skyLoc = {
    position: gl.getAttribLocation(sky, 'aPosition'),
    mvp: gl.getUniformLocation(sky, 'uMvp'),
    horizon: gl.getUniformLocation(sky, 'uHorizon'),
    zenith: gl.getUniformLocation(sky, 'uZenith'),
    sunDir: gl.getUniformLocation(sky, 'uSunDir'),
    sunTint: gl.getUniformLocation(sky, 'uSunTint'),
  };

  // The dawn sun: low in the east, warm.
  const sunDir = (() => {
    const v = [0.62, 0.34, -0.42];
    const len = Math.hypot(...v);
    return [v[0] / len, v[1] / len, v[2] / len];
  })();

  function makeBuffer(data, type) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(type, buffer);
    gl.bufferData(type, data, gl.STATIC_DRAW);
    return buffer;
  }

  /** Upload a geometry ({positions, normals, colors, index?}) once; draw it many times. */
  function createMesh(geometry) {
    return {
      position: makeBuffer(geometry.positions, gl.ARRAY_BUFFER),
      normal: makeBuffer(geometry.normals, gl.ARRAY_BUFFER),
      color: makeBuffer(geometry.colors, gl.ARRAY_BUFFER),
      index: geometry.index ? makeBuffer(geometry.index, gl.ELEMENT_ARRAY_BUFFER) : null,
      count: geometry.index ? geometry.index.length : geometry.vertexCount,
      indexed: Boolean(geometry.index),
    };
  }

  const dome = buildSkyDome(6500);
  const skyMesh = {
    position: makeBuffer(dome.positions, gl.ARRAY_BUFFER),
    index: makeBuffer(dome.index, gl.ELEMENT_ARRAY_BUFFER),
    count: dome.index.length,
  };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.floor(canvas.clientWidth * dpr);
    const height = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    return canvas.width / canvas.height;
  }

  /** Start a frame: clear, and paint the sky dome following the camera. */
  function beginFrame(view, projection) {
    gl.clearColor(PALETTE.skyHorizon[0], PALETTE.skyHorizon[1], PALETTE.skyHorizon[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // Sky: a view matrix with no translation, dome centred on the pilot.
    const skyView = view.slice();
    skyView[12] = 0; skyView[13] = 0; skyView[14] = 0;
    const mvp = mat4Multiply(projection, skyView);
    gl.useProgram(sky);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL); // the dome sits exactly on the far plane
    gl.bindBuffer(gl.ARRAY_BUFFER, skyMesh.position);
    gl.enableVertexAttribArray(skyLoc.position);
    gl.vertexAttribPointer(skyLoc.position, 3, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(skyLoc.mvp, false, mvp);
    gl.uniform3fv(skyLoc.horizon, PALETTE.skyHorizon);
    gl.uniform3fv(skyLoc.zenith, PALETTE.skyZenith);
    gl.uniform3fv(skyLoc.sunDir, sunDir);
    gl.uniform3fv(skyLoc.sunTint, PALETTE.sun);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, skyMesh.index);
    gl.drawElements(gl.TRIANGLES, skyMesh.count, gl.UNSIGNED_INT, 0);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.useProgram(lit);
    gl.uniform3fv(litLoc.sunDir, sunDir);
    gl.uniform3f(litLoc.sunColor, 0.95, 0.88, 0.78);
    gl.uniform3f(litLoc.ambient, 0.42, 0.44, 0.48);
    gl.uniform3fv(litLoc.fogColor, PALETTE.skyHorizon);
    gl.uniform1f(litLoc.fogNear, 700);
    gl.uniform1f(litLoc.fogFar, 5200);
  }

  /** Draw one uploaded mesh under a model matrix; opts: emissive 0..1, alpha 0..1. */
  function draw(mesh, viewProj, model, opts = {}) {
    const mvp = mat4Multiply(viewProj, model);
    gl.uniformMatrix4fv(litLoc.mvp, false, mvp);
    gl.uniformMatrix4fv(litLoc.model, false, model);
    gl.uniform1f(litLoc.emissive, opts.emissive ?? 0);
    gl.uniform1f(litLoc.alpha, opts.alpha ?? 1);
    if ((opts.alpha ?? 1) < 1) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.position);
    gl.enableVertexAttribArray(litLoc.position);
    gl.vertexAttribPointer(litLoc.position, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normal);
    gl.enableVertexAttribArray(litLoc.normal);
    gl.vertexAttribPointer(litLoc.normal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.color);
    gl.enableVertexAttribArray(litLoc.color);
    gl.vertexAttribPointer(litLoc.color, 3, gl.FLOAT, false, 0, 0);
    if (mesh.indexed) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  }

  return { gl, createMesh, resize, beginFrame, draw, sunDir };
}

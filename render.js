// 3D 그리기 (WebGL). 지도·캐릭터·무기를 모두 작은 상자를 쌓아 만듭니다.
import { MAPS, HALF, CLASSES, ITEMS, DROPS, CAMOS } from './data.js?v=12';

// ── 4x4 행렬 (열 우선) ──
export function mul(...ms) {
  return ms.reduce((a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  });
}
export const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const RY = a => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
export const RX = a => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
export const RZ = a => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const S = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export function perspective(fov, asp, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
}
const ortho = (w, h) => [1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -.1, 0, 0, 0, 0, 1];

// ── 무기 모양: [x, y, z, 가로, 높이, 길이, 색]  (-z 가 앞쪽) ──
const DARK = [.16, .17, .22], METAL = [.42, .45, .52], STEEL = [.82, .86, .92], WOODC = [.6, .38, .2];
const AMBER = [1, .68, .12], CORAL = [.95, .35, .3], TEALC = [.18, .7, .66], OLIVE = [.38, .47, .25], WHITE = [.95, .95, .95];
export const MODELS = {
  rifle: [[0, 0, -.14, .08, .11, .5, DARK], [0, .01, -.5, .035, .035, .28, METAL], [0, -.02, -.34, .09, .08, .18, OLIVE], [0, -.13, -.16, .05, .18, .09, METAL], [0, -.1, .05, .06, .13, .07, DARK], [0, -.02, .19, .07, .11, .18, OLIVE], [0, .085, -.06, .04, .05, .14, DARK], [0, .12, -.06, .02, .02, .02, CORAL]],
  smg: [[0, 0, -.1, .09, .12, .34, DARK], [0, .01, -.33, .045, .045, .14, METAL], [0, -.16, -.2, .05, .22, .07, TEALC], [0, -.11, .02, .06, .13, .07, DARK], [0, .01, .14, .03, .07, .16, METAL], [0, .08, -.1, .03, .04, .2, TEALC]],
  minigun: [[0, 0, -.05, .14, .14, .34, DARK], [-.04, .035, -.42, .03, .03, .46, METAL], [.04, .035, -.42, .03, .03, .46, METAL], [-.04, -.035, -.42, .03, .03, .46, METAL], [.04, -.035, -.42, .03, .03, .46, METAL], [0, 0, -.62, .13, .13, .04, AMBER], [0, -.15, 0, .06, .14, .08, DARK], [.1, -.1, -.02, .1, .14, .18, OLIVE]],
  railgun: [[0, 0, -.06, .09, .11, .3, DARK], [-.035, .02, -.46, .025, .045, .5, STEEL], [.035, .02, -.46, .025, .045, .5, STEEL], [0, .02, -.4, .045, .02, .34, [.72, .5, 1]], [0, -.11, .04, .06, .14, .08, DARK], [0, .09, -.04, .03, .03, .14, [.72, .5, 1]]],
  burst: [[0, 0, -.12, .085, .115, .46, DARK], [0, .01, -.46, .04, .04, .24, METAL], [0, -.02, -.33, .095, .075, .2, METAL], [0, -.15, -.12, .05, .2, .08, DARK], [0, -.1, .06, .06, .13, .07, DARK], [0, -.01, .21, .075, .14, .18, WOODC], [0, .095, -.08, .045, .06, .2, METAL], [0, .14, -.08, .02, .03, .02, TEALC]],
  dmr: [[0, 0, -.08, .075, .1, .46, WOODC], [0, .02, -.58, .032, .032, .58, METAL], [0, .11, -.1, .06, .06, .22, DARK], [0, .11, -.23, .075, .075, .04, DARK], [0, .065, -.1, .03, .04, .05, METAL], [0, -.11, -.08, .045, .12, .09, DARK], [0, -.1, .08, .06, .12, .07, DARK], [0, -.03, .25, .07, .12, .24, WOODC]],
  flamer: [[0, 0, -.08, .11, .12, .32, OLIVE], [0, .01, -.4, .05, .05, .36, METAL], [0, .01, -.6, .09, .09, .07, DARK], [0, -.01, -.65, .03, .03, .03, AMBER], [-.085, -.08, .04, .09, .17, .2, CORAL], [.085, -.08, .04, .09, .17, .2, CORAL], [0, -.11, .1, .06, .13, .07, DARK], [0, .09, -.14, .03, .05, .16, STEEL]],
  launcher: [[0, .01, -.4, .14, .14, .46, OLIVE], [0, .01, -.65, .16, .16, .05, DARK], [0, .01, -.08, .17, .17, .18, METAL], [0, -.1, -.3, .05, .1, .08, DARK], [0, -.12, .02, .06, .13, .07, DARK], [0, -.02, .17, .08, .11, .2, OLIVE], [0, .11, -.16, .02, .07, .03, AMBER]],
  autopistol: [[0, .01, -.1, .075, .095, .28, DARK], [0, .02, -.27, .04, .04, .09, METAL], [0, -.17, -.05, .045, .22, .07, METAL], [0, -.1, .03, .058, .13, .08, DARK], [0, .07, -.1, .03, .025, .14, TEALC]],
  sawed: [[-.032, .02, -.22, .052, .052, .3, METAL], [.032, .02, -.22, .052, .052, .3, METAL], [0, -.03, -.16, .1, .055, .18, WOODC], [0, .01, -.02, .12, .09, .1, DARK], [0, -.09, .07, .06, .15, .08, WOODC]],
  spear: [[0, 0, -.18, .038, .038, 1.05, WOODC], [0, 0, -.77, .07, .03, .14, STEEL], [0, 0, -.87, .035, .022, .08, STEEL], [0, 0, -.68, .06, .06, .05, AMBER], [0, 0, -.63, .09, .02, .03, CORAL], [0, 0, .33, .05, .05, .06, DARK]],
  shard: [[0, 0, 0, .12, .28, .12, [.72, .5, 1]], [0, 0, 0, .2, .12, .09, [.88, .76, 1]], [0, 0, 0, .09, .12, .2, [.88, .76, 1]]],
  shotgun: [[0, 0, -.06, .09, .11, .3, DARK], [0, .03, -.42, .055, .05, .5, METAL], [0, -.035, -.42, .05, .045, .46, METAL], [0, -.04, -.38, .085, .075, .18, WOODC], [0, -.1, .06, .065, .13, .08, DARK], [0, -.04, .22, .075, .13, .24, WOODC], [0, .075, -.3, .02, .03, .02, AMBER]],
  sniper: [[0, 0, -.1, .08, .11, .44, OLIVE], [0, .01, -.62, .035, .035, .66, METAL], [0, .01, -.97, .06, .06, .08, DARK], [0, .12, -.08, .07, .07, .32, DARK], [0, .12, -.25, .09, .09, .05, DARK], [0, .12, .09, .085, .085, .05, DARK], [0, .07, -.08, .03, .04, .06, METAL], [0, -.1, .06, .06, .13, .07, DARK], [0, -.02, .26, .07, .13, .28, OLIVE], [0, -.11, -.15, .05, .1, .08, DARK]],
  lmg: [[0, 0, -.1, .12, .14, .48, DARK], [0, .02, -.52, .055, .055, .4, METAL], [0, .02, -.73, .085, .085, .06, DARK], [0, -.14, -.14, .17, .16, .2, OLIVE], [0, -.11, .08, .065, .13, .08, DARK], [0, -.01, .24, .08, .12, .2, DARK], [0, .11, -.1, .03, .05, .22, METAL], [-.05, -.13, -.45, .02, .18, .02, METAL], [.05, -.13, -.45, .02, .18, .02, METAL], [0, -.06, -.2, .13, .03, .05, AMBER]],
  pistol: [[0, .01, -.1, .065, .085, .28, METAL], [0, -.035, -.1, .06, .04, .24, DARK], [0, -.11, .02, .058, .15, .08, DARK], [0, .065, -.22, .015, .02, .02, AMBER]],
  revolver: [[0, .02, -.24, .045, .06, .28, STEEL], [0, 0, -.04, .09, .1, .11, METAL], [0, .01, .04, .055, .09, .09, STEEL], [0, -.1, .09, .058, .16, .08, WOODC], [0, .07, -.35, .015, .025, .02, CORAL]],
  knife: [[0, 0, .03, .045, .055, .15, DARK], [0, 0, -.06, .12, .05, .025, AMBER], [0, .01, -.2, .02, .075, .25, STEEL], [0, -.005, -.35, .018, .04, .07, STEEL]],
  katana: [[0, 0, .08, .045, .05, .26, DARK], [0, 0, -.06, .1, .1, .02, AMBER], [0, .005, -.4, .016, .06, .66, STEEL], [0, .03, -.78, .014, .03, .12, STEEL], [0, 0, .04, .05, .055, .03, CORAL], [0, 0, .13, .05, .055, .03, CORAL]],
  hammer: [[0, 0, -.14, .055, .055, .62, WOODC], [0, 0, .1, .065, .065, .16, DARK], [0, 0, -.5, .17, .34, .18, METAL], [0, .18, -.5, .19, .05, .2, AMBER], [0, -.18, -.5, .19, .05, .2, AMBER]],
  frag: [[0, 0, 0, .17, .2, .17, OLIVE], [0, .13, 0, .09, .07, .09, METAL], [.07, .12, 0, .03, .14, .04, DARK], [0, 0, 0, .185, .035, .185, DARK]],
  smoke: [[0, 0, 0, .14, .26, .14, METAL], [0, .02, 0, .15, .07, .15, TEALC], [0, .16, 0, .08, .06, .08, DARK], [.06, .14, 0, .03, .12, .04, DARK]],
  flash: [[0, 0, 0, .13, .25, .13, STEEL], [0, .06, 0, .14, .035, .14, AMBER], [0, -.06, 0, .14, .035, .14, AMBER], [0, .15, 0, .08, .05, .08, DARK]],
  medkit: [[0, 0, 0, .34, .26, .12, WHITE], [0, 0, .065, .18, .06, .01, CORAL], [0, 0, .065, .06, .18, .01, CORAL], [0, .16, 0, .14, .05, .04, DARK]],
  bandage: [[0, 0, 0, .24, .15, .15, WHITE], [0, 0, 0, .07, .16, .16, CORAL], [.14, -.04, 0, .1, .04, .14, WHITE]],
  drink: [[0, 0, 0, .14, .28, .14, TEALC], [0, 0, 0, .15, .09, .15, AMBER], [0, .16, 0, .11, .03, .11, STEEL]],
  molotov: [[0, -.02, 0, .12, .22, .12, [.25, .55, .35]], [0, .13, 0, .06, .1, .06, [.25, .55, .35]], [0, .21, 0, .07, .08, .05, WHITE], [.015, .27, 0, .05, .06, .04, AMBER], [0, -.03, .065, .09, .09, .01, CORAL]],
  mine: [[0, 0, 0, .3, .08, .3, DARK], [0, .06, 0, .18, .05, .18, OLIVE], [0, .1, 0, .06, .04, .06, CORAL], [.15, 0, 0, .04, .03, .1, AMBER], [-.15, 0, 0, .04, .03, .1, AMBER], [0, 0, .15, .1, .03, .04, AMBER], [0, 0, -.15, .1, .03, .04, AMBER]],
  wall: [[0, 0, 0, .34, .24, .07, [.3, .55, .8]], [0, 0, .04, .3, .03, .01, WHITE], [-.19, 0, 0, .05, .3, .1, DARK], [.19, 0, 0, .05, .3, .1, DARK], [0, .15, 0, .12, .05, .06, AMBER]],
  helmet: [[0, .05, 0, .3, .16, .32, OLIVE], [0, .15, 0, .22, .05, .24, OLIVE], [0, -.04, .02, .34, .05, .36, DARK]],
  vest: [[0, 0, 0, .3, .32, .14, DARK], [0, -.02, -.08, .22, .18, .03, OLIVE], [-.11, .21, 0, .08, .1, .13, DARK], [.11, .21, 0, .08, .1, .13, DARK]],
  boots: [[-.09, 0, .04, .12, .2, .14, CORAL], [-.09, -.08, -.07, .12, .08, .12, CORAL], [.09, 0, .04, .12, .2, .14, CORAL], [.09, -.08, -.07, .12, .08, .12, CORAL], [-.09, -.13, 0, .13, .03, .27, WHITE], [.09, -.13, 0, .13, .03, .27, WHITE]],
  springs: [[-.09, .06, 0, .12, .14, .22, TEALC], [.09, .06, 0, .12, .14, .22, TEALC], [-.09, -.05, 0, .1, .025, .18, STEEL], [.09, -.05, 0, .1, .025, .18, STEEL], [-.09, -.11, 0, .1, .025, .18, STEEL], [.09, -.11, 0, .1, .025, .18, STEEL], [-.09, -.16, 0, .13, .03, .24, DARK], [.09, -.16, 0, .13, .03, .24, DARK]],
};

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) throw new Error('이 브라우저는 3D(WebGL)를 지원하지 않습니다.');
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, `
    attribute vec3 p, n; uniform mat4 vp, m; uniform float flat_;
    varying float light, dist; varying vec3 world, local; varying vec3 normal;
    void main() {
      vec4 w = m * vec4(p, 1.0); world = w.xyz; local = p; normal = n;
      vec3 nn = normalize(mat3(m) * n);
      light = mix(0.6 + 0.45 * max(dot(nn, normalize(vec3(0.45, 0.85, 0.3))), 0.0) + 0.09 * nn.x, 1.0, flat_);
      gl_Position = vp * w; dist = gl_Position.w;
    }`));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, `
    precision mediump float; uniform vec3 color; uniform float grid, fog, edge, alpha;
    varying float light, dist; varying vec3 world, local; varying vec3 normal;
    void main() {
      vec3 c = color * light;
      if (grid > 0.5) {
        vec2 g = abs(fract(world.xz / 2.0) - 0.5);
        if (max(g.x, g.y) > 0.48) c *= 0.84;
        if (mod(floor(world.x / 2.0) + floor(world.z / 2.0), 2.0) > 0.5) c *= 0.94;
      }
      if (edge > 0.0) {
        vec3 a = abs(local) * (1.0 - abs(normal));
        vec3 hi = step(vec3(0.5 - edge), a);
        if (hi.x + hi.y + hi.z > 0.5) c *= 0.74;
      }
      float f = clamp((dist - 24.0) / 80.0, 0.0, 0.72) * fog;
      gl_FragColor = vec4(mix(c, vec3(0.93, 0.62, 0.5), f), alpha);
    }`));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const data = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const n = [0, 0, 0]; n[axis] = side;
    const a = (axis + 1) % 3, b = (axis + 2) % 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0]; p[axis] = side * .5; p[a] = u * .5; p[b] = v * .5;
      data.push(...p, ...n);
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  ['p', 'n'].forEach((name, i) => {
    const loc = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 24, i * 12);
  });
  const U = Object.fromEntries(['vp', 'm', 'color', 'grid', 'fog', 'edge', 'alpha', 'flat_'].map(n => [n, gl.getUniformLocation(prog, n)]));
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const r = { aspect: 1 };
  const box = (model, size, color, { alpha = 1, edge = 0, flat = 0 } = {}) => {
    gl.uniformMatrix4fv(U.m, false, mul(model, S(...size)));
    gl.uniform3fv(U.color, color);
    gl.uniform1f(U.alpha, alpha);
    gl.uniform1f(U.edge, edge);
    gl.uniform1f(U.flat_, flat);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  };
  r.box = box;

  r.resize = () => {
    const d = Math.min(devicePixelRatio || 1, 1.6);
    canvas.width = innerWidth * d;
    canvas.height = innerHeight * d;
    r.aspect = innerWidth / innerHeight;
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  // 카메라를 잡고 지도를 그립니다. shift 는 화면에서 장면을 밀어 놓는 값(로비용)
  let skyKey = '';
  r.scene = ({ eye, yaw, pitch, fov, roll = 0, shift = [0, 0], map = MAPS.yard }) => {
    const view = mul(RZ(-roll), RX(-pitch), RY(-yaw), T(-eye[0], -eye[1], -eye[2]));
    const vp = mul(T(shift[0], shift[1], 0), perspective(fov, r.aspect, .08, 160), view);
    const horizon = Math.round(50 * (1 - shift[1]) + 50 * Math.tan(pitch) / Math.tan(fov / 2));
    if (skyKey !== horizon) {
      skyKey = horizon;
      canvas.style.background = `linear-gradient(to bottom, #232c66 ${horizon - 75}%, #6d5a9e ${horizon - 36}%, #f08f73 ${horizon - 9}%, #ffc98a ${horizon}%, #c98d74 ${horizon + 1}%)`;
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U.vp, false, vp);
    gl.uniform1f(U.fog, 1);
    gl.uniform1f(U.grid, 1);
    box(T(0, -.5, 0), [HALF * 2 + 1, 1, HALF * 2 + 1], map.ground);
    gl.uniform1f(U.grid, 0);
    // 경기장 바닥 표시
    for (const [x, z, c] of [[-30, -30, TEALC], [30, 30, CORAL], [-30, 30, AMBER], [30, -30, [.4, .5, .9]]])
      box(T(x, .01, z), [4, .02, 4], c, { edge: .08 });
    for (const b of map.boxes) {
      const size = b.max.map((v, i) => v - b.min[i]);
      const c = b.min.map((v, i) => v + size[i] / 2);
      box(T(...c), size, b.color, { edge: b.wood ? .09 : 0 });
      box(T(c[0], b.max[1] + .04, c[2]), [size[0] + .12, .1, size[2] + .12], b.color.map(v => v * .7));
    }
    // 담장 밖 건물
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2, far = 52 + (i * 7 % 11), h = 6 + (i * 13 % 11);
      const x = Math.cos(a) * far, z = Math.sin(a) * far;
      box(T(x, h / 2, z), [4.5, h, 4.5], map.skyline);
      if (i % 2) box(T(x * .93, h - 1.5, z * .93), [.8, .8, .8], AMBER, { flat: 1 });
    }
    return vp;
  };

  // 무늬: 정해진 색(몸통·쇠·어두운 부분)만 바꾸고 강조색은 그대로 둡니다
  function paint(camo) {
    const c = CAMOS[camo];
    if (!c) return null;
    let { body, metal, dark } = c;
    if (c.rainbow) { // 색이 천천히 돕니다
      const h = performance.now() / 900, wave = (a, k) => [0, 1, 2].map(i => k * (.55 + .45 * Math.cos(a + i * 2.09)));
      [body, metal, dark] = [wave(h, 1), wave(h + 1.6, 1), wave(h + 3.2, .6)];
    }
    return new Map([[DARK, dark], [METAL, metal], [STEEL, metal], [OLIVE, body], [WOODC, body], [TEALC, body]]);
  }
  r.parts = (base, id, opt) => {
    const swap = opt?.camo ? paint(opt.camo) : null;
    for (const [x, y, z, w, h, d, c] of MODELS[id] || []) box(mul(base, T(x, y, z)), [w, h, d], swap?.get(c) ?? c, opt);
  };

  // 캐릭터: p = { pos, yaw, cls, w(무기), phase(걸음), crouch, color }
  r.player = p => {
    const cls = CLASSES[p.cls] || CLASSES.acrobat;
    const k = p.sz || 1; // 생존 모드의 큰 적
    const base = mul(T(...p.pos), RY(p.yaw), S(k, k, k));
    const main = cls.color, shade = main.map(v => v * .72), skin = [.96, .77, .6], low = p.crouch ? -.38 : 0;
    const alpha = p.alpha ?? 1;
    const part = (m, size, c, o) => box(mul(base, m), size, c, { ...o, alpha });
    for (const side of [-1, 1]) {
      const swing = Math.sin(p.phase || 0) * .65 * side;
      const hip = mul(T(side * .17, .72 + low, 0), RX(p.crouch ? .9 * side + .3 : swing));
      part(mul(hip, T(0, -.3, 0)), [.25, .6, .28], [.23, .25, .36]);
      part(mul(hip, T(0, -.65, -.05)), [.27, .14, .38], DARK);
    }
    part(T(0, 1.07 + low, 0), [.66, .7, .4], main, { edge: .06 });
    part(T(0, .78 + low, 0), [.68, .1, .42], DARK);
    if (p.gear?.[1]) part(T(0, 1.12 + low, -.01), [.72, .5, .47], [.25, .28, .2], { edge: .07 }); // 방탄조끼
    part(T(0, 1.68 + low, 0), [.48, .46, .46], skin);
    for (const x of [-.11, .11]) part(T(x, 1.7 + low, -.235), [.08, .09, .02], DARK);
    // 클래스별 장비
    const hy = 1.93 + low, ty = 1.12 + low;
    if (p.cls === 'mirror') {
      part(T(0, hy, 0), [.58, .2, .56], shade);
      part(T(0, 1.72 + low, -.26), [.5, .16, .04], [.85, .95, 1], { flat: 1 });
      for (const x of [-.45, .45]) part(T(x, 1.3 + low, 0), [.2, .14, .46], [.85, .9, 1], { edge: .1 });
      part(T(0, ty, .27), [.6, .75, .1], [.75, .82, .95], { edge: .1 });
    } else if (p.cls === 'hunter') {
      part(T(0, hy - .03, .03), [.56, .16, .56], shade);
      part(T(0, 1.68 + low, .25), [.54, .5, .1], shade);
      part(T(.13, 1.72 + low, -.26), [.14, .14, .06], [1, .3, .25], { flat: 1 });
      part(T(.22, hy + .2, .1), [.03, .35, .03], DARK);
    } else if (p.cls === 'berserker') {
      part(T(0, hy, .02), [.52, .14, .5], DARK);
      for (const x of [-.3, .3]) {
        part(T(x, hy + .1, 0), [.1, .26, .1], WHITE);
        part(T(x * 1.45, 1.36 + low, 0), [.26, .18, .44], shade, { edge: .1 });
      }
      part(T(0, 1.55 + low, -.235), [.3, .14, .03], [.45, .2, .1]);
    } else if (p.cls === 'builder') {
      part(T(0, hy, 0), [.54, .18, .54], AMBER);
      part(T(0, hy - .07, -.06), [.62, .05, .66], AMBER);
      part(T(0, ty, .3), [.5, .5, .2], METAL, { edge: .1 });
      part(T(0, .85 + low, -.21), [.5, .12, .04], WOODC);
    } else if (p.cls === 'ghost') {
      part(T(0, hy, .03), [.58, .18, .58], shade);
      part(T(0, 1.68 + low, .26), [.56, .5, .08], shade);
      part(T(0, 1.58 + low, -.24), [.5, .22, .03], DARK);
      part(T(0, .98 + low, .27), [.56, .86, .05], shade);
    } else if (p.cls === 'chrono') {
      part(T(0, hy - .02, 0), [.54, .12, .52], shade);
      part(T(0, hy + .1, -.24), [.22, .22, .05], [1, .85, .4], { flat: 1 });
      part(T(0, ty + .06, -.22), [.24, .24, .04], [1, .85, .4], { flat: 1 });
      part(T(0, ty + .1, -.245), [.03, .1, .01], DARK);
      part(T(0, ty, .28), [.34, .5, .14], METAL, { edge: .1 });
    } else if (p.cls === 'shock') {
      part(T(0, hy, 0), [.56, .14, .54], DARK);
      for (const x of [-.3, .3]) {
        part(T(x, hy + .14, 0), [.06, .24, .06], METAL);
        part(T(x, hy + .3, 0), [.11, .11, .11], [.55, .95, 1], { flat: 1 });
        part(T(x * 1.5, 1.36 + low, 0), [.24, .2, .46], METAL, { edge: .1 });
      }
      part(T(0, ty + .05, -.215), [.2, .2, .03], [.55, .95, 1], { flat: 1 });
    } else if (p.cls === 'grappler') {
      part(T(0, hy - .01, 0), [.54, .14, .52], shade);
      part(T(0, 1.75 + low, -.265), [.46, .12, .05], [.35, .8, .9], { flat: 1 });
      part(T(-.42, 1.18 + low, -.2), [.2, .2, .5], DARK, { edge: .1 });
      part(T(-.42, 1.18 + low, -.5), [.06, .06, .16], AMBER);
      part(T(0, ty, .27), [.4, .46, .14], WOODC, { edge: .1 });
    } else {
      part(T(0, 1.9 + low, 0), [.52, .09, .5], shade);
      part(T(.1, 1.9 + low, .34), [.1, .06, .26], CORAL);
      part(T(0, 1.4 + low, 0), [.5, .08, .46], CORAL);
    }
    if (p.rg) for (const x of [-.42, .42]) part(T(x, 1.5 + low, .1), [.1, .5, .1], [1, .45, .05], { flat: 1 }); // 광폭화 중
    if (p.mark) part(T(0, 2.3 + low, 0), [.18, .18, .18], p.mark, { flat: 1, edge: .08 }); // 팀 표시
    if (p.gear?.[0]) { // 헬멧
      part(T(0, 2 + low, 0), [.6, .18, .6], OLIVE, { edge: .06 });
      part(T(0, 1.9 + low, 0), [.64, .06, .64], DARK);
    }
    // 팔과 무기
    const gun = mul(T(.2, 1.17 + low, -.38), RX(p.swing || 0));
    for (const [x, ry] of [[.4, .15], [-.3, -.75]])
      part(mul(T(x, 1.2 + low, -.18), RY(ry)), [.19, .19, .48], shade);
    r.parts(mul(base, gun), p.w, { alpha, camo: p.cm });
  };

  // 바닥에 놓인 아이템: 종류별 색 받침 위에서 빙글빙글 돕니다
  const GLOW = { use: TEALC, head: AMBER, body: AMBER, feet: AMBER, weapon: CORAL };
  r.loot = (item, time) => {
    const [x, y, z] = item.p, type = DROPS[item.k]?.type;
    if (type === 'shard') { // 멀리서도 보이도록 빛기둥
      box(T(x, y + 3, z), [.12, 6, .12], [.72, .5, 1], { flat: 1, alpha: .45 });
    }
    box(T(x, y + .03, z), [.8, .05, .8], type === 'shard' ? [.72, .5, 1] : GLOW[type] || WHITE, { flat: 1, edge: .1 });
    const size = type === 'weapon' ? 1.1 : item.k === 'mine' || item.k === 'wall' ? 1.4 : 1.7;
    r.parts(mul(T(x, y + .55 + Math.sin(time * 2 + item.id) * .07, z), RY(time * 1.6 + item.id), S(size, size, size)), item.k, { edge: .04 });
  };

  // 1인칭 손과 무기
  r.viewmodel = ({ id, x, y, z, rx, ry, rz, flash, color, camo }) => {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(U.fog, 0);
    gl.uniformMatrix4fv(U.vp, false, perspective(1.15, r.aspect, .04, 10));
    const base = mul(T(x, y, z), RY(ry), RX(rx), RZ(rz));
    r.parts(base, id, { camo });
    const skin = [.96, .77, .6], sleeve = color.map(v => v * .75);
    const item = ITEMS[id];
    box(mul(base, T(.01, -.09, .07)), [.09, .09, .1], skin);
    box(mul(base, T(.05, -.17, .28), RX(.45), RY(.12)), [.12, .12, .36], sleeve);
    if (item?.slot === 'primary' || id === 'katana' || id === 'hammer' || id === 'spear') {
      const front = item.slot === 'primary' ? -.3 : .17;
      box(mul(base, T(-.045, -.07, front)), [.08, .08, .1], skin);
      box(mul(base, T(-.19, -.17, front + .2), RY(-.65), RX(.35)), [.11, .11, .4], sleeve);
    }
    if (flash > 0 && id !== 'flamer') {
      const tip = Math.min(...MODELS[id].map(p => p[2] - p[5] / 2)) - .05;
      for (const [a, s] of [[0, [.22, .045, .02]], [Math.PI / 2, [.22, .045, .02]], [.8, [.1, .1, .05]]])
        box(mul(base, T(0, .01, tip), RZ(a + flash * 40)), s, [1, .87, .35], { flat: 1 });
    }
  };

  // 상점과 메뉴에 쓰는 그림을 게임 모델에서 직접 만들어 냅니다
  const shoot = (w, h, vp, draw) => {
    canvas.width = w; canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U.vp, false, vp);
    gl.uniform1f(U.fog, 0);
    gl.uniform1f(U.grid, 0);
    draw();
    return canvas.toDataURL();
  };
  function picture(id, camo) {
    const turn = mul(RX(.3), RY(Math.PI / 2 - .35), RZ(0));
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const [x, y, z, w, h, d] of MODELS[id])
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const p = [x + sx * w / 2, y + sy * h / 2, z + sz * d / 2];
        const q = [0, 1].map(i => turn[i] * p[0] + turn[4 + i] * p[1] + turn[8 + i] * p[2]);
        x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
      }
    const half = Math.max((x1 - x0) / 2, y1 - y0) * 1.08;
    return shoot(360, 180, mul(ortho(half, half / 2), T(-(x0 + x1) / 2, -(y0 + y1) / 2, 0), turn), () => r.parts(T(0, 0, 0), id, { edge: .04, camo }));
  }
  // 무늬를 입힌 그림은 필요할 때 한 번만 만듭니다
  const painted = new Map();
  r.thumbnail = (id, camo) => {
    const key = `${id}:${camo}`;
    if (!painted.has(key)) { painted.set(key, picture(id, camo)); r.resize(); }
    return painted.get(key);
  };
  r.thumbnails = () => {
    const out = {};
    for (const id in MODELS) out[id] = picture(id);
    for (const cls in CLASSES) {
      out[cls] = shoot(240, 280, mul(ortho(.78, .91), T(.03, -1.34, 0), RX(.18), RY(Math.PI + .5)),
        () => r.player({ pos: [0, 0, 0], yaw: 0, cls, w: 'rifle' }));
    }
    r.resize();
    return out;
  };

  return r;
}

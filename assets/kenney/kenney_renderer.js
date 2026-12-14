// Shared WebGL2 Skinned Kenney Medieval Character Renderer for Reina Roja (catalogo.html + index.html)
(function () {
  window.createKenneyRenderer = function createKenneyRenderer(gl, pack, opts = {}) {
    if (!gl || !pack || !pack.models) return null;

    const b64ToArr = (b64, Ctor) => {
      const bin = atob(b64), len = bin.length, u8 = new Uint8Array(len);
      for (let i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
      return new Ctor(u8.buffer);
    };

    const VS = `#version 300 es
      layout(location=0) in vec3 aPos;
      layout(location=1) in vec3 aNrm;
      layout(location=2) in vec2 aUv;
      layout(location=3) in uvec4 aJnt;
      layout(location=4) in vec4 aWgt;
      uniform mat4 uVP, uModel, uPropMat;
      uniform mat4 uJoints[48];
      uniform float uSkinned;
      out vec3 vN; out vec2 vUv; out vec3 vWPos;
      void main(){
        mat4 M = uSkinned > 0.5
          ? (uJoints[aJnt.x]*aWgt.x + uJoints[aJnt.y]*aWgt.y + uJoints[aJnt.z]*aWgt.z + uJoints[aJnt.w]*aWgt.w)
          : uPropMat;
        vec4 wp = uModel * M * vec4(aPos, 1.0);
        vWPos = wp.xyz;
        vN = normalize(mat3(uModel) * mat3(M) * aNrm);
        vUv = aUv;
        gl_Position = uVP * wp;
      }`;

    const FS = `#version 300 es
      precision highp float;
      in vec3 vN; in vec2 vUv; in vec3 vWPos;
      uniform sampler2D uTex;
      uniform vec3 uPropCol;
      uniform float uUseTex;
      uniform vec3 uSunDir, uSunCol, uAmbCol, uFogCol, uCamPos;
      uniform float uFogDensity;
      out vec4 o;
      void main(){
        vec3 texC = uUseTex > 0.5 ? texture(uTex, vUv).rgb : vec3(1.0);
        vec3 base = texC * uPropCol;
        vec3 n = normalize(vN);
        float ndl = max(dot(n, normalize(uSunDir)), 0.0);
        float band = floor(ndl * 3.2 + 0.25) / 3.0;
        float hemi = n.y * 0.5 + 0.5;
        vec3 light = uAmbCol * mix(0.68, 1.15, hemi) + uSunCol * (0.14 + band * 0.86);
        vec3 col = base * light;
        if (uFogDensity > 0.00001) {
          float d = length(vWPos - uCamPos);
          float ff = clamp(1.0 - exp(-d * uFogDensity), 0.0, 0.92);
          col = mix(col, uFogCol, ff);
        }
        o = vec4(col, 1.0);
      }`;

    const mkSh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, mkSh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, mkSh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const U = {};
    ['uVP', 'uModel', 'uPropMat', 'uJoints', 'uSkinned', 'uTex', 'uPropCol', 'uUseTex',
     'uSunDir', 'uSunCol', 'uAmbCol', 'uFogCol', 'uCamPos', 'uFogDensity']
      .forEach(k => U[k] = gl.getUniformLocation(prog, k));

    const mMul = (a, b, out = new Float32Array(16)) => {
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return out;
    };
    const qMul = (a, b) => [
      a[3]*b[0] + a[0]*b[3] + a[1]*b[2] - a[2]*b[1],
      a[3]*b[1] - a[0]*b[2] + a[1]*b[3] + a[2]*b[0],
      a[3]*b[2] + a[0]*b[1] - a[1]*b[0] + a[2]*b[3],
      a[3]*b[3] - a[0]*b[0] - a[1]*b[1] - a[2]*b[2],
    ];
    const mTRS = (t, q, s, out = new Float32Array(16)) => {
      const [x, y, z, w] = q;
      const x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
      out[0] = (1 - (yy + zz)) * s[0]; out[1] = (xy + wz) * s[0]; out[2] = (xz - wy) * s[0]; out[3] = 0;
      out[4] = (xy - wz) * s[1]; out[5] = (1 - (xx + zz)) * s[1]; out[6] = (yz + wx) * s[1]; out[7] = 0;
      out[8] = (xz + wy) * s[2]; out[9] = (yz - wx) * s[2]; out[10] = (1 - (xx + yy)) * s[2]; out[11] = 0;
      out[12] = t[0]; out[13] = t[1]; out[14] = t[2]; out[15] = 1;
      return out;
    };
    const mRotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); };
    const mWorldRTS = (x, y, z, yaw, sc) => {
      const c = Math.cos(yaw) * sc, s = Math.sin(yaw) * sc;
      return new Float32Array([c,0,-s,0, 0,sc,0,0, s,0,c,0, x,y,z,1]);
    };
    const hexRgb = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

    // Decodificar modelos proporcionados (large + feminine; sin cabezones!)
    const models = {};
    for (const key of ['large', 'feminine']) {
      const raw = pack.models[key];
      if (!raw) continue;
      const pos = b64ToArr(raw.pos, Float32Array);
      const nrm = b64ToArr(raw.nrm, Float32Array);
      const uv = b64ToArr(raw.uv, Float32Array);
      const jnt = b64ToArr(raw.jnt, Uint8Array);
      const wgt = b64ToArr(raw.wgt, Float32Array);
      const idx = b64ToArr(raw.idx, Uint16Array);
      const ibm = b64ToArr(raw.ibm, Float32Array);
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const mkBuf = (loc, data, size, type = gl.FLOAT, isInt = false) => {
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        if (isInt) gl.vertexAttribIPointer(loc, size, type, 0, 0);
        else gl.vertexAttribPointer(loc, size, type, false, 0, 0);
      };
      mkBuf(0, pos, 3); mkBuf(1, nrm, 3); mkBuf(2, uv, 2); mkBuf(3, jnt, 4, gl.UNSIGNED_BYTE, true); mkBuf(4, wgt, 4);
      const eb = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      let maxY = 0; for (let i = 1; i < pos.length; i += 3) if (pos[i] > maxY) maxY = pos[i];
      const byName = {}; raw.nodes.forEach((n, i) => { if (n.name) byName[n.name] = i; });
      models[key] = {
        vao, count: idx.length, nodes: raw.nodes, roots: raw.roots, joints: raw.joints, ibm, maxY, byName,
        world: raw.nodes.map(() => new Float32Array(16)),
        jMats: new Float32Array(48 * 16),
      };
    }

    const anims = {};
    for (const [key, raw] of Object.entries(pack.anims)) {
      const tracks = {};
      for (const [nodeName, tr] of Object.entries(raw.tracks)) {
        tracks[nodeName] = {};
        if (tr.t) tracks[nodeName].t = { k: b64ToArr(tr.t.k, Float32Array), v: b64ToArr(tr.t.v, Float32Array) };
        if (tr.r) tracks[nodeName].r = { k: b64ToArr(tr.r.k, Float32Array), v: b64ToArr(tr.r.v, Float32Array) };
      }
      anims[key] = { dur: raw.dur || 1, tracks };
    }

    // Atlas procedural pixel-art 256x256 para herramientas, armas, madera, acero, paja y escudos!
    // Cuadrantes: [0,0]=Madera/Veta, [1,0]=Acero forjado, [0,1]=Tejido/Paja/Cuero, [1,1]=Escudo heráldico con tablones y remaches
    const propTex = (() => {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
      const ctx = cv.getContext('2d');
      const px = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
      // Q0 (0..128, 0..128): Madera con vetas y nudos (tinte neutro para multiplicar por color)
      px(0, 0, 128, 128, '#d4d0c8');
      for (let x = 0; x < 128; x += 4) {
        const sh = ((x * 17) % 5) * 9;
        px(x, 0, 4, 128, `rgb(${216 - sh},${210 - sh},${200 - sh})`);
      }
      for (let y = 0; y < 128; y += 6) {
        for (let x = 0; x < 128; x += 12) {
          if (((x * 13 + y * 7) % 19) < 4) px(x, y, 4, 12, '#9a948c');
        }
      }
      // Franja de cuero enrollado en la parte baja de Q0 (V: 0.40..0.49)
      px(0, 102, 128, 26, '#827c74');
      for (let y = 104; y < 126; y += 5) px(0, y, 128, 2, '#5a544e');

      // Q1 (128..256, 0..128): Acero martillado / hoja bruñida con brillo en el filo
      px(128, 0, 128, 128, '#cfd4da');
      for (let y = 0; y < 128; y += 4) {
        for (let x = 128; x < 256; x += 4) {
          const v = 196 + ((x * 29 + y * 13) % 36);
          px(x, y, 4, 4, `rgb(${v},${v + 2},${v + 5})`);
        }
      }
      // Filo brillante en el borde derecho de Q1 + acanaladura oscura en el centro
      px(184, 0, 12, 128, '#9aa2ac');
      px(236, 0, 20, 128, '#f6faff');

      // Q2 (0..128, 128..256): Trenzado de paja / tela medieval / cuero
      px(0, 128, 128, 128, '#dcd8ce');
      for (let y = 128; y < 256; y += 4) {
        for (let x = 0; x < 128; x += 4) {
          const alt = ((x >> 2) + (y >> 2)) & 1;
          const v = alt ? 228 : 196;
          px(x, y, 4, 4, `rgb(${v},${v - 2},${v - 6})`);
        }
      }

      // Q3 (128..256, 128..256): Superficie de escudo heráldico con veta sutil y remaches
      px(128, 128, 128, 128, '#e2e2e0');
      for (let x = 128; x < 256; x += 16) px(x, 128, 2, 128, '#b4b4b0');
      for (let y = 128; y < 256; y += 6) {
        for (let x = 130; x < 256; x += 16) {
          const v = 218 + ((x * 7 + y * 11) % 24);
          px(x, y, 14, 6, `rgb(${v},${v},${v - 2})`);
        }
      }
      for (let k = 0; k < 8; k++) {
        px(136 + k * 14, 134, 4, 4, '#ffffff');
        px(136 + k * 14, 244, 4, 4, '#ffffff');
      }

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    })();

    // UV cuadrantes: 'wood', 'leather', 'steel', 'cloth', 'shield'
    const UV_BOX = {
      wood:    [0.02, 0.02, 0.46, 0.36],
      leather: [0.02, 0.41, 0.46, 0.48],
      steel:   [0.52, 0.02, 0.98, 0.48],
      cloth:   [0.02, 0.52, 0.48, 0.98],
      shield:  [0.52, 0.52, 0.98, 0.98],
    };

    function mkMesh(v, n, uv, idx) {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const addB = (loc, arr, sz) => {
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, 0, 0);
      };
      addB(0, v, 3); addB(1, n, 3); addB(2, uv, 2);
      const eb = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, count: idx.length };
    }

    function buildGeom(matKey = 'steel') {
      const v = [], n = [], uv = [], idx = [];
      let [u0, v0, u1, v1] = UV_BOX[matKey] || UV_BOX.steel;
      const setMat = (k) => { [u0, v0, u1, v1] = UV_BOX[k] || UV_BOX.steel; };
      const mapU = (t) => u0 + (u1 - u0) * t;
      const mapV = (t) => v0 + (v1 - v0) * t;
      const tri = (a, b, c, ua = [0,0], ub = [1,0], uc = [0.5,1]) => {
        const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
        const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
        let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const k = v.length / 3;
        v.push(...a, ...b, ...c);
        n.push(nx,ny,nz, nx,ny,nz, nx,ny,nz);
        uv.push(mapU(ua[0]), mapV(ua[1]), mapU(ub[0]), mapV(ub[1]), mapU(uc[0]), mapV(uc[1]));
        idx.push(k, k+1, k+2);
      };
      const quad = (a, b, c, d) => {
        tri(a, b, c, [0,0], [1,0], [1,1]);
        tri(a, c, d, [0,0], [1,1], [0,1]);
      };
      const lathe = (rings, segs = 12, a0 = 0, a1 = Math.PI * 2, doubleSide = false) => {
        const full = Math.abs((a1 - a0) - Math.PI * 2) < 0.01;
        const pt = (r, s) => {
          const ang = a0 + (a1 - a0) * (s / segs);
          return [Math.sin(ang) * r[0], r[2], Math.cos(ang) * r[1] + (r[3] || 0)];
        };
        for (let i = 0; i < rings.length - 1; i++) {
          const r0 = rings[i], r1 = rings[i + 1];
          for (let s = 0; s < segs; s++) {
            const s2 = full ? (s + 1) % segs : s + 1;
            const p00 = pt(r0, s), p10 = pt(r0, s2), p11 = pt(r1, s2), p01 = pt(r1, s);
            quad(p00, p10, p11, p01);
            if (doubleSide) quad(p01, p11, p10, p00);
          }
        }
      };
      // Tubo esculpido entre dos puntos 3D (para mangos, arcos curvos, astas!)
      const tube = (p0, p1, r0, r1, segs = 6) => {
        const dx = p1[0]-p0[0], dy = p1[1]-p0[1], dz = p1[2]-p0[2];
        const l = Math.hypot(dx, dy, dz) || 1;
        const fx = dx/l, fy = dy/l, fz = dz/l;
        let ax = Math.abs(fy) < 0.9 ? 0 : 1, ay = Math.abs(fy) < 0.9 ? 1 : 0, az = 0;
        let rx = fy*az - fz*ay, ry = fz*ax - fx*az, rz = fx*ay - fy*ax;
        const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
        const ux = ry*fz - rz*fy, uy = rz*fx - rx*fz, uz = rx*fy - ry*fx;
        const ring = (p, rad) => Array.from({ length: segs }, (_, i) => {
          const a = (i / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          return [p[0] + (rx*ca + ux*sa)*rad, p[1] + (ry*ca + uy*sa)*rad, p[2] + (rz*ca + uz*sa)*rad];
        });
        const a = ring(p0, r0), b = ring(p1, r1);
        for (let i = 0; i < segs; i++) {
          const j = (i + 1) % segs;
          quad(a[i], a[j], b[j], b[i]);
        }
      };
      const box = (cx, cy, cz, sx, sy, sz, rx = 0) => {
        const hx = sx*0.5, hy = sy*0.5, hz = sz*0.5, cr = Math.cos(rx), sr = Math.sin(rx);
        const P = (x, y, z) => [cx + x, cy + y*cr - z*sr, cz + y*sr + z*cr];
        quad(P(-hx,-hy,hz), P(hx,-hy,hz), P(hx,hy,hz), P(-hx,hy,hz));
        quad(P(hx,-hy,-hz), P(-hx,-hy,-hz), P(-hx,hy,-hz), P(hx,hy,-hz));
        quad(P(hx,-hy,hz), P(hx,-hy,-hz), P(hx,hy,-hz), P(hx,hy,hz));
        quad(P(-hx,-hy,-hz), P(-hx,-hy,hz), P(-hx,hy,hz), P(-hx,hy,-hz));
        quad(P(-hx,hy,hz), P(hx,hy,hz), P(hx,hy,-hz), P(-hx,hy,-hz));
        quad(P(-hx,-hy,-hz), P(hx,-hy,-hz), P(hx,-hy,hz), P(-hx,-hy,hz));
      };
      return { setMat, tri, quad, lathe, tube, box, build: () => mkMesh(v, n, uv, idx) };
    }

    const boxVao = (() => { const g = buildGeom('wood'); g.box(0, 0, 0, 1, 1, 1); return g.build(); })();

    // === MALLAS ESCULPIDAS Y TEXTURIZADAS ===
    // Punto exacto de agarre en palma:
    //   RightHand: (0, 0.115, -0.042), eje -X = adelante, +Y = dedos/abajo, -Z = palma adentro
    //   LeftHand:  (0, 0.115, +0.042), eje -X = adelante, +Y = dedos/abajo, +Z = palma adentro
    const PROP_MESH = {
      // --- CASCOS, SOMBREROS Y CAPUCHAS ---
      infantryHelm: (() => {
        const g = buildGeom('steel');
        g.lathe([[0.255,0.295,0.28,0.08],[0.268,0.308,0.32,0.08],[0.250,0.288,0.42,0.08],[0.205,0.238,0.51,0.08],[0.125,0.145,0.57,0.08],[0.015,0.018,0.61,0.08]], 12);
        g.lathe([[0.275,0.310,0.08,0.06],[0.262,0.298,0.20,0.07],[0.258,0.296,0.30,0.08]], 10, 0.62, Math.PI*2-0.62, true);
        g.box(0, 0.23, 0.365, 0.055, 0.17, 0.045, 0.08);
        g.box(0, 0.315, 0.36, 0.22, 0.04, 0.07, 0.18);
        return g.build();
      })(),
      infantryTrim: (() => {
        const g = buildGeom('steel');
        g.lathe([[0.272,0.312,0.295,0.08],[0.274,0.314,0.335,0.08]], 12);
        return g.build();
      })(),
      infantryCrest: (() => {
        const g = buildGeom('cloth');
        g.box(0, 0.61, 0.16, 0.065, 0.11, 0.15, 0.25);
        g.box(0, 0.64, 0.04, 0.070, 0.13, 0.17, -0.05);
        g.box(0, 0.60, -0.10, 0.065, 0.12, 0.16, -0.35);
        g.box(0, 0.50, -0.22, 0.055, 0.11, 0.14, -0.75);
        return g.build();
      })(),
      knightHelm: (() => {
        const g = buildGeom('steel');
        g.lathe([[0.295,0.315,-0.02,0.08],[0.245,0.270,0.05,0.08],[0.268,0.305,0.24,0.08],[0.264,0.300,0.38,0.08],[0.220,0.250,0.49,0.08],[0.135,0.155,0.57,0.08],[0.015,0.018,0.63,0.08]], 10);
        const top=[0,0.35,0.42], bot=[0,0.08,0.38], midL=[-0.23,0.24,0.30], midR=[0.23,0.24,0.30], topL=[-0.21,0.36,0.29], topR=[0.21,0.36,0.29], botL=[-0.19,0.08,0.27], botR=[0.19,0.08,0.27], nose=[0,0.22,0.46];
        g.tri(top,topL,nose); g.tri(top,nose,topR); g.tri(nose,topL,midL); g.tri(nose,midR,topR);
        g.tri(nose,midL,botL); g.tri(nose,botR,midR); g.tri(nose,botL,bot); g.tri(nose,bot,botR);
        return g.build();
      })(),
      knightVisorSlit: (() => {
        const g = buildGeom('steel');
        g.box(-0.08, 0.29, 0.385, 0.16, 0.042, 0.045, 0);
        g.box(0.08, 0.29, 0.385, 0.16, 0.042, 0.045, 0);
        g.box(0, 0.29, 0.435, 0.07, 0.042, 0.055, 0);
        return g.build();
      })(),
      knightCrown: (() => {
        const g = buildGeom('steel');
        g.lathe([[0.272,0.312,0.365,0.08],[0.270,0.310,0.405,0.08]], 10);
        return g.build();
      })(),
      knightPlume: (() => {
        const g = buildGeom('cloth');
        g.box(0, 0.65, 0.10, 0.08, 0.14, 0.18, 0.12);
        g.box(0, 0.67, -0.05, 0.09, 0.16, 0.20, -0.22);
        g.box(0, 0.59, -0.20, 0.085, 0.15, 0.20, -0.58);
        g.box(0, 0.45, -0.31, 0.075, 0.14, 0.19, -0.95);
        g.box(0, 0.28, -0.37, 0.06, 0.13, 0.16, -1.25);
        return g.build();
      })(),
      strawHat: (() => {
        const g = buildGeom('cloth');
        g.lathe([[0.54,0.56,0.34,0.08],[0.42,0.44,0.39,0.08],[0.25,0.27,0.42,0.08],[0.24,0.26,0.49,0.08],[0.19,0.21,0.57,0.08],[0.09,0.10,0.62,0.08],[0.01,0.01,0.64,0.08]], 12, 0, Math.PI*2, true);
        return g.build();
      })(),
      strawBand: (() => {
        const g = buildGeom('cloth');
        g.lathe([[0.258,0.278,0.415,0.08],[0.252,0.272,0.465,0.08]], 12);
        return g.build();
      })(),
      merchantCap: (() => {
        const g = buildGeom('cloth');
        g.lathe([[0.24,0.27,0.35,0.08],[0.34,0.37,0.43,0.09],[0.33,0.36,0.51,0.09],[0.22,0.24,0.57,0.08],[0.02,0.02,0.59,0.08]], 10);
        return g.build();
      })(),
      merchantFeather: (() => {
        const g = buildGeom('cloth');
        g.box(0.24, 0.56, 0.02, 0.045, 0.16, 0.08, -0.25);
        g.box(0.27, 0.69, -0.06, 0.040, 0.17, 0.09, -0.55);
        g.box(0.29, 0.78, -0.17, 0.030, 0.14, 0.07, -0.95);
        return g.build();
      })(),
      hood: (() => {
        const g = buildGeom('cloth');
        g.lathe([[0.30,0.31,0.02,0.05],[0.27,0.29,0.18,0.07],[0.27,0.31,0.36,0.08],[0.24,0.28,0.48,0.07],[0.16,0.20,0.56,0.05],[0.02,0.02,0.60,0.03]], 10, 0.48, Math.PI*2-0.48, true);
        g.lathe([[0.27,0.33,0.37,0.10],[0.23,0.28,0.48,0.09],[0.14,0.18,0.56,0.06],[0.02,0.02,0.60,0.03]], 10);
        g.box(0, 0.43, -0.24, 0.22, 0.20, 0.20, -0.45);
        g.box(0, 0.33, -0.36, 0.14, 0.14, 0.18, -0.70);
        g.box(0, 0.23, -0.45, 0.07, 0.09, 0.14, -0.95);
        return g.build();
      })(),

      // --- HERRAMIENTAS Y ARMAS ESCULPIDAS Y TEXTURIZADAS (centradas en la palma: [0,0,0] = agarre!) ---
      // 1) Azada campesina: mango cilíndrico ahusado + empuñadura de cuero + hoja forjada curva
      hoeShaft: (() => {
        const g = buildGeom('wood');
        // En RightHand: -X adelante, +X atrás (solo 0.26 atrás para no atravesar el brazo!)
        g.tube([0.28, 0, 0], [-1.32, 0, 0], 0.034, 0.042, 7);
        g.setMat('leather');
        g.tube([0.09, 0, 0], [-0.11, 0, 0], 0.046, 0.046, 7); // empuñadura justo donde cierra la mano
        return g.build();
      })(),
      hoeBlade: (() => {
        const g = buildGeom('steel');
        g.tube([-1.24, 0, 0], [-1.36, 0, 0], 0.055, 0.055, 6); // casquillo de hierro
        // Hoja de azada curva hacia abajo (+Y en RightHand) y biselada
        g.quad([-1.34, 0.02, -0.09], [-1.34, 0.02, 0.09], [-1.26, 0.34, 0.12], [-1.26, 0.34, -0.12]);
        g.quad([-1.30, 0.02, 0.09], [-1.30, 0.02, -0.09], [-1.22, 0.34, -0.12], [-1.22, 0.34, 0.12]);
        g.quad([-1.34, 0.02, 0.09], [-1.30, 0.02, 0.09], [-1.22, 0.34, 0.12], [-1.26, 0.34, 0.12]);
        g.quad([-1.30, 0.02, -0.09], [-1.34, 0.02, -0.09], [-1.26, 0.34, -0.12], [-1.22, 0.34, -0.12]);
        g.quad([-1.26, 0.34, -0.12], [-1.26, 0.34, 0.12], [-1.22, 0.34, 0.12], [-1.22, 0.34, -0.12]);
        return g.build();
      })(),

      // 2) Hacha barbada de leñador: mango curvo ergonómico con pomo + cabeza barbada biselada
      axeShaft: (() => {
        const g = buildGeom('wood');
        g.tube([0.20, 0.02, 0], [0.12, 0, 0], 0.052, 0.036, 7); // pomo trasero
        g.tube([0.12, 0, 0], [-0.45, -0.01, 0], 0.036, 0.042, 7);
        g.tube([-0.45, -0.01, 0], [-1.08, 0.02, 0], 0.042, 0.046, 7);
        g.setMat('leather');
        g.tube([0.08, 0, 0], [-0.10, 0, 0], 0.046, 0.046, 7); // agarre de cuero
        return g.build();
      })(),
      axeHead: (() => {
        const g = buildGeom('steel');
        // Ojo/casquillo abrazando el mango
        g.box(-0.96, 0.02, 0, 0.18, 0.13, 0.10);
        // Hoja barbada ensanchada con filo afilado hacia abajo (+Y en RightHand)
        const s = 0.036, e = 0.008;
        const p = (x, y, z) => [x, y, z];
        for (const sg of [1, -1]) {
          g.quad(p(-1.04, 0.06, sg*s), p(-0.88, 0.06, sg*s), p(-0.76, 0.42, sg*e), p(-1.12, 0.38, sg*e));
        }
        g.quad(p(-1.12, 0.38, -e), p(-1.12, 0.38, e), p(-0.76, 0.42, e), p(-0.76, 0.42, -e)); // filo curvo
        g.quad(p(-1.04, 0.06, -s), p(-1.04, 0.06, s), p(-1.12, 0.38, e), p(-1.12, 0.38, -e));
        g.quad(p(-0.88, 0.06, s), p(-0.88, 0.06, -s), p(-0.76, 0.42, -e), p(-0.76, 0.42, e));
        return g.build();
      })(),

      // 3) Espada medieval realista (empuñadura de cuero en palma + pomo + guarda biselada + hoja en diamante con punta!)
      swordHilt: (() => {
        const g = buildGeom('leather');
        g.tube([0.14, 0, 0], [-0.14, 0, 0], 0.038, 0.042, 7);
        return g.build();
      })(),
      swordGuard: (() => {
        const g = buildGeom('steel');
        g.tube([0.14, 0, 0], [0.22, 0, 0], 0.056, 0.042, 7); // pomo redondeado
        g.box(-0.16, 0, 0, 0.075, 0.38, 0.085); // guarda transversal
        g.box(-0.16, 0.20, 0, 0.095, 0.05, 0.095);
        g.box(-0.16, -0.20, 0, 0.095, 0.05, 0.095);
        return g.build();
      })(),
      swordBlade: (() => {
        const g = buildGeom('steel');
        // Hoja con sección romboidal (cresta central + filos delgados + punta afilada!)
        const x0 = -0.19, xm = -1.16, xt = -1.36;
        const w0 = 0.072, wm = 0.054, t0 = 0.028, tm = 0.018;
        const tip = [xt, 0, 0];
        const r = (x, w, t) => [[x, w, 0], [x, 0, t], [x, -w, 0], [x, 0, -t]];
        const A = r(x0, w0, t0), B = r(xm, wm, tm);
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          g.quad(A[i], A[j], B[j], B[i]);
          g.tri(B[i], B[j], tip);
        }
        return g.build();
      })(),

      // 4) Arco largo recurvo realista (LeftHand: [0,0,0] = empuñadura central, Y = vertical arriba/abajo, -X = frente!)
      bowWood: (() => {
        const g = buildGeom('wood');
        // 8 tramos curvos formando un auténtico arco recurvo medieval!
        const pts = [
          [-0.08, -0.92, 0], // punta superior recurvada
          [-0.19, -0.78, 0],
          [-0.25, -0.52, 0],
          [-0.17, -0.24, 0],
          [-0.06,  0.00, 0], // centro en la mano
          [-0.17,  0.24, 0],
          [-0.25,  0.52, 0],
          [-0.19,  0.78, 0],
          [-0.08,  0.92, 0], // punta inferior recurvada
        ];
        const rads = [0.020, 0.028, 0.036, 0.040, 0.044, 0.040, 0.036, 0.028, 0.020];
        for (let i = 0; i < pts.length - 1; i++) g.tube(pts[i], pts[i + 1], rads[i], rads[i + 1], 7);
        g.setMat('leather');
        g.tube([-0.07, -0.11, 0], [-0.07, 0.11, 0], 0.050, 0.050, 7); // empuñadura de cuero
        return g.build();
      })(),
      bowString: (() => {
        const g = buildGeom('cloth');
        // Cuerda tensa uniendo ambas puntas + flecha lista apoyada en el arco!
        g.tube([-0.08, -0.92, 0], [0.06, 0.0, 0], 0.011, 0.011, 5);
        g.tube([0.06, 0.0, 0], [-0.08, 0.92, 0], 0.011, 0.011, 5);
        g.setMat('wood');
        g.tube([0.06, -0.05, 0.02], [-0.78, -0.05, 0.02], 0.015, 0.015, 5); // astil de flecha
        g.setMat('steel');
        g.tube([-0.78, -0.05, 0.02], [-0.90, -0.05, 0.02], 0.032, 0.004, 4); // punta de flecha
        return g.build();
      })(),

      // 5) Daga curva de espía (empuñadura de cuero + hoja curva afilada)
      daggerHilt: (() => {
        const g = buildGeom('leather');
        g.tube([0.09, 0, 0], [-0.10, 0, 0], 0.032, 0.036, 6);
        g.setMat('steel');
        g.box(-0.11, 0, 0, 0.045, 0.18, 0.055);
        return g.build();
      })(),
      daggerBlade: (() => {
        const g = buildGeom('steel');
        g.tube([-0.12, 0, 0], [-0.42, 0.03, 0], 0.034, 0.024, 4);
        g.tube([-0.42, 0.03, 0], [-0.72, 0.10, 0], 0.024, 0.004, 4);
        return g.build();
      })(),

      // 6) Escudo heráldico GRANDE (heater shield con volumen + borde metálico resaltado!)
      heaterShield: (() => {
        const g = buildGeom('shield');
        const fz = -0.055, bz = 0.055;
        const pts = [[-0.48,-0.50],[0.48,-0.50],[0.46,0.06],[0.26,0.38],[0,0.56],[-0.26,0.38],[-0.46,0.06]];
        const cf = [0, 0, fz - 0.035], cb = [0, 0, bz];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          g.tri(cf, [b[0],b[1],fz], [a[0],a[1],fz], [0.5,0.5], [b[0]+0.5,b[1]+0.5], [a[0]+0.5,a[1]+0.5]);
          g.tri(cb, [a[0],a[1],bz], [b[0],b[1],bz]);
          g.quad([a[0],a[1],fz], [b[0],b[1],fz], [b[0],b[1],bz], [a[0],a[1],bz]);
        }
        return g.build();
      })(),
      heaterRim: (() => {
        const g = buildGeom('steel');
        const pts = [[-0.48,-0.50],[0.48,-0.50],[0.46,0.06],[0.26,0.38],[0,0.56],[-0.26,0.38],[-0.46,0.06]];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          g.tube([a[0], a[1], -0.04], [b[0], b[1], -0.04], 0.038, 0.038, 5);
        }
        // Umbo central de acero en el frente del escudo
        g.tube([0, -0.04, -0.08], [0, -0.04, -0.14], 0.11, 0.03, 7);
        return g.build();
      })(),
    };

    // Pintor procedural de ROPA MEDIEVAL REINA ROJA sobre el mapa UV exacto de Kenney (512x512)
    const skinCache = new Map();
    function getSkinTex(role, fac) {
      const key = `${role}_${fac.banner1}_${fac.surcoat}`;
      if (skinCache.has(key)) return skinCache.get(key);
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512;
      const ctx = cv.getContext('2d');
      const W = 512, H = 512;
      const R = (u, v, uw, vh, col) => { ctx.fillStyle = col; ctx.fillRect(Math.round(u*W), Math.round(v*H), Math.max(1, Math.round(uw*W)), Math.max(1, Math.round(vh*H))); };
      const roleCfg = {
        idle:       { skin: '#e8b896', hair: '#5c3c24', tunic: '#d8ceb8', vest: '#7a5a3a', pants: '#4f4034', boot: '#332218', belt: '#2b1c12', buckle: '#e0b84c', sleeves: '#d8ceb8', glove: '#e8b896', trim: '#8a6b48' },
        villager_f: { skin: '#f0c4a4', hair: '#4a2c18', tunic: '#c48a42', vest: '#8c4c26', pants: '#6e492e', boot: '#3a2417', belt: '#422818', buckle: '#e8c45a', sleeves: '#efe4cc', glove: '#f0c4a4', trim: '#f2e4c8', fem: true },
        farm:       { skin: '#dfa984', hair: '#6b4728', tunic: '#5a7838', vest: '#465e2a', pants: '#5c4b36', boot: '#38291d', belt: '#332215', buckle: '#cfa848', sleeves: '#e2d8be', glove: '#dfa984', trim: '#c7b888', mud: true },
        sawmill:    { skin: '#d9a47e', hair: '#3b2416', tunic: '#8c5530', vest: '#5c371e', pants: '#3d3632', boot: '#2b1e16', belt: '#24170e', buckle: '#b89440', sleeves: '#e0d6c2', glove: '#6e482e', trim: '#6e4326', beard: true },
        market:     { skin: '#ecc09e', hair: '#36231a', tunic: fac.banner1, vest: fac.surcoat, pants: '#2d2633', boot: '#241814', belt: '#1e1612', buckle: '#f5d25c', sleeves: fac.banner1, glove: '#ecc09e', trim: fac.trim, gold: true, stache: true },
        infantry:   { skin: '#e0ae8a', hair: '#473020', tunic: fac.banner1, vest: '#8c969e', pants: '#4a525a', boot: '#2b2e33', belt: '#362316', buckle: '#e8c45a', sleeves: '#9aa4ad', glove: '#7a848d', trim: fac.trim, armor: true, cross: true },
        archers:    { skin: '#e2b28e', hair: '#523822', tunic: '#3a542f', vest: '#634329', pants: '#3b372c', boot: '#2e2116', belt: '#2b1d12', buckle: '#d4af4c', sleeves: '#4d6b3f', glove: '#5c3c24', trim: fac.banner1, baldric: true },
        cavalry:    { skin: '#e0ae8a', hair: '#362418', tunic: fac.surcoat, vest: '#b4c0c9', pants: '#7c8791', boot: '#4d555e', belt: '#3d2415', buckle: '#f5d25c', sleeves: '#c2cdd6', glove: '#8e99a3', trim: fac.trim, plate: true, cross: true },
        spy:        { skin: '#dfb294', hair: '#181c22', tunic: '#222830', vest: '#15191f', pants: '#191e24', boot: '#101418', belt: '#2c1e24', buckle: fac.banner1, sleeves: '#1d2229', glove: '#12161c', trim: fac.banner1, mask: true },
      };
      const cfg = roleCfg[role] || roleCfg.idle;
      R(0, 0, 1, 1, cfg.tunic);
      R(0.01, 0.01, 0.61, 0.42, cfg.skin);
      R(0.01, 0.01, 0.61, 0.145, cfg.hair);
      R(0.01, 0.145, 0.21, 0.25, cfg.hair);
      R(0.42, 0.145, 0.20, 0.25, cfg.hair);
      R(0.24, 0.145, 0.16, 0.026, cfg.hair);
      if (cfg.fem) { R(0.21, 0.145, 0.035, 0.20, cfg.hair); R(0.39, 0.145, 0.035, 0.20, cfg.hair); }
      R(0.258, 0.192, 0.038, 0.012, cfg.hair); R(0.338, 0.192, 0.038, 0.012, cfg.hair);
      R(0.264, 0.208, 0.026, 0.026, '#ffffff'); R(0.270, 0.212, 0.018, 0.020, '#1a1512');
      R(0.344, 0.208, 0.026, 0.026, '#ffffff'); R(0.348, 0.212, 0.018, 0.020, '#1a1512');
      R(0.294, 0.262, 0.048, 0.012, cfg.fem ? '#b85c5c' : '#8c5442');
      if (cfg.beard) { R(0.245, 0.252, 0.145, 0.075, cfg.hair); R(0.29, 0.262, 0.05, 0.014, '#c28868'); }
      if (cfg.stache) { R(0.275, 0.246, 0.088, 0.016, cfg.hair); }
      if (cfg.mask) { R(0.22, 0.238, 0.20, 0.12, '#14181e'); R(0.22, 0.238, 0.20, 0.012, cfg.trim); }

      R(0.00, 0.46, 0.60, 0.54, cfg.tunic);
      R(0.00, 0.50, 0.60, 0.14, cfg.sleeves);
      R(0.00, 0.64, 0.60, 0.025, cfg.trim);
      if (cfg.plate) {
        R(0.00, 0.66, 0.60, 0.29, cfg.tunic);
        R(0.00, 0.66, 0.60, 0.055, cfg.vest);
        R(0.00, 0.88, 0.60, 0.065, cfg.vest);
        for (let y = 0.50; y < 0.64; y += 0.03) R(0.00, y, 0.60, 0.008, '#8a959e');
      } else if (cfg.armor) {
        for (let y = 0.50; y < 0.65; y += 0.022) R(0.00, y, 0.60, 0.010, '#6c7680');
        R(0.00, 0.66, 0.60, 0.29, cfg.tunic);
        R(0.00, 0.66, 0.60, 0.03, cfg.trim);
      } else {
        R(0.04, 0.68, 0.52, 0.26, cfg.vest);
        R(0.27, 0.67, 0.06, 0.10, cfg.tunic);
      }
      if (cfg.cross) { R(0.285, 0.70, 0.036, 0.18, cfg.trim); R(0.235, 0.75, 0.136, 0.034, cfg.trim); }
      if (cfg.baldric) { for (let k = 0; k < 10; k++) R(0.18 + k * 0.024, 0.67 + k * 0.026, 0.045, 0.034, '#3d2716'); }
      if (cfg.gold) { R(0.00, 0.665, 0.60, 0.022, cfg.trim); R(0.285, 0.67, 0.030, 0.27, cfg.trim); }
      R(0.00, 0.465, 0.60, 0.038, cfg.belt);
      R(0.00, 0.945, 0.60, 0.055, cfg.belt);
      R(0.275, 0.948, 0.056, 0.044, cfg.buckle);

      R(0.62, 0.05, 0.20, 0.44, cfg.boot);
      R(0.62, 0.14, 0.20, 0.028, cfg.buckle);
      R(0.62, 0.32, 0.20, 0.028, cfg.buckle);
      R(0.79, 0.12, 0.21, 0.62, cfg.glove);
      R(0.79, 0.12, 0.21, 0.04, cfg.trim);
      R(0.60, 0.74, 0.40, 0.26, cfg.pants);
      R(0.60, 0.75, 0.40, 0.025, cfg.belt);
      R(0.60, 0.91, 0.40, 0.09, cfg.boot);
      if (cfg.mud) { R(0.64, 0.87, 0.09, 0.05, '#6b5539'); R(0.82, 0.86, 0.11, 0.06, '#6b5539'); }

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      skinCache.set(key, tex);
      return tex;
    }

    function sampleTrack(tr, time, isQuat) {
      const k = tr.k, v = tr.v, n = k.length, st = isQuat ? 4 : 3;
      let i = 0;
      while (i < n - 2 && k[i + 1] <= time) i++;
      const t0 = k[i], t1 = k[i + 1], f = t1 > t0 ? Math.max(0, Math.min(1, (time - t0) / (t1 - t0))) : 0;
      const a = i * st, b = (i + 1) * st;
      if (!isQuat) return [v[a] + (v[b] - v[a]) * f, v[a + 1] + (v[b + 1] - v[a + 1]) * f, v[a + 2] + (v[b + 2] - v[a + 2]) * f];
      let d = v[a] * v[b] + v[a + 1] * v[b + 1] + v[a + 2] * v[b + 2] + v[a + 3] * v[b + 3];
      const sg = d < 0 ? -1 : 1;
      let rx = v[a] + (v[b] * sg - v[a]) * f, ry = v[a + 1] + (v[b + 1] * sg - v[a + 1]) * f;
      let rz = v[a + 2] + (v[b + 2] * sg - v[a + 2]) * f, rw = v[a + 3] + (v[b + 3] * sg - v[a + 3]) * f;
      const l = Math.hypot(rx, ry, rz, rw) || 1;
      return [rx / l, ry / l, rz / l, rw / l];
    }

    // Quaterniones de flexión natural de dedos para agarrar empuñaduras sin atravesar la mano!
    const Q_CURL_R  = [0.46, 0, 0, 0.89];   // ~55° flexión hacia la palma derecha (-Z)
    const Q_CURL_L  = [-0.46, 0, 0, 0.89];  // ~55° flexión hacia la palma izquierda (+Z)
    const Q_THUMB_R = [0.22, 0.25, -0.35, 0.88];
    const Q_THUMB_L = [-0.22, -0.25, 0.35, 0.88];

    function evalPose(m, animKey, t, holdR, holdL) {
      const an = anims[animKey] || anims.walk;
      const tm = an.dur > 0 ? (t % an.dur) : 0;
      const visit = (ni, parentMat) => {
        const nd = m.nodes[ni];
        const tr = an.tracks[nd.name];
        const pos = tr?.t ? sampleTrack(tr.t, tm, false) : nd.t;
        let rot = tr?.r ? sampleTrack(tr.r, tm, true) : nd.r;
        // Cerrar los dedos sobre la empuñadura cuando sostiene herramienta/arma!
        if (holdR && nd.name) {
          if (nd.name.startsWith('RightHandIndex')) rot = qMul(rot, Q_CURL_R);
          else if (nd.name.startsWith('RightHandThumb')) rot = qMul(rot, Q_THUMB_R);
        }
        if (holdL && nd.name) {
          if (nd.name.startsWith('LeftHandIndex')) rot = qMul(rot, Q_CURL_L);
          else if (nd.name.startsWith('LeftHandThumb')) rot = qMul(rot, Q_THUMB_L);
        }
        const loc = mTRS(pos, rot, nd.s);
        if (parentMat) mMul(parentMat, loc, m.world[ni]);
        else m.world[ni].set(loc);
        for (const ci of nd.ch) visit(ci, m.world[ni]);
      };
      for (const ri of m.roots) visit(ri, null);
      const tmp = new Float32Array(16);
      for (let j = 0; j < m.joints.length; j++) {
        const ibmSub = m.ibm.subarray(j * 16, j * 16 + 16);
        mMul(m.world[m.joints[j]], ibmSub, tmp);
        m.jMats.set(tmp, j * 16);
      }
    }

    function drawBoneMesh(mesh, boneMat, tx, ty, tz, sx, sy, sz, hexCol) {
      gl.bindVertexArray(mesh.vao);
      gl.vertexAttribI4ui(3, 0, 0, 0, 0);
      const loc = new Float32Array([sx,0,0,0, 0,sy,0,0, 0,0,sz,0, tx,ty,tz,1]);
      const pm = mMul(boneMat, loc);
      gl.uniformMatrix4fv(U.uPropMat, false, pm);
      const rgb = hexRgb(hexCol);
      gl.uniform3f(U.uPropCol, rgb[0], rgb[1], rgb[2]);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }

    // Centros exactos de agarre dentro de la palma cerrada
    const RH_GRIP = [0.0, 0.115, -0.044];
    const LH_GRIP = [0.0, 0.115,  0.044];

    function drawProps(m, role, fac) {
      gl.uniform1f(U.uSkinned, 0);
      gl.uniform1f(U.uUseTex, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, propTex);
      const H = m.world[m.byName.Head];
      const RH = m.world[m.byName.RightHand];
      const LH = m.world[m.byName.LeftHand];
      const CH = m.world[m.byName.Chest];

      if (role === 'farm' && H && RH) {
        drawBoneMesh(PROP_MESH.strawHat, H, 0, 0, 0, 1, 1, 1, '#e6c866');
        drawBoneMesh(PROP_MESH.strawBand, H, 0, 0, 0, 1, 1, 1, fac.banner1);
        drawBoneMesh(PROP_MESH.hoeShaft, RH, ...RH_GRIP, 1, 1, 1, '#7a5230');
        drawBoneMesh(PROP_MESH.hoeBlade, RH, ...RH_GRIP, 1, 1, 1, '#a9b4bd');
      } else if (role === 'sawmill' && RH) {
        drawBoneMesh(PROP_MESH.axeShaft, RH, ...RH_GRIP, 1, 1, 1, '#754e2c');
        drawBoneMesh(PROP_MESH.axeHead, RH, ...RH_GRIP, 1, 1, 1, '#cfd9e0');
      } else if (role === 'market' && H) {
        drawBoneMesh(PROP_MESH.merchantCap, H, 0, 0, 0, 1, 1, 1, fac.banner1);
        drawBoneMesh(PROP_MESH.merchantFeather, H, 0, 0, 0, 1, 1, 1, '#f7db74');
      } else if (role === 'infantry' && H && RH && LH) {
        drawBoneMesh(PROP_MESH.infantryHelm, H, 0, 0, 0, 1, 1, 1, '#a8b4be');
        drawBoneMesh(PROP_MESH.infantryTrim, H, 0, 0, 0, 1, 1, 1, '#e2be5a');
        drawBoneMesh(PROP_MESH.infantryCrest, H, 0, 0, 0, 1, 1, 1, fac.banner1);
        drawBoneMesh(PROP_MESH.swordHilt, RH, ...RH_GRIP, 1, 1, 1, '#5e3b22');
        drawBoneMesh(PROP_MESH.swordGuard, RH, ...RH_GRIP, 1, 1, 1, '#e8c45a');
        drawBoneMesh(PROP_MESH.swordBlade, RH, ...RH_GRIP, 1, 1, 1, '#e2ebf2');
        // Escudo heráldico GRANDE (1.08 x 1.38) con borde metálico y umbo!
        drawBoneMesh(PROP_MESH.heaterShield, LH, -0.06, 0.08, -0.17, 1.08, 1.38, 1.10, fac.banner1);
        drawBoneMesh(PROP_MESH.heaterRim, LH, -0.06, 0.08, -0.17, 1.08, 1.38, 1.10, '#cfd8e0');
        drawBoneMesh(boxVao, LH, -0.06, 0.06, -0.255, 0.16, 0.96, 0.03, fac.trim);
        drawBoneMesh(boxVao, LH, -0.06, -0.06, -0.255, 0.68, 0.16, 0.03, fac.trim);
      } else if (role === 'archers' && H && LH && CH) {
        drawBoneMesh(PROP_MESH.hood, H, 0, 0, 0, 1, 1, 1, '#3d5832');
        drawBoneMesh(PROP_MESH.bowWood, LH, ...LH_GRIP, 1, 1, 1, '#8c5d32');
        drawBoneMesh(PROP_MESH.bowString, LH, ...LH_GRIP, 1, 1, 1, '#ede4ce');
        drawBoneMesh(boxVao, CH, 0.16, 0.18, -0.32, 0.24, 0.80, 0.22, '#5c3c22');
        drawBoneMesh(boxVao, CH, 0.16, 0.62, -0.32, 0.18, 0.18, 0.18, fac.banner1);
      } else if (role === 'cavalry' && H && RH && LH) {
        drawBoneMesh(PROP_MESH.knightHelm, H, 0, 0, 0, 1, 1, 1, '#c4cfd8');
        drawBoneMesh(PROP_MESH.knightVisorSlit, H, 0, 0, 0, 1, 1, 1, '#1a1e24');
        drawBoneMesh(PROP_MESH.knightCrown, H, 0, 0, 0, 1, 1, 1, '#f0cc62');
        drawBoneMesh(PROP_MESH.knightPlume, H, 0, 0, 0, 1, 1, 1, fac.banner1);
        drawBoneMesh(PROP_MESH.swordHilt, RH, ...RH_GRIP, 1.12, 1.12, 1.12, '#4e301c');
        drawBoneMesh(PROP_MESH.swordGuard, RH, ...RH_GRIP, 1.12, 1.12, 1.12, '#f5d266');
        drawBoneMesh(PROP_MESH.swordBlade, RH, ...RH_GRIP, 1.15, 1.12, 1.12, '#edf4fa');
        // Escudo real GRANDE (1.20 x 1.54) con borde dorado y cruz heráldica!
        drawBoneMesh(PROP_MESH.heaterShield, LH, -0.06, 0.08, -0.19, 1.20, 1.54, 1.15, fac.surcoat);
        drawBoneMesh(PROP_MESH.heaterRim, LH, -0.06, 0.08, -0.19, 1.20, 1.54, 1.15, '#e8c45a');
        drawBoneMesh(boxVao, LH, -0.06, 0.06, -0.285, 0.19, 1.08, 0.03, fac.trim);
        drawBoneMesh(boxVao, LH, -0.06, -0.06, -0.285, 0.76, 0.19, 0.03, fac.trim);
      } else if (role === 'spy' && H && RH && LH) {
        drawBoneMesh(PROP_MESH.hood, H, 0, 0, 0, 1, 1, 1, '#1a2028');
        drawBoneMesh(PROP_MESH.daggerHilt, RH, ...RH_GRIP, 1, 1, 1, '#2a221d');
        drawBoneMesh(PROP_MESH.daggerBlade, RH, ...RH_GRIP, 1, 1, 1, '#d8e2eb');
        drawBoneMesh(PROP_MESH.daggerHilt, LH, ...LH_GRIP, 1, 1, 1, '#2a221d');
        drawBoneMesh(PROP_MESH.daggerBlade, LH, ...LH_GRIP, 1, 1, 1, '#d8e2eb');
      }
    }

    const ROLE_HOLD_R = { farm: 1, sawmill: 1, infantry: 1, cavalry: 1, spy: 1 };
    const ROLE_HOLD_L = { archers: 1, spy: 1 };

    function beginPass(vp, env) {
      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.uVP, false, vp);
      const sd = env.sunDir || [0.45, 0.78, 0.52];
      const sc = env.sunCol || [0.85, 0.81, 0.72];
      const ac = env.ambCol || [0.52, 0.56, 0.64];
      const fc = env.fogCol || [0.5, 0.6, 0.7];
      const cp = env.camPos || [0, 2, 6];
      gl.uniform3f(U.uSunDir, sd[0], sd[1], sd[2]);
      gl.uniform3f(U.uSunCol, sc[0], sc[1], sc[2]);
      gl.uniform3f(U.uAmbCol, ac[0], ac[1], ac[2]);
      gl.uniform3f(U.uFogCol, fc[0], fc[1], fc[2]);
      gl.uniform3f(U.uCamPos, cp[0], cp[1], cp[2]);
      gl.uniform1f(U.uFogDensity, env.fogDensity || 0);
    }

    function drawCharacter(bodyKey, role, fac, animKey, t, modelMat) {
      const m = models[bodyKey] || models.large;
      if (!m) return;
      evalPose(m, animKey, t, !!ROLE_HOLD_R[role], !!ROLE_HOLD_L[role]);
      gl.uniformMatrix4fv(U.uModel, false, modelMat);
      gl.uniformMatrix4fv(U.uJoints, false, m.jMats);
      gl.uniform1f(U.uSkinned, 1);
      gl.uniform1f(U.uUseTex, 1);
      gl.uniform3f(U.uPropCol, 1, 1, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, getSkinTex(role, fac));
      gl.uniform1i(U.uTex, 0);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
      drawProps(m, role, fac);
    }

    return {
      models,
      mWorldRTS,
      mRotY,
      beginPass,
      drawCharacter,
      endPass() { gl.bindVertexArray(null); },
    };
  };
})();

import fragment from "./print.frag?raw";

const pi = Math.PI,
  tau = 2 * pi;
const smooth = (a, b, t) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const deg = pi / 180;

// Rasterize the typography only once. Glyph fill and keyline occupy separate channels.
function typography(belt = false, info) {
  const el = document.createElement("canvas");
  el.width = 2048;
  el.height = belt ? 512 : 768;
  const c = el.getContext("2d");
  c.fillStyle = belt ? "#111114" : "black";
  c.fillRect(0, 0, el.width, el.height);
  function label(
    text,
    x,
    y,
    width,
    height,
    fill,
    outline = false,
    small = false,
  ) {
    c.save();
    c.font = small
      ? "bold 90px sans-serif"
      : '260px "FF Anton",Impact,sans-serif';
    c.lineJoin = "round";
    const m = c.measureText(text);
    c.translate(x, y);
    c.scale(
      width / (m.actualBoundingBoxRight + m.actualBoundingBoxLeft),
      height / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent),
    );
    c.translate(m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
    if (outline) {
      c.strokeStyle = "#00ff00";
      c.lineWidth = 6;
      c.strokeText(text, 0, 0);
    }
    c.fillStyle = fill;
    c.fillText(text, 0, 0);
    c.restore();
  }
  if (belt) {
    label("FRAMEFLOW", 12, 14, 2024, 390, "#f6f5f7");
    c.fillStyle = "#f9f8f7";
    c.fillRect(0, 419, 2048, 82);
    for (let x = 0; x < 2048; x += 1024) {
      label("FRAMEFLOW", x + 20, 432, 452, 54, "#15151a", false, true);
      c.fillStyle = "#17171a";
      c.beginPath();
      c.roundRect(x + 494, 425, 226, 70, 34);
      c.fill();
      label(
        info?.frames || "24 FPS",
        x + 515,
        437,
        183,
        45,
        "white",
        false,
        true,
      );
      label(
        info?.time || "STUDIO",
        x + 747,
        432,
        252,
        54,
        "#17171a",
        false,
        true,
      );
    }
  } else {
    label("FRAMEFLOW", 10, 7, 2028, 370, "#ff0000", true);
    label("100%", 12, 391, 2024, 370, "#ff0000", true);
  }
  return el;
}
function shader(gl, kind, source) {
  const s = gl.createShader(kind);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw Error(gl.getShaderInfoLog(s));
  return s;
}
function texture(gl, program, index, name, source) {
  gl.activeTexture(gl.TEXTURE0 + index);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1i(gl.getUniformLocation(program, name), index);
  return tex;
}
function randomSequence() {
  let n = 52014;
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}
// City-to-city curves, lifted above the unit sphere along great circles.
function routes() {
  const rand = randomSequence();
  const cities = [
    [-122, 38],
    [-118, 34],
    [-123, 49],
    [-112, 33],
    [-87, 42],
    [-74, 41],
    [-71, 42],
    [-81, 28],
    [-79, 43],
    [-99, 19],
    [-46, -23],
    [-3, 52],
    [13, 52],
    [2, 49],
    [5, 52],
    [18, 59],
    [139, 36],
    [114, 23],
    [121, 31],
    [104, 1],
    [151, -34],
    [77, 29],
  ];
  const at = ([lon, lat]) => {
    let a = lon * deg,
      b = lat * deg;
    return [Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
  };
  return Array.from({ length: 178 }, (_, i) => {
    const start = cities[i % 10],
      dest =
        cities[
          ((i % 10) + 1 + Math.floor(rand() * (cities.length - 10))) %
            cities.length
        ];
    const u = at(start),
      v = at(dest);
    const angle = Math.acos(
      Math.min(
        1,
        u.reduce((s, val, j) => s + val * v[j], 0),
      ),
    );
    const h = (0.04 + 0.36 * rand()) * Math.min(1, angle);
    const vertices = Array.from({ length: 43 }, (_, n) => {
      const s = n / 42,
        rad = 1.008 + Math.sin(s * pi) * h;
      const a = Math.sin(angle * (1 - s)) / Math.sin(angle),
        b = Math.sin(angle * s) / Math.sin(angle);
      return u.map((x, j) => (a * x + b * v[j]) * rad);
    });
    return {
      vertices,
      color: ["#ff5c24", "#345aff", "#fefaff", "#cc86ff", "#38ffe3", "#fff"][
        i % 6
      ],
      delay: rand() * 0.47,
      speed: 0.52 + rand() * 0.47,
    };
  });
}
function tracks(c, list, t, rad, yaw, tilt, pitch) {
  const w = c.canvas.width,
    h = c.canvas.height;
  c.clearRect(0, 0, w, h);
  if (t < 2.51) return;
  c.save();
  c.translate(w * 0.5, h * 0.5);
  c.rotate(tilt);
  c.scale(rad, rad);
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  c.lineCap = "round";
  for (const r of list) {
    const age = (t - 2.51 - r.delay) * r.speed;
    if (age < 0) continue;
    const head = (age * 1.7) % 1.45,
      tail = head - 0.72;
    c.strokeStyle = c.fillStyle = r.color;
    c.lineWidth = 0.0038;
    c.beginPath();
    let pen = false;
    for (let i = 0; i < 43; i++) {
      const s = i / 42;
      if (s > head || s < tail) continue;
      const [u, v, l] = r.vertices[i],
        x = u * cy - l * sy,
        z = u * sy + l * cy,
        y = v * cp - sp * z;
      if (sp * v + cp * z < 0 && x * x + y * y < 1) {
        pen = false;
        continue;
      }
      if (pen) c.lineTo(x, y);
      else c.moveTo(x, y);
      pen = true;
      if (i === Math.floor(head * 42)) {
        c.globalAlpha = 0.95;
        c.fillRect(x - 0.004, y - 0.004, 0.008, 0.008);
        c.globalAlpha = 0.27;
        c.fillRect(x - 0.009, y - 0.009, 0.018, 0.018);
      }
    }
    c.globalAlpha = 0.87;
    c.stroke();
  }
  c.restore();
}
export async function init(screen, overlay, signal, widget = null) {
  const image = new Image();
  image.src = "/intro/land.png";
  await Promise.all([image.decode(), document.fonts.load('260px "FF Anton"')]);
  if (signal.aborted) return;
  const gl = screen.getContext("webgl2", {
    alpha: !!widget,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) throw Error("WebGL2 unavailable");
  const program = gl.createProgram();
  const vs = shader(
    gl,
    gl.VERTEX_SHADER,
    `#version 300 es
 void main(){vec2 p=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);gl_Position=vec4(p,0.,1.);}`,
  );
  const fs = shader(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, "floating"), widget ? 1 : 0);
  const maps = [
    texture(gl, program, 0, "typeMap", typography()),
    texture(gl, program, 1, "land", image),
    texture(gl, program, 2, "banner", typography(true, widget)),
  ];
  const fields = Object.fromEntries(
    ["res", "t", "radius", "yaw", "tilt", "pitch"].map((k) => [
      k,
      gl.getUniformLocation(program, k),
    ]),
  );
  const paths = routes(),
    ctx = overlay.getContext("2d");
  function resize() {
    const w = screen.clientWidth,
      h = screen.clientHeight;
    const ratio = Math.min(
      2,
      widget ? 1.5 : devicePixelRatio,
      Math.sqrt(2250000 / (w * h)),
    );
    screen.width = Math.round(w * ratio);
    overlay.width = Math.round(w * ratio * (widget ? 1.21 : 1));
    screen.height = Math.round(h * ratio);
    overlay.height = Math.round(h * ratio * (widget ? 1.21 : 1));
    gl.viewport(0, 0, screen.width, screen.height);
    gl.uniform2f(fields.res, screen.width, screen.height);
  }
  resize();
  window.addEventListener("resize", resize, { signal });
  signal.addEventListener(
    "abort",
    () => {
      for (const tex of maps) gl.deleteTexture(tex);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
    { once: true },
  );
  return (t, camera) => {
    const rise = smooth(2.31, 2.88, t),
      end = smooth(3.75, 4.44, t);
    let radius =
      0.047 +
      0.086 * smooth(0.41, 0.81, t) +
      0.196 * rise +
      0.017 * Math.sin(pi * rise) +
      0.64 * end * end;
    let yaw =
      -0.14 -
      1.12 * smooth(2.27, 3.17, t) -
      0.29 * (t - 3.15) * (t > 3.15) -
      0.93 * Math.min(0, t - 2.32) -
      0.24 * end;
    let tilt = 0.36 - 0.46 * smooth(2.26, 3.08, t) + 0.018 * Math.sin(3 * t);
    let pitch = -0.36 - 0.12 * rise;
    if (camera) ({ radius, yaw, tilt, pitch } = camera);
    for (const [k, v] of Object.entries({ t, radius, yaw, tilt, pitch }))
      gl.uniform1f(fields[k], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    tracks(
      ctx,
      paths,
      t,
      Math.min(screen.width, screen.height) * radius,
      yaw,
      tilt,
      pitch,
    );
  };
}

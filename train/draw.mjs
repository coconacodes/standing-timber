// Draws ceilings with three.js, each with a mask of the joists' undersides. No photo is used.
// node train/draw.mjs . pictures/a 2000 1      (project, folder, how many, seed. SIZE=2 draws 640 x 480 for a test set)
import { createRequire } from "node:module"; import { join } from "node:path"; import fs from "node:fs"; import http from "node:http";
const [dir, out, count, seed0] = process.argv.slice(2), pw = createRequire(join(dir, "package.json"))("@playwright/test"), root = join(dir, "node_modules/three/build"), Z = +(process.env.SIZE ?? 1);
const srv = http.createServer((q, r) => { if (q.url === "/") { r.setHeader("content-type", "text/html"); return r.end(`<canvas id=c width=${320 * Z} height=${240 * Z}></canvas>`); } r.setHeader("content-type", "text/javascript"); try { r.end(fs.readFileSync(join(root, q.url))); } catch { r.end(); } }).listen(0);
await new Promise((r) => srv.on("listening", r));
const b = await pw.chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist"] }), p = await b.newPage(); p.on("pageerror", (e) => console.log(String(e))); await p.goto(`http://localhost:${srv.address().port}/`);
await p.evaluate(async () => {
  const T = await import("/three.module.js"), r = new T.WebGLRenderer({ canvas: document.getElementById("c"), preserveDrawingBuffer: true, antialias: true });
  r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; const flat = document.createElement("canvas"); flat.width = 320; flat.height = 240;
  window.make = (seed) => {
    let s = seed; const q = () => (s = (s * 16807) % 2147483647) / 2147483647, u = (a, z) => a + (z - a) * q(), yes = (k) => q() < k, pick = (a) => a[Math.floor(q() * a.length)];
    for (let i = 0; i < 5; i++) q();
    const hue = () => { const k = q(); // new pine, old brown, nearly black, grey, painted, reddish
      const [h, sa, l] = k < 0.25 ? [u(28, 42), u(30, 60), u(55, 78)] : k < 0.55 ? [u(18, 36), u(20, 55), u(22, 48)] : k < 0.68 ? [u(15, 40), u(5, 30), u(7, 20)] : k < 0.82 ? [u(20, 60), u(2, 14), u(35, 70)] : k < 0.93 ? [u(30, 220), u(0, 18), u(72, 95)] : [u(5, 20), u(30, 60), u(25, 45)]; return [h, sa, l]; };
    const css = ([h, sa, l], d = 0, a = 1) => `hsla(${h},${sa}%,${Math.max(2, Math.min(98, l + d))}%,${a})`;
    const wood = (col, rough) => { const c = document.createElement("canvas"); c.width = 512; c.height = 128; const x = c.getContext("2d"); x.fillStyle = css(col); x.fillRect(0, 0, 512, 128);
      for (let i = 0; i < 90; i++) { x.strokeStyle = css(col, u(-22, 18), u(0, 0.35) * rough); x.lineWidth = u(0.5, 3); const y = u(0, 128); x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(170, y + u(-10, 10), 340, y + u(-10, 10), 512, y + u(-5, 5)); x.stroke(); }
      for (let i = 0; i < u(0, 7) * rough; i++) { x.fillStyle = css(col, u(-30, -10), u(0.2, 0.8)); x.beginPath(); x.ellipse(u(0, 512), u(0, 128), u(3, 12), u(2, 6), 0, 0, 7); x.fill(); }
      if (fancy) motif(x, 512, 128, col, 1);
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
    let tone = null; const motif = (x, w, h, col, k) => { // carved or painted: the same mark over and over
      const step = u(18, 90), c2 = yes(0.5) ? css([u(0, 360), u(20, 70), u(20, 75)], 0, u(0.4, 1)) : css(col, yes(0.5) ? 28 : -28, u(0.4, 1)), kind = q(), a = u(0.15, 0.45); x.fillStyle = x.strokeStyle = c2; x.lineWidth = u(1, 4);
      for (let y = 0; y < h; y += step * k) for (let i = 0; i < w; i += step) { x.beginPath(); const cx = i + step / 2, cy = y + step * k / 2, z = step * a; if (kind < 0.35) x.arc(cx, cy, Math.min(z, step * k * 0.45), 0, 7); else if (kind < 0.7) { x.moveTo(cx - z, cy); x.lineTo(cx, cy - z * k); x.lineTo(cx + z, cy); x.lineTo(cx, cy + z * k); x.closePath(); } else x.rect(cx - z, cy - z * k, 2 * z, 2 * z * k); yes(0.5) ? x.fill() : x.stroke(); }
      if (yes(0.5)) { x.fillRect(0, h * 0.06, w, h * 0.05); x.fillRect(0, h * 0.89, w, h * 0.05); } };
    const deck = () => { const kind = q(), c = document.createElement("canvas"); c.width = c.height = 1024; const x = c.getContext("2d"), col = tone ? [...tone] : hue();
      if (kind < 0.24) { col[1] *= 0.3; col[2] = u(55, 95); x.fillStyle = css(col); x.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 500; i++) { x.fillStyle = css(col, u(-12, 8), u(0, 0.15)); x.beginPath(); x.ellipse(u(0, 1024), u(0, 1024), u(5, 90), u(5, 60), u(0, 3), 0, 7); x.fill(); } for (let i = 0; i < u(0, 6); i++) { x.strokeStyle = css(col, -40, u(0.2, 0.7)); x.beginPath(); let a = u(0, 1024), b2 = u(0, 1024); x.moveTo(a, b2); for (let j = 0; j < 9; j++) x.lineTo(a += u(-60, 90), b2 += u(-60, 60)); x.stroke(); } }
      else { const n = Math.round(9 / u(0.08, 0.3)), h = 1024 / n, vary = u(1, 14), line = u(0.2, 1); for (let i = 0; i < n; i++) { const d = u(-vary, vary); x.fillStyle = css(col, d); x.fillRect(0, i * h, 1024, h + 1); for (let k = 0; k < 7; k++) { x.strokeStyle = css(col, d + u(-18, 14), u(0, 0.35)); x.lineWidth = u(0.5, 2); const y = i * h + u(0, h); x.beginPath(); x.moveTo(0, y); x.lineTo(1024, y + u(-2, 2)); x.stroke(); } x.fillStyle = css(col, -45, line); x.fillRect(0, i * h, 1024, u(0.6, 2.6)); if (yes(0.5)) x.fillRect(u(0, 1024), i * h, u(1, 3), h); } if (yes(0.12)) motif(x, 1024, 1024, col, 1); }
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.center.set(0.5, 0.5); t.rotation = yes(0.75) ? Math.PI / 2 : 0; if (yes(0.08)) t.rotation = u(0, 3); return t; };
    const sc = new T.Scene(), parts = [], add = (g, m, x, y, z) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; sc.add(o); parts.push(o); return o; };
    const hall = yes(0.55), fancy = yes(0.2), room = !hall && yes(0.4), none = yes(hall ? 0.12 : room ? 0.45 : 0.25), heavy = yes(0.3), W = heavy ? u(110, 230) : u(38, 110), dp = heavy ? u(90, 280) : u(100, 280), G = heavy ? Math.max(W * 1.6, u(300, 1000)) : Math.max(W * 2.1, u(250, 700)), off = q(), H = 2.4 + dp / 1000, long = hall ? 16 : yes(0.6) ? 9 : u(2.5, 6), Q = hall ? 16 : 9, round = yes(0.12), sharedCol = hue(), rough = u(0.2, 1), one = wood(sharedCol, rough), wild = yes(0.35), jit = yes(0.4) ? u(0, 0.05) : 0.004;
    if (yes(0.4)) tone = [sharedCol[0], sharedCol[1], sharedCol[2] + u(-14, 10)];
    add(new T.PlaneGeometry(Q, Q), new T.MeshStandardMaterial({ map: deck(), roughness: u(0.5, 1) }), 0, H, 0).rotation.x = Math.PI / 2;
    const joists = [], lines = [];
    if (!none) for (let i = -28; i <= 28; i++) {
      const w = W * (1 + u(-1, 1) * (heavy ? 0.13 : 0.05)), z = (i + off + u(-jit, jit)) * G / 1000; if (Math.abs(z) > Q / 2 - 0.1) continue;
      let mat = one; if (wild) mat = wood([sharedCol[0], sharedCol[1], sharedCol[2] + u(-9, 9)], rough); else { mat = one.clone(); mat.needsUpdate = true; } mat.offset.set(q(), q()); mat.repeat.set(1, u(0.3, 1));
      const m = new T.MeshStandardMaterial({ map: mat, roughness: u(0.5, 1) }), j = add(round ? new T.CylinderGeometry(w / 2000, w / 2000, long, 14).rotateZ(Math.PI / 2) : new T.BoxGeometry(long, dp / 1000, w / 1000), m, 0, round ? 2.4 + w / 2000 : H - dp / 2000, z); j.rotation.y = u(-1, 1) * jit * 0.25; joists.push(j); lines.push(z); }
    // things in the way
    const dull = () => new T.MeshStandardMaterial({ color: new T.Color().setStyle(css(hue()).replace(/hsla\(([^,]+),([^,]+),([^,]+),.*/, "hsl($1,$2,$3)")), roughness: u(0.3, 1), metalness: yes(0.3) ? 0.6 : 0 });
    if (yes(0.3)) for (let i = 0; i < u(1, 4); i++) { const o = add(new T.CylinderGeometry(...[u(0.004, 0.06)].flatMap((v) => [v, v]), 9, 10), dull(), u(-1.2, 1.2), 2.4 - u(-0.1, 0.12), u(-1.2, 1.2)); o.rotation.set(Math.PI / 2, 0, yes(0.7) ? u(-0.2, 0.2) : u(0, 3)); }
    if (yes(hall ? 0.65 : 0.25)) { // main beams across, often of the same wood, with posts, carved ends and braces
      const n = 1 + Math.floor(u(0, hall ? 4 : 2)), wide = u(0.12, 0.45), deep = u(0.15, 0.5), space = u(1.8, 4), from = u(-1.6, 1.6) - (n - 1) * space / 2, same = yes(0.7), rep = one.clone(); rep.needsUpdate = true; rep.repeat.set(1, 1); const mat = () => same ? new T.MeshStandardMaterial({ map: rep }) : dull();
      for (let i = 0; i < n; i++) { const x = from + i * space, m = mat(); add(new T.BoxGeometry(Q, deep, wide), m, x, 2.4 - deep / 2 + 0.01, 0).rotation.y = Math.PI / 2;
        if (yes(0.5)) for (let k = -2; k <= 2; k++) { const z = k * space + u(-0.1, 0.1), rad = u(0.08, 0.3), round2 = yes(0.6), pm = yes(0.6) ? mat() : dull(); add(round2 ? new T.CylinderGeometry(rad, rad, 6, 18) : new T.BoxGeometry(rad * 1.7, 6, rad * 1.7), pm, x, 2.4 - deep - 3, z); add(new T.BoxGeometry(wide * u(1, 1.6), 0.25, u(0.4, 1.2)), pm, x, 2.4 - deep - 0.12, z); } } }
    if (hall && yes(0.7)) { const a = u(2, 7), b2 = u(2, 7); for (const [x, z, t] of [[0, -b2, 0], [0, b2, Math.PI], [-a, 0, Math.PI / 2], [a, 0, -Math.PI / 2]]) if (yes(0.75)) { const w = add(new T.PlaneGeometry(16, 8), yes(0.5) ? new T.MeshStandardMaterial({ map: deck() }) : dull(), x, 2.4 - 4 + (yes(0.6) ? 0 : dp / 1000), z); w.rotation.y = t;
      if (yes(0.5)) for (let i = 0; i < u(1, 5); i++) { const v = add(new T.PlaneGeometry(u(0.5, 1.6), u(0.8, 2.6)), yes(0.7) ? new T.MeshBasicMaterial({ color: new T.Color().setHSL(q(), u(0, 0.4), u(0.6, 1)) }) : dull(), x + (x ? -Math.sign(x) * 0.02 : u(-3, 3)), u(-2, 1.4), z + (z ? -Math.sign(z) * 0.02 : u(-3, 3))); v.rotation.y = t; } } }
    if (hall && yes(0.3)) for (let i = 0; i < u(1, 5); i++) { const x = u(-2, 2), z = u(-2, 2), y = u(0.6, 1.9); add(new T.CylinderGeometry(0.008, 0.008, 2.4 - y, 6), dull(), x, (2.4 + y) / 2, z); add(new T.SphereGeometry(u(0.08, 0.35), 14, 10), yes(0.5) ? new T.MeshBasicMaterial({ color: 0xfff2d0 }) : dull(), x, y, z); }
    if (!none && yes(0.18)) { const x = u(-0.8, 0.8); for (let i = 1; i < lines.length; i++) add(new T.BoxGeometry(0.04, dp / 1000 * 0.9, lines[i] - lines[i - 1]), dull(), x + u(-0.03, 0.03), H - dp / 2000, (lines[i] + lines[i - 1]) / 2); } // blocking
    if (room) { // four walls, a floor, windows and things standing about
      const a = u(1, 3.4), b2 = u(1, 3.4), skin = () => yes(0.5) ? new T.MeshStandardMaterial({ map: deck() }) : dull();
      for (const [x, z, t] of [[0, -b2, 0], [0, b2, Math.PI], [-a, 0, Math.PI / 2], [a, 0, -Math.PI / 2]]) { const w = add(new T.PlaneGeometry(9, 3.2), skin(), x, H - 1.6 - (yes(0.5) ? 0.01 : dp / 1000), z); w.rotation.y = t;
        if (yes(0.5)) for (let i = 0; i < u(1, 4); i++) { const v = add(new T.PlaneGeometry(u(0.4, 1.2), u(0.6, 1.6)), yes(0.7) ? new T.MeshBasicMaterial({ color: new T.Color().setHSL(q(), u(0, 0.4), u(0.6, 1)) }) : dull(), x + (x ? -Math.sign(x) * 0.02 : u(-1.5, 1.5)), u(0.6, 1.9), z + (z ? -Math.sign(z) * 0.02 : u(-1.5, 1.5))); v.rotation.y = t; } }
      add(new T.PlaneGeometry(9, 9), skin(), 0, -0.4, 0).rotation.x = -Math.PI / 2;
      for (let i = 0; i < u(0, 7); i++) { const o = add(new T.BoxGeometry(u(0.1, 0.9), u(0.2, 1.8), u(0.1, 0.9)), dull(), u(-2, 2), u(-0.2, 0.9), u(-2, 2)); o.rotation.y = u(0, 3); } }
    if (none && yes(0.3)) { const n = 2 + Math.floor(u(0, 3)); for (let i = 0; i < n; i++) for (const t of [0, 1]) { const o = add(new T.BoxGeometry(9, 0.05, u(0.03, 0.2)), dull(), t ? (i - n / 2) * u(0.7, 1) : 0, H - 0.03, t ? 0 : (i - n / 2) * u(0.7, 1)); o.rotation.y = t * Math.PI / 2; } } // panels
    if (none && yes(0.25)) for (let i = 0; i < u(3, 16); i++) { const o = add(new T.BoxGeometry(u(0.05, 1.5), u(0.05, 1), u(0.05, 1.5)), dull(), u(-2, 2), u(1, 2.4), u(-2, 2)); o.rotation.set(u(0, 3), u(0, 3), u(0, 3)); }
    if (!hall && yes(0.35)) add(new T.PlaneGeometry(9, 5), dull(), 0, 1, -u(0.8, 3)); if (!hall && yes(0.35)) { const o = add(new T.PlaneGeometry(9, 5), dull(), u(0.8, 3), 1, 0); o.rotation.y = -Math.PI / 2; }
    if (yes(0.12)) add(new T.SphereGeometry(u(0.05, 0.15), 16, 12), new T.MeshBasicMaterial({ color: 0xfff6e0 }), u(-1, 1), 2.2, u(-1, 1));
    if (none && yes(0.4)) for (let i = -20; i <= 20; i++) add(new T.BoxGeometry(9, 0.004, u(0.004, 0.02)), dull(), 0, H - 0.003, i * u(0.19, 0.21)); // flat strips are not joists
    sc.add(new T.AmbientLight(new T.Color().setHSL(u(0, 1), u(0, 0.15), 0.9), u(0.15, 1.6)));
    for (let i = 0; i < 1 + Math.floor(u(0, 3)); i++) { const l = new T.PointLight(new T.Color().setHSL(u(0.05, 0.16), u(0, 0.5), 0.85), u(3, 30) * (hall ? 2.5 : 1), 0, u(1.2, 2)); l.position.set(u(-3, 3), u(hall ? -3 : -0.3, 2.1), u(-3, 3)); l.castShadow = i === 0 || yes(0.3); l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.002; sc.add(l); }
    sc.background = new T.Color().setHSL(q(), u(0, 0.3), u(0.05, 0.95));
    const cam = new T.PerspectiveCamera(u(36, 66), 4 / 3, 0.05, 30), tilt = hall ? u(0, 58) * (yes(0.5) ? 1 : -1) : room ? u(25, 85) * (yes(0.5) ? 1 : -1) : yes(0.6) ? u(-18, 18) : u(-52, 52); cam.position.set(u(-0.6, 0.6), 2.4 - (hall ? u(1.5, 5) : u(0.9, 2.3)), u(-0.6, 0.6)); cam.up.set(0, 0, -1); cam.lookAt(cam.position.x, 3, cam.position.z);
    cam.rotateZ(u(0, 360) * Math.PI / 180); cam.rotateX(tilt * Math.PI / 180); cam.rotateY(u(-12, 12) * Math.PI / 180); cam.rotateZ((room || (hall && yes(0.7)) ? (yes(0.5) ? 0 : 180) + u(-15, 15) + (yes(0.4) ? 90 : 0) : u(0, 360)) * Math.PI / 180); cam.updateMatrixWorld();
    r.toneMapping = yes(0.5) ? T.ACESFilmicToneMapping : T.NoToneMapping; r.toneMappingExposure = u(0.6, 1.6); r.render(sc, cam);
    const rgb = r.domElement.toDataURL("image/jpeg", u(0.6, 0.95));
    const black = new T.MeshBasicMaterial({ color: 0 }), white = new T.MeshBasicMaterial({ color: 0xffffff }), box = [black, black, black, white, black, black];
    r.toneMapping = T.NoToneMapping; sc.background = new T.Color(0); for (const o of parts) o.material = joists.includes(o) ? (o.geometry.type === 'CylinderGeometry' ? white : box) : black; r.render(sc, cam);
    flat.getContext("2d").drawImage(r.domElement, 0, 0, 320, 240); const mask = flat.toDataURL("image/png");
    const seen = lines.map((z) => [-1.5, -0.75, 0, 0.75, 1.5].map((x) => { const v = new T.Vector3(x, 2.4, z); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); if (c.z > -0.1) return null; v.project(cam); return [+((v.x + 1) * 160).toFixed(2), +((1 - v.y) * 120).toFixed(2)]; }));
    for (const o of parts) o.geometry.dispose(); sc.traverse((o) => { if (o.shadow?.map) o.shadow.map.dispose(); }); one.dispose();
    return { rgb, mask, info: { w: W, g: G, tilt, lines: seen } };
  };
});
fs.mkdirSync(out, { recursive: true }); const info = [], t0 = Date.now();
for (let i = 0; i < +count; i += 25) { const n = Math.min(25, count - i), list = await p.evaluate(([a, n]) => Array.from({ length: n }, (_, k) => window.make(a + k * 7919 + 1)), [+seed0 * 1000003 + i * 7919, n]);
  list.forEach((c, k) => { const id = String(i + k).padStart(5, "0"); fs.writeFileSync(`${out}/${id}.jpg`, Buffer.from(c.rgb.split(",")[1], "base64")); fs.writeFileSync(`${out}/${id}.png`, Buffer.from(c.mask.split(",")[1], "base64")); info.push(c.info); }); }
fs.writeFileSync(`${out}/info.json`, JSON.stringify(info)); console.log(count, "in", ((Date.now() - t0) / 1000).toFixed(0), "s"); await b.close(); srv.close();

/* Finds the person on a photo. Runs beside the page, on this device only: the photo is not sent anywhere. */
let S = null, ort = null;
const N = 512;
const say = (t, v) => postMessage({ t, v });
async function part(base, name, size, on) {   // fetched once, then kept by the browser
  const url = base + name, box = await caches.open("drevo-bg-1").catch(() => null);
  let r = box && await box.match(url);
  if (r) return new Uint8Array(await r.arrayBuffer());
  r = await fetch(url);
  if (!r.ok) throw Error("net");
  const out = new Uint8Array(size), rd = r.body.getReader();
  let n = 0;
  for (; ; ) {
    const { done, value } = await rd.read();
    if (done) break;
    if (n + value.length > size) throw Error("size");
    out.set(value, n);
    on(n += value.length);
  }
  if (n !== size) throw Error("size");
  if (box) await box.put(url, new Response(out)).catch(() => 0);
  return out;
}
const unzip = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
async function start(base, sizes) {
  if (S) return;
  const all = sizes.net + sizes.run;
  let a = 0, b = 0;
  const on = () => say("load", (a + b) / all);
  const run = await part(base, "run.wasm.gz", sizes.run, (n) => (b = n, on())), net = await part(base, "net.onnx.gz", sizes.net, (n) => (a = n, on()));
  say("think");
  ort = await import(base + "ort.min.mjs");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: base + "ort-wasm-simd-threaded.mjs" };
  ort.env.wasm.wasmBinary = (await unzip(run)).buffer;
  ort.env.logLevel = "error";
  S = await ort.InferenceSession.create(await unzip(net), { executionProviders: ["wasm"], graphOptimizationLevel: "basic", enableMemPattern: false });
}
/* one look at a part of the photo: how sure the net is of every point, N by N */
async function look(img, x, y, w, h) {
  const c = new OffscreenCanvas(N, N), g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high";
  g.fillStyle = "#808080";
  g.fillRect(0, 0, N, N);
  g.drawImage(img, x, y, w, h, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data, f = new Float32Array(3 * N * N), M = [0.485, 0.456, 0.406], D = [0.229, 0.224, 0.225];
  for (let i = 0; i < N * N; i++) for (let k = 0; k < 3; k++) f[k * N * N + i] = (d[i * 4 + k] / 255 - M[k]) / D[k];
  const r = await S.run({ [S.inputNames[0]]: new ort.Tensor("float32", f, [1, 3, N, N]) }), o = r[S.outputNames[S.outputNames.length - 1]].data, a = new Float32Array(N * N);
  for (let i = 0; i < a.length; i++) a[i] = 1 / (1 + Math.exp(-o[i]));
  return a;
}
/* only the main figure and what is nearly as big stay; crumbs go */
function whole(a) {
  const id = new Int32Array(a.length), q = new Int32Array(a.length), sz = [0];
  for (let s = 0; s < a.length; s++) if (a[s] > 0.35 && !id[s]) {
    const k = sz.length;
    let n = 0, e = 0;
    q[e++] = s;
    id[s] = k;
    while (n < e) {
      const i = q[n++], x = i % N;
      for (const j of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < a.length && !id[j] && a[j] > 0.35) id[j] = k, q[e++] = j;
    }
    sz.push(e);
  }
  const top = Math.max(...sz);
  for (let i = 0; i < a.length; i++) if (id[i] && sz[id[i]] < top * 0.12) a[i] = 0;
  return top / a.length;
}
const blur = (a, w, h, r) => {   // the mean of a square, in two sweeps
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) s += a[y * w + x + r], n++;
      if (x - r - 1 >= 0) s -= a[y * w + x - r - 1], n--;
      if (x >= 0) t[y * w + x] = s / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) s += t[(y + r) * w + x], n++;
      if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x], n--;
      if (y >= 0) o[y * w + x] = s / n;
    }
  }
  return o;
};
function grow(a, w, h, W, H) {   // to the photo's own size, smoothly
  const o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const v = Math.max(0, Math.min(h - 1, (y + 0.5) * h / H - 0.5)), y0 = v | 0, y1 = Math.min(h - 1, y0 + 1), fy = v - y0;
    for (let x = 0; x < W; x++) {
      const u = Math.max(0, Math.min(w - 1, (x + 0.5) * w / W - 0.5)), x0 = u | 0, x1 = Math.min(w - 1, x0 + 1), fx = u - x0;
      o[y * W + x] = (a[y0 * w + x0] * (1 - fx) + a[y0 * w + x1] * fx) * (1 - fy) + (a[y1 * w + x0] * (1 - fx) + a[y1 * w + x1] * fx) * fy;
    }
  }
  return o;
}
async function cut(img) {
  const W = img.width, H = img.height, full = await look(img, 0, 0, W, H), size = whole(full);
  if (size < 0.012) return null;
  let box = [0, 0, W, H], a = full;
  /* a small figure in a big photo is looked at once more from close up */
  let x0 = N, y0 = N, x1 = 0, y1 = 0;
  for (let i = 0; i < a.length; i++) if (a[i] > 0.4) {
    const x = i % N, y = i / N | 0;
    x0 = Math.min(x0, x), x1 = Math.max(x1, x + 1), y0 = Math.min(y0, y), y1 = Math.max(y1, y + 1);
  }
  const mx = (x1 - x0) * 0.12 + 6, my = (y1 - y0) * 0.12 + 6;
  x0 = Math.max(0, x0 - mx), y0 = Math.max(0, y0 - my), x1 = Math.min(N, x1 + mx), y1 = Math.min(N, y1 + my);
  if ((x1 - x0) * (y1 - y0) < N * N * 0.4 && W * H > 2e5) {
    const b = [Math.round(x0 * W / N), Math.round(y0 * H / N), Math.round((x1 - x0) * W / N), Math.round((y1 - y0) * H / N)], c = await look(img, ...b);
    if (whole(c) > 0.1) box = b, a = c;
  }
  const [bx, by, w, h] = box, c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, -bx, -by);
  const px = g.getImageData(0, 0, w, h), d = px.data, n = w * h;
  let m = grow(a, N, N, w, h);
  /* the soft edge follows the edges of the photo itself */
  const r = Math.max(2, Math.round(Math.max(w, h) / N * 2.2)), l = new Float32Array(n), t = new Float32Array(n);
  for (let i = 0; i < n; i++) l[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const ml = blur(l, w, h, r), mm = blur(m, w, h, r);
  for (let i = 0; i < n; i++) t[i] = l[i] * m[i];
  const lm = blur(t, w, h, r);
  for (let i = 0; i < n; i++) t[i] = l[i] * l[i];
  const ll = blur(t, w, h, r), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) A[i] = (lm[i] - ml[i] * mm[i]) / (ll[i] - ml[i] * ml[i] + 2e-3), B[i] = mm[i] - A[i] * ml[i];
  const a2 = blur(A, w, h, r), b2 = blur(B, w, h, r), q = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const near = Math.min(1, 4 * mm[i] * (1 - mm[i]) * 1.4), v = Math.max(0, Math.min(1, a2[i] * l[i] + b2[i]));
    let k = m[i] + (v - m[i]) * near * 0.6;
    k = Math.max(0, Math.min(1, (k - 0.08) / 0.86));
    q[i] = k;
  }
  /* what shines through the soft edge is the old background: there the colour is taken from the person beside it */
  const R = r * 2, solid = new Float32Array(n), ch = [0, 1, 2].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const s = q[i] > 0.96 ? 1 : 0;
    solid[i] = s;
    for (let k = 0; k < 3; k++) ch[k][i] = d[i * 4 + k] * s;
  }
  const sb = blur(solid, w, h, R), cb = ch.map((z) => blur(z, w, h, R));
  for (let i = 0; i < n; i++) {
    const k = q[i];
    if (k > 0.004 && k < 0.96 && sb[i] > 0.01) {
      const u = Math.min(1, (1 - k) * 1.15);
      for (let j = 0; j < 3; j++) d[i * 4 + j] = d[i * 4 + j] * (1 - u) + cb[j][i] / sb[i] * u;
    }
    d[i * 4 + 3] = Math.round(k * 255);
  }
  g.putImageData(px, 0, 0);
  const o = new OffscreenCanvas(W, H);
  o.getContext("2d").drawImage(c, bx, by);
  return o.convertToBlob({ type: "image/png" });
}
onmessage = async ({ data: q }) => {
  try {
    await start(q.base, q.sizes);
    say("think");
    say("done", await cut(q.img));
  } catch (e) {
    say("fail", String(e && e.message || e));
  }
};

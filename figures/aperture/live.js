// Parte viva della figura. Dal build: P, K, AXZ, GAUGE, RAIL_END, PX, PLOT, plotU, plotV, il modello e il kit.
const $ = (id) => document.getElementById(id);
const stage = document.querySelector(".iso-stage");
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const fmt = (v, d = 1) => v.toFixed(d).replace(".", ",");
const fmtN = (n) => fmt(n, n < 10 ? 1 : 0);
const pt = (p) => iso(p, P).map((v) => v.toFixed(2)).join(" ");

// --- stato: indice del diaframma (continuo, in mezzi stop) e bersaglio a fuoco ---
const S = { n: 4, nEase: 4, f: 2, touring: !still.matches };
const nOf = (i) => 1.4 * Math.SQRT2 ** i;              // 1,4 · 2 · 2,8 … 22
const focus = () => TARGETS[S.f];

const stops = { near: $("stop-near"), far: $("stop-far"), focus: $("stop-focus") };
const leds = [...document.querySelectorAll("[data-led]")];
const sd = TARGETS.map((_, i) => document.querySelector(".sd-" + i));
const spotEl = $("spot"), airyEl = $("airy"), needle = $("needle"), pointer = $("ap-pointer"), cursor = $("plot-cursor"), dot = $("plot-dot");
const umToLcd = PX / (PIXEL * 1000);               // unità del display per µm sul sensore
const afs = [...document.querySelectorAll(".lcd-af")];
const xAt = (mm) => (Number.isFinite(mm) && mm < 5400 ? -K * mm / 1000 : RAIL_END);

function draw() {
  const N = nOf(S.nEase), s = focus(), { near, far } = dof(N, s);
  stops.near.setAttribute("transform", translateAlong(P, [xAt(near), 0, 0]));
  stops.far.setAttribute("transform", translateAlong(P, [xAt(far), 0, 0]));
  stops.focus.setAttribute("transform", translateAlong(P, [xAt(s), 0, 0]));
  TARGETS.forEach((d, i) => {
    leds[i].toggleAttribute("data-on", d >= near && d <= far);
    sd[i].setAttribute("stdDeviation", ((blurAt(N, s, d) * SC) / 3).toFixed(3));   // diametro → sigma
  });
  const sp = spot(N) * 1000, ai = airy(N) * 1000;
  spotEl.setAttribute("r", ((sp / 2) * umToLcd).toFixed(2));
  airyEl.setAttribute("r", ((ai / 2) * umToLcd).toFixed(2));
  // riquadro AF sul bersaglio a fuoco
  const r = STAR_R * magnification(s) * SC * 1.2 + 1;
  for (const af of afs) {
    const u = +af.dataset.u0 - IMAGE_X[S.f] * SC, v = +af.dataset.v0;
    af.setAttribute("x", (u - r).toFixed(2)); af.setAttribute("y", (v - r).toFixed(2));
    af.setAttribute("width", (2 * r).toFixed(2)); af.setAttribute("height", (2 * r).toFixed(2));
  }
  // curva sul monitor
  const u = plotU(N).toFixed(2);
  cursor.setAttribute("d", `M${u} ${PLOT.v0}V${PLOT.v1}`);
  dot.setAttribute("cx", u); dot.setAttribute("cy", plotV(sp).toFixed(2));
  // comparatore: un giro = 60 µm
  const a = (Math.min(sp, 59.5) / 60) * 2 * Math.PI, rn = GAUGE.r - 3.4, z = GAUGE.z + 6;
  needle.setAttribute("d", `M${pt([GAUGE.x - Math.sin(a) * 1.4, GAUGE.y + Math.cos(a) * 1.4, z])}L${pt([GAUGE.x + Math.sin(a) * rn, GAUGE.y - Math.cos(a) * rn, z])}`);
  // indice della ghiera dei diaframmi
  const th = ((14 + S.nEase * 7.5) * Math.PI) / 180, [px, py] = iso([-31.5, 19.7 * Math.sin(th), AXZ + 19.7 * Math.cos(th)], P);
  pointer.setAttribute("cx", px.toFixed(2)); pointer.setAttribute("cy", py.toFixed(2));
  // lettura
  const shown = STOPS[Math.round(S.nEase)];
  const farTxt = Number.isFinite(far) ? fmt(far / 1000, 2) + " m" : "∞";
  const best = sweetSpot(), limit = shown === best ? "minimo" : shown < best ? "aberrazioni" : "diffrazione";
  const text = `f/${fmtN(shown)} · fuoco ${fmt(s / 1000, s % 1000 ? 1 : 0)} m · PdC ${fmt(near / 1000, 2)}–${farTxt} · macchia ${fmt(sp)} µm (${limit})`;
  if (readout.textContent !== text) readout.textContent = text;
  stage.setAttribute("aria-valuenow", shown);
  stage.setAttribute("aria-valuetext", text);
}

// --- tempo ---
let frame = 0, last = 0, visible = false, idle = 0, tourClock = 0, tourStep = 0;
const TOUR = [[4, 2], [6, 2], [8, 2], [6, 2], [4, 2], [2, 2], [0, 2], [0, 0], [4, 0], [8, 0], [8, 4], [4, 4], [0, 4], [2, 2]];
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
  last = now;
  S.nEase = still.matches ? S.n : S.nEase + (S.n - S.nEase) * (1 - Math.exp(-dt / 0.28));
  if (Math.abs(S.nEase - S.n) < 2e-3) S.nEase = S.n;
  if (S.touring) {
    tourClock += dt;
    if (tourClock > 1.6) { tourClock = 0; [S.n, S.f] = TOUR[tourStep++ % TOUR.length]; }
  }
  draw();
  frame = visible && (S.nEase !== S.n || S.touring) ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } };
function user() {
  S.touring = false; clearTimeout(idle);
  if (!still.matches) idle = setTimeout(() => { S.touring = true; tourClock = 0; run(); }, 9000);
}
const setN = (n) => { S.n = Math.max(0, Math.min(STOPS.length - 1, n)); run(); };
const setF = (f) => { S.f = (f + TARGETS.length) % TARGETS.length; draw(); run(); };

// trascinare in orizzontale cambia il diaframma, un clic cambia il bersaglio a fuoco
let drag = null;
stage.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, n: S.n, moved: false }; stage.setPointerCapture(e.pointerId); user(); });
stage.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (Math.abs(dx) > 4) drag.moved = true;
  if (drag.moved) setN(drag.n + Math.round(dx / 40));
});
stage.addEventListener("pointerup", () => { if (drag && !drag.moved) { stage.focus(); setF(S.f + 1); } drag = null; });
stage.addEventListener("pointercancel", () => { drag = null; });
stage.addEventListener("keydown", (e) => {
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  const m = moves[e.key];
  if (!m) return;
  e.preventDefault(); user();
  if (m[0]) setN(S.n + m[0]); else setF(S.f + m[1]);
});
new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; if (visible) run(); }).observe(stage);
draw();

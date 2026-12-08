// Parte viva della figura. Variabili fornite dal build: P, AX, KNOTS, WIN, LCD_Y, il modello e il kit.
const $ = (id) => document.getElementById(id);
const stage = document.querySelector(".iso-stage");
const svgEl = stage.querySelector("svg");
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const NS = "http://www.w3.org/2000/svg";
const benchOf = (y) => {
  for (let i = 1; i < KNOTS.length; i++) {
    const [a, A] = KNOTS[i - 1], [b, B] = KNOTS[i];
    if (y <= b || i === KNOTS.length - 1) return A + ((y - a) * (B - A)) / (b - a);
  }
};
const fmt = (v, d = 1) => v.toFixed(d).replace(".", ",");
const at3 = (y, h) => iso([0, benchOf(y), AX + h], P);

// --- stato ---
const S = { n: 3, v: 3, d: 0, yF: focusFor(Infinity), shot: null, review: 0, ev: 0, tour: 0, touring: !still.matches };
const N = () => STOPS[S.n], DEN = () => SPEEDS[S.v], DIST = () => DISTANCES[S.d];

// --- immagine sul display: reticolo a stella del collimatore ---
const lcd = $("lcd-image");
{
  const defs = document.createElementNS(NS, "defs");
  defs.innerHTML = `<filter id="lcd-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur id="lcd-blur-sd" stdDeviation="0"/></filter>`;
  svgEl.prepend(defs);
  const cx = 0, cy = LCD_Y, R = 19;
  let star = "";
  for (let i = 0; i < 18; i++) {
    const a0 = (i * 2 * Math.PI) / 36 * 2, a1 = a0 + Math.PI / 18;
    star += `M${cx} ${cy}L${(cx + R * Math.cos(a0)).toFixed(2)} ${(cy + R * Math.sin(a0)).toFixed(2)}A${R} ${R} 0 0 1 ${(cx + R * Math.cos(a1)).toFixed(2)} ${(cy + R * Math.sin(a1)).toFixed(2)}Z`;
  }
  lcd.innerHTML = `<g filter="url(#lcd-blur)"><rect x="-31" y="${cy - 24}" width="62" height="48" fill="#d9d6cf"/><path d="${star}" fill="#1d1d1f"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#1d1d1f" stroke-width=".6"/></g>
    <rect id="lcd-tone" x="-31" y="${cy - 24}" width="62" height="48" fill="#000" opacity="0"/>
    <rect id="lcd-af" x="-5" y="${cy - 4}" width="10" height="8" fill="none" stroke-width=".7"/>
    <rect id="lcd-black" x="-31" y="${cy - 24}" width="62" height="48" fill="#08080a" opacity="0"/>`;
}

// --- diaframma: 9 lamelle attorno a un poligono ---
function drawIris(r) {
  const R = LENS.iris.r + 1, n = 9;
  const v = Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI - Math.PI / 2; return [r * Math.cos(a), -AX + r * Math.sin(a)]; });
  let blades = `M${-R} ${-AX}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z` + "M" + v.map((p) => p.map((c) => c.toFixed(2)).join(" ")).join("L") + "Z";
  let edges = "";
  for (let i = 0; i < n; i++) {                       // ogni lato del poligono prosegue fino al bordo: è il filo di una lamella
    const [x0, y0] = v[i], [x1, y1] = v[(i + 1) % n];
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
    edges += `M${x0.toFixed(2)} ${y0.toFixed(2)}L${(x0 + (dx / l) * (r + R * 1.4)).toFixed(2)} ${(y0 + (dy / l) * (r + R * 1.4)).toFixed(2)}`;
  }
  $("iris-blades").setAttribute("d", blades);
  $("iris-edges").setAttribute("d", edges);
}

// --- tendine: lamelle che si aprono a ventaglio dentro la finestra ---
const HWIN = WIN.z1 - WIN.z0;
function slats(from, to, n, upper) {
  // "upper": tendina che scende dall'alto (seconda); altrimenti sale dal basso (prima)
  const span = Math.max(to - from, 0), out = [];
  for (let i = 0; i < n; i++) {
    const a = from + (span * i) / n - 0.6, b = from + (span * (i + 1)) / n + 0.6;
    const zTop = upper ? WIN.z1 - a : WIN.z0 + b, zBot = upper ? WIN.z1 - b : WIN.z0 + a;
    out.push(`<path class="blade" d="M${WIN.x0 - 3} ${-zTop}H${WIN.x1 + 3}V${-zBot}H${WIN.x0 - 3}Z"/>`);
  }
  return out.join("");
}
function drawCurtains(st) {
  const second = st.second * HWIN;                    // dall'alto
  const first = (1 - st.first) * HWIN;                // dal basso
  $("curtain-second").innerHTML = second > 0.05 ? slats(-HWIN * 0.15, second, 4, true) : "";
  $("curtain-first").innerHTML = first > 0.05 ? slats(-HWIN * 0.15, first, 4, false) : "";
}

// --- sensore: reset, fessura che espone, righe lette ---
const band = (e0, e1) => (e1 - e0 < 0.002 ? "" : `M-18 ${-(AX + 12 - e0 * 24)}H18V${-(AX + 12 - e1 * 24)}H-18Z`);
function drawSensor(st, lightOn) {
  const inShot = S.shot !== null && st.phase !== "live";
  const reset = inShot ? st.reset : 0, second = inShot ? st.second : 0, read = inShot ? st.read : 0;
  const done = Math.min(second, reset);
  $("sensor-exposed").setAttribute("d", inShot ? band(read, done) : "");
  $("sensor-exposing").setAttribute("d", inShot && st.phase === "esposizione" ? band(Math.max(second, 0), reset) : "");
  $("sensor-reset").setAttribute("d", inShot && reset > 0 && reset < 1 ? `M-18 ${-(AX + 12 - reset * 24)}H18` : "");
  $("sensor-read").setAttribute("d", inShot && read > 0 && read < 1 ? `M-18 ${-(AX + 12 - read * 24) - 0.5}H18` : "");
  $("sensor-spot").style.opacity = lightOn ? 0.9 : 0;
}

// --- raggi: tracciati nel modello vero, disegnati sul banco ---
const SLOTS = [];
for (let i = 0; i < 8; i++) {
  const g = $("ray-" + i);
  g.innerHTML = Array.from({ length: 5 }, () => `<path class="ray"/>`).join("");
  SLOTS.push([...g.children]);
}
function drawRays(st) {
  const stopN = S.shot === null ? STOPS[0] : STOPS[0] + (N() - STOPS[0]) * st.stop;
  const pupil = pupilOf(stopN, S.yF);
  // la tendina blocca la luce? (bordo della fessura rispetto all'asse)
  const mid = 0.5;
  const open = !(st.second > mid) && !(st.first < mid);
  const end = open ? 0 : 6;
  // piani in ordine lungo il cammino della luce, con il loro slot di disegno
  const planes = [[244, 7], [105, 6], [S.yF, 5], [LENS.iris.y, 4], [38, 3], [24, 2], [18, 1], [6, 0], [0, -1]];
  [-1, -0.5, 0, 0.5, 1].forEach((f, ray) => {
    const st0 = traceRay(pupil * f, S.yF, DIST(), 0);
    for (let p = 0; p < planes.length - 1; p++) {
      const [ya, slot] = planes[p], [yb] = planes[p + 1];
      const el = SLOTS[slot][ray];
      if (yb < end - 1e-6) { el.setAttribute("d", ""); continue; }
      el.setAttribute("d", pathOf([at3(ya, heightAt(st0, ya)), at3(yb, heightAt(st0, yb))]));
    }
  });
  return open;
}

// --- display e flussi di dati ---
function drawDisplays(st, blur) {
  const shooting = S.shot !== null && st.phase !== "live" && !st.show;
  const reviewing = S.review > 0;
  $("lcd-black").setAttribute("opacity", shooting ? 0.96 : 0);
  $("lcd-blur-sd").setAttribute("stdDeviation", (Math.min(Math.abs(blur) * 4, 3)).toFixed(2));
  const ev = reviewing ? S.ev : 0;                    // in live view la camera compensa l'esposizione
  const tone = $("lcd-tone");
  tone.setAttribute("fill", ev < 0 ? "#000" : "#fff");
  tone.setAttribute("opacity", Math.min(Math.abs(ev) * 0.22, 0.9).toFixed(2));
  const sharp = Math.abs(blur) < 0.03;
  $("lcd-af").setAttribute("stroke", sharp ? "#2fa84f" : "#f2f2f2");
  $("lcd-af").setAttribute("opacity", reviewing ? 0 : 1);
  const live = S.shot === null || st.phase === "live";
  svgEl.toggleAttribute("data-live", live);
  svgEl.toggleAttribute("data-busy", S.shot !== null && (st.phase === "lettura" || st.phase === "elaborazione"));
  $("data-sensor").toggleAttribute("data-on", live || st.phase === "lettura");
  for (const id of ["data-lcd", "data-evf"]) $(id).toggleAttribute("data-on", live || st.phase === "elaborazione");
}

function draw() {
  const st = shotState(S.shot, DEN());
  $("g2").setAttribute("transform", translateAlong(P, [0, benchOf(S.yF), 0]));
  const r = irisOf(STOPS[0], S.yF) + (irisOf(N(), S.yF) - irisOf(STOPS[0], S.yF)) * (S.shot === null ? 0 : st.stop);
  drawIris(r);
  drawCurtains(S.shot === null ? { second: 0, first: 1 } : st);
  const open = drawRays(st);
  const blur = traceRay(pupilOf(STOPS[0], S.yF), S.yF, DIST(), 0).at(-1)[1];
  drawSensor(st, open);
  drawDisplays(st, blur);
  const dist = Number.isFinite(DIST()) ? fmt(DIST() / 1000, 1) + " m" : "∞";
  const phase = S.shot === null ? (S.review > 0 ? "anteprima " + (S.ev >= 0 ? "+" : "−") + fmt(Math.abs(S.ev)) + " EV" : Math.abs(blur) < 0.03 ? "live view · AF ok" : "live view · AF…") : st.phase;
  const slit = slitOf(DEN());
  const text = `${phase} · f/${fmt(N(), N() < 10 ? 1 : 0)} · 1/${DEN()} s · fessura ${slit >= 24 ? "piena" : fmt(slit) + " mm"} · ${dist}`;
  if (readout.textContent !== text) readout.textContent = text;
}

// --- tempo ---
let frame = 0, last = 0, visible = false, idle = 0;
const TOUR = [() => shoot(), () => set("v", 5), () => shoot(), () => set("n", 5), () => set("d", 1), () => shoot(), () => set("v", 2), () => set("n", 1), () => shoot(), () => set("d", 2), () => shoot(), () => set("d", 0), () => set("n", 3), () => set("v", 3)];
let tourClock = 0, tourStep = 0;
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
  last = now;
  const target = focusFor(DIST());
  S.yF = still.matches ? target : S.yF + (target - S.yF) * (1 - Math.exp(-dt / 0.35));   // motore lineare dell'AF
  if (Math.abs(S.yF - target) < 1e-3) S.yF = target;
  if (S.shot !== null) {
    S.shot += still.matches ? 99 : dt;
    const st = shotState(S.shot, DEN());
    if (st.show && S.review === 0) { S.review = 2.6; S.ev = evOf(N(), DEN()); }
    if (st.done) S.shot = null;
  } else if (S.review > 0) S.review = Math.max(0, S.review - dt);
  if (S.touring && S.shot === null) {
    tourClock += dt;
    if (tourClock > 2.4 && S.review === 0) { tourClock = 0; TOUR[tourStep++ % TOUR.length](); }
  }
  draw();
  const busy = S.shot !== null || S.review > 0 || S.yF !== target || S.touring;
  frame = visible && busy ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } };
function shoot() { if (S.shot === null) { S.shot = 0; S.review = 0; run(); } }
function set(key, value) { S[key] = value; run(); }
function user() {
  S.touring = false; clearTimeout(idle);
  if (!still.matches) idle = setTimeout(() => { S.touring = true; tourClock = 0; run(); }, 9000);
}
stage.addEventListener("click", () => { user(); stage.focus(); shoot(); });
stage.addEventListener("keydown", (e) => {
  const moves = { ArrowLeft: ["v", -1], ArrowRight: ["v", 1], ArrowUp: ["n", -1], ArrowDown: ["n", 1] };
  if (e.key === " " || e.key === "Enter") { e.preventDefault(); user(); shoot(); return; }
  if (e.key === "d" || e.key === "D") { user(); set("d", (S.d + 1) % DISTANCES.length); return; }
  const m = moves[e.key];
  if (!m || S.shot !== null) return;
  e.preventDefault(); user();
  const list = m[0] === "v" ? SPEEDS : STOPS;
  set(m[0], Math.max(0, Math.min(list.length - 1, S[m[0]] + m[1])));
});
new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; if (visible) run(); }).observe(stage);
draw();

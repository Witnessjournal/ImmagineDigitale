// Fig: una mirrorless smontata su un banco ottico.
// node figures/milc/build.mjs [--dark]  →  images/milc.html (tema chiaro per le slide)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../kit/iso-kit.mjs";
import * as G from "../kit/lathe.mjs";
import * as M from "./model.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--dark") ? "dark" : "light";
const strip = (file) => readFileSync(file, "utf8").replace(/^export /gm, "");

const W = 1000, H = 380;
const AX = 60;          // altezza dell'asse ottico sul piano del banco
const RAIL_H = 5;       // guida a coda di rondine
const CAR_H = 6;        // spessore dei carrelli
const CAR_TOP = RAIL_H + CAR_H;

// Il banco tiene i moduli distanziati: le quote vere lungo l'asse (mm dal sensore)
// sono mappate a tratti sulle posizioni del banco. Fra due superfici un raggio è
// rettilineo, quindi la mappa lo lascia rettilineo: altezze e fuoco restano veri.
const KNOTS = [[0, 0], [6, 46], [18, 92], [24, 110], [38, 134], [48, 166], [105, 306], [244, 352]];
const benchOf = (y) => {
  for (let i = 1; i < KNOTS.length; i++) {
    const [a, A] = KNOTS[i - 1], [b, B] = KNOTS[i];
    if (y <= b || i === KNOTS.length - 1) return A + ((y - a) * (B - A)) / (b - a);
  }
};
const Y = {
  lcd: -158, evf: -103, board: -46, sensor: 0, shutter: 46, body: 92, lensMount: 110,
  g3: 134, iris: 166, g1: 306, exit: 352, coll: 384, lamp: 427,
};
const Y_G2 = benchOf(M.focusFor(Infinity));

const PLATE = { x: -52, y: -205, w: 104, d: 672, r: 10 };
const P = k.fitProjection(
  [...k.boxCorners(PLATE, -16, 0), [0, Y.evf, AX + 44], [0, Y.lamp, AX + 26], [0, Y.g1, AX + 31], [40, Y.lcd - 30, 0]],
  W, H, { pad: 14, azimuth: 30, elevation: 32 },
);

// ---------- helpers ----------
const at = (p) => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const poly = (points, closed = false) => k.pathOf(points.map(at), closed);
const FY = (y, x = 0, z = AX) => G.frameAlong([x, y, z], [0, 1, 0]);   // asse lungo +y (verso l'obiettivo)
const FX = (x, y, z) => G.frameAlong([x, y, z], [1, 0, 0]);
const face = (y) => k.sideMatrix([0, y], 0, P, "left");                // locale (x, -z) sul piano y
const side = (x) => k.sideMatrix([x, 0], 0, P, "right");               // locale (-y, -z) sul piano x
const rect = (x0, z0, x1, z1) => `M${x0} ${-z1}H${x1}V${-z0}H${x0}Z`; // rettangolo nel piano di una faccia
const g = (body, attrs = "") => `<g${attrs}>${body}</g>`;
const byDepth = (pts) => [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
const knurlX = (F, s0, s1, r, n) => k.fadedSvg(G.ribsOf(F, s0, s1, r, n, P, { fade: [0.1, 0.55], seams: true }), { tone: "lo" });

let clipCount = 0;
const clipId = () => `mc${clipCount++}`;

// carrello sulla guida, con vite di bloccaggio sul lato +x e colonnina
function carriage(y, top, { w = 26, post = true, postR = 3.2 } = {}) {
  const plan = { x: -w / 2, y: y - 8, w, d: 16, r: 2 };
  const Fs = FX(w / 2, y + 2.5, RAIL_H + 3);
  let s = S(k.slabOf(plan, RAIL_H, CAR_H, P, 3, 0.5), { tone: "mid" });
  s += S(G.disc(0, 1.8, 1.4, Fs, P), { tone: "lo" });
  s += S(G.disc(1.8, 5, 2.6, Fs, P), { tone: "mid", inner: knurlX(Fs, 1.8, 5, 2.6, 22) });
  s += D(k.pointsAt([[-w / 2 + 2.6, y - 5.4, CAR_TOP], [w / 2 - 2.6, y - 5.4, CAR_TOP], [-w / 2 + 2.6, y + 5.4, CAR_TOP], [w / 2 - 2.6, y + 5.4, CAR_TOP]], P), { size: 0.42 });
  if (post && top > CAR_TOP + 4) {
    s += S(k.cylinder(0, y, postR + 1.6, CAR_TOP, 3, P, 24, 0.4), { tone: "mid" });
    s += S(k.cylinder(0, y, postR, CAR_TOP + 3, top - CAR_TOP - 3, P, 24), { tone: "mid", crease: "none", inner: L(k.sideArc(0, y, postR, CAR_TOP + 3 + (top - CAR_TOP - 3) * 0.55, P, 16), { tone: "faint" }) });
  }
  return s;
}

// culla piatta su cui appoggia (tangente) un anello
const cradle = (y, t, z) => S(k.slabOf({ x: -7, y: y - t / 2, w: 14, d: t, r: 1.2 }, z - 4, 4, P, 3, 0.4), { tone: "mid" });

// cella portalente: anello forato + vetro + labbro anteriore + viti
function cell(y, t, rIn, rOut, { glass = true, tone = "mid", screws = 3, lit = false } = {}) {
  const F = FY(y);
  let s = S(G.ringBand(-t / 2, t / 2, rIn, rOut, F, P, { hole: [t / 2, rIn] }), { tone, className: "cell", lit });
  if (glass) {
    const tc = Math.min(t - 1.2, 2 + rIn * 0.12);
    s += S(G.lathe([[-tc / 2, 0, 1], [-tc / 2 + tc * 0.22, rIn * 0.55, 1], [-tc * 0.12, rIn], [tc * 0.12, rIn], [tc / 2 - tc * 0.22, rIn * 0.55, 1], [tc / 2, 0, 1]], F, P), { tone: "lo", className: "glass" });
  }
  s += L(G.circleOf(F, t / 2, rIn + 1.2, P), { tone: "faint" });
  if (screws) s += D(G.dotsOf(F, t / 2, (rIn + rOut) / 2 + 0.6, screws, P, { all: true, phase: 0.5 }), { size: 0.45 });
  return s;
}

// ---------- banco ----------
let base = `<path class="iso-halo" d="${k.haloOf(PLATE, -16, 16, P)}"/>`;
for (const [x, y] of byDepth(k.corners(PLATE, 16))) {
  base += S(k.cylinder(x, y, 7, -16, 1.6, P, 28), { tone: "lo" });
  base += S(k.cylinder(x, y, 5.4, -14.4, 4.4, P, 28), { tone: "mid" });
}
base += S(k.slabOf(PLATE, -10, 10, P, 8, 1.6), { tone: "mid", inner: L(k.sideSeam(PLATE, -5, P, 8), { tone: "faint" }) });
base += L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "faint" });
for (const [x, y] of k.corners(PLATE, 9)) base += L(k.ring(x, y, 2.2, 0, P, 16), { tone: "lo" }) + D(k.pointsAt([[x, y, 0]], P), { size: 0.5 });
// righello lungo la guida
const RULER = { x: 28, y: -192, w: 9, d: 640, r: 1 };
base += S(k.slabOf(RULER, 0, 0.6, P, 3), { tone: "lo", crease: "none" });
{
  const t = k.topTicks(RULER.y + 4, RULER.y + RULER.d - 4, 5, 10, RULER.x + 0.6, 0.6, [2.2, 4.4], P, "y");
  base += L(t.minor, { tone: "lo" }) + L(t.major, { tone: "mid" });
}
// targhetta
const LABEL = { x: -46, y: 420, w: 22, d: 34, r: 1.4 };
base += S(k.slabOf(LABEL, 0, 0.8, P, 4), { tone: "lo" }) + L(k.planOutline(k.insetPlan(LABEL, 1.6), 0.8, P), { tone: "faint" });
for (const [i, len] of [[0, 22], [1, 16], [2, 19]]) base += L(k.lineOnTop([LABEL.x + 6 + i * 4.4, LABEL.y + 5], [LABEL.x + 6 + i * 4.4, LABEL.y + 5 + len], 0.8, P), { tone: "lo", free: true });
base += D(k.pointsAt([[LABEL.x + 3, LABEL.y + 3, 0.8], [LABEL.x + LABEL.w - 3, LABEL.y + LABEL.d - 3, 0.8]], P), { size: 0.45 });
// guida e fermi
const RAIL = { x: -6, y: -196, w: 12, d: 652, r: 1 };
base += S(k.slabOf(RAIL, 0, RAIL_H, P, 3, 0.6), { tone: "mid" });
base += L(k.lineOnTop([0, RAIL.y + 2], [0, RAIL.y + RAIL.d - 2], RAIL_H, P), { tone: "faint" });
for (const y of [RAIL.y - 6, RAIL.y + RAIL.d]) {
  base += S(k.slabOf({ x: -10, y, w: 20, d: 6, r: 1.2 }, 0, 9, P, 3, 0.5), { tone: "mid" });
  base += D(k.pointsAt([[-5, y + 3, 9], [5, y + 3, 9]], P), { size: 0.45 });
}
// pista magnetica del motore lineare (messa a fuoco)
const TRACK = { x: 13, y: 196, w: 8, d: 64, r: 1 };
base += S(k.slabOf(TRACK, 0, 3, P, 3, 0.4), { tone: "lo" });
for (let y = TRACK.y + 4; y < TRACK.y + TRACK.d - 2; y += 4) base += L(k.lineOnTop([TRACK.x, y], [TRACK.x + TRACK.w, y], 3, P), { tone: "faint" });

// ---------- moduli, dal più lontano al più vicino ----------
const parts = [];
const put = (name, svg) => parts.push(`<g data-part="${name}">${svg}</g>`);
const slot = (id) => parts.push(`<g id="${id}"></g>`);

// Display posteriore, ribaltato di 90° verso l'alto
{
  const y0 = Y.lcd - 28, y1 = Y.lcd + 26, z = AX - 34;
  let s = carriage(Y.lcd, z);
  const PANEL = { x: -39, y: y0, w: 78, d: y1 - y0, r: 2.5 };
  s += S(k.slabOf(PANEL, z, 4.5, P, 4, 0.8), { tone: "mid", inner: L(k.sideSeam(PANEL, z + 1.6, P, 4), { tone: "faint" }) });
  // cerniere sul bordo vicino al corpo
  for (const x of [-30, 30]) {
    const Fh = FX(x - 5, y1 + 3, z + 2.2);
    s += S(G.disc(0, 10, 2.6, Fh, P), { tone: "mid", inner: L(G.arcOf(Fh, 5, 2.6, P), { tone: "faint" }) });
  }
  // schermo: 3" 4:3, area attiva 61 × 46 mm
  const id = clipId();
  const m = k.topMatrix([0, 0], z + 4.5, P, "x");
  s += `<g transform="${m}" class="fp"><clipPath id="${id}"><rect x="-30.5" y="${Y.lcd - 23}" width="61" height="46" rx="1"/></clipPath>
    <rect class="lcd-glass" x="-32.5" y="${Y.lcd - 25}" width="65" height="50" rx="2"/>
    <g clip-path="url(#${id})"><g id="lcd-image"></g></g>
    <rect class="lcd-frame" x="-30.5" y="${Y.lcd - 23}" width="61" height="46" rx="1"/></g>`;
  put("lcd", s);
}
slot("flex-lcd");

// Mirino elettronico (OLED 0,5" + oculare)
{
  const z0 = AX + 18, z1 = AX + 40;
  let s = carriage(Y.evf, z0, { postR: 2.6 });
  const BOX = { x: -15, y: Y.evf - 15, w: 30, d: 30, r: 3 };
  const Fe = FY(Y.evf - 15, 0, AX + 29);
  s += S(G.ringBand(-7, 0, 7, 11, Fe, P), { tone: "lo", className: "rubber" });
  s += S(k.slabOf(BOX, z0, z1 - z0, P, 5, 0.8), { tone: "mid", inner: L(k.sideSeam(BOX, z0 + 7, P, 5), { tone: "faint" }) });
  const ff = Y.evf + 15;
  s += `<g transform="${face(ff)}" class="fp"><path class="iso-line" data-tone="lo" d="${rect(-9, AX + 22, 9, AX + 32)}"/><path class="iso-line" data-tone="faint" d="${rect(-7, AX + 24, 7, AX + 30)}"/><circle class="evf-led" cx="11.5" cy="${-(AX + 36)}" r="1.1"/></g>`;
  s += D(k.pointsAt([[-12, ff, z1 - 2.5], [12, ff, z1 - 2.5]], P), { size: 0.42 });
  put("evf", s);
}
slot("flex-evf");

// Scheda madre con il processore d'immagine
{
  const z0 = AX - 20, z1 = AX + 20, y0 = Y.board - 2, y1 = Y.board;
  let s = carriage(Y.board, z0);
  s += S(k.slabOf({ x: -32, y: y0, w: 64, d: 2, r: 1 }, z0, z1 - z0, P, 2), { tone: "lo", className: "pcb" });
  s += `<g transform="${face(y1)}" class="fp">${[[-29, z0 + 3], [29, z0 + 3], [-29, z1 - 3], [29, z1 - 3]].map(([x, z]) => `<circle class="screw" cx="${x}" cy="${-z}" r="1.3"/>`).join("")}
    <path class="trace" d="M-6 ${-(z0 + 3)}V${-(AX - 9)}M0 ${-(z0 + 3)}V${-(AX - 9)}M6 ${-(z0 + 3)}V${-(AX - 9)}M10 ${-(AX + 2)}H14M10 ${-(AX - 2)}H14M-10 ${-AX}H-16"/></g>`;
  const chip = (x0, z0c, w, h, d, cls = "", tone = "mid") => S(k.slabOf({ x: x0, y: y1, w, d, r: 0.6 }, z0c, h, P, 2, 0.3), { tone, className: cls });
  s += chip(-16, AX - 14, 10, 8, 1.2, "", "lo");                // slot della scheda di memoria
  s += chip(14, AX + 2, 12, 9, 1.4) + chip(14, AX - 11, 12, 9, 1.4);   // RAM
  s += chip(-9, AX - 9, 18, 18, 1.0, "", "lo");                 // substrato
  s += chip(-6.5, AX - 6.5, 13, 13, 2.2, "cpu");                // processore d'immagine
  s += chip(-7, z0, 14, 3, 2.4, "", "lo");                      // connettore flex del sensore
  s += chip(18, z0, 10, 3, 2.4, "", "lo");                      // connettore del display
  s += chip(-5, z1 - 3, 10, 3, 2.4, "", "lo");                  // connettore del mirino
  put("board", s);
}
slot("flex-sensor");

// Sensore su piastra di stabilizzazione (IBIS)
{
  const z0 = AX - 24, z1 = AX + 24;
  let s = carriage(Y.sensor, z0 + 0.2 - 4);
  s += S(k.slabOf({ x: -6, y: Y.sensor - 7, w: 12, d: 8, r: 1 }, z0 - 4, 4, P, 2), { tone: "mid" });
  s += S(k.slabOf({ x: -31, y: Y.sensor - 7, w: 62, d: 4, r: 2 }, z0, z1 - z0, P, 4, 0.5), { tone: "mid" });
  // bobine e magneti della stabilizzazione, sugli angoli della piastra
  for (const [x, z] of [[-26, AX - 19], [26, AX - 19], [-26, AX + 19], [26, AX + 19]]) {
    const Fc = FY(Y.sensor - 3, x, z);
    s += S(G.disc(0, 1.6, 3.4, Fc, P), { tone: "mid", className: "coil" }) + L(G.circleOf(Fc, 1.6, 2, P), { tone: "faint" });
  }
  s += S(k.slabOf({ x: -23, y: Y.sensor - 3, w: 46, d: 3, r: 1.4 }, AX - 16, 32, P, 3, 0.4), { tone: "hi", lit: true });
  const id = clipId();
  s += `<g transform="${face(Y.sensor)}" class="fp"><clipPath id="${id}"><path d="${rect(-18, AX - 12, 18, AX + 12)}"/></clipPath>
    <path class="sensor-die" d="${rect(-20, AX - 14, 20, AX + 14)}"/>
    <path class="sensor-area" d="${rect(-18, AX - 12, 18, AX + 12)}"/>
    <g clip-path="url(#${id})"><path class="cfa" d="${Array.from({ length: 11 }, (_, i) => `M${-18 + (i + 1) * 3} ${-(AX + 12)}V${-(AX - 12)}`).join("") + Array.from({ length: 7 }, (_, i) => `M-18 ${-(AX - 12) - (i + 1) * 3}H18`).join("")}"/>
    <path id="sensor-exposed" class="sensor-exposed" d=""/><path id="sensor-exposing" class="sensor-exposing" d=""/><path id="sensor-reset" class="sensor-reset" d=""/><path id="sensor-read" class="sensor-read" d=""/><circle id="sensor-spot" class="sensor-spot" cx="0" cy="${-AX}" r="1.6"/></g>
    <path class="iso-line" data-tone="lo" d="${rect(-18, AX - 12, 18, AX + 12)}"/>
    ${Array.from({ length: 9 }, (_, i) => `<path class="pad" d="${rect(-18 + i * 4.5, AX - 15.4, -16 + i * 4.5, AX - 14.4)}"/>`).join("")}</g>`;
  put("sensor", s);
}
slot("ray-0");

// Otturatore a tendina (piano focale)
const WIN = { x0: -19, x1: 19, z0: AX - 13, z1: AX + 13 };
{
  const z0 = AX - 22, z1 = AX + 22, y0 = Y.shutter - 4, y1 = Y.shutter + 2;
  let s = carriage(Y.shutter, z0);
  const BOX = { x: -27, y: y0, w: 54, d: y1 - y0, r: 1.6 };
  s += S(k.slabOf(BOX, z0, z1 - z0, P, 3, 0.6), { tone: "mid", inner: L(k.sideSeam(BOX, z0 + 4, P, 3), { tone: "faint" }) });
  // motore di carica sul tetto
  s += S(k.cylinder(19, Y.shutter - 1, 4.2, z1, 7, P, 24, 0.4), { tone: "mid", inner: L(k.sideArc(19, Y.shutter - 1, 4.2, z1 + 3.5, P, 16), { tone: "faint" }) });
  s += L(k.ring(19, Y.shutter - 1, 1.4, z1 + 7, P, 12), { tone: "lo" });
  const id = clipId();
  s += `<g transform="${face(y1)}" class="fp"><clipPath id="${id}"><path d="${rect(WIN.x0, WIN.z0, WIN.x1, WIN.z1)}"/></clipPath>
    <path class="shutter-well" d="${rect(WIN.x0, WIN.z0, WIN.x1, WIN.z1)}"/>
    <g clip-path="url(#${id})"><g id="curtain-second"></g><g id="curtain-first"></g></g>
    <path class="iso-line" data-tone="lo" d="${rect(WIN.x0, WIN.z0, WIN.x1, WIN.z1)}"/>
    <path class="iso-line" data-tone="faint" d="${rect(WIN.x0 - 2.5, WIN.z0 - 2.5, WIN.x1 + 2.5, WIN.z1 + 2.5)}"/>
    ${[[-24, z0 + 3], [24, z0 + 3], [-24, z1 - 3], [24, z1 - 3]].map(([x, z]) => `<circle class="screw" cx="${x}" cy="${-z}" r="1.1"/>`).join("")}</g>`;
  put("shutter", s);
}
slot("ray-1");

// Innesto (baionetta) del corpo, con i contatti
{
  const F = FY(Y.body - 3);
  let s = carriage(Y.body, AX - 30);
  s += cradle(Y.body - 3, 6, AX - 29.6);
  s += S(G.ringBand(-3, 3, 22, 30, F, P, { hole: [3, 22] }), { tone: "hi", className: "cell" });
  s += L(G.circleOf(F, 3, 26.5, P), { tone: "faint" });
  s += D(G.dotsOf(F, 3, 26, 4, P, { all: true, phase: 0.4 }), { size: 0.45 });
  s += k.dotsSvg(G.dotsOf(F, 3, 23.6, 11, P, { all: true, phase: 1.15 }).filter((_, i) => i < 0 || true).slice(0, 11), { size: 0.55, tone: "hi" });
  put("body-mount", s);
}
slot("ray-2");

// Parte posteriore dell'obiettivo: baionetta, tubo, gruppo G3
{
  let s = carriage(Y.lensMount + 12, AX - 24);
  s += cradle(Y.lensMount + 12, 14, AX - 23.6);
  const Fm = FY(Y.lensMount);
  s += S(G.ringBand(-4, 2, 20, 27, Fm, P, { hole: [2, 20] }), { tone: "hi", className: "cell" });
  for (const a of [0.6, 2.7, 4.8]) {
    const pts = [-0.32, 0.32].map((da) => G.pointOf(Fm, -4, 27, a + da));
    s += S(G.prismOf(FY(Y.lensMount - 4), [[27 * Math.cos(a - 0.3), 27 * Math.sin(a - 0.3)], [30 * Math.cos(a - 0.26), 30 * Math.sin(a - 0.26)], [30 * Math.cos(a + 0.26), 30 * Math.sin(a + 0.26)], [27 * Math.cos(a + 0.3), 27 * Math.sin(a + 0.3)]], 0, 3, P), { tone: "hi" });
    void pts;
  }
  s += S(G.ringBand(2, Y.g3 - Y.lensMount - 4, 19, 21.5, Fm, P, { hole: [Y.g3 - Y.lensMount - 4, 19] }), { tone: "mid", className: "cell", inner: L(G.arcOf(Fm, 12, 21.5, P), { tone: "faint" }) });
  put("lens-mount", s);
  slot("ray-3");
  put("g3", cell(Y.g3, 8, 16, 21));
}
slot("ray-4");

// Diaframma a 9 lamelle con il suo motore passo-passo
{
  const F = FY(Y.iris);
  let s = carriage(Y.iris, AX - 30);
  s += cradle(Y.iris, 6, AX - 29.6);
  s += S(G.ringBand(-3, 3, M.LENS.iris.r, 26, F, P, { hole: [3, M.LENS.iris.r] }), { tone: "mid", className: "cell" });
  s += S(k.cylinder(9, Y.iris, 3.6, AX + 24.4, 7, P, 20, 0.4), { tone: "mid", inner: L(k.sideArc(9, Y.iris, 3.6, AX + 28, P, 14), { tone: "faint" }) });
  const id = clipId();
  s += `<g transform="${face(Y.iris + 2)}" class="fp"><clipPath id="${id}"><circle cx="0" cy="${-AX}" r="${M.LENS.iris.r}"/></clipPath>
    <g clip-path="url(#${id})"><path id="iris-blades" class="blades" d=""/><path id="iris-edges" class="iso-line" data-tone="hi" d=""/></g>
    <circle class="iso-line" data-tone="lo" cx="0" cy="${-AX}" r="${M.LENS.iris.r}"/><circle class="iso-line" data-tone="faint" cx="0" cy="${-AX}" r="21"/>
    ${Array.from({ length: 30 }, (_, i) => { const a = -Math.PI * 0.85 + (i / 29) * Math.PI * 0.7; const r0 = i % 5 ? 22.2 : 21; return `<path class="iso-line" data-tone="${i % 5 ? "faint" : "lo"}" d="M${(r0 * Math.cos(a)).toFixed(2)} ${(-AX + r0 * Math.sin(a)).toFixed(2)}L${(24 * Math.cos(a)).toFixed(2)} ${(-AX + 24 * Math.sin(a)).toFixed(2)}"/>`; }).join("")}</g>`;
  put("iris", s);
}
slot("ray-5");

// Gruppo di messa a fuoco su slitta con motore lineare (si muove)
{
  let s = carriage(0, AX - 24.6, { w: 26 });
  s += S(k.slabOf({ x: 13, y: -6, w: 9, d: 12, r: 1 }, 4, 5, P, 2, 0.3), { tone: "mid", className: "motor" });
  s += L(k.lineOnTop([15.5, -3], [15.5, 3], 9, P), { tone: "lo", free: true }) + L(k.lineOnTop([18.5, -3], [18.5, 2], 9, P), { tone: "lo", free: true });
  s += cradle(0, 8, AX - 20.6);
  const F = FY(0);
  s += S(G.ringBand(-4, 4, 17, 20.6, F, P, { hole: [4, 17] }), { tone: "mid", className: "cell", lit: false });
  s += S(G.lathe([[-1.3, 0, 1], [-2.2, 9, 1], [-3, 17], [3, 17], [2.2, 9, 1], [1.3, 0, 1]], F, P), { tone: "lo", className: "glass" });
  s += L(G.circleOf(F, 4, 18.4, P), { tone: "faint" }) + D(G.dotsOf(F, 4, 18.8, 3, P, { all: true }), { size: 0.42 });
  parts.push(`<g data-part="g2" id="g2" transform="${k.translateAlong(P, [0, Y_G2, 0])}">${s}</g>`);
}
slot("ray-6");

// Gruppo frontale G1
put("g1", carriage(Y.g1, AX - 35) + cradle(Y.g1, 10, AX - 30.6) + cell(Y.g1, 10, 26, 31, { screws: 4 }));
slot("ray-7");

// Collimatore: reticolo all'infinito (o a distanza regolabile)
{
  const Fc = FY(Y.exit);
  let s = "";
  for (const y of [Y.exit + 16, Y.exit + 50]) s += carriage(y, AX - 18) + cradle(y, 10, AX - 17.6);
  s += cell(Y.exit, 6, 16, 19, { screws: 0 });
  s += S(G.disc(3, Y.lamp - Y.exit - 13, 18, Fc, P), { tone: "mid", inner: L(G.arcOf(Fc, 20, 18, P), { tone: "faint" }) + L(G.arcOf(Fc, 56, 18, P), { tone: "faint" }) });
  s += S(G.ringBand(28, 38, 18, 19.6, Fc, P), { tone: "mid", inner: k.fadedSvg(G.ribsOf(Fc, 28, 38, 19.6, 48, P, { fade: [0.1, 0.55] }), { tone: "lo" }) });
  // lampada
  const LAMP = { x: -18, y: Y.lamp - 13, w: 36, d: 26, r: 2.4 };
  s += carriage(Y.lamp, AX - 18);
  s += S(k.slabOf(LAMP, AX - 18, 36, P, 4, 0.8), { tone: "mid", inner: L(k.sideSeam(LAMP, AX + 12, P, 4), { tone: "faint" }) });
  s += `<g transform="${side(18)}" class="fp">${Array.from({ length: 5 }, (_, i) => `<rect class="vent" x="${-(Y.lamp + 8)}" y="${-(AX + 6) + i * 4.2}" width="16" height="1.6" rx="0.8"/>`).join("")}</g>`;
  s += S(k.cylinder(0, Y.lamp, 6, AX + 18, 5, P, 24, 0.4), { tone: "mid" }) + L(k.ring(0, Y.lamp, 3, AX + 23, P, 16), { tone: "lo" });
  put("collimator", s);
}
// cavo della lampada fino alla presa sul banco
const SOCKET = { x: 30, y: 452, w: 12, d: 9, r: 1.4 };
put("socket", S(k.slabOf(SOCKET, 0, 6, P, 3, 0.4), { tone: "mid" }) + k.wireSvg(at([18, Y.lamp + 6, AX - 12]), at([36, 456.5, 6]), { via: [at([24, Y.lamp + 6, AX - 12]), at([36, Y.lamp + 6, AX - 12]), at([36, 456.5, 20])], tone: "lo" }));

// cavi flessibili (dati): sensore → scheda, scheda → display e mirino
const flex = {
  sensor: [[0, Y.sensor - 5, AX - 28], [0, Y.sensor - 5, AX - 33], [0, Y.board - 1, AX - 33], [0, Y.board - 1, AX - 20 - 0.4]],
  lcd: [[23, Y.board - 1, AX - 20], [23, Y.board - 1, AX - 26], [23, Y.lcd + 30, AX - 26], [23, Y.lcd + 29, AX - 29.5]],
  evf: [[0, Y.board - 1, AX + 20], [0, Y.board - 1, AX + 28], [0, Y.evf + 16, AX + 28]],
};
const flexSvg = (pts, id) => `<path class="flex" d="${poly(pts)}"/><path id="${id}" class="flex-data" d="${poly(pts)}"/>` + D([at(pts[0]), at(pts[pts.length - 1])], { size: 0.9, tone: "mid" });

const svgBody = [base, ...parts].join("")
  .replace('<g id="flex-lcd"></g>', g(flexSvg(flex.lcd, "data-lcd")))
  .replace('<g id="flex-evf"></g>', g(flexSvg(flex.evf, "data-evf")))
  .replace('<g id="flex-sensor"></g>', g(flexSvg(flex.sensor, "data-sensor")));

const svg = k.figureSvg({
  width: W, height: H,
  label: "Una fotocamera mirrorless smontata su un banco ottico: collimatore, gruppi di lenti, diaframma, innesto, otturatore a tendina, sensore stabilizzato, processore, mirino e display. Uno scatto chiude il diaframma, fa scorrere la fessura dell'otturatore sul sensore, legge le righe e mostra l'immagine sul display.",
  body: svgBody,
});

// ---------- pagina ----------
const CSS = `
.iso[data-theme="light"]{--anatomy-page:#ffffff;--anatomy-card:#ffffff;--ray:#910900;--ray-glow:rgba(145,9,0,.16);--blade:#2b2b2d;--blade-edge:#6f6f74;--sensor:#4b4458;--sensor-line:#6c6479;--glass:#cfe3ea;--lcd:#141416;--copper:#9a9aa0;--pcb:#3a3a3e;--flex:#8d8d93}
.iso[data-theme="dark"]{--ray:#ff6b5a;--ray-glow:rgba(255,107,90,.18);--blade:#050506;--blade-edge:#55555a;--sensor:#3a3446;--sensor-line:#5a5266;--glass:#5f7f8a;--lcd:#050506;--copper:#6a6a70;--pcb:#262629;--flex:#5a5a60}
body.iso{font-family:"Roboto",system-ui,sans-serif}
.iso-page{width:100%;margin:0;padding:2px}
html,body{margin:0;overflow:hidden}.iso-plate{padding:34px 12px 34px}.iso-plate-corners{inset:12px 16px}
.iso-plate-corner{font-family:"Roboto Condensed","Roboto",sans-serif;font-size:13px;letter-spacing:.02em}
.iso-plate-corner[data-corner="title"]{color:var(--anatomy-strong);text-transform:uppercase;font-weight:700}
.iso-legend{display:none}
.iso-stage{outline:none;cursor:pointer}
.iso-stage:focus-visible .iso-svg{outline:2px solid var(--ray);outline-offset:4px}
.fp *{vector-effect:non-scaling-stroke}
.cell .iso-fill{fill-rule:evenodd}
.glass .iso-fill{fill:var(--glass);fill-opacity:.38}.glass .iso-shade,.glass .iso-top{opacity:.35}.glass .iso-edge{stroke-opacity:.7}
.rubber .iso-fill{fill:var(--anatomy-shade-0)}
.coil .iso-top{fill:var(--copper);opacity:.55}
.pcb .iso-shade,.pcb .iso-top,.pcb .iso-fill{fill:var(--pcb)}
.trace{fill:none;stroke:var(--copper);stroke-width:.6;opacity:.8}
.screw{fill:var(--anatomy-paper);stroke:var(--anatomy-lo);stroke-width:.5}
.vent{fill:var(--anatomy-shade-0);stroke:var(--anatomy-lo);stroke-width:.5}
.pad{fill:var(--copper);opacity:.75}
.cpu .iso-top{transition:fill .25s}
[data-busy] .cpu .iso-top,[data-busy] .cpu .iso-shade,[data-busy] .cpu .iso-fill{fill:var(--ray)}
.sensor-die{fill:var(--anatomy-shade-1);stroke:none}
.sensor-area{fill:var(--sensor)}
.cfa{fill:none;stroke:var(--sensor-line);stroke-width:.35}
.sensor-exposed{fill:var(--ray);opacity:.32}
.sensor-exposing{fill:var(--ray);opacity:.7}
.sensor-reset{fill:none;stroke:#fff;stroke-width:.8;opacity:.8}
.sensor-read{fill:var(--sensor)}
.sensor-spot{fill:#fff;opacity:0;transition:opacity .15s}
.shutter-well{fill:var(--anatomy-shade-0)}
.blade{fill:var(--blade);stroke:var(--blade-edge);stroke-width:.45}
.blades{fill:var(--blade);fill-rule:evenodd}
.ray{fill:none;stroke:var(--ray);stroke-width:1;stroke-linecap:round;opacity:.85}
.ray-axis{stroke-dasharray:none;opacity:.55}
.flex{fill:none;stroke:var(--flex);stroke-width:2.4;stroke-linejoin:round;opacity:.85}
.flex-data{fill:none;stroke:var(--ray);stroke-width:1.1;stroke-dasharray:2 5;opacity:0;transition:opacity .2s}
.flex-data[data-on]{opacity:1;animation:flow .5s linear infinite}
@keyframes flow{to{stroke-dashoffset:-7}}
@media (prefers-reduced-motion:reduce){.flex-data[data-on]{animation:none}}
.lcd-glass{fill:var(--lcd);stroke:var(--anatomy-lo);stroke-width:.5}
.lcd-frame{fill:none;stroke:var(--anatomy-faint);stroke-width:.5}
.evf-led{fill:var(--anatomy-faint)}
[data-live] .evf-led{fill:#2fa84f}
`;

const MODEL = strip(join(HERE, "model.mjs"));
const live = `
const P = ${JSON.stringify(P)};
const AX = ${AX}, KNOTS = ${JSON.stringify(KNOTS)}, WIN = ${JSON.stringify(WIN)}, LCD_Y = ${Y.lcd};
${MODEL}
${readFileSync(join(HERE, "live.js"), "utf8")}
`;

const body = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&family=Roboto+Condensed:wght@400;700&display=swap"><style>${CSS}</style>` +
  k.plateHtml({
    fig: "Fig 1",
    title: "Mirrorless smontata sul banco ottico",
    hint: "clic: scatta · ←→ tempo · ↑↓ diaframma · D distanza",
    readout: "live view · f/1,8 · 1/500 s",
    body: `<div class="iso-stage" tabindex="0" role="button" aria-label="Scatta una foto. Frecce sinistra e destra: tempo di posa; su e giù: diaframma; D: distanza del soggetto.">${svg}</div>`,
  });

const out = join(HERE, "..", "..", "images", theme === "dark" ? "milc-dark.html" : "milc.html");
writeFileSync(out, k.pageHtml({ title: "Mirrorless sul banco ottico", theme, body, script: strip(join(HERE, "..", "kit", "iso-kit.mjs")) + live, width: 1400 }));
console.log("wrote", out, "scale", P.scale.toFixed(3));

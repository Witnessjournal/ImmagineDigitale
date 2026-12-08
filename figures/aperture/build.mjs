// Fig 2: il diaframma e la qualità dell'immagine, su un banco di prova.
// node figures/aperture/build.mjs  →  images/aperture.html
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../kit/iso-kit.mjs";
import * as G from "../kit/lathe.mjs";
import * as M from "./model.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const strip = (file) => readFileSync(file, "utf8").replace(/^export /gm, "");
const W = 1000, H = 380;
const K = 52;            // unità del banco per metro di distanza (0 = piano del sensore)
const CARD_R = 9;        // raggio delle stelle sul banco (fuori scala, per leggibilità)
const BENCH_Y = [27, -26, 12, -27, -12];   // posizione laterale dei bersagli (stesso verso di M.IMAGE_X)
const AXZ = 46;          // altezza dell'asse ottico
const RAIL = { x: -284, y: 44, w: 272, d: 12, r: 1 };
const RAIL_H = 4;
const PLATE = { x: -300, y: -40, w: 430, d: 116, r: 9 };
const MON = { x: 26, y: -40, w: 81, d: 9, r: 2.4, z0: 61, z1: 117 };   // monitor esterno da 7"

const P = k.fitProjection([...k.boxCorners(PLATE, -14, 0), [-270, 0, AXZ + 16], [0, 0, AXZ + 34], [MON.x, MON.y + MON.d, MON.z1], [MON.x + MON.w, MON.y, MON.z1]], W, H, { pad: 14, azimuth: 52, elevation: 30 });

const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const faceX = (x) => k.sideMatrix([x, 0], 0, P, "right");   // locale (-y, -z) sul piano x
const faceY = (y) => k.sideMatrix([0, y], 0, P, "left");    // locale (x, -z) sul piano y
const byDepth = (pts) => [...pts].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
const f2 = (v) => v.toFixed(2);
const star = (cx, cy, R, n = 18) => {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a0 = (i * 2 * Math.PI) / n, a1 = a0 + Math.PI / n;
    d += `M${f2(cx)} ${f2(cy)}L${f2(cx + R * Math.cos(a0))} ${f2(cy + R * Math.sin(a0))}A${f2(R)} ${f2(R)} 0 0 1 ${f2(cx + R * Math.cos(a1))} ${f2(cy + R * Math.sin(a1))}Z`;
  }
  return d;
};

// ---------- banco ----------
let base = `<path class="iso-halo" d="${k.haloOf(PLATE, -14, 14, P)}"/>`;
for (const [x, y] of byDepth(k.corners(PLATE, 14))) base += S(k.cylinder(x, y, 6.5, -14, 1.6, P, 28), { tone: "lo" }) + S(k.cylinder(x, y, 5, -12.4, 4.4, P, 28), { tone: "mid" });
base += S(k.slabOf(PLATE, -8, 8, P, 8, 1.4), { tone: "mid", inner: L(k.sideSeam(PLATE, -4, P, 8), { tone: "faint" }) });
base += L(k.planOutline(k.insetPlan(PLATE, 5), 0, P), { tone: "faint" });
for (const [x, y] of k.corners(PLATE, 9)) base += L(k.ring(x, y, 2, 0, P, 16), { tone: "lo" }) + D(k.pointsAt([[x, y, 0]], P), { size: 0.5 });
// righello delle distanze: una tacca ogni 10 cm, lunga ogni metro
const RULER = { x: -286, y: 60, w: 286, d: 9, r: 1 };
base += S(k.slabOf(RULER, 0, 0.6, P, 3), { tone: "lo", crease: "none" });
{
  const t = k.topTicks(-5.4 * K, 0, K / 10, 10, RULER.y + 0.5, 0.6, [2, 4.4], P, "x");
  base += L(t.minor, { tone: "lo" }) + L(t.major, { tone: "mid" });
}
base += D(k.pointsAt([[RULER.x + 3, RULER.y + 6.5, 0.6], [-3, RULER.y + 6.5, 0.6]], P), { size: 0.45 });

// ---------- bersagli: stelle di Siemens a 1, 1,5, 2, 3 e 5 m ----------
const targets = M.TARGETS.map((d, i) => ({ i, d, x: -K * d / 1000, y: BENCH_Y[i] }));
const target = (t) => {
  const R = CARD_R, half = R + 2.6;
  let s = S(k.cylinder(t.x - 0.7, t.y, 6, 0, 2.2, P, 28, 0.4), { tone: "mid" });
  s += S(k.cylinder(t.x - 0.7, t.y, 2.6, 2.2, 2, P, 18), { tone: "mid" });
  s += `<g data-led="${t.i}" class="led">${S(k.cylinder(t.x + 3.6, t.y + 3.6, 1.3, 2.2, 1, P, 14), { tone: "lo" })}</g>`;
  s += S(k.cylinder(t.x - 0.7, t.y, 1.5, 4.2, AXZ - half - 4.2, P, 16), { tone: "mid", crease: "none" });
  const CARD = { x: t.x - 1.4, y: t.y - half, w: 1.4, d: 2 * half, r: 0.5 };
  s += S(k.slabOf(CARD, AXZ - half, 2 * half, P, 2), { tone: "mid" });
  s += `<g transform="${faceX(t.x)}" class="fp"><rect class="card" x="${-t.y - half + 0.8}" y="${-(AXZ + half - 0.8)}" width="${2 * half - 1.6}" height="${2 * half - 1.6}"/><path class="star" d="${star(-t.y, -AXZ, R)}"/><circle class="iso-line" data-tone="lo" cx="${-t.y}" cy="${-AXZ}" r="${R}"/></g>`;
  return `<g data-part="target-${t.i}">${s}</g>`;
};
const behind = targets.filter((t) => t.i !== 0).sort((a, b) => k.depthOf([a.x, a.y, 0], P) - k.depthOf([b.x, b.y, 0], P)).map(target).join("");

// ---------- immagine ripresa: la stessa scena sul display della fotocamera e sul monitor ----------
const SC = 42 / 36;                                   // unità del display per mm sul sensore
const scene = (u0, v0) => {
  let s = `<rect class="lcd-scene" x="${u0 - 21}" y="${v0 - 14}" width="42" height="28"/>`;
  for (const t of [...targets].sort((a, b) => b.d - a.d)) {
    const r = M.STAR_R * M.magnification(t.d) * SC, cx = u0 - M.IMAGE_X[t.i] * SC;
    s += `<g filter="url(#blur-${t.i})"><circle cx="${f2(cx)}" cy="${v0}" r="${f2(r * 1.2)}" fill="#ecE9e2"/><path d="${star(cx, v0, r)}" fill="#1d1d1f"/></g>`;
  }
  return s;
};

// ---------- fotocamera, rivolta verso i bersagli (-x) ----------
const z0 = AXZ - 22.5, z1 = AXZ + 20;
let lens = "", body = "";
{
  // colonna con piastra a sgancio rapido
  lens += S(k.cylinder(0, 0, 13, 0, 3, P, 36, 0.6), { tone: "mid" }) + S(k.cylinder(0, 0, 4.2, 3, AXZ - 28.5, P, 24), { tone: "mid", crease: "none", inner: L(k.sideArc(0, 0, 4.2, 14, P, 16), { tone: "faint" }) });
  lens += S(k.cylinder(0, 0, 6, 12, 3, P, 24, 0.4), { tone: "lo" }) + L(k.knurl(0, 0, 6, 12.4, 14.6, 24, P), { tone: "lo" });
  lens += S(k.slabOf({ x: -12, y: -16, w: 26, d: 32, r: 2 }, AXZ - 25.5, 3, P, 3, 0.5), { tone: "lo" });
  // obiettivo: paraluce, barilotto, ghiera di fuoco, ghiera dei diaframmi, innesto
  const FL = G.frameAlong([-6, 0, AXZ], [-1, 0, 0]);
  lens += S(G.disc(30, 38, 21, FL, P), { tone: "mid", inner: L(G.arcOf(FL, 34, 21, P), { tone: "faint" }) });
  lens += S(G.disc(3, 30, 18.6, FL, P), { tone: "mid" });
  lens += S(G.ringBand(9, 18, 18.6, 20, FL, P), { tone: "lo", inner: k.fadedSvg(G.ribsOf(FL, 9, 18, 20, 56, P, { fade: [0.1, 0.55], seams: true }), { tone: "lo" }) });
  lens += S(G.ringBand(21, 28, 18.6, 19.6, FL, P), { tone: "mid", inner: k.fadedSvg(G.ribsOf(FL, 21, 22.6, 19.6, 40, P, { fade: [0.1, 0.55] }), { tone: "lo" }) + L(G.arcOf(FL, 22.6, 19.6, P), { tone: "faint" }) });
  lens += `<circle id="ap-pointer" class="ap-pointer" r="1.3"/>`;
  lens += S(G.disc(0, 3, 21, FL, P), { tone: "hi" });
  lens = `<g data-part="lens">${lens}</g>`;

  // corpo, impugnatura, calotta del mirino, comandi
  const BODY = { x: -6, y: -33, w: 22, d: 66, r: 4 };
  body += S(k.slabOf({ x: -14, y: 13, w: 10, d: 20, r: 4 }, z0, z1 - z0 - 6, P, 5, 0.6), { tone: "lo", className: "rubber" });
  body += S(k.slabOf(BODY, z0, z1 - z0, P, 6, 0.8), { tone: "mid", inner: L(k.sideSeam(BODY, z0 + 6, P, 6), { tone: "faint" }) });
  body += S(k.slabOf({ x: -4, y: -11, w: 16, d: 22, r: 3 }, z1, 10, P, 4, 0.6), { tone: "mid", inner: L(k.planOutline({ x: -1, y: -8, w: 10, d: 16, r: 1.5 }, z1 + 10, P, 4), { tone: "faint" }) });
  body += S(k.cylinder(4, 23, 3.2, z1, 2.6, P, 20, 0.4), { tone: "hi" });
  body += S(k.cylinder(6, -22, 6, z1, 4, P, 28, 0.4), { tone: "mid" }) + L(k.knurl(6, -22, 6, z1 + 0.6, z1 + 3.4, 30, P), { tone: "lo" });
  // simbolo del piano focale ⦵ inciso sulla calotta: il riferimento del righello
  body += L(k.ring(0, 16, 1.6, z1, P, 20) + k.lineOnTop([0, 13.6], [0, 18.4], z1, P), { tone: "mid" });
  // presa HDMI per il monitor
  body += `<g transform="${faceY(33)}" class="fp"><rect class="port" x="-1" y="${-(AXZ + 6)}" width="9" height="4" rx=".8"/></g>`;
  // display posteriore: solo la scena
  const u0 = 3, v0 = -(AXZ - 1.5);
  body += `<g transform="${faceX(16)}" class="fp">
    <rect class="lcd" x="-20" y="${-(AXZ + 14)}" width="46" height="31" rx="1.6"/>
    <g clip-path="url(#lcd-clip)">${scene(u0, v0)}</g>
    <rect class="lcd-af" data-u0="${u0}" data-v0="${v0}"/>
    <path class="iso-line" data-tone="faint" d="M${u0 - 21} ${v0 - 14}h42v28h-42Z"/>
    ${[[-27, -(z1 - 3)], [-27, -(z0 + 3)], [27, -(z1 - 3)], [27, -(z0 + 3)]].map(([u, v]) => `<circle class="screw" cx="${u}" cy="${v}" r="0.9"/>`).join("")}
    <rect class="btn" x="-29" y="${-(AXZ + 6)}" width="5" height="3" rx="1"/><rect class="btn" x="-29" y="${-(AXZ - 1)}" width="5" height="3" rx="1"/><circle class="btn" cx="-26.5" cy="${-(AXZ - 9)}" r="3"/><circle class="iso-line" data-tone="lo" cx="-26.5" cy="${-(AXZ - 9)}" r="1.2"/></g>`;
  body = `<g data-part="camera">${body}</g>`;
}

// ---------- monitor esterno: scena, ritaglio al 100% sui pixel, curva della macchia ----------
let mon = "";
const SCR = { u0: 30, u1: 103, v0: -113, v1: -65 };
const INSET = { u: 75, v: -112, s: 27 };
const px = INSET.s / 7;                               // 7 pixel da 6 µm
const PLOT = { u0: 33, u1: 100, v0: -82, v1: -67, lo: 1.5, hi: 80 };   // asse y logaritmico, µm
const plotU = (N) => PLOT.u0 + ((Math.log2(N / 1.4) / Math.log2(22 / 1.4)) * (PLOT.u1 - PLOT.u0));
const plotV = (um) => PLOT.v1 - (Math.log(Math.min(Math.max(um, PLOT.lo), PLOT.hi) / PLOT.lo) / Math.log(PLOT.hi / PLOT.lo)) * (PLOT.v1 - PLOT.v0);
{
  const { x, y, w, d, r, z0: b, z1: t } = MON;
  const cx = x + w / 2, cy = y + d / 2;
  // stativo: base, colonna, testa a sfera
  mon += S(k.cylinder(cx, cy, 13, 0, 2.4, P, 36, 0.6), { tone: "mid" });
  mon += D(k.pointsAt([0, 1, 2].map((i) => [cx + 9 * Math.cos(i * 2.1 + 0.4), cy + 9 * Math.sin(i * 2.1 + 0.4), 2.4]), P), { size: 0.45 });
  mon += S(k.cylinder(cx, cy, 2.6, 2.4, b - 10.4, P, 20), { tone: "mid", crease: "none" });
  mon += S(k.cylinder(cx, cy, 4.4, 30, 4, P, 24, 0.4), { tone: "lo" }) + L(k.knurl(cx, cy, 4.4, 30.5, 33.5, 22, P), { tone: "lo" });
  mon += S(k.cylinder(cx, cy, 4, b - 8, 4, P, 24, 0.4), { tone: "mid" }) + S(k.cylinder(cx, cy, 2.2, b - 4, 4, P, 16), { tone: "mid" });
  mon += S(k.slabOf({ x, y, w, d, r }, b, t - b, P, 4, 0.8), { tone: "mid", inner: L(k.sideSeam({ x, y, w, d, r }, t - 3, P, 4), { tone: "faint" }) });
  mon += S(k.slabOf({ x: x + w - 14, y: y + 2, w: 8, d: 3, r: 1 }, t, 2, P, 3, 0.3), { tone: "lo" }) + S(k.slabOf({ x: x + 6, y: y + 2, w: 5, d: 3, r: 1 }, t, 2, P, 3, 0.3), { tone: "hi" });
  // faccia (piano y = y + d)
  let grid = "";
  for (let i = 1; i < 7; i++) grid += `M${f2(INSET.u + i * px)} ${INSET.v}V${INSET.v + INSET.s}M${INSET.u} ${f2(INSET.v + i * px)}H${INSET.u + INSET.s}`;
  const curve = (fn) => { let s = ""; for (let i = 0; i <= 60; i++) { const N = 1.4 * (22 / 1.4) ** (i / 60); s += `${i ? "L" : "M"}${f2(plotU(N))} ${f2(plotV(fn(N) * 1000))}`; } return s; };
  const ticks = M.STOPS.map((N) => `M${f2(plotU(N))} ${PLOT.v1}v-1.2`).join("");
  const ic = [INSET.u + INSET.s / 2, INSET.v + INSET.s / 2];
  mon += `<g transform="${faceY(y + d)}" class="fp">
    <rect class="lcd" x="${SCR.u0}" y="${SCR.v0}" width="${SCR.u1 - SCR.u0}" height="${SCR.v1 - SCR.v0}" rx="1"/>
    <g clip-path="url(#mon-clip)">${scene(52, -98)}</g>
    <rect class="lcd-af" data-u0="52" data-v0="-98"/>
    <rect class="inset" x="${INSET.u}" y="${INSET.v}" width="${INSET.s}" height="${INSET.s}"/>
    <g clip-path="url(#inset-clip)"><circle id="spot" cx="${ic[0]}" cy="${ic[1]}" r="1" fill="url(#spot-g)"/><circle id="airy" class="airy" cx="${ic[0]}" cy="${ic[1]}" r="1"/><path class="px-grid" d="${grid}"/></g>
    <rect class="inset-frame" x="${INSET.u}" y="${INSET.v}" width="${INSET.s}" height="${INSET.s}"/>
    <path class="plot-axis" d="M${PLOT.u0} ${PLOT.v0}V${PLOT.v1}H${PLOT.u1}${ticks}"/>
    <path class="plot-px" d="M${PLOT.u0} ${f2(plotV(M.PIXEL * 2000))}H${PLOT.u1}"/>
    <path class="plot-ab" d="${curve(M.aberration)}"/><path class="plot-airy" d="${curve(M.airy)}"/><path class="plot-spot" d="${curve(M.spot)}"/>
    <path id="plot-cursor" class="plot-cursor" d=""/><circle id="plot-dot" class="plot-dot" r="1.1"/>
    ${[[x + 3, -(t - 3)], [x + w - 3, -(t - 3)], [x + 3, -(b + 3)], [x + w - 3, -(b + 3)]].map(([u, v]) => `<circle class="screw" cx="${u}" cy="${v}" r="0.8"/>`).join("")}
    ${[0, 1, 2, 3].map((i) => `<rect class="btn" x="${x + 6 + i * 7}" y="${-(b + 2.6)}" width="5" height="1.6" rx=".6"/>`).join("")}<circle class="led-pwr" cx="${x + w - 6}" cy="${-(b + 1.8)}" r=".7"/></g>`;
  mon = `<g data-part="monitor">${mon}</g>`;
}
// cavo HDMI dalla fotocamera al monitor, appoggiato sul banco
let cable = "";
{
  const route = [[3.5, 33, AXZ + 4], [3.5, 37, AXZ + 4], [6, 40, 30], [14, 40, 4], [30, 30, 1.2], [52, 8, 1.2], [MON.x + MON.w / 2, MON.y + MON.d / 2 + 16, 1.2], [MON.x + MON.w / 2, MON.y + MON.d / 2 + 3.6, 2.6], [MON.x + MON.w / 2, MON.y + MON.d / 2 + 3.4, 30], [MON.x + MON.w / 2 + 1, MON.y + MON.d / 2 + 3, MON.z0 - 10], [MON.x + MON.w / 2 + 3, MON.y + MON.d / 2 + 2, MON.z0]];
  const pts = k.pointsAt(route, P);
  let d = `M${f2(pts[0][0])} ${f2(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; d += `Q${f2(pts[i][0])} ${f2(pts[i][1])} ${f2(m[0])} ${f2(m[1])}`; }
  d += `L${f2(pts.at(-1)[0])} ${f2(pts.at(-1)[1])}`;
  cable = `<g data-part="cable"><path class="cable" d="${d}"/><path class="cable-core" d="${d}"/></g>`;
}

// ---------- comparatore: diametro della macchia nel piano a fuoco (un giro = 60 µm) ----------
const GAUGE = { x: 72, y: 34, r: 16, z: 12 };
let gauge = "";
{
  const { x, y, r, z } = GAUGE;
  gauge += S(k.slabOf({ x: x - 11, y: y - 11, w: 22, d: 22, r: 2.4 }, 0, 4, P, 3, 0.5), { tone: "mid" });
  gauge += D(k.pointsAt([[x - 8, y - 8, 4], [x + 8, y - 8, 4], [x - 8, y + 8, 4], [x + 8, y + 8, 4]], P), { size: 0.45 });
  gauge += S(k.cylinder(x, y, 4, 4, z - 4, P, 20), { tone: "mid", crease: "none" });
  gauge += S(k.cylinder(x, y, r, z, 6, P, 64, 0.8), { tone: "hi", crease: "lo" });
  gauge += L(k.knurl(x, y, r, z + 0.4, z + 2.6, 80, P, 0.3), { tone: "lo" }) + L(k.sideArc(x, y, r, z + 2.6, P, 40), { tone: "faint" });
  gauge += L(k.ring(x, y, r - 2, z + 6, P, 64), { tone: "lo" });
  const t = k.radialTicks(x, y, r - 2.6, 60, 10, z + 6, [1.2, 2.6], P);
  gauge += L(t.minor, { tone: "lo" }) + L(t.major, { tone: "mid" });
  // il minimo della macchia, inciso sul quadrante
  const a = (M.spot(M.sweetSpot()) * 1000 / 60) * 2 * Math.PI;
  gauge += `<circle class="sweet" cx="${f2(k.iso([x + Math.sin(a) * (r - 4.6), y - Math.cos(a) * (r - 4.6), z + 6], P)[0])}" cy="${f2(k.iso([x + Math.sin(a) * (r - 4.6), y - Math.cos(a) * (r - 4.6), z + 6], P)[1])}" r="1.1"/>`;
  gauge += `<path id="needle" class="iso-line" data-tone="lit" data-free="end" d=""/>`;
  gauge += L(k.ring(x, y, 1.4, z + 6, P, 16), { tone: "hi" });
  gauge = `<g data-part="gauge">${gauge}</g>`;
}

// ---------- guida con i fermi della profondità di campo ----------
let rail = S(k.slabOf(RAIL, 0, RAIL_H, P, 3, 0.5), { tone: "mid" }) + L(k.lineOnTop([RAIL.x + 2, 50], [RAIL.x + RAIL.w - 2, 50], RAIL_H, P), { tone: "faint" });
for (const x of [RAIL.x - 5, RAIL.x + RAIL.w]) rail += S(k.slabOf({ x, y: 41, w: 5, d: 18, r: 1 }, 0, 8, P, 3, 0.5), { tone: "mid" }) + D(k.pointsAt([[x + 2.5, 45, 8], [x + 2.5, 55, 8]], P), { size: 0.45 });
const stop = (id, lit, tall) => {
  let s = S(k.slabOf({ x: -6, y: 42, w: 12, d: 16, r: 1.6 }, RAIL_H, 4, P, 3, 0.5), { tone: "mid" });
  s += S(k.slabOf({ x: -0.8, y: 46, w: 1.6, d: 8, r: 0.5 }, RAIL_H + 4, tall, P, 2), { tone: lit ? "hi" : "mid", lit });
  s += D(k.pointsAt([[-3.6, 44, RAIL_H + 4], [3.6, 56, RAIL_H + 4]], P), { size: 0.42 });
  return `<g id="${id}" data-part="${id}">${s}</g>`;
};
rail += stop("stop-far", false, 18) + stop("stop-focus", true, 26) + stop("stop-near", false, 18);

const defs = `<defs>${targets.map((t) => `<filter id="blur-${t.i}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur class="sd-${t.i}" stdDeviation="0"/></filter>`).join("")}
  <radialGradient id="spot-g"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <clipPath id="lcd-clip"><rect x="-18" y="${-(AXZ + 12.5)}" width="42" height="28"/></clipPath>
  <clipPath id="mon-clip"><rect x="31" y="-112" width="42" height="28"/></clipPath>
  <clipPath id="inset-clip"><rect x="${INSET.u}" y="${INSET.v}" width="${INSET.s}" height="${INSET.s}"/></clipPath></defs>`;

const svg = k.figureSvg({
  width: W, height: H,
  label: "Una fotocamera su un banco di prova, a fuoco a 2 metri su cinque stelle di Siemens poste fra 1 e 5 metri. Due fermi sulla guida segnano i limiti della profondità di campo; il monitor mostra la scena, un ritaglio al 100% con la macchia sui pixel e la curva della macchia in funzione del diaframma; un comparatore ne legge il diametro.",
  body: defs + base + behind + mon + lens + target(targets[0]) + body + cable + gauge + rail,
});

const CSS = `
.iso[data-theme="light"]{--anatomy-page:#fff;--anatomy-card:#fff;--ray:#910900;--lcd:#141416}
body.iso{font-family:"Roboto",system-ui,sans-serif}
html,body{margin:0;overflow:hidden}
.iso-page{width:100%;margin:0;padding:2px}
.iso-plate{padding:34px 12px 34px}.iso-plate-corners{inset:12px 16px}
.iso-plate-corner{font-family:"Roboto Condensed","Roboto",sans-serif;font-size:13px;letter-spacing:.02em}
.iso-plate-corner[data-corner="title"]{color:var(--anatomy-strong);text-transform:uppercase;font-weight:700}
.iso-legend{display:none}
.iso-stage{outline:none;cursor:ew-resize;touch-action:pan-y}
.fp *{vector-effect:non-scaling-stroke}
.card{fill:#f4f2ec}
.star{fill:#1d1d1f}
.rubber .iso-fill,.rubber .iso-top,.rubber .iso-shade{fill:#3a3a3d}
.lcd{fill:var(--lcd);stroke:var(--anatomy-lo);stroke-width:.5}
.lcd-scene{fill:#cfccc4}
.lcd-af{fill:none;stroke:#2fa84f;stroke-width:.6}
.inset{fill:#0d0d0f}
.inset-frame{fill:none;stroke:#8a8a90;stroke-width:.5}
.px-grid{fill:none;stroke:#4a4a50;stroke-width:.35}
.airy{fill:none;stroke:#ff6a55;stroke-width:.7;stroke-dasharray:1.4 1}
.plot-axis{fill:none;stroke:#6a6a70;stroke-width:.4}
.plot-px{fill:none;stroke:#6a6a70;stroke-width:.4;stroke-dasharray:.8 .8}
.plot-ab{fill:none;stroke:#8a8a90;stroke-width:.5}
.plot-airy{fill:none;stroke:#ff6a55;stroke-width:.6;stroke-dasharray:1.4 1}
.plot-spot{fill:none;stroke:#f2f2f2;stroke-width:.8}
.plot-cursor{fill:none;stroke:#f2f2f2;stroke-width:.4;opacity:.6}
.plot-dot{fill:#fff}
.led-pwr{fill:#2fa84f}
.port{fill:#2a2a2d}
.cable{fill:none;stroke:var(--anatomy-lo);stroke-width:3.2;stroke-linecap:round}
.cable-core{fill:none;stroke:#3a3a3d;stroke-width:2.2;stroke-linecap:round}
.screw{fill:var(--anatomy-paper);stroke:var(--anatomy-lo);stroke-width:.5}
.btn{fill:var(--anatomy-shade-1);stroke:var(--anatomy-lo);stroke-width:.5}
.sweet{fill:var(--ray)}
.ap-pointer{fill:var(--ray)}
.led .iso-top{fill:var(--anatomy-shade-0);transition:fill .3s}
.led[data-on] .iso-top{fill:var(--ray)}
#needle{stroke-width:1.1}
`;
const live = `
const P = ${JSON.stringify(P)};
const K = ${K}, AXZ = ${AXZ}, GAUGE = ${JSON.stringify(GAUGE)}, RAIL_END = ${RAIL.x + 6};
const PX = ${px}, PLOT = ${JSON.stringify(PLOT)}, SC = ${SC};
${strip(join(HERE, "model.mjs"))}
const plotU = ${plotU.toString()};
const plotV = ${plotV.toString()};
${readFileSync(join(HERE, "live.js"), "utf8")}
`;
const page = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&family=Roboto+Condensed:wght@400;700&display=swap"><style>${CSS}</style>` +
  k.plateHtml({
    fig: "Fig 2",
    title: "Diaframma: profondità di campo e nitidezza",
    hint: "trascina o ←→: diaframma · clic o ↑↓: messa a fuoco",
    readout: "f/5,6 · fuoco 2 m",
    body: `<div class="iso-stage" tabindex="0" role="slider" aria-label="Diaframma: frecce sinistra e destra; su e giù cambiano il bersaglio a fuoco" aria-valuemin="1.4" aria-valuemax="22" aria-valuenow="5.6">${svg}</div>`,
  });
const out = join(HERE, "..", "..", "images", "aperture.html");
writeFileSync(out, k.pageHtml({ title: "Diaframma e qualità dell'immagine", theme: "light", body: page, script: strip(join(HERE, "..", "kit", "iso-kit.mjs")) + live, width: 1400 }));
console.log("wrote", out, "scale", P.scale.toFixed(3));

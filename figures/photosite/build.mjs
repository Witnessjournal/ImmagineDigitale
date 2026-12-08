// Sezione di tre fotositi adiacenti (B, G, R): illuminazione frontale (FSI) e posteriore (BSI).
// node figures/photosite/build.mjs  →  images/photosite-fsi.svg, images/photosite-bsi.svg
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "images");
const W = 690, H = 560, X0 = 20, PW = 160, N = 3, X1 = X0 + N * PW;
const EDGES = Array.from({ length: N + 1 }, (_, i) => X0 + i * PW);
const CENTERS = Array.from({ length: N }, (_, i) => X0 + i * PW + PW / 2);
const FILTER = [["#2f63d6", "B"], ["#2e9e4c", "G"], ["#d23a30", "R"]];
const ABSORB = [22, 62, 140];                // profondità di assorbimento in px: il blu si ferma subito, il rosso va a fondo
const THETA = (10 * Math.PI) / 180;          // luce obliqua, come ai bordi del fotogramma
const LENS = { top: 62, base: 110 }, CF = [110, 138];

const CSS = `text{font-family:"Roboto Condensed","Helvetica Neue",Arial,sans-serif}
.si{fill:#c9c9cd}.carrier{fill:#9d9da3}.diel{fill:#eef2f6}.ox{fill:#dfe6ee}
.pd{fill:#f1dca4;stroke:#b8963f;stroke-width:1}.pdn{font-size:14px;font-style:italic;fill:#8a6a1c;text-anchor:middle}
.iso{fill:#6f6f76}.metal{fill:#c77a3a;stroke:#8f5522;stroke-width:.8}.gate{fill:#8e6fb5;stroke:#5c4380;stroke-width:.8}
.cf{opacity:.85}.cfl{font-size:15px;font-weight:700;fill:#fff;text-anchor:middle}
.lens{fill:#cfe3f7;fill-opacity:.75;stroke:#5f86ad;stroke-width:1}
.ray-in{stroke:#77777c;stroke-width:1.2;fill:none}.ray{stroke-width:1.6;fill:none}
.e{fill:#fff;stroke:#1d1d1f;stroke-width:1.2}.et{font-size:12px;font-weight:700;text-anchor:middle;dominant-baseline:middle;fill:#1d1d1f}
.lost{fill:none;stroke:#77777c;stroke-width:1.2;stroke-dasharray:2 1.5}
.block{stroke:#910900;stroke-width:2;fill:none;stroke-linecap:round}
.lead{stroke:#1d1d1f;stroke-width:.8;fill:none}.dot{fill:#1d1d1f}
.lab{font-size:15px;fill:#1d1d1f}.note{font-size:12px;fill:#77777c}.cap{font-size:14px;fill:#1d1d1f;font-weight:700}`;

const rect = (x, y, w, h, cls, extra = "") => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"${extra}/>`;
const f1 = (v) => +v.toFixed(1);

// segmento p→q contro un rettangolo: parametro del primo contatto, o null
function hit(p, q, [x, y, w, h]) {
  let t0 = 0, t1 = 1;
  const d = [q[0] - p[0], q[1] - p[1]];
  for (const [o, dd, lo, hi] of [[p[0], d[0], x, x + w], [p[1], d[1], y, y + h]]) {
    if (Math.abs(dd) < 1e-9) { if (o < lo || o > hi) return null; continue; }
    let a = (lo - o) / dd, b = (hi - o) / dd;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}

function build(kind) {
  const fsi = kind === "fsi";
  const L = fsi
    ? { ox: [138, 146], diel: [146, 292], si: [292, 530], pd: [298, 440], focus: 228 }
    : { ox: [138, 148], diel: [352, 478], si: [148, 352], pd: [156, 334], focus: 196 };
  let s = "";
  const blockers = [];                       // rettangoli che fermano la luce

  // ---- strati ----
  s += rect(X0, L.si[0], X1 - X0, L.si[1] - L.si[0], "si");
  if (!fsi) s += rect(X0, 478, X1 - X0, 530 - 478, "carrier");
  s += rect(X0, L.diel[0], X1 - X0, L.diel[1] - L.diel[0], "diel");
  s += rect(X0, L.ox[0], X1 - X0, L.ox[1] - L.ox[0], "ox");
  CENTERS.forEach((cx, i) => {
    const pw = fsi ? 116 : 132;
    s += `<rect class="pd" x="${cx - pw / 2}" y="${L.pd[0]}" width="${pw}" height="${L.pd[1] - L.pd[0]}" rx="10"/>`;
    s += `<text class="pdn" x="${cx - pw / 2 + 14}" y="${L.pd[1] - 10}">n</text>`;
  });
  // isolamento fra i pixel: trincea corta (STI) in FSI, profonda (DTI) in BSI
  for (const e of EDGES) {
    const hw = fsi ? 9 : 4, x = Math.max(X0, e - hw), w = Math.min(X1, e + hw) - x;
    if (fsi) s += rect(x, L.si[0], w, 22, "iso");
    else { s += rect(x, L.si[0], w, L.si[1] - L.si[0], "iso"); blockers.push([x, L.si[0], w, L.si[1] - L.si[0], "dti"]); }
  }
  // interconnessioni: in FSI ai bordi del pixel, a imbuto sopra il fotodiodo; in BSI sotto, libere
  const levels = fsi ? [[164, 34], [204, 40], [244, 47]] : [[370, 60], [408, 40], [444, 70]];
  for (const [y, hw] of levels) {
    for (const e of EDGES) {
      const x = Math.max(X0, e - hw), x2 = Math.min(X1, e + hw);
      s += rect(x, y, x2 - x, 14, "metal");
      blockers.push([x, y, x2 - x, 14, "metal"]);
    }
  }
  for (const e of EDGES) for (let k = 0; k < levels.length - 1; k++) {
    const vx = e + (k % 2 ? -18 : 18) - 3;
    if (vx > X0 && vx < X1 - 6) s += rect(vx, levels[k][0] + 14, 6, levels[k + 1][0] - levels[k][0] - 14, "metal");
  }
  // transistor: gate in polisilicio appoggiato al silicio, dal lato delle interconnessioni
  for (const e of EDGES.slice(0, -1)) {
    const y = fsi ? L.si[0] - 12 : L.si[1] + 2;
    s += rect(e + 16, y, 28, 10, "gate");
    if (fsi) blockers.push([e + 16, y, 28, 10, "gate"]);
  }
  // filtri e microlenti
  CENTERS.forEach((cx, i) => {
    s += rect(cx - PW / 2, CF[0], PW, CF[1] - CF[0], "cf", ` style="fill:${FILTER[i][0]}"`);
    s += `<text class="cfl" x="${cx}" y="${CF[0] + 19}">${FILTER[i][1]}</text>`;
    s += `<path class="lens" d="M${cx - PW / 2} ${LENS.base}A${PW / 2} ${LENS.base - LENS.top} 0 0 1 ${cx + PW / 2} ${LENS.base}Z"/>`;
  });

  // ---- raggi ----
  let rays = "", ends = "", got = 0, total = 0;
  CENTERS.forEach((cx, i) => {
    for (const off of [-58, -29, 0, 29, 58]) {
      total++;
      const x = cx + off, ent = [x, LENS.base - (LENS.base - LENS.top) * Math.sqrt(1 - (off / (PW / 2)) ** 2)];
      const top = [x - Math.tan(THETA) * (ent[1] - 8), 8];
      rays += `<path class="ray-in" d="M${f1(top[0])} ${top[1]}L${f1(ent[0])} ${f1(ent[1])}"/>`;
      // la microlente manda il raggio verso il fuoco, spostato dall'obliquità
      const F = [cx + Math.tan(THETA) * (L.focus - LENS.base), L.focus];
      const dir = [F[0] - ent[0], F[1] - ent[1]], len = Math.hypot(...dir), u = [dir[0] / len, dir[1] / len];
      const absorbAt = L.si[0] + ABSORB[i];
      const tSi = fsi ? (absorbAt - ent[1]) / u[1] : (absorbAt - ent[1]) / u[1];
      let end = [ent[0] + u[0] * tSi, ent[1] + u[1] * tSi], fate = "absorbed";
      // primo ostacolo lungo il percorso
      let best = 1;
      for (const b of blockers) { const t = hit(ent, end, b); if (t !== null && t < best) { best = t; fate = b[4]; } }
      if (best < 1) end = [ent[0] + (end[0] - ent[0]) * best, ent[1] + (end[1] - ent[1]) * best];
      const yCF = CF[1], tCF = (yCF - ent[1]) / (end[1] - ent[1]), mid = [ent[0] + (end[0] - ent[0]) * tCF, yCF];
      rays += `<path class="ray-in" d="M${f1(ent[0])} ${f1(ent[1])}L${f1(mid[0])} ${f1(mid[1])}"/>`;
      rays += `<path class="ray" style="stroke:${FILTER[i][0]}" d="M${f1(mid[0])} ${f1(mid[1])}L${f1(end[0])} ${f1(end[1])}"/>`;
      if (fate === "absorbed") {
        const own = Math.abs(end[0] - cx) < (fsi ? 58 : 66) && end[1] <= L.pd[1];
        if (own) got++;
        ends += own ? `<circle class="e" cx="${f1(end[0])}" cy="${f1(end[1])}" r="5"/><text class="et" x="${f1(end[0])}" y="${f1(end[1]) + 0.5}">−</text>`
          : `<circle class="lost" cx="${f1(end[0])}" cy="${f1(end[1])}" r="4"/>`;
      } else ends += `<path class="block" d="M${f1(end[0]) - 4} ${f1(end[1]) - 4}l8 8m0 -8l-8 8"/>`;
    }
  });

  // ---- etichette a destra ----
  const LX = X1 + 16;
  const labels = fsi
    ? [["microlente", 84, [X1 - 30, 92]], ["filtro colore", 124, [X1 - 6, 124]], ["interconnessioni", 196, [X1 - 8, 210], "metalliche (M1–M3)"], ["transistor", 262, [X1 - PW + 44, L.si[0] - 7]],
       ["isolamento (STI)", 312, [X1 - 4, L.si[0] + 12]], ["fotodiodo", 380, [X1 - 28, 380]], ["substrato (Si p)", 488, [X1 - 20, 488]]]
    : [["microlente", 84, [X1 - 30, 92]], ["filtro colore", 124, [X1 - 6, 124]], ["fotodiodo", 214, [X1 - 20, 214]], ["isolamento (DTI)", 262, [X1 - 2, 262]], ["silicio assottigliato", 318, [X1 - 30, 343]],
       ["transistor", 366, [X1 - PW + 44, L.si[1] + 7]], ["interconnessioni", 418, [X1 - 8, 451], "metalliche"], ["wafer di supporto", 506, [X1 - 20, 506]]];
  let lab = "";
  for (const [t, y, [ax, ay], t2] of labels) {
    lab += `<path class="lead" d="M${LX - 4} ${y - 4}L${ax} ${ay}"/><circle class="dot" cx="${ax}" cy="${ay}" r="2"/>`;
    lab += `<text class="lab" x="${LX}" y="${y}">${t}${t2 ? `<tspan x="${LX}" dy="16">${t2}</tspan>` : ""}</text>`;
  }
  lab += `<text class="lab" x="${LX}" y="22">luce</text><text class="note" x="${LX}" y="38">obliqua (10°)</text>`;
  const caption = `raggi raccolti dal proprio fotodiodo: ${got} su ${total}`;
  lab += `<text class="cap" x="${X0}" y="${H - 10}">${caption}</text>`;
  lab += `<g transform="translate(${LX + 5} ${H - 40})"><path class="block" d="M-4 -4l8 8m0 -8l-8 8"/><text class="note" x="12" y="4">luce fermata</text><circle class="e" cx="0" cy="20" r="5"/><text class="et" x="0" y="20.5">−</text><text class="note" x="12" y="24">elettrone raccolto</text></g>`;


  const title = fsi ? "Fotosito CMOS a illuminazione frontale (FSI)" : "Fotosito CMOS retroilluminato (BSI)";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}: ${caption}"><title>${title}</title><style>${CSS}</style>${s}${rays}${ends}${lab}</svg>\n`;
  writeFileSync(join(OUT, `photosite-${kind}.svg`), svg);
  return { got, total };
}

// ---------- CFA: ogni filtro lascia passare un solo colore; sotto, dove cade nel mosaico di Bayer ----------
function buildCfa() {
  const RGB = [FILTER[2], FILTER[1], FILTER[0]];            // R, G, B
  const cols = [100, 260, 420], BW = 124, CFY = [112, 140], SI = [140, 290], GRID = { y: 330, c: 20, n: 6 };
  let s = "", rays = "", ends = "";
  cols.forEach((cx, k) => {
    s += rect(cx - BW / 2, SI[0], BW, SI[1] - SI[0], "si");
    s += `<rect class="pd" x="${cx - BW / 2 + 10}" y="${SI[0] + 8}" width="${BW - 20}" height="${SI[1] - SI[0] - 18}" rx="10"/>`;
    s += rect(cx - BW / 2, CFY[0], BW, CFY[1] - CFY[0], "cf", ` style="fill:${RGB[k][0]}"`);
    s += `<text class="cfl" x="${cx}" y="${CFY[0] + 19}">${RGB[k][1]}</text>`;
    RGB.forEach(([color], j) => {
      const x = cx + (j - 1) * 26;
      if (j !== k) {                                          // assorbito dal filtro
        rays += `<path class="ray" style="stroke:${color}" d="M${x} 20V${CFY[0]}"/>`;
        ends += `<path class="block" d="M${x - 4} ${CFY[0] - 8}l8 8m0 -8l-8 8"/>`;
      } else {
        const y = SI[0] + [100, 62, 22][k];                    // il rosso penetra di più, il blu si ferma subito
        rays += `<path class="ray" style="stroke:${color}" d="M${x} 20V${y}"/>`;
        ends += `<circle class="e" cx="${x}" cy="${y}" r="5"/><text class="et" x="${x}" y="${y + 0.5}">−</text>`;
      }
    });
    // posizioni di questo colore nel mosaico RGGB
    const x0 = cx - (GRID.n * GRID.c) / 2;
    for (let r = 0; r < GRID.n; r++) for (let c = 0; c < GRID.n; c++) {
      const kind = r % 2 === 0 ? (c % 2 === 0 ? 0 : 1) : c % 2 === 0 ? 1 : 2;
      s += `<rect class="cell" x="${x0 + c * GRID.c}" y="${GRID.y + r * GRID.c}" width="${GRID.c}" height="${GRID.c}"${kind === k ? ` style="fill:${RGB[k][0]}"` : ""}/>`;
    }
    s += `<text class="note" x="${cx}" y="${GRID.y + GRID.n * GRID.c + 20}" text-anchor="middle">${["25%", "50%", "25%"][k]} dei fotositi</text>`;
  });
  const LX = X1 + 16, last = cols[2] + BW / 2;
  let lab = "";
  for (const [t, y, [ax, ay], t2] of [["luce incidente", 56, [cols[2] + 26, 60], "(bianca: R + G + B)"], ["filtro colore", 126, [last - 4, 126]], ["fotodiodo", 214, [last - 16, 214]],
    ["mosaico risultante", GRID.y + 50, [cols[2] + 60, GRID.y + 50], "(Bayer RGGB)"]]) {
    lab += `<path class="lead" d="M${LX - 4} ${y - 4}L${ax} ${ay}"/><circle class="dot" cx="${ax}" cy="${ay}" r="2"/>`;
    lab += `<text class="lab" x="${LX}" y="${y}">${t}${t2 ? `<tspan x="${LX}" dy="16">${t2}</tspan>` : ""}</text>`;
  }
  lab += `<text class="cap" x="${X0}" y="${H - 10}">ogni fotosito misura un solo colore: gli altri due vanno ricostruiti (demosaicizzazione)</text>`;
  lab += `<g transform="translate(${LX + 5} ${H - 76})"><path class="block" d="M-4 -4l8 8m0 -8l-8 8"/><text class="note" x="12" y="4">luce assorbita</text><text class="note" x="12" y="18">dal filtro</text><circle class="e" cx="0" cy="38" r="5"/><text class="et" x="0" y="38.5">−</text><text class="note" x="12" y="42">elettrone raccolto</text></g>`;
  const title = "Color Filter Array: ogni fotosito vede un solo colore";
  writeFileSync(join(OUT, "cfa.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}"><title>${title}</title><style>${CSS}.cell{fill:#fff;stroke:#1d1d1f;stroke-width:.8}</style>${s}${rays}${ends}${lab}</svg>\n`);
}

const fsi = build("fsi"), bsi = build("bsi");
buildCfa();

// ---------- aliasing e filtro antialiasing ----------
// PNG in scala di grigi da una matrice di valori 0..1
function png(n, m, val) {
  const raw = Buffer.alloc(m * (n + 1));
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) raw[y * (n + 1) + 1 + x] = Math.round(255 * Math.min(1, Math.max(0, val(x, y))));
  const chunk = (type, data) => { const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(m, 4); ihdr[8] = 8; ihdr[9] = 0;
  return "data:image/png;base64," + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}
function buildAliasing() {
  const W2 = 560, H2 = 556;
  let s = "";
  // --- 1: campionare una struttura troppo fine ---
  const PX = 45, NP = 12, x0 = 10, yc = 70, A = 30, F_TRUE = 0.8, F_ALIAS = 1 - F_TRUE;
  const wave = (f) => { let d = ""; for (let k = 0; k <= 600; k++) { const u = -0.5 + (k / 600) * NP; d += `${k ? "L" : "M"}${f1(x0 + (u + 0.5) * PX)} ${f1(yc - A * Math.cos(2 * Math.PI * f * u))}`; } return d; };
  for (let i = 0; i < NP; i++) s += rect(x0 + i * PX, 34, PX, 72, i % 2 ? "colA" : "colB");
  s += `<path class="wave" d="${wave(F_TRUE)}"/><path class="alias" d="${wave(F_ALIAS)}"/>`;
  for (let i = 0; i < NP; i++) {
    const v = 0.5 + 0.5 * Math.cos(2 * Math.PI * F_TRUE * i), cx = x0 + (i + 0.5) * PX, cy = f1(yc - A * (2 * v - 1));
    s += `<path class="lead" d="M${cx} ${cy}V120"/><circle class="sample" cx="${cx}" cy="${cy}" r="4.5"/>`;
    const g = Math.round(255 * v);
    s += rect(x0 + i * PX, 120, PX, 24, "cell", ` style="fill:rgb(${g},${g},${g})"`);
  }
  s += `<text class="lab" x="${x0}" y="20">1 · aliasing: un dettaglio più fine di 2 pixel</text>`;
  s += `<text class="note" x="${x0}" y="160">stessi campioni per due strutture: <tspan class="k-true">━</tspan> vera 0,8 cicli/pixel · <tspan class="k-alias">╍</tspan> falsa (alias) 0,2 cicli/pixel</text>`;
  s += `<text class="note" x="${x0}" y="174">● campione · ▭ valore registrato dal pixel</text>`;
  // --- 2: il filtro AA sdoppia il punto ---
  const pp = 45, ty = 202, py = 262, rx = x0 + 1.5 * pp;
  s += `<text class="lab" x="${x0}" y="${ty}">2 · il filtro antialiasing (OLPF)</text>`;
  s += rect(x0, ty + 20, 180, 13, "olpf1") + rect(x0, ty + 33, 180, 13, "olpf2");
  for (let i = 0; i < 4; i++) s += rect(x0 + i * pp, py, pp, 26, "cell");
  s += `<path class="beam" d="M${rx} ${ty + 6}V${ty + 33}"/><path class="beam" d="M${rx} ${ty + 33}L${rx + pp} ${ty + 46}V${py}"/><path class="beam" d="M${rx} ${ty + 33}V${py}"/>`;
  s += `<circle class="spot" cx="${rx}" cy="${py + 13}" r="6"/><circle class="spot" cx="${rx + pp}" cy="${py + 13}" r="6"/>`;
  s += `<path class="lead" d="M${rx} ${py + 31}v5h${pp}v-5"/><text class="note" x="${rx + pp / 2}" y="${py + 50}" text-anchor="middle">≈ 1 pixel</text>`;
  s += `<text class="note" x="${x0 + 190}" y="${ty + 31}">lamine</text><text class="note" x="${x0 + 190}" y="${ty + 45}">birifrangenti</text>`;
  s += `<text class="note" x="300" y="${ty + 30}">${["sdoppia ogni punto di luce su", "due pixel vicini (e su altri due", "in verticale), prima del campionamento"].map((t, k) => `<tspan x="300" dy="${k ? 15 : 0}">${t}</tspan>`).join("")}</text>`;
  s += `<path class="sep" d="M${x0} 326H${W2 - 10}"/>`;
  // --- 3: lastra a zone vista dal sensore ---
  const N = 40, SS = 8, K = 1 / 20;                         // frequenza locale = K·r cicli/pixel: Nyquist a r = 10, 1 ciclo/pixel a r = 20
  const scene = (x, y) => 0.5 + 0.5 * Math.cos(Math.PI * K * ((x - N / 2) ** 2 + (y - N / 2) ** 2));
  const sensor = (blur) => (i, j) => {
    let t = 0;
    for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) {
      const x = i + (a + 0.5) / SS, y = j + (b + 0.5) / SS;
      t += blur ? (scene(x - 0.5, y - 0.5) + scene(x + 0.5, y - 0.5) + scene(x - 0.5, y + 0.5) + scene(x + 0.5, y + 0.5)) / 4 : scene(x, y);
    }
    return t / SS / SS;
  };
  const PS = 160, py0 = 356, panels = [
    ["scena", png(N * SS, N * SS, (x, y) => scene((x + 0.5) / SS, (y + 0.5) / SS)), "auto", "fuori dal cerchio: oltre Nyquist"],
    ["senza filtro AA", png(N, N, sensor(false)), "pixelated", "anelli falsi: moiré"],
    ["con filtro AA", png(N, N, sensor(true)), "pixelated", "moiré attenuato, meno nitido"],
  ];
  s += `<text class="lab" x="${x0}" y="346">3 · lo stesso effetto su una lastra a zone (40 × 40 pixel)</text>`;
  panels.forEach(([t, uri, mode, note], k) => {
    const x = x0 + k * (PS + 30);
    s += `<image x="${x}" y="${py0}" width="${PS}" height="${PS}" href="${uri}" style="image-rendering:${mode}"/>`;
    s += `<rect class="frame" x="${x}" y="${py0}" width="${PS}" height="${PS}"/>`;
    s += `<circle class="nyq" cx="${x + PS / 2}" cy="${py0 + PS / 2}" r="${PS / 4}"/>`;
    s += `<text class="lab" x="${x + PS / 2}" y="${py0 + PS + 18}" text-anchor="middle">${t}</text>`;
    s += `<text class="note" x="${x + PS / 2}" y="${py0 + PS + 33}" text-anchor="middle">${note}</text>`;
    if (k) s += `<path class="arrow" d="M${x - 26} ${py0 + PS / 2}h22m-6 -4l6 4l-6 4"/>`;
  });
  const css = `${CSS}.colA{fill:#f4f4f5}.colB{fill:#e9e9ec}.wave{fill:none;stroke:#1d1d1f;stroke-width:2}.alias{fill:none;stroke:#910900;stroke-width:2;stroke-dasharray:7 5}
.sample{fill:#fff;stroke:#1d1d1f;stroke-width:1.5}.cell{fill:#fff;stroke:#1d1d1f;stroke-width:.8}.k-true{fill:#1d1d1f}.k-alias{fill:#910900}
.olpf1{fill:#dbe9f6;stroke:#5f86ad}.olpf2{fill:#c7dcf0;stroke:#5f86ad}.beam{fill:none;stroke:#d2a21a;stroke-width:2.2}.spot{fill:#f2c94c;stroke:#9a7410}
.sep{stroke:#c9c9cc}.frame{fill:none;stroke:#1d1d1f}.nyq{fill:none;stroke:#910900;stroke-width:1.5;stroke-dasharray:5 4}.arrow{fill:none;stroke:#77777c;stroke-width:1.5}`;
  const title = "Aliasing e filtro antialiasing";
  writeFileSync(join(OUT, "aliasing.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W2} ${H2}" role="img" aria-label="${title}"><title>${title}</title><style>${css}</style>${s}</svg>\n`);
}
buildAliasing();
console.log("FSI", fsi, "BSI", bsi);
console.assert(bsi.got > fsi.got, "il BSI deve raccogliere più luce del FSI");

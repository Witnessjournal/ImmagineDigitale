// Modello di una mirrorless: ottica parossiale, otturatore a tendina, esposizione.
// Distanze in mm lungo l'asse ottico, misurate dal piano del sensore (verso l'obiettivo).
// Usato sia dal build (geometria a riposo) sia dalla pagina (copiato senza "export").

export const LENS = {
  g1: { y: 105, f: 120, r: 26 },   // gruppo frontale (convergente)
  g2: { f: -101, r: 17 },          // gruppo di messa a fuoco interna (divergente), si muove
  iris: { y: 48, r: 13 },          // diaframma a 9 lamelle
  g3: { y: 38, f: 40, r: 16 },     // gruppo posteriore (convergente)
  lensMount: 18,                   // battuta della baionetta = tiraggio
  shutter: 6,                      // piano delle tendine
  sensor: 0,
  collimator: 244,                 // lente d'uscita del collimatore
  travel: [56, 80],                 // corsa del gruppo di fuoco (verso il sensore per mettere a fuoco vicino)
};
export const SENSOR = { w: 36, h: 24, cols: 6000, rows: 4000 };
export const SHUTTER = { traverseMs: 3.6, readoutMs: 33 };      // tendina: 24 mm in 3,6 ms; lettura del sensore
export const STOPS = [1.8, 2.8, 4, 5.6, 8, 11, 16];
export const SPEEDS = [60, 125, 250, 500, 1000, 2000, 4000];     // denominatori di 1/t
export const DISTANCES = [Infinity, 3000, 1500];                  // distanza simulata dal collimatore (mm)

// Traccia un raggio (altezza h all'uscita del collimatore, oggetto a distanza D davanti a G1).
// Restituisce le stazioni [y, h] fino al piano "end" (sensore o tendina).
export function traceRay(h1, yF, D, end = LENS.sensor) {
  const lenses = [LENS.g1, { y: yF, f: LENS.g2.f }, LENS.g3];
  const slope0 = Number.isFinite(D) ? h1 / D : 0;            // raggio divergente da un punto a distanza D
  const hC = h1 - slope0 * (LENS.collimator - LENS.g1.y);     // altezza all'uscita del collimatore
  const out = [[LENS.collimator, hC]];
  let y = LENS.g1.y, h = h1, u = slope0;                       // u = dh per mm percorso verso il sensore
  out.push([y, h]);
  u -= h / LENS.g1.f;
  for (const L of lenses.slice(1)) {
    h += u * (y - L.y); y = L.y; out.push([y, h]); u -= h / L.f;
  }
  h += u * (y - end); out.push([end, h]);
  return out;
}

const backFocus = (yF, D) => {
  const s = traceRay(1, yF, D);
  const [ya, ha] = s[s.length - 2], [yb, hb] = s[s.length - 1];
  return ya - ha * (ya - yb) / (ha - hb);                      // dove il raggio incrocia l'asse
};

// Posizione del gruppo di fuoco che mette a fuoco sul sensore (bisezione).
export function focusFor(D) {
  let [a, b] = LENS.travel;
  let fa = backFocus(a, D);
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2, fm = backFocus(m, D);
    if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m;
  }
  return (a + b) / 2;
}

// Focale equivalente (raggio parallelo di altezza 1).
export function eflOf(yF) {
  const s = traceRay(1, yF, Infinity);
  const [ya, ha] = s[s.length - 2], [yb, hb] = s[s.length - 1];
  return -1 / ((hb - ha) / (ya - yb));
}

// Altezza di un raggio tracciato a una certa y (interpolazione fra le stazioni).
export function heightAt(stations, y) {
  for (let i = 1; i < stations.length; i++) {
    const [ya, ha] = stations[i - 1], [yb, hb] = stations[i];
    if ((ya - y) * (yb - y) <= 0 && ya !== yb) return ha + (hb - ha) * (ya - y) / (ya - yb);
  }
  return stations[stations.length - 1][1];
}

// Semiapertura della pupilla d'ingresso (su G1) e del diaframma per un f-number.
export const pupilOf = (N, yF) => eflOf(yF) / (2 * N);
export function irisOf(N, yF) {
  return Math.abs(heightAt(traceRay(pupilOf(N, yF), yF, Infinity), LENS.iris.y));
}

// Fessura dell'otturatore: le due tendine viaggiano a 24 mm / 3,6 ms.
export const curtainSpeed = () => SENSOR.h / SHUTTER.traverseMs;                // mm/ms
export const slitOf = (den) => Math.min(SENSOR.h, curtainSpeed() * 1000 / den); // mm
export const flashSync = () => 1000 / SHUTTER.traverseMs;                       // 1/t massimo a sensore tutto aperto

// Esposizione relativa a 1/250 s f/5,6 (EV 0).
export const evOf = (N, den) => Math.log2((250 / den) * (5.6 / N) ** 2);

// Cronologia dello scatto in secondi "di schermo": le fasi reali durano millisecondi,
// quindi la tendina (3,6 ms) è mostrata in CURTAIN secondi.
export const CURTAIN = 1.1;
export function timeline(den) {
  const k = CURTAIN / SHUTTER.traverseMs;                       // s di schermo per ms reale
  const tExp = 1000 / den;                                      // ms
  const t = {};
  t.stop0 = 0; t.stop1 = 0.45;                                  // il diaframma si chiude al valore impostato
  t.reset0 = t.stop1 + 0.1; t.reset1 = t.reset0 + CURTAIN;      // prima tendina elettronica (reset righe)
  t.close0 = t.reset0 + tExp * k; t.close1 = t.close0 + CURTAIN;// seconda tendina meccanica
  t.read0 = t.close1 + 0.15; t.read1 = t.read0 + 1.2;           // lettura riga per riga
  t.show = t.read1 + 0.35;                                      // elaborazione → immagine sui display
  t.cock0 = t.show + 0.2; t.cock1 = t.cock0 + 0.5;              // la prima tendina meccanica sale (copre)
  t.rise0 = t.cock1; t.rise1 = t.rise0 + 0.5;                   // la seconda tendina torna su (dietro la prima)
  t.open0 = t.rise1 + 0.1; t.open1 = t.open0 + 0.6;             // la prima tendina scende: live view
  t.end = t.open1 + 0.3;
  t.slow = k * 1000;                                            // fattore di rallentamento della tendina
  return t;
}

const ramp = (x, a, b) => (x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a));
const ease = (x) => x * x * (3 - 2 * x);

// Stato meccanico a un istante dello scatto (s di schermo dall'inizio; null = live view).
// Bordi delle tendine come frazione dell'altezza della finestra, 0 = in alto, 1 = in basso.
export function shotState(time, den) {
  if (time === null) return { phase: "live", stop: 0, reset: 0, second: 0, first: 1, read: 0, show: false };
  const t = timeline(den);
  const lin = (a, b) => ramp(time, t[a], t[b]);
  const stop = ease(lin("stop0", "stop1")) * (1 - ease(lin("open0", "open1")));
  const reset = lin("reset0", "reset1");                       // le tendine viaggiano a velocità ~costante
  const second = lin("close0", "close1") * (1 - ease(lin("rise0", "rise1")));
  const first = 1 - ease(lin("cock0", "cock1")) * (1 - ease(lin("open0", "open1")));
  const read = lin("read0", "read1");
  let phase = "diaframma";
  if (time >= t.reset0) phase = "esposizione";
  if (time >= t.close1) phase = "lettura";
  if (time >= t.read1) phase = "elaborazione";
  if (time >= t.cock0) phase = "riarmo";
  if (time >= t.open1) phase = "live";
  return { phase, stop, reset: time >= t.close1 ? 1 : reset, second, first, read, show: time >= t.show, done: time >= t.end };
}

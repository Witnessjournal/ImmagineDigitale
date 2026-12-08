// Diaframma e qualità dell'immagine: profondità di campo, aberrazioni, diffrazione.
// Unità: mm. Obiettivo 50 mm su pieno formato, pixel da 6 µm (24 Mpx).
export const F = 50;              // focale
export const COC = 0.03;          // cerchio di confusione ammesso (pieno formato)
export const LAMBDA = 0.00055;    // luce verde, 550 nm
export const PIXEL = 0.006;       // passo dei pixel
export const STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22];
export const TARGETS = [1000, 1500, 2000, 3000, 5000];          // distanze dei bersagli
export const IMAGE_X = [-12, 11, -3.5, 5.5, 1.5];                 // posizione orizzontale dell'immagine sul sensore (mm)
export const STAR_R = 100;                                       // raggio delle stelle di Siemens (mm)

export const hyperfocal = (N) => (F * F) / (N * COC) + F;
export function dof(N, s) {
  const H = hyperfocal(N);
  return { near: (s * (H - F)) / (H + s - 2 * F), far: s < H ? (s * (H - F)) / (H - s) : Infinity };
}
// diametro del cerchio di sfocatura sul sensore per un oggetto a distanza d, fuoco a s
export const defocus = (N, s, d) => ((F * F) / (N * (s - F))) * (Math.abs(d - s) / d);
// disco di Airy (fino al primo minimo) e residuo di aberrazioni (illustrativo: cala come 1/N²)
export const airy = (N) => 2.44 * LAMBDA * N;
export const aberration = (N) => 0.06 * (1.4 / N) ** 2;
export const spot = (N) => Math.hypot(aberration(N), airy(N));    // macchia nel piano a fuoco
export const blurAt = (N, s, d) => Math.hypot(defocus(N, s, d), spot(N));
export const magnification = (d) => F / (d - F);
export const lateralOf = (i) => (IMAGE_X[i] * (TARGETS[i] - F)) / F;   // dove sta il bersaglio per finire lì nell'immagine
export const sweetSpot = () => STOPS.reduce((best, N) => (spot(N) < spot(best) ? N : best), STOPS[0]);

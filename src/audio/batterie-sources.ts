// audio/batterie-sources.ts — Ce dont les frappes de la batterie synthétisée se font : un filtre biquad, un
// carré sans repliement, une enveloppe qui s'éteint en exponentielle.
//
// LE FILTRE EST CELUI DU « LIVRE DE RECETTES » DE ROBERT BRISTOW-JOHNSON (Audio EQ Cookbook), en passe-haut
// et en passe-bande à gain de crête unité. LE CARRÉ corrige ses deux fronts par un polynôme de bande
// limitée (PolyBLEP) : les six carrés du métal montent jusqu'à 1 600 Hz, et leurs harmoniques repliées
// s'entendraient sinon sous le passe-haut des charleys.

/** Un filtre du second ordre, en forme directe transposée. */
export class Biquad {
  private readonly b0: number;
  private readonly b1: number;
  private readonly b2: number;
  private readonly a1: number;
  private readonly a2: number;
  private z1 = 0;
  private z2 = 0;

  constructor(sorte: "passeHaut" | "passeBande", frequence: number, q: number, sr: number) {
    const w0 = (2 * Math.PI * Math.min(frequence, sr * 0.49)) / sr;
    const cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), a0 = 1 + alpha;
    if (sorte === "passeHaut") {
      this.b0 = (1 + cos) / 2 / a0; this.b1 = -(1 + cos) / a0; this.b2 = (1 + cos) / 2 / a0;
    } else {
      this.b0 = alpha / a0; this.b1 = 0; this.b2 = -alpha / a0;
    }
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  traiter(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** La correction d'un front, à `t` de la période, pour un pas de `dt` : nulle loin des fronts. */
function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    const u = t / dt;
    return u + u - u * u - 1;
  }
  if (t > 1 - dt) {
    const u = (t - 1) / dt;
    return u * u + u + u + 1;
  }
  return 0;
}

/** Un carré de rapport cyclique un demi, de −1 à 1, qui part de sa phase zéro. */
export class Carre {
  private phase = 0;
  private readonly dt: number;

  constructor(frequence: number, sr: number) {
    this.dt = frequence / sr;
  }

  suivant(): number {
    const p = this.phase;
    let v = p < 0.5 ? 1 : -1;
    v += polyBlep(p, this.dt);
    v -= polyBlep((p + 0.5) % 1, this.dt);
    this.phase += this.dt;
    if (this.phase >= 1) this.phase -= 1;
    return v;
  }
}

/** L'enveloppe d'une frappe : une montée en ligne droite de `attaque` secondes, et 60 dB perdus en `t60`. */
export function enveloppe(t: number, t60: number, attaque: number): number {
  return Math.min(1, t / attaque) * 10 ** ((-3 * t) / t60);
}

/** Le nombre d'échantillons d'une frappe qui perd 60 dB en `t60` : jusqu'à 80 dB sous son départ. */
export function longueurDe(t60: number, sr: number): number {
  return Math.ceil(((t60 * 80) / 60) * sr) + 1;
}

// audio/filtre-echelle.ts — Le filtre en échelle de transistors du synthétiseur soustractif : un
// passe-bas de quatre étages à 24 dB par octave, avec une prise à 12 dB après le deuxième.
//
// DÉCISION 3 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option A »). Le dépôt avait l'échelle de diodes
// de la TB-303 (`audio/filtre-tb303.ts`) et le biquad des voix du SoundFont (`audio/sf2-filtre.ts`) ;
// il n'avait pas l'échelle de transistors, quatre passe-bas d'un pôle en série que la sortie du
// quatrième vient contrarier à l'entrée.
//
// CHAQUE ÉTAGE EST UN PASSE-BAS À RETARD NUL (forme trapézoïdale) : sa coupure tombe juste à toute
// fréquence sous Nyquist, sans suréchantillonner, parce que la tangente de la transformée bilinéaire est
// prise en compte. LA BOUCLE SE RÉSOUT PAR AVANCE : la sortie du quatrième étage s'écrit en fonction de
// l'entrée et des états, et l'entrée qui la contrarie se calcule donc sans attendre l'échantillon
// suivant. C'est la construction de V. Zavalishin, « The Art of VA Filter Design » (2018), chapitre 5.
//
// LA SATURATION NE PORTE QUE SUR LE RETOUR, et non sur le signal. Elle borne le sifflement : à résonance
// pleine, la boucle oscille d'elle-même à la coupure, et une tangente hyperbolique en tient l'amplitude
// au lieu de la laisser croître. POSÉE D'ABORD SUR L'ENTRÉE DES ÉTAGES, pour un peu de chaleur, elle
// repliait : ses produits du troisième ordre passaient Nyquist, et revenaient à −58,7 dB sous une dent de
// scie à 880 Hz, puis encore à −58,3 dB à 1 760 Hz l'échelle réduite (relevé du 2026-12-02). Le filtre
// est donc droit tant qu'il ne résonne pas.

/** La mise à l'échelle du retour avant la tangente : le retour ne passe pas l'inverse de cette valeur. */
export const ECHELLE = 0.25;
/**
 * La résonance pleine, UN PEU AU-DELÀ DE QUATRE. À quatre exactement, la boucle de quatre étages rend à
 * la coupure ce qu'elle reçoit : elle tient une oscillation sans la nourrir, et une impulsion s'y éteint à
 * son propre niveau. Au-delà, l'oscillation croît jusqu'à ce que la tangente la borne : le filtre siffle.
 */
export const RESONANCE_MAX = 4.4;

export class FiltreEchelle {
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;
  private s4 = 0;
  private G = 0;
  private k = 0;
  /** La sortie de la prise à 12 dB, après le deuxième étage, au dernier échantillon traité. */
  sortie12 = 0;

  /** La coupure en hertz, la résonance de 0 à `RESONANCE_MAX`, à la cadence donnée. */
  regler(coupure: number, resonance: number, echantillonnage: number): void {
    const fc = Math.min(0.45 * echantillonnage, Math.max(10, coupure));
    const g = Math.tan((Math.PI * fc) / echantillonnage);
    this.G = g / (1 + g);
    this.k = Math.min(RESONANCE_MAX, Math.max(0, resonance));
  }

  /** Un échantillon : rend la sortie de la prise à 24 dB, et garde celle à 12 dB dans `sortie12`. */
  traiter(x: number): number {
    const G = this.G, b = 1 - G;
    // y4 = G⁴·u + S, où S rassemble ce que les quatre états apportent sans l'entrée.
    const S = G * G * G * b * this.s1 + G * G * b * this.s2 + G * b * this.s3 + b * this.s4;
    const d = 1 + this.k * G * G * G * G;
    const u = x / d - Math.tanh(((this.k * S) / d) * ECHELLE) / ECHELLE;
    const v1 = (u - this.s1) * G, y1 = v1 + this.s1; this.s1 = y1 + v1;
    const v2 = (y1 - this.s2) * G, y2 = v2 + this.s2; this.s2 = y2 + v2;
    const v3 = (y2 - this.s3) * G, y3 = v3 + this.s3; this.s3 = y3 + v3;
    const v4 = (y3 - this.s4) * G, y4 = v4 + this.s4; this.s4 = y4 + v4;
    this.sortie12 = y2;
    return y4;
  }
}

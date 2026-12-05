// plugins/transposition-fractionnaire-audio.test.ts — Une transposition de 2,38 demi-tons arrive-t-elle
// au son, dans chacun des huit transposeurs audio ?
//
// LE CHEMIN ENTIER, EN DEUX MOITIÉS. La première est l'inspecteur : la valeur saisie passe par
// `calerParametre` avec le pas déclaré du réglage, et c'est là que 2,38 devenait 2 au pas de 1 ou 2,5
// au pas de 0,5. La seconde est le moteur : le composant reçoit 2,38 et l'on mesure en cents ce qui
// sort. Décision de Fabien du 2026-12-05, « les huit transposeurs » ; le seuil de 1 % de Shift formants
// et l'arrondi de SMS, qui coupaient la fraction dans le moteur même, ont été retirés le même jour.
//
// LA MESURE. Un sinus de 440 Hz entre ; le pic de la sortie est cherché autour de la hauteur attendue,
// au millième de cent (`audio/pic-en-cents-essai.ts`). L'original, qu'Harmonizer garde sous sa voix,
// est à 238 cents de là, hors du balayage.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";

import { ctxDEssai } from "../core/contexte-essai";
import { picEnCents } from "../audio/pic-en-cents-essai";
import type { FicheAudio } from "../audio/types-domaine";
import { calerParametre } from "../ui/caler-parametre";
import { fiches as concret } from "./concret";
import { fiches as effets } from "./effets";
import { fiches as effetsModulation } from "./effets-modulation";
import { fiches as phaseVocoder } from "./phase-vocoder";
import { fiches as pitchProgressif } from "./pitch-progressif";
import { fiches as sms } from "./sms";
import { fiches as soundtouch } from "./soundtouch";

const SR = 44100;
const FREQUENCE = 440;
const DEMI_TONS = 2.38;
const ATTENDU = DEMI_TONS * 100;
const TOUTES = [...concret, ...effets, ...effetsModulation, ...phaseVocoder, ...pitchProgressif, ...sms, ...soundtouch];

function sinus(dureeS: number): AudioBuffer {
  const n = Math.floor(SR * dureeS);
  const b = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: SR });
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * FREQUENCE * i) / SR);
  return b;
}

interface Cas {
  id: string;
  /** Le ou les réglages qui portent la transposition, tous mis à 2,38. */
  reglages: string[];
  /** Les autres réglages, pour isoler la voix transposée. */
  autres?: Record<string, number>;
  /** La part de la sortie à mesurer, loin des bords et, pour Pitch progressif, sur le passage transposé. */
  fenetre?: [number, number];
  /**
   * Mesuré contre sa propre sortie à 2 demi-tons, et non contre l'entrée.
   *
   * SMS REND UN BIAIS CONSTANT, ET IL NE VIENT PAS DE LA FRACTION. Relevé le 2026-12-05 sur ce
   * sinus : +0,772 cent à 0,38, à 1, à 2, à 2,38 et à 3 demi-tons, zéro à 0, la transposition nulle
   * passant par le masque plutôt que par la resynthèse. C'est l'estimation de la fréquence des
   * partiels qui le porte, au demi-ton entier comme ailleurs. Ce cas éprouve donc que la fraction
   * arrive, ce qui est sa question ; le biais est signalé à part.
   */
  relatif?: boolean;
}

/** La hauteur de la sortie d'un cas, transposé de `demiTons`, en cents au-dessus de l'entrée. */
async function mesurer(c: Cas, demiTons: number): Promise<number> {
  const fiche = TOUTES.find((f) => f.id === c.id) as FicheAudio;
  const reglages: Record<string, number> = { ...c.autres };
  for (const nom of c.reglages) reglages[nom] = demiTons;
  const r = await fiche.executer(ctxDEssai([sinus(2)], reglages, { ficheId: c.id }) as never);
  const sortie = r.valeurs[0] as AudioBuffer;
  const [a, b] = c.fenetre ?? [0.25, 0.75];
  const x = sortie.getChannelData(0).slice(Math.floor(a * sortie.length), Math.floor(b * sortie.length));
  return picEnCents(x, sortie.sampleRate, FREQUENCE, demiTons * 100 - 60, demiTons * 100 + 60);
}

const CAS: Cas[] = [
  { id: "phase-vocoder-tonalite", reglages: ["Tonalité"] },
  { id: "soundtouch-tonalite", reglages: ["Tonalité"] },
  { id: "sms-sinusoides-bruit", reglages: ["Transposition"], relatif: true },
  { id: "shift-formants", reglages: ["Hauteur"], autres: { Formants: 100 } },
  { id: "vitesse-variable", reglages: ["Transposition"] },
  { id: "harmonizer", reglages: ["Voix 1"], autres: { "Mix 1": 100, "Voix 2": 0, "Mix 2": 0 } },
  { id: "glissando-tonalite", reglages: ["Début", "Fin"] },
  { id: "pitch-progressif", reglages: ["Progression"], autres: { Boucles: 1, Pause: 0 }, fenetre: [0.6, 0.9] },
];

describe("une transposition de 2,38 demi-tons dans les huit transposeurs audio", () => {
  it("chaque réglage de transposition rend 2,38 tel quel au calage de l'inspecteur", () => {
    const calees: Record<string, number> = {};
    for (const c of CAS) {
      const fiche = TOUTES.find((f) => f.id === c.id) as FicheAudio;
      for (const nom of c.reglages) {
        const p = fiche.parametres.find((x) => x.nom === nom)!;
        calees[`${c.id} · ${nom}`] = calerParametre(p, DEMI_TONS);
      }
    }
    expect(Object.values(calees).every((v) => v === DEMI_TONS), JSON.stringify(calees)).toBe(true);
    expect(Object.keys(calees)).toHaveLength(9);
  });

  it("shift-formants : 0,1 demi-ton sonne 10 cents plus haut, sous l'ancien seuil de 17 cents", async () => {
    // Le seuil retiré laissait la hauteur telle quelle pour un rapport à moins de 1 % de un : à 2,38
    // il ne mordait pas, et c'est ce cas-ci qui le voit.
    const mesure = await mesurer({ id: "shift-formants", reglages: ["Hauteur"], autres: { Formants: 100 } }, 0.1);
    expect(Math.abs(mesure - 10), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });

  for (const c of CAS) {
    const titre = c.relatif
      ? `${c.id} : la sortie à 2,38 est à 38 cents de la sortie à 2, à moins d'un demi-cent`
      : `${c.id} : la sortie est à 238 cents de l'entrée, à moins d'un demi-cent`;
    it(titre, async () => {
      const mesure = await mesurer(c, DEMI_TONS);
      if (c.relatif) {
        const auDemiTon = await mesurer(c, 2);
        expect(Math.abs(mesure - auDemiTon - 38), `${c.id} : ${mesure.toFixed(3)} contre ${auDemiTon.toFixed(3)} cents`).toBeLessThan(0.5);
      } else {
        expect(Math.abs(mesure - ATTENDU), `${c.id} : ${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
      }
    });
  }
});

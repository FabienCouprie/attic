// audio/compositeur-sections.ts — Seize sections d'accords par morceau, quelle que soit sa longueur.
//
// DÉCISIONS F1 DE FABIEN DU 2026-12-01 : les morceaux s'allongent (« option 2 » : 64, 128 ou 192
// mesures), et ils gardent seize sections d'accords (« Oui, 16 sections »), dont la durée suit la
// longueur : quatre mesures à 64, huit à 128, douze à 192.
//
// POURQUOI SEIZE, MESURÉ LE MÊME JOUR.
// - Les contraintes des voix se comptent en sections (« la mélodie entre à partir de la section 5 »),
//   et elles ont été écrites pour seize. En huit sections de huit mesures, la mélodie de chaque style
//   ne jouait que deux sections sur huit, et le contrechant de trois styles se taisait.
// - La recherche exacte de la matrice d'activité tient seize sections : à trente-deux sections de
//   quatre mesures, elle échouait dans onze morceaux sur douze, et la gloutonne prenait le relais en
//   cinq à neuf secondes ; à vingt-quatre, dans cinq sur douze.
// Les exemples officiels de SoundHelix ont des sections de huit mesures (`Standard-HarmonyEngine.xml`,
// motifs de 32 temps) : c'est la longueur par défaut, 128 mesures, qui les rejoint.
//
// LA RÈGLE. Le motif est déplié, ses sections lues à leurs `+`. Il est répété autant de fois qu'il faut
// pour que sa longueur tombe sur un nombre entier de sections ; puis les sections consécutives se
// regroupent jusqu'à la durée voulue, et seul le `+` qui ouvre chaque regroupement reste. Le rythme des
// accords ne change pas : une section de huit mesures dure deux tours d'un motif de quatre.
//
// LES MÊMES ACCORDS QU'AVANT. L'harmonie tire une fois les accords des tables (`0`, `1!3`), puis répète
// le motif tel quel. Dans une copie répétée, chaque tirage devient donc un renvoi (`$k`) à l'élément de la
// première copie : sans cela, la seconde moitié d'une section tirerait d'autres accords. Les renvois
// (`$2`) se comptent sur le motif déplié et désignent déjà la première copie ; ils restent tels quels.

import { deplierMotif } from "./soundhelix-motifs";

/** Le nombre de sections d'accords d'un morceau du compositeur, à toute longueur. */
export const SECTIONS_PAR_MORCEAU = 16;

/** La durée de section que les motifs des styles ont déjà : à elle, ils restent tels quels. */
export const MESURES_DES_MOTIFS = 4;

/** Au-delà, le motif garde ses sections : sa longueur ne tombe pas sur la durée voulue assez vite. */
const REPETITIONS_MAX = 8;

const pgcd = (a: number, b: number): number => (b === 0 ? a : pgcd(b, a % b));

/** Le motif dont les sections durent `mesures` mesures de `tempsParMesure` temps. */
export function enSectionsDe(motif: string, tempsParMesure: number, mesures: number): string {
  if (mesures === MESURES_DES_MOTIFS) return motif;
  const elements = deplierMotif(motif.trim()).split(",").map((e) => e.trim()).filter((e) => e !== "");
  // EN CENTIÈMES DE TEMPS, pour compter juste avec les durées fractionnaires (7.5, 0.5).
  const duree = (e: string) => Math.round(Number(e.slice(e.indexOf("/") + 1)) * 100);
  const total = elements.reduce((s, e) => s + duree(e), 0);
  const cible = Math.round(mesures * tempsParMesure * 100);
  if (total <= 0 || !Number.isFinite(total)) return motif;
  const repetitions = cible / pgcd(total, cible);
  if (repetitions > REPETITIONS_MAX) return motif;
  const sans = (e: string) => (e.startsWith("+") ? e.slice(1) : e);
  const tirage = (e: string) => /^\d+(!\d+)?$/.test(sans(e).slice(0, sans(e).indexOf("/")));
  const copie = (c: number) => elements.map((e, k) =>
    (c > 0 && tirage(e) ? `${e.startsWith("+") ? "+" : ""}$${k}${e.slice(e.indexOf("/"))}` : e));
  const deplie = Array.from({ length: repetitions }, (_, c) => copie(c)).flat();
  let cumul = 0;
  return deplie.map((e, i) => {
    // UNE SECTION S'OUVRE au premier élément, puis au premier début de section qui suit une durée pleine.
    const debutDeSection = e.startsWith("+") || i % elements.length === 0;
    const ouvre = i === 0 || (debutDeSection && cumul >= cible);
    if (ouvre) cumul = 0;
    cumul += duree(e);
    return ouvre && i > 0 ? `+${sans(e)}` : sans(e);
  }).join(",");
}

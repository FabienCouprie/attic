// audio/apprentissage/boucle.ts — La boucle d'apprentissage : quel lot, quel taux, quand mesurer, quand s'arrêter.
//
// ELLE NE CONNAÎT PAS LA CARTE GRAPHIQUE : elle parle à un `MoteurApprenant`, que `moteur-carte.ts`
// remplit en WebGPU et qu'un essai remplit par un modèle de papier. Tout ce qui se décide ici se vérifie
// donc sans carte.
//
// TOUT SE REFAIT DEPUIS UN SEUL NOMBRE, LE PAS. L'ordre des pièces d'une passe et la demande tirée à
// chaque lecture viennent de la graine et du rang : un apprentissage arrêté au pas 137 reprend au pas
// 138 comme s'il ne s'était jamais arrêté.
//
// LE MODÈLE RENDU EST CELUI DE LA MEILLEURE VALIDATION, et non le dernier. Passé ce point, il retient ses
// pièces par cœur au lieu d'apprendre : la perte d'apprentissage continue de baisser, celle de
// validation remonte. C'est ce que les deux courbes montrent.

import { creerAleatoire } from "../../core/hasard";
import type { Capture, EtatDApprentissage, Fin, PointDeCourbe, ReprisePoids } from "./modele-valeur";
import type { Codeur } from "./vocabulaire";
import { ecartsEquivalents } from "./jeu";
import { decouper, longueurDesExtraits, monterLot, ordreDeLaPasse, type Extrait, type Lot, type PieceEnSignes } from "./suites";

/** Ce qu'une évaluation rend : la surprise moyenne d'un signe, jeu compris, et celle du jeu seul, par note. */
export interface Mesure { perte: number; jeu?: [force: number, retard: number]; /** Ce que l'idée d'un extrait apprend de ses notes, en nats. */ idee?: number }

/** Ce que la boucle demande à un moteur. */
export interface MoteurApprenant {
  readonly carte: string;
  evaluer(lot: Lot): Promise<Mesure>;
  apprendre(lot: Lot, taux: number, decroissance: number): void;
  souffler(): Promise<void>;
  lirePoids(): Promise<Float32Array>;
  lireReprise(): Promise<ReprisePoids>;
  fermer(): void;
}

export interface ReglagesDApprentissage {
  /** Combien de fois le corpus est lu en tout, passes déjà faites comprises. */
  passes: number;
  /** Le plus grand taux d'apprentissage, atteint après la montée. */
  taux: number;
  poidsDeLaFiche: number;
  arreterSiRemonte: boolean;
  graine: number;
}

export type { Capture, EtatDApprentissage, Fin, PointDeCourbe, ReprisePoids } from "./modele-valeur";

/** Le plan d'un apprentissage : les extraits, la longueur d'une rangée, et le compte des pas. */
export interface Plan {
  extraits: Extrait[];
  surveilles: Extrait[];
  rangee: number;
  lot: number;
  pasParPasse: number;
}

/** Les signes qu'un pas lit en tout, place vide comprise : ce que la carte de l'essai tenait à l'aise. */
const SIGNES_PAR_PAS = 5376;
const MONTEE = 60, DECROISSANCE = 0.01, PATIENCE = 6, REMONTEE = 1.02, SAUVEGARDE_MS = 60000;

/**
 * Le plan d'un corpus : la rangée est la plus petite qui porte l'extrait le plus long, car une place vide
 * coûte autant qu'une place pleine ; le lot remplit ce qui reste.
 */
export function planifier(co: Codeur, pieces: readonly PieceEnSignes[], validation: readonly PieceEnSignes[], contexte: number): Plan {
  const extraits = decouper(pieces, contexte), surveilles = decouper(validation, contexte);
  const longueur = Math.max(longueurDesExtraits(pieces, extraits, co), longueurDesExtraits(validation, surveilles, co));
  const rangee = Math.min(contexte, Math.max(64, Math.ceil(longueur / 32) * 32));
  const lot = Math.max(1, Math.min(32, extraits.length, Math.floor(SIGNES_PAR_PAS / rangee)));
  return { extraits, surveilles, rangee, lot, pasParPasse: Math.max(1, Math.ceil(extraits.length / lot)) };
}

/** Le taux d'un pas : une montée, puis une descente en demi-cosinus jusqu'au vingtième. */
export function tauxDuPas(pas: number, total: number, taux: number): number {
  const avance = Math.min(1, pas / Math.max(1, total));
  return taux * Math.min(1, (pas + 1) / Math.min(MONTEE, Math.max(1, total / 5))) * (0.05 + 0.95 * 0.5 * (1 + Math.cos(Math.PI * avance)));
}

/** Combien de pas entre deux mesures : une quarantaine de points sur la courbe, jamais plus d'un sur dix. */
export const ecartDesMesures = (total: number): number => Math.max(10, Math.ceil(total / 40));

/** La validation remonte-t-elle pour de bon ? Elle a passé son plus bas de plusieurs mesures, et s'en écarte. */
export function validationRemonte(courbe: readonly PointDeCourbe[]): boolean {
  if (courbe.length <= PATIENCE) return false;
  const bas = courbe.reduce((m, p, i) => (p.validation < courbe[m].validation ? i : m), 0);
  return courbe.length - 1 - bas >= PATIENCE && courbe[courbe.length - 1].validation > courbe[bas].validation * REMONTEE;
}

/** Un échantillon fixe d'extraits, étalé sur toute la liste : le même à chaque mesure. */
function echantillon(extraits: readonly Extrait[], n: number): Extrait[] {
  if (extraits.length <= n) return [...extraits];
  return Array.from({ length: n }, (_, i) => extraits[Math.floor((i * extraits.length) / n)]);
}

export interface Suivi {
  /** Appelé à chaque point de la courbe. */
  point?: (p: PointDeCourbe, etat: { courbe: readonly PointDeCourbe[]; meilleur: number; total: number; restantes: number }) => void;
  /** Appelé de temps en temps avec de quoi reprendre, pour qu'un arrêt brutal ne perde pas tout. */
  sauvegarde?: (c: Capture) => void;
  /** Dit que la personne veut arrêter : la boucle finit son pas, et rend ce qu'elle a. */
  arret?: () => boolean;
  maintenant?: () => number;
}

/** Apprend jusqu'au nombre de passes voulu, en repartant de `depart` s'il est donné. */
export async function apprendre(
  moteur: MoteurApprenant, co: Codeur, pieces: readonly PieceEnSignes[], validation: readonly PieceEnSignes[],
  plan: Plan, o: ReglagesDApprentissage, depart: EtatDApprentissage | null, suivi: Suivi = {},
): Promise<Capture & { fin: Fin }> {
  const { rangee, lot, pasParPasse, extraits } = plan, total = o.passes * pasParPasse;
  const maintenant = suivi.maintenant ?? (() => performance.now());
  const forme = { rangee, lot, poidsDeLaFiche: o.poidsDeLaFiche };
  // LA MESURE EST TOUJOURS LA MÊME : deux lots fixes de chaque côté, et la demande la plus complète.
  const fixes = (source: readonly PieceEnSignes[], liste: readonly Extrait[]) => {
    const l = echantillon(liste, 2 * lot);
    return Array.from({ length: Math.ceil(l.length / lot) }, (_, i) => monterLot(co, source, l.slice(i * lot, (i + 1) * lot), { ...forme, poidsDeLaFiche: 1 }));
  };
  const surApprentissage = fixes(pieces, extraits), surValidation = fixes(validation, plan.surveilles);
  const perte = async (lots: readonly Lot[]): Promise<Mesure> => {
    const l: Mesure[] = [], moyenne = (f: (m: Mesure) => number) => l.reduce((s, m) => s + f(m), 0) / Math.max(1, l.length);
    for (const x of lots) l.push(await moteur.evaluer(x));
    return { perte: moyenne((m) => m.perte), ...(l[0]?.jeu ? { jeu: [moyenne((m) => m.jeu![0]), moyenne((m) => m.jeu![1])] } : {}), ...(l[0]?.idee === undefined ? {} : { idee: moyenne((m) => m.idee!) }) };
  };

  const courbe = [...(depart?.courbe ?? [])];
  let meilleur = depart?.meilleur ?? null, pas = depart?.pas ?? 0, fin: Fin = "passes";
  const dejaSecondes = depart?.secondes ?? 0, debut = maintenant();
  const secondes = () => dejaSecondes + (maintenant() - debut) / 1000;
  const ecart = ecartDesMesures(total), premier = pas;
  let gardee = maintenant();

  const mesurer = async () => {
    const a = await perte(surApprentissage), v = await perte(surValidation);
    const p: PointDeCourbe = {
      pas, passe: pas / pasParPasse, secondes: secondes(), apprentissage: a.perte, validation: v.perte, ...(v.jeu ? { jeu: ecartsEquivalents(v.jeu) } : {}), ...(v.idee === undefined ? {} : { idee: v.idee / Math.LN2 }),
    };
    if (!Number.isFinite(p.apprentissage) || !Number.isFinite(p.validation)) throw new ApprentissageDiverge();
    // Le même pas mesuré deux fois, à une reprise, ne fait qu'un point.
    if (courbe.at(-1)?.pas === pas) courbe.pop();
    courbe.push(p);
    if (!meilleur || p.validation < meilleur.validation) meilleur = { pas, validation: p.validation, poids: await moteur.lirePoids() };
    const parPas = pas > premier ? (secondes() - dejaSecondes) / (pas - premier) : 0;
    suivi.point?.(p, { courbe, meilleur: meilleur.pas, total, restantes: parPas * (total - pas) });
  };
  const capturer = async (): Promise<Capture> =>
    ({ pas, secondes: secondes(), courbe: [...courbe], meilleur, derniers: await moteur.lirePoids(), reprise: await moteur.lireReprise() });

  await mesurer();
  let ordre: number[] = [], passeDeLOrdre = -1;
  while (pas < total) {
    if (suivi.arret?.()) { fin = "arret"; break; }
    const passe = Math.floor(pas / pasParPasse), dans = pas % pasParPasse;
    if (passe !== passeDeLOrdre) { ordre = ordreDeLaPasse(extraits.length, o.graine, passe); passeDeLOrdre = passe; }
    const choisis = ordre.slice(dans * lot, (dans + 1) * lot).map((i) => extraits[i]);
    const l = monterLot(co, pieces, choisis, forme, creerAleatoire((o.graine * 31 + pas * 65537 + 1) >>> 0));
    moteur.apprendre(l, tauxDuPas(pas, total, o.taux), DECROISSANCE);
    pas++;
    if (pas % 4 === 0) await moteur.souffler();
    if (pas % ecart === 0 || pas === total) {
      await mesurer();
      if (o.arreterSiRemonte && pas < total && validationRemonte(courbe)) { fin = "remonte"; break; }
      if (suivi.sauvegarde && maintenant() - gardee > SAUVEGARDE_MS) { suivi.sauvegarde(await capturer()); gardee = maintenant(); }
    }
  }
  if (fin === "arret" && courbe.at(-1)?.pas !== pas) await mesurer();
  return { ...(await capturer()), fin };
}

/** Les pertes sont devenues infinies : le taux est trop grand pour ce corpus. */
export class ApprentissageDiverge extends Error {}

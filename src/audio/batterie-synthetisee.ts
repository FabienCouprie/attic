// audio/batterie-synthetisee.ts — Le rendu du canal 10 d'un fichier MIDI par la batterie synthétisée :
// chaque coup recopié de sa frappe, coupé par le coup suivant de sa classe, placé dans le kit, réglé par
// la vélocité et les contrôleurs du canal.
//
// LE PLAN DE LA BATTERIE SYNTHÉTISÉE (notes partagées, `batterie-synthetisee-2026-12-03.md`), lot 1 : le
// nœud seul. Les frappes et leurs modèles sont dans `batterie-frappes.ts`.
//
// UN COUP NE S'ARRÊTE PAS À LA FIN DE SA NOTE : il sonne jusqu'au bout de sa frappe, comme sur une boîte
// à rythmes. Seul le coup suivant de sa classe l'arrête (décision 4), par un fondu de 8 ms en cosinus.
//
// LA VÉLOCITÉ SUIT LA LOI DU SOUNDFONT, celle que FluidSynth applique (`sf2-velocite.ts`), dans la part que
// « Vélocité vers le volume » lui donne : à 100 %, les mêmes décibels qu'au SoundFont, à 0 %, aucun. LE
// VOLUME ET L'EXPRESSION DU CANAL (CC 7 et 11) suivent la loi du rendu du SoundFont, relativement au canal
// neuf, comme pour le synthé soustractif ; LE PANORAMIQUE (CC 10) s'ajoute à la place de chaque frappe,
// la somme bornée à ±500 avant le partage en racine des deux côtés. Les trois se recalculent par blocs de
// 64 échantillons et glissent sur eux (`sf2-controleurs.ts`).

import type { ChangementControleur, NoteMidi } from "./midi";
import { CourbeControleurs, GainParBlocs } from "./sf2-controleurs";
import { attenuationDeVelocite } from "./sf2-velocite";
import { type Progres, SouffleDeRendu, TRANCHE_DE_SYNTHESE } from "./souffle-de-rendu";
import { FRAPPES, type Hasard, type ReglagesFrappes, synthetiserFrappe } from "./batterie-frappes";

export interface ReglagesBatterie extends ReglagesFrappes {
  /** De 0 à 1 : l'écart des frappes autour du centre ; à 0, tout le kit est au centre. */
  largeur: number;
  /** De 0 à 1 : la part de la loi de vélocité du SoundFont qui s'applique. */
  velocite: number;
  /** De 0 à 1. */
  volume: number;
}

/** Le canal de la batterie, compté depuis 0 : le canal 10 du General MIDI. */
export const CANAL_BATTERIE = 9;
/** La durée du fondu par lequel un coup s'arrête quand le suivant de sa classe arrive. */
export const FONDU_DE_COUPURE = 0.008;

export interface RenduBatterie {
  gauche: Float32Array;
  droite: Float32Array;
  /** Les coups joués, et ceux du canal 10 dont la note sort des 47 frappes, de 35 à 81. */
  jouees: number;
  horsDuKit: number;
}

/**
 * Le rendu des coups du canal 10, en deux côtés de la longueur du morceau.
 *
 * IL REND LA MAIN PAR LE SOUFFLE QU'ON LUI DONNE, entre deux frappes synthétisées et entre deux coups ; sans lui,
 * il tient le fil de la page d'un seul tenant. Le son est le même, au bit près.
 */
export async function rendreBatterie(notes: readonly NoteMidi[], controleurs: ReadonlyMap<number, ChangementControleur[]>,
  r: ReglagesBatterie, sr: number, hasard: Hasard, souffle = new SouffleDeRendu(undefined), progres?: Progres): Promise<RenduBatterie> {
  const canal = notes.filter((n) => n.canal === CANAL_BATTERIE);
  const coups = canal.filter((n) => FRAPPES[n.note] !== undefined).sort((a, b) => a.debut - b.debut);
  // LES FRAPPES SE SYNTHÉTISENT DANS L'ORDRE OÙ LE MORCEAU LES APPELLE : leur bruit tire dans un seul hasard, et
  // un autre ordre leur donnerait un autre bruit.
  const formes = new Map<number, Float32Array>();
  for (const { note } of coups) {
    if (formes.has(note)) continue;
    formes.set(note, synthetiserFrappe(note, r, sr, hasard));
    if (souffle.presse()) await souffle.ceder();
  }
  const forme = (note: number) => formes.get(note)!;
  // L'INSTANT OÙ CHAQUE COUP EST COUPÉ : celui du coup suivant de sa classe, cherché depuis la fin.
  const coupures: (number | undefined)[] = new Array(coups.length);
  const prochain = new Map<number, number>();
  for (let k = coups.length - 1; k >= 0; k--) {
    const classe = FRAPPES[coups[k].note].classe;
    if (classe === undefined) continue;
    coupures[k] = prochain.get(classe);
    prochain.set(classe, coups[k].debut);
  }
  const fondu = Math.max(1, Math.round(FONDU_DE_COUPURE * sr));
  const etendues = coups.map((n, k) => {
    const coupe = coupures[k] === undefined ? Infinity : Math.max(0, Math.round((coupures[k]! - n.debut) * sr));
    return { debut: Math.max(0, Math.floor(n.debut * sr)), coupe, nb: Math.min(forme(n.note).length, coupe + fondu) };
  });
  const longueur = Math.max(1, ...etendues.map((e) => e.debut + e.nb));
  const gauche = new Float32Array(longueur);
  const droite = new Float32Array(longueur);
  const courbe = new CourbeControleurs(controleurs.get(CANAL_BATTERIE) ?? []);

  for (const [k, n] of coups.entries()) {
    const fr = FRAPPES[n.note];
    const x = forme(n.note);
    const { debut, coupe, nb } = etendues[k];
    const gain = r.volume * r.groupes[fr.groupe].niveau * 10 ** ((-r.velocite * attenuationDeVelocite(n.velocite)) / 200);
    const place = fr.place * Math.min(1, Math.max(0, r.largeur)) * 500;
    const p = (t: number) => Math.max(-500, Math.min(500, place + courbe.panoramiqueA(t))) / 500;
    const gV = new GainParBlocs((t) => 10 ** (-(courbe.attenuationA(t) - courbe.initiale) / 200), debut, sr, n.debut);
    const gG = new GainParBlocs((t) => Math.sqrt((1 - p(t)) / 2), debut, sr, n.debut);
    const gD = new GainParBlocs((t) => Math.sqrt((1 + p(t)) / 2), debut, sr, n.debut);
    const pose: CoupPose = { x, gain, gV, gG, gD, coupe, fondu, debut, gauche, droite };
    await souffle.parTranches(nb, (de, a) => poserCoup(pose, de, a), TRANCHE_DE_SYNTHESE);
    progres?.(k + 1, coups.length);
  }
  return { gauche, droite, jouees: coups.length, horsDuKit: canal.length - coups.length };
}

/** Un coup et sa place dans le mélange. */
interface CoupPose {
  x: Float32Array;
  gain: number;
  /** Le gain des contrôleurs et ceux des deux côtés : ils avancent d'un échantillon à chaque lecture. */
  gV: GainParBlocs;
  gG: GainParBlocs;
  gD: GainParBlocs;
  coupe: number;
  fondu: number;
  debut: number;
  gauche: Float32Array;
  droite: Float32Array;
}

/** Ajoute au mélange les échantillons de `de` à `a` d'un coup, qui suivent ceux de l'appel précédent. */
function poserCoup({ x, gain, gV, gG, gD, coupe, fondu, debut, gauche, droite }: CoupPose, de: number, a: number): void {
  for (let i = de; i < a; i++) {
    let s = x[i] * gain * gV.suivant();
    if (i >= coupe) s *= 0.5 + 0.5 * Math.cos((Math.PI * (i - coupe)) / fondu);
    gauche[debut + i] += s * gG.suivant();
    droite[debut + i] += s * gD.suivant();
  }
}

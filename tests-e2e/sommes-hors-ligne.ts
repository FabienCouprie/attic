// tests-e2e/sommes-hors-ligne.ts — Relever, au banc, les entrées qu'un rendu hors ligne somme à plus de deux.
//
// POURQUOI. Chromium additionne les sorties reliées à une même entrée dans un ordre qui change d'un
// rendu à l'autre, et la virgule flottante n'est pas associative : au-delà de deux termes, le même
// graphe ne rend plus le même dernier bit (`src/audio/somme-en-arbre.ts` porte la mesure). Le défaut
// dort sous les neuf décimales d'une empreinte, puis en sort au premier changement de réglage : le
// rythme de Cantor l'a fait le 2026-12-14. Ce relevé le voit à la FORME du graphe, sans attendre
// qu'une crête bouge (décision O5-A de Fabien, 2026-12-20).
//
// CE QUI EST COMPTÉ : les liens vers une même entrée, d'un nœud ou d'un `AudioParam`, au moment où le
// rendu part. Un lien défait n'y est plus.
//
// CE QUI NE L'EST PAS : les liens muets de `standardized-audio-context`, sous Tone. Il relie chaque
// source à la destination par un gain nul, en mono explicite et discret, pour la tenir en vie ; un
// zéro exact ne change aucune somme, dans aucun ordre.
//
// UN INSTRUMENT QUI CESSERAIT DE COMPTER PASSERAIT POUR UN CATALOGUE SANS DÉFAUT. Chaque base lui
// donne donc d'abord un graphe d'essai à réponse connue, `temoinDuReleve`.
//
// CE QU'IL NE VOIT PAS : les réglages et les entrées qu'aucune base ne rend. Un accord de trois notes
// de « PolySynth » relie trois voix à une même sortie ; la base complète lui fait jouer un MIDI, où
// deux suffisent. Le cas est accepté, décision O4-B, et écrit dans `genererPolySynth`.
import type { Page } from "@playwright/test";

/** Une entrée sommée à plus de deux, et le rendu qui la porte. */
export interface SommeLarge {
  /** Le nœud qui reçoit, et le rang de son entrée : « GainNode#0 ». */
  entree: string;
  liens: number;
  /** La première ligne de `src/` dans la pile du rendu ; vide quand la pile n'en nomme aucune. */
  lieu: string;
}

/**
 * LES SEULS COMPOSANTS QUI PEUVENT DÉPASSER DEUX LIENS, avec leur nombre exact et leur raison. Un
 * composant absent d'ici qui en relie trois fait échouer sa base : le remède est `relierEnArbre`, et
 * une ligne de plus dans cette liste est une décision de Fabien. Elle est née vide.
 */
export const SOMMES_DECLAREES: Record<string, { liens: number; raison: string }> = {};

/** Ce que les deux bases disent en tête de ces écarts. */
export const SOMME_TROP_LARGE = "Un rendu hors ligne somme plus de deux sorties à une même entrée : "
  + "son dernier bit change d'un rendu à l'autre.";

/** Ce que le relevé d'un composant a d'inattendu, en une phrase ; `null` quand il est conforme. */
export function ecartDeSommes(id: string, sommes: readonly SommeLarge[]): string | null {
  const pire = sommes.reduce<SommeLarge | null>((p, s) => (p === null || s.liens > p.liens ? s : p), null);
  const declare = SOMMES_DECLAREES[id];
  if (!declare) {
    if (!pire) return null;
    return `${id} : ${pire.liens} sorties reliées à une même entrée (${pire.entree}${pire.lieu ? `, ${pire.lieu}` : ""}), `
      + "sans être déclaré. Reliez-les par `relierEnArbre` (src/audio/somme-en-arbre.ts)";
  }
  const obtenu = pire?.liens ?? 0;
  if (obtenu === declare.liens) return null;
  return `${id} : déclaré à ${declare.liens} liens dans SOMMES_DECLAREES, mesuré à ${pire ? obtenu : "deux au plus"}`;
}

const POSEES = new WeakSet<Page>();

/**
 * Pose le relevé dans la page, avant sa prochaine navigation, et une seule fois : `addInitScript`
 * s'accumule, et le banc recharge la même page à chaque composant.
 */
export async function poserLeReleveDesSommes(page: Page): Promise<void> {
  if (POSEES.has(page)) return;
  POSEES.add(page);
  await page.addInitScript(() => {
    const Hors = window.OfflineAudioContext;
    const releves: { entree: string; liens: number; lieu: string }[] = [];
    (window as unknown as { __attic_sommes__: typeof releves }).__attic_sommes__ = releves;

    // contexte → entrée (nœud ou paramètre) → rang → source → les rangs de sortie qui s'y relient.
    type Sources = Map<AudioNode, Set<number>>;
    type Cible = AudioNode | AudioParam;
    const liens = new WeakMap<BaseAudioContext, Map<Cible, Map<number, Sources>>>();
    const relier = AudioNode.prototype.connect as (...a: unknown[]) => unknown;
    const delier = AudioNode.prototype.disconnect as (...a: unknown[]) => unknown;

    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      const rendu = relier.apply(this, args);
      if (this.context instanceof Hors) {
        const [cible, sortie = 0, entree = 0] = args as [Cible, number?, number?];
        let parCible = liens.get(this.context);
        if (!parCible) liens.set(this.context, parCible = new Map());
        let parRang = parCible.get(cible);
        if (!parRang) parCible.set(cible, parRang = new Map());
        const rang = cible instanceof AudioParam ? 0 : entree;
        let sources = parRang.get(rang);
        if (!sources) parRang.set(rang, sources = new Map());
        const sorties = sources.get(this) ?? new Set<number>();
        sources.set(this, sorties.add(sortie));
      }
      return rendu;
    } as typeof AudioNode.prototype.connect;

    // `disconnect` a sept formes : tout, une sortie, une cible, une cible et sa sortie, et son entrée.
    AudioNode.prototype.disconnect = function (this: AudioNode, ...args: unknown[]) {
      const rendu = delier.apply(this, args);
      const parCible = this.context instanceof Hors ? liens.get(this.context) : undefined;
      if (parCible) {
        const versCible = typeof args[0] === "object" && args[0] !== null;
        const sortie = (versCible ? args[1] : args[0]) as number | undefined;
        const entree = (versCible ? args[2] : undefined) as number | undefined;
        for (const [cible, parRang] of parCible) {
          if (versCible && cible !== args[0]) continue;
          for (const [rang, sources] of parRang) {
            if (entree !== undefined && rang !== entree) continue;
            if (sortie === undefined) sources.delete(this);
            else sources.get(this)?.delete(sortie);
          }
        }
      }
      return rendu;
    } as typeof AudioNode.prototype.disconnect;

    const muet = (n: AudioNode) => n instanceof GainNode && n.gain.value === 0 && n.channelCount === 1
      && n.channelCountMode === "explicit" && n.channelInterpretation === "discrete";

    const rendre = Hors.prototype.startRendering;
    Hors.prototype.startRendering = function (this: OfflineAudioContext) {
      const lieu = (new Error().stack ?? "").split("\n").map((l) => /\/(src\/[^?:)]+)/.exec(l)?.[1]).find(Boolean) ?? "";
      for (const [cible, parRang] of liens.get(this) ?? []) {
        for (const [rang, sources] of parRang) {
          let n = 0;
          for (const [source, sorties] of sources) if (!muet(source)) n += sorties.size;
          if (n > 2) releves.push({ entree: `${cible.constructor.name}#${rang}`, liens: n, lieu });
        }
      }
      return rendre.call(this);
    };
  });
}

/** Ce que `temoinDuReleve` doit rendre : les trois sommes larges de son graphe, et rien des autres. */
export const TEMOIN_ATTENDU = ["AudioDestinationNode#0 : 3", "AudioParam#0 : 3", "GainNode#0 : 3"];

/**
 * Rend un graphe à réponse connue dans une page neuve, et dit ce que le relevé y voit.
 *
 * Trois entrées y reçoivent trois liens : la destination, un paramètre, et un gain nourri par les
 * trois sorties d'un même séparateur. Le reste ne doit pas compter : un lien muet, un lien défait,
 * deux liens sur un même gain, et trois liens répartis sur les trois entrées d'un réunisseur.
 */
export async function temoinDuReleve(page: Page, url: string): Promise<string[]> {
  await poserLeReleveDesSommes(page);
  await page.goto(url);
  return await page.evaluate(async () => {
    const releves = (window as unknown as { __attic_sommes__: SommeLarge[] }).__attic_sommes__;
    releves.length = 0;
    const ctx = new OfflineAudioContext(1, 128, 48000);
    const gains = (n: number) => Array.from({ length: n }, () => ctx.createGain());

    const [a, b, c, defait] = gains(4);
    for (const g of [a, b, c, defait]) g.connect(ctx.destination);
    defait.disconnect(ctx.destination);
    const muet = new GainNode(ctx, { gain: 0, channelCount: 1, channelCountMode: "explicit", channelInterpretation: "discrete" });
    muet.connect(ctx.destination);

    const modulants = gains(3);
    for (const m of modulants) m.connect(a.gain);
    const [separe, pair] = gains(2);
    const separateur = ctx.createChannelSplitter(3);
    for (const sortie of [0, 1, 2]) separateur.connect(separe, sortie);
    const reunisseur = ctx.createChannelMerger(3);
    modulants.forEach((m, entree) => m.connect(reunisseur, 0, entree));
    for (const m of modulants.slice(0, 2)) m.connect(pair);

    await ctx.startRendering();
    return releves.splice(0).map((r) => `${r.entree} : ${r.liens}`).sort();
  });
}

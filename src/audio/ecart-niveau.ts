// audio/ecart-niveau.ts — De combien un composant change le niveau de ce qu'il reçoit.
//
// POURQUOI CE FICHIER EXISTE.
//
// Certains composants rendent un son plus faible que celui qu'ils ont reçu, et rien ne le dit :
// la chute se découvre à l'oreille, plusieurs composants plus loin, sans qu'on sache lequel en est
// la cause. Ce module mesure l'écart et le rend ; il ne corrige rien.
//
// LA CORRECTION AUTOMATIQUE A ÉTÉ ÉCARTÉE, et il faut dire pourquoi, sinon la question reviendra.
// Redresser chaque sortie sur son entrée casserait :
//   - les composants dont le niveau EST l'objet (normaliseur, gate, ducking, fondu, enveloppe) ;
//   - les garanties de reconstruction (la séparation harmonique/percussive, SMS, le mono grave)
//     dont les sorties, remises ensemble, redonnent le signal d'entrée ;
//   - l'associativité de la chaîne, un méta-composant ne sonnant plus comme ses composants.
// Le composant « Recaler le niveau » fait le travail là où on le demande, et seulement là.
//
// QUELLE MESURE. La sonie intégrée de la norme BS.1770, la même que le VU-mètre, parce qu'elle
// pondère le spectre comme l'oreille le fait : un passe-bas qui retire du grave perd moins en sonie
// qu'en énergie brute. Sous 0,4 seconde la norme ne s'applique pas, la porte relative n'ayant pas
// assez de blocs ; on retombe alors sur le niveau efficace, qui pour un son court dit la même chose
// à quelques dixièmes près.
import { sonieIntegree } from "./vumetre";
import { versDb } from "./decibels";

/** Les canaux d'un son et sa fréquence : ce qu'une mesure de niveau lit, et ce qu'un ouvrier reçoit. */
export interface CanauxAMesurer {
  canaux: readonly Float32Array<ArrayBuffer>[];
  sampleRate: number;
}

/** Les canaux d'un tampon, pour une mesure faite sur-le-champ : ce sont des vues, qui ne lui survivent pas. */
const vuesDe = (b: AudioBuffer): CanauxAMesurer => ({
  canaux: Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)),
  sampleRate: b.sampleRate,
});

/** Combien d'échantillons une tranche de copie porte : un mégaoctet, copié en un tiers de milliseconde. */
export const TRANCHE_DE_COPIE = 1 << 18;

/**
 * Les canaux de tampons, COPIÉS PAR TRANCHES, `souffle` appelé après chacune : de quoi céder à un ouvrier ce que le
 * nœud garde. Par `copyFromChannel`, sans vue tenue d'une tranche à l'autre (piège de la vue de canal).
 */
export async function copierCanaux(
  tampons: readonly AudioBuffer[], souffle: { tour(): Promise<unknown> },
): Promise<CanauxAMesurer[]> {
  const copies: CanauxAMesurer[] = [];
  for (const t of tampons) {
    const canaux: Float32Array<ArrayBuffer>[] = [];
    for (let c = 0; c < t.numberOfChannels; c++) {
      const copie = new Float32Array(t.length);
      for (let i = 0; i < t.length; i += TRANCHE_DE_COPIE) {
        t.copyFromChannel(copie.subarray(i, i + TRANCHE_DE_COPIE), c, i);
        await souffle.tour();
      }
      canaux.push(copie);
    }
    copies.push({ canaux, sampleRate: t.sampleRate });
  }
  return copies;
}

/** Le niveau de canaux, en décibels. Sonie BS.1770, ou niveau efficace sur un son trop court. */
export function niveauDeCanaux({ canaux, sampleRate }: CanauxAMesurer): number {
  const longueur = canaux[0]?.length ?? 0;
  const s = sonieIntegree({ getChannelData: (c) => canaux[c] }, sampleRate, canaux.length, longueur);
  if (Number.isFinite(s.integree)) return s.integree;
  // Le niveau efficace, tous canaux additionnés comme la sonie les additionne.
  let somme = 0;
  for (const x of canaux) {
    for (let i = 0; i < x.length; i++) somme += x[i] * x[i];
  }
  const n = longueur * Math.max(1, canaux.length);
  const rms = n > 0 ? Math.sqrt(somme / n) : 0;
  return rms > 0 ? versDb(rms) : -Infinity;
}

/** Le niveau d'un tampon, en décibels. Sonie BS.1770, ou niveau efficace sur un son trop court. */
export function niveauDb(buffer: AudioBuffer): number {
  return niveauDeCanaux(vuesDe(buffer));
}

/** La crête absolue d'un tampon, tous canaux confondus. */
export function creteDb(buffer: AudioBuffer): number {
  let pic = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const x = buffer.getChannelData(c);
    for (let i = 0; i < x.length; i++) {
      const v = Math.abs(x[i]);
      if (v > pic) pic = v;
    }
  }
  return pic > 0 ? versDb(pic) : -Infinity;
}

export interface EcartNiveau {
  /** Le niveau de l'entrée de référence, en dB. */
  entree: number;
  /** Le niveau de la première sortie audio, en dB. */
  sortie: number;
  /** Sortie moins entrée. Négatif quand le composant affaiblit. */
  ecart: number;
}

/** L'écart de niveaux connus, la sortie mesurée seulement si une entrée a un niveau. */
function ecartDesNiveaux(niveauxEntree: readonly number[], niveauSortie: () => number): EcartNiveau | null {
  const finis = niveauxEntree.filter((n) => Number.isFinite(n));
  if (finis.length === 0) return null;
  const entree = Math.min(...finis);
  const sortie = niveauSortie();
  if (!Number.isFinite(sortie)) return null;
  return { entree, sortie, ecart: sortie - entree };
}

/**
 * L'écart entre ce qu'un composant rend et ce qu'il a reçu.
 *
 * LA RÉFÉRENCE EST LA PLUS FAIBLE DE SES ENTRÉES. Un composant à plusieurs entrées audio reçoit
 * des niveaux différents ; prendre la plus forte ferait paraître fautif un mélangeur qui ne l'est
 * pas, alors que la plus faible dit ce qu'il faut savoir : de combien la chaîne a baissé depuis le
 * plus discret de ses affluents.
 *
 * Rend `null` quand la mesure n'a pas de sens : aucune entrée audio, aucune sortie audio, ou un
 * silence d'un côté ou de l'autre, dont le niveau n'est pas un nombre.
 */
export function ecartNiveau(
  sorties: readonly unknown[], entrees: readonly unknown[],
  estTampon: (v: unknown) => v is AudioBuffer,
): EcartNiveau | null {
  const sortie = sorties.find(estTampon);
  if (!sortie) return null;
  const tamponsEntree = entrees.filter(estTampon);
  if (tamponsEntree.length === 0) return null;
  return ecartDesNiveaux(tamponsEntree.map(niveauDb), () => niveauDb(sortie));
}

/**
 * L'écart que la pastille d'un nœud affiche, en décibels, ou `null` : celui d'`ecartNiveau`, mesuré par `mesurer`,
 * qui peut répondre plus tard.
 *
 * LA MESURE GELAIT L'APPLICATION, relevé le 2026-12-20 dans Electron par le profileur de Chromium : le moteur la
 * demande après chaque nœud, et sur un son de 3 min 56 en stéréo, entrée et sortie, elle tenait le fil 750 ms. Un
 * « Point d'écoute », qui rend son entrée telle quelle, la payait donc pour un écart nul.
 *
 * UN TAMPON RENDU TEL QUEL N'EST PAS MESURÉ : quand chaque entrée audio est le tampon même qui sort, le composant
 * n'a rien changé, et l'écart vaut zéro. Un silence rendu tel quel dit donc zéro, là où la mesure ne disait rien ;
 * la pastille, qui ne paraît qu'à un décibel, n'en montre pas davantage.
 *
 * `mesurer` rend les niveaux des tampons qu'on lui donne, dans leur ordre : les entrées, puis la sortie.
 */
export function ecartAffiche(
  sorties: readonly unknown[], entrees: readonly unknown[],
  estTampon: (v: unknown) => v is AudioBuffer,
  mesurer: (tampons: readonly AudioBuffer[]) => readonly number[] | Promise<readonly number[]>,
): number | null | Promise<number | null> {
  const sortie = sorties.find(estTampon);
  if (!sortie) return null;
  const tamponsEntree = entrees.filter(estTampon);
  if (tamponsEntree.length === 0) return null;
  if (tamponsEntree.every((t) => t === sortie)) return 0;
  const n = tamponsEntree.length;
  const conclure = (niveaux: readonly number[]) => ecartDesNiveaux(niveaux.slice(0, n), () => niveaux[n])?.ecart ?? null;
  const niveaux = mesurer([...tamponsEntree, sortie]);
  return niveaux instanceof Promise ? niveaux.then(conclure) : conclure(niveaux);
}

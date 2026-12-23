// audio/parole-melodie/repartition.ts — Un texte quelconque sur une mélodie quelconque.
//
// UNE SYLLABE PAR NOTE, QUAND LES COMPTES TOMBENT JUSTE, ET ILS NE TOMBENT PRESQUE JAMAIS JUSTE. Deux
// questions se posent alors, dans cet ordre.
//
// 1. QUELS MOTS VONT SUR QUELLE PHRASE MUSICALE. Un silence au milieu d'un mot, ou entre « le » et ce
// qu'il annonce, casse la phrase dite. Les coupes se cherchent donc toutes ensemble, par le chemin le
// moins cher : une phrase coûte l'écart entre ses syllabes et ses notes, une coupe coûte selon ce
// qu'elle sépare. Un retour à la ligne ne coûte rien, une ponctuation presque rien, et un mot sans
// accent, article ou préposition, coûte le plus cher à laisser en l'air. Un texte trop court s'arrête
// à la fin d'une phrase et laisse la musique continuer seule, plutôt que de tenir ses voyelles.
//
// 2. DANS LA PHRASE, QUI PARTAGE. Trop de syllabes : la note la plus longue en porte une de plus, à la
// même hauteur, comme dans une psalmodie. Trop de notes : la plus courte rejoint la syllabe d'avant,
// dont la hauteur glisse par elle, comme un ornement. Le début et la fin des deux coïncident toujours.
//
// LES MOTS SONT CEUX DU PHONÉMISEUR, et non ceux de l'orthographe : « c'est-à-dire » en fait un, « le
// quatorze juillet » trois, et le nombre de syllabes n'est connu que là.
import type { NoteADire } from "./phrases";

/** Ce qui suit un mot, et donc ce que coûte une coupe après lui. */
export type Suite = "liee" | "libre" | "virgule" | "point" | "ligne";

export interface Mot { ipa: string; syllabes: number; suite: Suite }

export interface Point { t: number; midi: number }
/** Une syllabe : quand sa voyelle commence, quand elle finit, et les hauteurs par où elle passe. */
export interface Syllabe { t: number; fin: number; points: Point[] }

export interface PhraseADire {
  /** Le rang de la phrase musicale qui la porte. */
  rang: number;
  ipa: string;
  syllabes: Syllabe[];
  /** La voix retombe à la fin : le texte s'achève ici, ou une phrase du texte. */
  retombe: boolean;
}

/** Les signes de voyelle du modèle ; une syllabe se compte sur eux. */
const VOYELLES = new Set([..."aɐɑɒæɔəɘɚɛɜɝɞʌiɪɨoøɵœɶuʉʊyʏeɤɯ"]);
const ACCENTS = new Set(["ˈ", "ˌ"]);
const PROLONGE = new Set(["\u0303", "ː"]);

/** Le noyau de chaque syllabe : son premier et son dernier signe, l'accent et la nasale compris. */
export function noyaux(signes: readonly string[]): [premier: number, dernier: number][] {
  const out: [number, number][] = [];
  signes.forEach((c, i) => {
    if (!VOYELLES.has(c)) return;
    let fin = i;
    while (PROLONGE.has(signes[fin + 1])) fin++;
    out.push([ACCENTS.has(signes[i - 1]) ? i - 1 : i, fin]);
  });
  return out;
}

const compter = (ipa: string): number => noyaux([...ipa]).length;

/** Ce que coûte une coupe après un mot, et ce que coûte de dire ce signe sans s'y arrêter. */
const COUPE: Record<Suite, number> = { liee: 5, libre: 2, virgule: 0.5, point: 0.25, ligne: 0 };
const PASSER: Record<Suite, number> = { liee: 0, libre: 0, virgule: 0, point: 0.5, ligne: 10 };
/** Au-delà, une syllabe ne s'articule plus. */
export const SYLLABES_PAR_SECONDE = 8;

/** Les mots d'un texte phonémisé, ligne par ligne. */
export function motsDe(lignes: readonly string[]): Mot[] {
  const mots: Mot[] = [];
  for (const ligne of lignes) {
    const debut = mots.length;
    let enAttente = "";
    for (const brut of ligne.split(/\s+/u).filter(Boolean)) {
      const ipa = enAttente ? `${enAttente} ${brut}` : brut, syllabes = compter(brut);
      if (syllabes === 0) { // une consonne seule se dit avec le mot d'avant, ou à défaut avec le suivant
        if (mots.length > debut) mots[mots.length - 1].ipa += ` ${brut}`;
        else enAttente = ipa;
        if (mots.length === debut) continue;
      } else {
        mots.push({ ipa, syllabes, suite: "libre" });
        enAttente = "";
      }
      const dernier = mots[mots.length - 1];
      dernier.suite = /[.!?…][)"”]*$/u.test(brut) ? "point" : /[,;:—][)"”]*$/u.test(brut) ? "virgule"
        : dernier.ipa.includes("ˈ") ? "libre" : "liee";
    }
    if (mots.length > debut) mots[mots.length - 1].suite = "ligne";
  }
  return mots;
}

/** Combien de mots chaque phrase musicale reçoit, dans l'ordre ; les dernières peuvent n'en avoir aucun. */
export function partager(mots: readonly Mot[], phrases: readonly { notes: number; duree: number }[]): number[] {
  const n = mots.length, cumul = [0], passe = [0];
  mots.forEach((m, i) => { cumul.push(cumul[i] + m.syllabes); passe.push(passe[i] + PASSER[m.suite]); });
  let avant = new Array<number>(n + 1).fill(Infinity);
  avant[0] = 0;
  const choix: number[][] = [];
  let mieux = Infinity, combien = 0;
  phrases.forEach((p, k) => {
    const ici = new Array<number>(n + 1).fill(Infinity), d = new Array<number>(n + 1).fill(0);
    for (let j = 1; j <= n; j++) {
      const coupe = j === n ? 0 : COUPE[mots[j - 1].suite];
      for (let i = j - 1; i >= 0; i--) {
        const s = cumul[j] - cumul[i];
        // Au-delà, chaque mot de plus éloigne encore la phrase de ses notes : rien de moins cher ne suit.
        if (s > p.notes && (s - p.notes) ** 2 / p.notes > ici[j]) break;
        if (avant[i] === Infinity) continue;
        const cout = avant[i] + coupe + passe[j - 1] - passe[i]
          + (s - p.notes) ** 2 / p.notes + Math.max(0, s - SYLLABES_PAR_SECONDE * p.duree) ** 2;
        if (cout < ici[j]) { ici[j] = cout; d[j] = i; }
      }
    }
    choix.push(d);
    if (ici[n] < mieux) { mieux = ici[n]; combien = k + 1; }
    avant = ici;
  });
  const out = new Array<number>(phrases.length).fill(0);
  for (let k = combien - 1, j = n; k >= 0; k--) { out[k] = j - choix[k][j]; j = choix[k][j]; }
  return out;
}

/** Les syllabes d'une phrase posées sur ses notes : les longues se partagent, les courtes se joignent. */
export function poserSyllabes(notes: readonly NoteADire[], combien: number): Syllabe[] {
  // Dans la phrase, une note dure jusqu'à la suivante ; la dernière garde sa durée écrite.
  const groupes = notes.map((n, i) => ({ t: n.debut, fin: notes[i + 1]?.debut ?? n.fin, points: [{ t: n.debut, midi: n.midi }], parts: 1 }));
  while (groupes.length > combien) {
    let court = 1;
    for (let i = 2; i < groupes.length; i++) {
      if (groupes[i].fin - groupes[i].t < groupes[court].fin - groupes[court].t - 1e-9) court = i;
    }
    const [parti] = groupes.splice(court, 1);
    groupes[court - 1].fin = parti.fin;
    groupes[court - 1].points.push(...parti.points);
  }
  for (let reste = combien - groupes.length; reste > 0; reste--) {
    const part = (g: typeof groupes[number]) => (g.fin - g.t) / g.parts;
    groupes.reduce((a, b) => (part(b) > part(a) + 1e-9 ? b : a)).parts++;
  }
  return groupes.flatMap((g) => {
    if (g.parts === 1) return [{ t: g.t, fin: g.fin, points: g.points }];
    const pas = (g.fin - g.t) / g.parts;
    return Array.from({ length: g.parts }, (_, i) => {
      const t = g.t + i * pas;
      return { t, fin: t + pas, points: [{ t, midi: g.points[0].midi }] };
    });
  });
}

/** Le modèle ne lit que 510 signes d'un trait : une phrase plus longue se dit en plusieurs fois. */
const SYLLABES_D_UN_TRAIT = 60;

/** Une phrase en une fois, ou coupée entre deux mots, là où la coupe coûte le moins, vers son milieu. */
function dUnTrait(rang: number, mots: readonly Mot[], syllabes: readonly Syllabe[], finDuTexte: boolean): PhraseADire[] {
  if (syllabes.length > SYLLABES_D_UN_TRAIT && mots.length > 1) {
    let coupe = 1, avant = 0, cumul = 0, mieux = Infinity;
    for (let j = 1; j < mots.length; j++) {
      cumul += mots[j - 1].syllabes;
      const cout = COUPE[mots[j - 1].suite] + 20 * Math.abs(cumul / syllabes.length - 0.5);
      if (cout < mieux) { mieux = cout; coupe = j; avant = cumul; }
    }
    return [
      ...dUnTrait(rang, mots.slice(0, coupe), syllabes.slice(0, avant), false),
      ...dUnTrait(rang, mots.slice(coupe), syllabes.slice(avant), finDuTexte),
    ];
  }
  const ipa = mots.map((m) => m.ipa).join(" "), signe = /([.!?…])[)"”]*$/u.exec(ipa)?.[1];
  return [{
    rang,
    // La pause d'une ponctuation finale est déjà dans la musique.
    ipa: ipa.replace(/[\s.,;:!?…—)"”]+$/u, ""),
    syllabes: [...syllabes],
    retombe: signe === undefined ? finDuTexte : signe !== "?",
  }];
}

/** Le texte réparti sur les phrases de la mélodie ; une phrase sans parole n'est pas rendue. */
export function repartir(mots: readonly Mot[], phrases: readonly NoteADire[][]): PhraseADire[] {
  const parts = partager(mots, phrases.map((p) => ({ notes: p.length, duree: p[p.length - 1].fin - p[0].debut })));
  let i = 0;
  return parts.flatMap((nombre, k) => {
    if (nombre === 0) return [];
    const siens = mots.slice(i, i + nombre);
    i += nombre;
    return dUnTrait(k, siens, poserSyllabes(phrases[k], siens.reduce((s, m) => s + m.syllabes, 0)), i >= mots.length);
  });
}

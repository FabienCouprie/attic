// audio/compositeur-compte-rendu.ts — Ce que le compositeur rend à lire : la Lecture, et le message.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 4 (plan du 2026-11-28).
//
// LA LECTURE SE LIT COMME UNE GRILLE. Chaque mot lu s'y écrit dans la syntaxe de la grille, ses
// affectations résolues (cases remplies, {voix} remplacé par son rôle), sous le titre de sa section :
// une ligne se recopie telle quelle dans la Grille. Tout le reste est en commentaire : ce qui s'est
// déduit, les remplacements, les rôles que {voix} a pris par repli, les mots ignorés, les écarts et le
// tableau des voix. Une valeur sur plusieurs lignes, ou qui porte un « ; », passe par un bloc cité par
// @nom, seule écriture que la grille lui permette ; les blocs viennent en dernier, puisqu'un bloc court
// jusqu'au titre suivant.

import type { GrapheBati } from "./compositeur-graphe";
import type { Affectation, Lecture } from "./compositeur-lecture";
import { SORTES } from "./compositeur-roles";

export type LangueLecture = "fr" | "en";

const MOTS = {
  fr: {
    lus: "Mots lus", deduits: "Réglages déduits", remplacements: "Remplacements", replis: "Rôles pris par {voix}",
    ignores: "Mots ignorés", ecarts: "Écarts", voix: "Voix", aucun: "aucun", remplace: "remplace",
    raisons: { precedente: "rôle de la proposition précédente", principale: "voix principale", aucune: "aucun rôle" },
    entete: ["rôle", "genre", "nœud", "instrument", "transposition"],
  },
  en: {
    lus: "Words read", deduits: "Derived settings", remplacements: "Replacements", replis: "Roles taken by {voix}",
    ignores: "Ignored words", ecarts: "Deviations", voix: "Voices", aucun: "none", remplace: "replaces",
    raisons: { precedente: "role of the previous clause", principale: "main voice", aucune: "no role" },
    entete: ["role", "genre", "node", "instrument", "transposition"],
  },
} as const;

/** Une affectation dans la syntaxe de la grille ; une valeur que la ligne ne peut pas porter va dans un bloc. */
function ecrire(a: Affectation, blocs: string[]): string {
  const gauche = a.cible === null ? a.reglage : `${a.cible}.${a.reglage}`;
  if (!/[;\n]/.test(a.valeur) && !a.valeur.startsWith("@")) return `${gauche}=${a.valeur}`;
  blocs.push(a.valeur);
  return `${gauche}=@lecture-${blocs.length}`;
}

/** Une valeur en commentaire : sur sa ligne, ou sous elle quand elle en compte plusieurs. */
function commentee(gauche: string, valeur: string | number): string[] {
  const lignes = String(valeur).split("\n");
  return lignes.length === 1 ? [`# ${gauche} = ${lignes[0]}`] : [`# ${gauche} =`, ...lignes.map((x) => `#   ${x}`)];
}

const premiereLigne = (v: string) => (v.includes("\n") ? `${v.split("\n")[0]} …` : v);

/** La Lecture : ce que la phrase a posé, mot par mot, puis ce qui s'en est suivi. */
export function ecrireLecture(lecture: Lecture, g: GrapheBati, langue: LangueLecture): string {
  const m = MOTS[langue];
  const l: string[] = [];
  const blocs: string[] = [];
  const titre = (t: string) => l.push(...(l.length > 0 ? [""] : []), `# ─── ${t} ───`);

  titre(m.lus);
  let section: string | null = null;
  for (const r of lecture.reconnus) {
    if (r.section !== section) { l.push(`[${r.section}]`); section = r.section; }
    l.push(`${r.mots} => ${r.affectations.map((a) => ecrire(a, blocs)).join(" ; ")}`);
  }
  if (lecture.reconnus.length === 0) l.push(`# ${m.aucun}`);

  titre(m.deduits);
  for (const d of g.deduits) l.push(...commentee(`${d.cle}.${d.reglage}`, d.valeur));
  if (g.deduits.length === 0) l.push(`# ${m.aucun}`);

  titre(m.remplacements);
  for (const r of lecture.remplacements) {
    l.push(`# « ${r.motsApres} » ${m.remplace} « ${r.motsAvant} » : ${r.cle} ${premiereLigne(r.avant)} → ${premiereLigne(r.apres)}`);
  }
  if (lecture.remplacements.length === 0) l.push(`# ${m.aucun}`);

  titre(m.replis);
  for (const r of lecture.replis) l.push(`# « ${r.mots} » → ${r.roles.join(", ") || "—"} (${m.raisons[r.raison]})`);
  if (lecture.replis.length === 0) l.push(`# ${m.aucun}`);

  titre(m.ignores);
  l.push(`# ${lecture.ignores.length > 0 ? lecture.ignores.join(", ") : m.aucun}`);

  titre(m.ecarts);
  for (const e of g.ecarts) l.push(`# ${e[langue]}`);
  if (g.ecarts.length === 0) l.push(`# ${m.aucun}`);

  titre(m.voix);
  const melange = g.noeuds.find((n) => n.cle === "melange");
  const rangees = g.voix.map((v, k) => {
    const principal = g.noeuds.find((n) => n.cle === v.role);
    const percussions = SORTES[v.sorte]?.percussions === true;
    // UNE VOIX JOUÉE PAR UN SON n'a plus d'instrument du SoundFont : la colonne dit son son.
    const son = g.sons.find((s) => s.role === v.role)?.son;
    const instrument = son !== undefined ? `${langue === "en" ? "sound" : "son"} ${son}` : String(principal?.parametres["Instrument"] ?? "—");
    return [v.role, v.sorte, principal?.ficheId ?? "—", instrument,
      percussions ? "—" : String(melange?.parametres[`Transposition ${k + 1}`] ?? 0)];
  });
  const largeurs = m.entete.map((t, c) => Math.max(t.length, ...rangees.map((r) => r[c].length)));
  for (const r of [[...m.entete], ...rangees]) l.push(`# ${r.map((x, c) => x.padEnd(largeurs[c])).join("  ").trimEnd()}`);

  blocs.forEach((b, k) => l.push("", `[bloc lecture-${k + 1}]`, ...b.split("\n")));
  return l.join("\n");
}

const s = (n: number) => (n > 1 ? "s" : "");
const PLUS_IGNORES = 5;

/** Le message d'une ligne : ce qui a été lu, ignoré, remplacé, et ce qui est demandé au canevas. */
export function messageDeLecture(lecture: Lecture, g: GrapheBati, langue: LangueLecture): string {
  const n = lecture.reconnus.length, i = lecture.ignores.length, r = lecture.remplacements.length, e = g.ecarts.length;
  const ign = lecture.ignores.slice(0, PLUS_IGNORES).join(", ") + (i > PLUS_IGNORES ? ", …" : "");
  const nn = g.noeuds.length, na = g.aretes.length;
  // UN SON DEMANDÉ ET NON BRANCHÉ SE DIT ICI, et non seulement parmi les écarts : la voix sonne, mais
  // pas comme la phrase l'a voulu.
  const absents = g.sonsAbsents.map((k) => (langue === "en" ? `Sound ${k} not connected` : `Son ${k} non branché`));
  const parties = langue === "en"
    ? [`${n} word${s(n)} read`, i ? `${i} ignored (${ign})` : "", r ? `${r} replaced` : "", e ? `${e} deviation${s(e)}` : "",
      ...absents, `${nn} node${s(nn)}, ${na} cable${s(na)} requested`]
    : [`${n} mot${s(n)} lu${s(n)}`, i ? `${i} ignoré${s(i)} (${ign})` : "", r ? `${r} remplacé${s(r)}` : "", e ? `${e} écart${s(e)}` : "",
      ...absents, `${nn} nœud${s(nn)}, ${na} câble${s(na)} demandé${s(na)}`];
  return parties.filter((x) => x !== "").join(" · ");
}

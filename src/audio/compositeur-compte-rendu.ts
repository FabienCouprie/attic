// audio/compositeur-compte-rendu.ts — Ce que le compositeur rend à lire : la Lecture, et le message.
//
// LOT L2 DU PLAN DU 2026-11-29 (« Composer par styles »). LA LECTURE DIT CE QUI A ÉTÉ POSÉ, nœud par
// nœud : le style et la graine, chaque réglage que la composition a posé, puis ce que le constructeur
// en a déduit, les écarts entre ce qui était demandé et ce que le style permet, et le tableau des voix.
// Elle remplace celle de la grille de texte, qui disait les mots lus d'une phrase ; le tableau des
// voix et le message en gardent la forme.

import type { Composition } from "./compositeur-dimensions";
import type { GrapheBati } from "./compositeur-graphe";
import { SORTES } from "./compositeur-roles";

export type LangueLecture = "fr" | "en";

const MOTS = {
  fr: { compo: "Composition", poses: "Réglages posés", deduits: "Réglages déduits", ecarts: "Écarts", voix: "Voix", aucun: "aucun",
    entete: ["rôle", "genre", "nœud", "instrument", "transposition"] },
  en: { compo: "Composition", poses: "Settings set", deduits: "Derived settings", ecarts: "Deviations", voix: "Voices", aucun: "none",
    entete: ["role", "genre", "node", "instrument", "transposition"] },
} as const;

/** Un réglage sur sa ligne, ou sous elle quand sa valeur en compte plusieurs. */
function reglage(gauche: string, valeur: string | number, commentaire: boolean): string[] {
  const lignes = String(valeur).split("\n");
  const d = commentaire ? "# " : "";
  return lignes.length === 1 ? [`${d}${gauche} = ${lignes[0]}`] : [`${d}${gauche} =`, ...lignes.map((x) => `${d}  ${x}`)];
}

/** La Lecture : la composition, ses réglages posés et déduits, ses écarts et ses voix. */
export function ecrireLecture(c: Composition, g: GrapheBati, langue: LangueLecture): string {
  const m = MOTS[langue];
  const l: string[] = [];
  const titre = (t: string) => l.push(...(l.length > 0 ? [""] : []), `# ─── ${t} ───`);

  titre(m.compo);
  l.push(`# ${c.titre[langue]}`);

  titre(m.poses);
  for (const a of c.lecture.affectations) l.push(...reglage(a.cible === null ? a.reglage : `${a.cible}.${a.reglage}`, a.valeur, false));

  titre(m.deduits);
  for (const d of g.deduits) l.push(...reglage(`${d.cle}.${d.reglage}`, d.valeur, true));
  if (g.deduits.length === 0) l.push(`# ${m.aucun}`);

  titre(m.ecarts);
  const ecarts = [...c.ecarts, ...g.ecarts];
  for (const e of ecarts) l.push(`# ${e[langue]}`);
  if (ecarts.length === 0) l.push(`# ${m.aucun}`);

  titre(m.voix);
  const melange = g.noeuds.find((n) => n.cle === "melange");
  // LE RANG D'UNE VOIX AU MÉLANGEUR MIDI : les voix au synthé n'y passent pas.
  const parMidi = g.voix.filter((v) => !g.synthes.some((s) => s.role === v.role));
  const rangees = g.voix.map((v) => {
    const principal = g.noeuds.find((n) => n.cle === v.role);
    const percussions = SORTES[v.sorte]?.percussions === true;
    // UNE VOIX JOUÉE PAR UN SON OU AU SYNTHÉ n'a plus d'instrument du SoundFont : la colonne dit son son, ou
    // le préréglage du synthé ; la tonalité de celle-ci est dans sa propre « Transposition ».
    const son = g.sons.find((s) => s.role === v.role)?.son;
    const synthe = g.synthes.find((s) => s.role === v.role)?.prereglage;
    const instrument = son !== undefined ? `${langue === "en" ? "sound" : "son"} ${son}`
      : synthe !== undefined ? `${langue === "en" ? "synth" : "synthé"} ${synthe}` : String(principal?.parametres["Instrument"] ?? "—");
    const transposition = synthe !== undefined ? g.transposition : melange?.parametres[`Transposition ${parMidi.indexOf(v) + 1}`] ?? 0;
    return [v.role, v.sorte, principal?.ficheId ?? "—", instrument, percussions ? "—" : String(transposition)];
  });
  const largeurs = m.entete.map((t, col) => Math.max(t.length, ...rangees.map((r) => r[col].length)));
  for (const r of [[...m.entete], ...rangees]) l.push(`# ${r.map((x, col) => x.padEnd(largeurs[col])).join("  ").trimEnd()}`);
  return l.join("\n");
}

const s = (n: number) => (n > 1 ? "s" : "");

/** Le message d'une ligne : le style et la graine, les voix, les écarts, et ce qui est demandé au canevas. */
export function messageDeLecture(c: Composition, g: GrapheBati, langue: LangueLecture): string {
  const v = g.voix.length, e = c.ecarts.length + g.ecarts.length, nn = g.noeuds.length, na = g.aretes.length;
  // UN SON DEMANDÉ ET NON BRANCHÉ SE DIT ICI, et non seulement parmi les écarts : la voix sonne, mais
  // pas comme on l'a voulu.
  const absents = g.sonsAbsents.map((k) => (langue === "en" ? `Sound ${k} not connected` : `Son ${k} non branché`));
  // DE MÊME UNE MESURE REFUSÉE : le morceau se joue dans une autre que celle du réglage, et « 1 écart »
  // ne le disait pas (relevé par Fabien le 2026-12-21).
  const dits = [...c.ecarts, ...g.ecarts].filter((x) => x.auMessage).map((x) => x[langue]);
  const parties = langue === "en"
    ? [c.titre.en, `${v} voice${s(v)}`, e ? `${e} deviation${s(e)}` : "", ...dits, ...absents, `${nn} node${s(nn)}, ${na} cable${s(na)} requested`]
    : [c.titre.fr, `${v} voix`, e ? `${e} écart${s(e)}` : "", ...dits, ...absents, `${nn} nœud${s(nn)}, ${na} câble${s(na)} demandé${s(na)}`];
  return parties.filter((x) => x !== "").join(" · ");
}

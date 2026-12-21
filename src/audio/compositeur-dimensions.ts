// audio/compositeur-dimensions.ts — Le sens de chaque réglage du compositeur : comment une valeur de
// l'inspecteur devient des réglages posés sur les nœuds que le constructeur bâtit.
//
// LOT L1 DU PLAN DU 2026-11-29 (« Composer par styles »). Les neuf décisions de Fabien du même jour le
// dessinent : huit voix à rôle fixe, chacune pouvant être absente (2) ; quatre réglages par voix,
// présence, instrument, rythme, octave (3) ; onze réglages globaux, dont Harmonie et Couleur séparées
// (4, 5) ; huit modes (6) ; une graine dont celle de chaque nœud se tire par hachage (7).
//
// LA SORTIE EST UNE LECTURE, comme l'était celle de l'ancienne grille de texte, retirée au lot L2 : une
// liste d'affectations `cible.Réglage=valeur` que `batirGraphe` sait déjà poser. Rien de neuf n'est donc demandé au
// constructeur, sinon trois choses : la graine de chaque nœud par hachage, le centre de chaque mode
// pour la transposition, et deux sortes de rôle, l'accord par fragments et les percussions.
//
// LA GRAINE D'UN NŒUD SE TIRE DE LA GRAINE, DU STYLE ET DE SA CLÉ (décision 7). Sous l'ancienne grille,
// chaque nœud recevait la graine de base plus son rang : ajouter une voix décalait les rangs et
// changeait des notes ailleurs, et la mélodie avait toujours 4. Ici, changer l'instrument, l'octave,
// le tempo ou la couleur d'une voix ne change aucune note d'une autre.

import { empreinteCorpus } from "./corpus-fichier";
import { SECTIONS_PAR_MORCEAU, enSectionsDe } from "./compositeur-sections";
import type { Affectation, Ecart, Lecture } from "./compositeur-graphe";
import {
  CENTRES, COMMUNS, GROOVES, type Groove, MESURES, type Mesure, type Mode, type NiveauHarmonie, type NiveauRythme,
  type PrereglageBatterie, type PrereglageSynthe, type Presence, ROLES, type Role, STYLES, banqueDe, rythmeDe, styleDe,
} from "./compositeur-styles";
import { fragmentsTires } from "./compositeur-tirages";

/** Une valeur qu'on peut laisser au style. */
export type DuStyle<T> = "style" | T;

/**
 * Ce qu'une voix joue : un programme General MIDI, le son branché sur l'entrée « Son k », ou le « Synthé
 * soustractif » sur l'un de ses préréglages (décision 7 du plan du synthé) ; la frappe, pour les percussions.
 */
export type InstrumentVoix = number | "son1" | "son2" | "son3" | `synthe-${PrereglageSynthe}` | `synthetisee-${PrereglageBatterie}`;

export interface ReglagesVoix {
  presence: DuStyle<Presence>;
  instrument: DuStyle<InstrumentVoix>;
  rythme: DuStyle<NiveauRythme>;
  /** En octaves. */
  octave: DuStyle<number>;
}

export type Tempo = "lent" | "modere" | "vif" | "rapide";
export type Couleur = "sombre" | "claire";
export type Variations = "faible" | "moyenne" | "forte";
export type Longueur = "courte" | "moyenne" | "longue";

export interface ReglagesComposition {
  style: string;
  mesure: DuStyle<Mesure>;
  tempo: DuStyle<Tempo>;
  /** La tonique, en demi-tons depuis do ; « style » garde le centre du mode, sans transposition. */
  tonalite: DuStyle<number>;
  mode: DuStyle<Mode>;
  /**
   * La gamme où la mélodie avance d'un degré au suivant, un identifiant de `GAMMES` posé sur le centre du
   * mode ; « mode », ou absente, garde la gamme du mode.
   */
  gammeMelodie?: string;
  harmonie: DuStyle<NiveauHarmonie>;
  couleur: DuStyle<Couleur>;
  groove: DuStyle<Groove>;
  variations: Variations;
  longueur: Longueur;
  /** La graine résolue, au moins 1. */
  graine: number;
  voix: Readonly<Record<Role, ReglagesVoix>>;
  /** Le son de chaque pièce de la batterie, une note de percussion General MIDI ; absent, celui du style. */
  pieces?: Readonly<Partial<Record<PieceBatterie, DuStyle<number>>>>;
}

/**
 * Les pièces de la batterie qu'un réglage rejoue sur un autre son (demande de Fabien du 2026-11-29), et
 * les notes du General MIDI que chacune reprend dans les lignes du style. Le charley ouvert, 46, n'en est
 * pas : la techno joue fermé et ouvert sur deux lignes, et un seul son les fondrait en une.
 */
export const PIECES_BATTERIE = {
  grosseCaisse: [35, 36], caisseClaire: [37, 38, 39, 40], charleston: [42, 44],
} as const satisfies Record<string, readonly number[]>;
export type PieceBatterie = keyof typeof PIECES_BATTERIE;

/**
 * Les lignes d'une batterie, chaque note d'une pièce rejouée sur le son choisi. EN UNE SEULE PASSE, sur les
 * notes d'origine : une caisse claire rejouée sur le charley fermé ne serait pas reprise par le charleston.
 */
export function rejouerLesPieces(lignes: string, pieces: ReglagesComposition["pieces"] = {}): string {
  const vers = new Map<number, number>();
  for (const [piece, notes] of Object.entries(PIECES_BATTERIE) as [PieceBatterie, readonly number[]][]) {
    const choisie = pieces[piece];
    if (typeof choisie === "number") for (const n of notes) vers.set(n, choisie);
  }
  return lignes.replace(/^(\s*)(\d+)/gm, (tout, blanc: string, note: string) => (vers.has(Number(note)) ? `${blanc}${vers.get(Number(note))}` : tout));
}

const TOUT_DU_STYLE: ReglagesVoix = { presence: "style", instrument: "style", rythme: "style", octave: "style" };

/** Tout laissé au style. */
export function reglagesDuStyle(style: string, graine = 1): ReglagesComposition {
  return {
    style, mesure: "style", tempo: "style", tonalite: "style", mode: "style", gammeMelodie: "mode", harmonie: "style", couleur: "style",
    groove: "style", variations: "moyenne", longueur: "moyenne", graine,
    voix: Object.fromEntries(ROLES.map((r) => [r, TOUT_DU_STYLE])) as Record<Role, ReglagesVoix>,
  };
}

/** Des réglages retouchés : les globaux donnés remplacés, chaque voix nommée retouchée. */
export function retoucher(r: ReglagesComposition, globaux: Partial<Omit<ReglagesComposition, "voix">> = {},
  voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}): ReglagesComposition {
  return { ...r, ...globaux, voix: Object.fromEntries(ROLES.map((role) => [role, { ...r.voix[role], ...voix[role] }])) as Record<Role, ReglagesVoix> };
}

/** Ce que « Variations » pose : mélodies reprises par section, plans des motifs tirés, changements d'activité. */
const VARIATIONS: Readonly<Record<Variations, { melodies: string; plan: string; changement: number }>> = {
  faible: { melodies: "1", plan: "A1,A1,A1,A1", changement: 1 },
  moyenne: { melodies: "1,2", plan: "A1,A2,A1,B1", changement: 2 },
  forte: { melodies: "1,2,2,3", plan: "A1,B1,A2,C1", changement: 3 },
};

// DÉCALÉES D'UN CRAN LE 2026-12-01 (décision F1 de Fabien, « option 2 ») : 32, 64 et 128 mesures
// faisaient un morceau par défaut de deux minutes, la moitié du plus court des exemples officiels de
// SoundHelix (96 à 224 mesures). La moyenne, défaut, tombe dans leur fourchette.
const LONGUEURS: Readonly<Record<Longueur, number>> = { courte: 64, moyenne: 128, longue: 192 };

/** Le réglage qu'un rythme écrit en texte remplace, par sorte de rôle ; une sorte absente n'en a pas. */
const MOTIF_PRINCIPAL: Readonly<Record<string, string>> = {
  accord: "Motif", "accord-fragments": "Motif", arpege: "Motif", "arpege-fragments": "Motif", melodie: "Motif", "melodie-fragments": "Motif",
  batterie: "Lignes", percussions: "Lignes",
};

/** Les sortes dont le nœud principal lit des tics par temps, et leurs sous-nœuds qui en lisent aussi. */
const AVEC_TICS: Readonly<Record<string, readonly string[]>> = {
  accord: [""], "accord-hasard": [""], "accord-fragments": [""], arpege: [""], "arpege-fragments": [""], melodie: [""], "melodie-fragments": [""],
  batterie: ["", "roulement", "cymbale"], percussions: [""],
};

/**
 * LA SORTE D'UNE VOIX QUI TIRE SON RYTHME par un motif par fragments (décisions F4 et F5, 2026-12-01,
 * `compositeur-tirages.ts`), par la sorte de son rôle. L'arpège reprend le motif à chaque accord.
 */
const SORTE_TIREE: Readonly<Record<string, string>> = { melodie: "melodie-fragments", arpege: "arpege-fragments" };

/**
 * LE PLAN RAMENÉ AUX GROUPES QUE LES FRAGMENTS ÉCRIVENT (correction du 2026-12-01, sur l'ordre de
 * Fabien). Sous « Variations : forte », le plan A1,B1,A2,C1 demandait un groupe C que les fragments de
 * basse du tango n'écrivent pas : le motif par fragments tombait en faute, et la basse se taisait. Une
 * lettre sans groupe prend le dernier groupe écrit avant elle, avec une variante neuve : chez le tango,
 * C1 devient B2, et la basse joue ses quatre mesures écrites. Aucun fragment n'est inventé.
 */
export function planDesGroupes(plan: string, fragments: string): string {
  const ecrits = [...new Set(fragments.split(/\r?\n/).flatMap((l) => {
    const m = /^\s*([A-Za-z])\s*:/.exec(l);
    return m ? [m[1].toUpperCase()] : [];
  }))].sort();
  const parties = plan.split(",").map((p) => p.trim()).filter((p) => p !== "");
  if (ecrits.length === 0) return parties.join(",");
  const dernier = new Map<string, number>();
  for (const p of parties) dernier.set(p[0].toUpperCase(), Math.max(dernier.get(p[0].toUpperCase()) ?? 0, Number(p.slice(1)) || 0));
  const vers = new Map<string, string>();
  return parties.map((p) => {
    const lettre = p[0].toUpperCase();
    if (ecrits.includes(lettre)) return p;
    if (!vers.has(p)) {
      const cible = [...ecrits].reverse().find((x) => x < lettre) ?? ecrits[0];
      const n = (dernier.get(cible) ?? 0) + 1;
      dernier.set(cible, n);
      vers.set(p, `${cible}${n}`);
    }
    return vers.get(p)!;
  }).join(",");
}

/**
 * LE GROOVE D'UN TEMPS TERNAIRE. « Groove » compte ses pas par noire, et ce temps est une noire pointée :
 * une moitié de temps n'y est pas un nombre entier de pas. Chaque pas du groove s'écrit donc en doubles
 * croches, quatre par noire et six par temps : « 120,80 », à deux pas par temps, devient trois fois 120
 * puis trois fois 80. Un groove droit ne déplace rien, et reste tel quel.
 */
export function grooveDuTemps(g: Readonly<{ valeurs: string; tics: string }>, ternaire: boolean): { valeurs: string; tics: string } {
  const pas = g.valeurs.split(",");
  if (!ternaire || pas.length === 1) return g;
  const fois = 6 / Number(g.tics);
  return { valeurs: pas.flatMap((p) => new Array<string>(fois).fill(p)).join(","), tics: "4" };
}

/** La part d'une ligne de contraintes remplacée, les autres contraintes gardées. */
const avecPart = (contraintes: string, part: string) =>
  /\bpart=\S*/.test(contraintes) ? contraintes.replace(/\bpart=\S*/, `part=${part}`) : `part=${part} ${contraintes}`;

/** Les contraintes d'une ligne, mot par mot : `part=20-50` en (part, 20-50), `muette` en (muette, oui). */
const lireContraintes = (texte: string): [string, string][] =>
  texte.split(/\s+/).filter((m) => m !== "").map((m) => {
    const k = m.indexOf("=");
    return k < 0 ? [m, "oui"] : [m.slice(0, k), m.slice(k + 1)];
  });

/** La lecture d'une composition, les écarts entre ce qui est demandé et ce que le style permet, et les graines. */
export interface Composition {
  lecture: Lecture;
  ecarts: Ecart[];
  /** La graine d'un nœud, par sa clé (`harmonie`, `melodie`, `batterie.fragments`). */
  graineDe: (cle: string) => number;
  /** Ce qui se dit du morceau au-dessus du graphe posé. */
  titre: { fr: string; en: string };
}

/** Compose : les affectations que les réglages, le style et les rôles communs demandent. */
export function composer(r: ReglagesComposition): Composition {
  const ecarts: Ecart[] = [];
  const s = styleDe(r.style) ?? STYLES[0];
  if (s.id !== r.style) ecarts.push({ fr: `style inconnu « ${r.style} » : ${s.nom} sert`, en: `unknown style « ${r.style} »: ${s.nomEn} is used` });
  const affectations: Affectation[] = [];
  const poser = (cible: string | null, reglage: string, valeur: string | number) => affectations.push({ cible, reglage, valeur: String(valeur) });
  const graineDe = (cle: string) => 1 + (Number.parseInt(empreinteCorpus(`${r.graine}|${s.id}|${cle}`), 16) % 999999);

  // ─── LE MORCEAU ───
  // UNE MESURE QUE LE STYLE ACCEPTE porte ses propres motifs (réponse de Fabien du 2026-11-29) ; une autre
  // est refusée, et le style garde la sienne.
  const autre = r.mesure !== "style" && r.mesure !== s.mesure;
  const variante = autre ? s.mesures?.[r.mesure as Mesure] : undefined;
  if (autre && !variante) {
    ecarts.push({ fr: `${s.nom} n'a pas de motifs en ${r.mesure} : il garde ${s.mesure}`, en: `${s.nomEn} has no patterns in ${r.mesure}: it keeps ${s.mesure}`, auMessage: true });
  }
  const mesure = variante ? (r.mesure as Mesure) : s.mesure;
  const { temps, tics } = MESURES[mesure];
  const ternaire = mesure === "6/8" || mesure === "12/8";
  poser("harmonie", "Temps par mesure", temps);
  poser("harmonie", "Tics par temps", tics);
  if (ternaire) poser("harmonie", "Division du temps", "ternaire");
  const t = s.tempo;
  const tempo = r.tempo === "style" ? t.defaut
    : { lent: t.min, modere: Math.round(t.min + (t.max - t.min) / 3), vif: Math.round(t.min + (2 * (t.max - t.min)) / 3), rapide: t.max }[r.tempo];
  poser("harmonie", "Tempo", tempo);
  poser("harmonie", "Mesures", LONGUEURS[r.longueur]);

  const mode = r.mode === "style" ? s.mode : r.mode;
  const voulu = r.harmonie === "style" ? "riche" : r.harmonie;
  const { banque, niveau, commune } = banqueDe(s, mode, voulu);
  if (commune) ecarts.push({ fr: `${s.nom} n'a pas de banque en ${mode} : la banque commune sert`, en: `${s.nomEn} has no bank in ${mode}: the common bank is used` });
  else if (niveau !== voulu) ecarts.push({ fr: `${s.nom} n'a pas d'harmonie ${voulu} en ${mode} : ${niveau} sert`, en: `${s.nomEn} has no ${voulu} harmony in ${mode}: ${niveau} is used` });
  const v = VARIATIONS[r.variations];
  // SEIZE SECTIONS À TOUTE LONGUEUR (décisions F1, `compositeur-sections.ts`) : de quatre mesures à 64,
  // les motifs tels quels ; de huit à 128 ; de douze à 192.
  const mesuresParSection = LONGUEURS[r.longueur] / SECTIONS_PAR_MORCEAU;
  const motifs = (r.variations === "faible" ? banque.motifs.slice(0, 1) : banque.motifs).map((m) => enSectionsDe(m, temps, mesuresParSection));
  poser("harmonie", "Motifs d'accords", motifs.join("\n"));
  poser("harmonie", "Tables d'accords", banque.tables.join("\n"));
  poser(null, "mode", mode);
  if (r.tonalite !== "style") poser(null, "tonalite", r.tonalite);
  if (r.couleur === "sombre") poser("harmonie", "Registre", 0);
  if (r.couleur === "claire") poser("harmonie", "Registre", 6);
  const g = grooveDuTemps(GROOVES[r.groove === "style" ? s.groove : r.groove], ternaire);
  poser("groove", "Groove", g.valeurs);
  poser("groove", "Tics par temps", g.tics);
  poser("matrice", "Changement par section", v.changement);
  // « EXACTE, SINON GLOUTONNE », décision de Fabien du 2026-11-29 : sous l'exacte seule, une voix discrète
  // dans un petit ensemble ne trouvait aucune matrice dans 119 cas sur 1 024 ; la gloutonne seule concédait
  // 1,4 écart par morceau aux défauts, jusqu'à taire une voix. L'exacte garde ses matrices, la gloutonne ne
  // reprend que celle qui n'aboutit pas.
  poser("matrice", "Recherche", "exacte-sinon-gloutonne");
  // LA FORME DE L'ENTRÉE ET DE LA SORTIE SE TIRE PAR LA GRAINE (décision F2, 2026-12-01), comme chaque
  // exemple officiel de SoundHelix tire la sienne dans une liste. Avant, tous les morceaux montaient par
  // 1,2,3,4 et finissaient par 3,2 ; mesuré sur 16 styles et 4 graines, les 64 entraient et sortaient de
  // même. La table monte d'une voix par section depuis 1 ou 2, jusqu'à 3 ou 4, et descend de même vers
  // 2 ou 1. Le constructeur borne ensuite ces comptes à ce que les voix présentes tiennent.
  const formes = COMMUNS.formes;
  const tirer = (liste: readonly string[], cle: string) => (r.variations === "faible" ? liste[0] : liste[graineDe(cle) % liste.length]);
  poser("matrice", "Entrée", tirer(formes.entrees, "forme.entree"));
  poser("matrice", "Sortie", tirer(formes.sorties, "forme.sortie"));

  // ─── LES VOIX ───
  // LA BATTERIE SYNTHÉTISÉE (décision 7 du plan de la batterie, 2026-12-03) : le préréglage que la batterie
  // joue, sous « Du style » celui que le style écrit ; les percussions le suivent, la batterie posée ou non.
  const choixBatterie = r.voix.batterie.instrument !== "style" ? r.voix.batterie.instrument
    : s.voix.batterie?.kitSynthe !== undefined ? `synthetisee-${s.voix.batterie.kitSynthe}` : undefined;
  const kitSynthe = typeof choixBatterie === "string" && choixBatterie.startsWith("synthetisee-")
    ? (choixBatterie.slice("synthetisee-".length) as PrereglageBatterie) : undefined;
  const presentes: Role[] = [];
  const auSynthe: Role[] = [];
  for (const role of ROLES) {
    const rv = r.voix[role];
    // LA VARIANTE D'UNE MESURE ne réécrit que les rythmes et les fragments ; le reste est celui du style.
    const vs = variante?.voix[role] && s.voix[role] ? { ...s.voix[role], ...variante.voix[role] } : s.voix[role];
    const commun = COMMUNS.roles[role];
    const presence = rv.presence === "style" ? (vs?.presence ?? "absente") : rv.presence;
    if (presence === "absente") continue;
    presentes.push(role);
    const voulue = rv.rythme === "style" ? "regulier" : rv.rythme;
    const rythme = rythmeDe(vs, voulue);
    const fragments = vs?.fragments === null ? null : (rythme && vs?.fragments?.[rythme.niveau]) || undefined;
    // LE RYTHME SE TIRE MESURE PAR MESURE (décisions F4 et F5) pour un rôle que `tirages` nomme. Un rythme
    // choisi à la main, « Variations : faible », ou des fragments que le style écrit lui-même gardent ce
    // que le style écrit. L'ARPÈGE NE TIRE QUE DANS LA MESURE PROPRE DU STYLE (« Arpège seul », Fabien,
    // 2026-12-01) : une mesure acceptée en plus porte sa signature, comme les triolets de la ballade en 12/8.
    const groupes = COMMUNS.tirages[role];
    const tires = groupes && SORTE_TIREE[commun.sorte] && !fragments && rv.rythme === "style" && r.variations !== "faible"
      && !(variante && commun.sorte === "arpege") ? fragmentsTires(vs?.rythmes, temps * Number(tics), groupes) : null;
    const sorte = commun.sorte === "accord" && fragments ? "accord-fragments" : tires ? SORTE_TIREE[commun.sorte] : commun.sorte;
    poser(role, "genre", sorte);

    let contraintes = vs?.contraintes ?? commun.contraintes;
    if (presence === "discrete") contraintes = avecPart(contraintes, "10-30");
    if (presence === "partout") contraintes = avecPart(contraintes, "80-100");
    for (const [cle, valeur] of lireContraintes(contraintes)) poser(role, cle, valeur);

    // LES CORRECTIONS DU SYNTHÉ que le style écrit (`synthe.<Réglage>`) se posent après le préréglage, et
    // seulement quand la voix joue le sien.
    const ecrits = Object.entries({ ...commun.reglages, ...vs?.reglages });
    const reglages: Record<string, string | number> = Object.fromEntries(ecrits.filter(([nom]) => !nom.startsWith("synthe.")));
    const corrections = Object.fromEntries(ecrits.filter(([nom]) => nom.startsWith("synthe.")));
    if (!rythme) {
      ecarts.push({ fr: `${s.nom} n'écrit pas de rythme pour « ${role} » : son nœud garde le sien`, en: `${s.nomEn} writes no rhythm for « ${role} »: its node keeps its own` });
    } else {
      if (rythme.niveau !== voulue) ecarts.push({ fr: `« ${role} » n'a pas de rythme ${voulue} : ${rythme.niveau} sert`, en: `« ${role} » has no ${voulue} rhythm: ${rythme.niveau} is used` });
      if (typeof rythme.valeur !== "string") Object.assign(reglages, rythme.valeur);
      else if (MOTIF_PRINCIPAL[sorte]) reglages[MOTIF_PRINCIPAL[sorte]] = rythme.valeur;
    }
    if (fragments) Object.assign(reglages, { "fragments.Fragments": fragments, "fragments.Plan": planDesGroupes(v.plan, fragments) });
    if (tires) Object.assign(reglages, { "fragments.Fragments": tires, "fragments.Plan": v.plan });
    // LA GROSSE CAISSE D'UNE BATTERIE vient des fragments sur « Motif 1 » quand le style en écrit ;
    // sinon le nœud des fragments est retiré, et la ligne du style joue telle quelle.
    if (sorte === "batterie" && !fragments) poser(`${role}.fragments`, "present", "non");
    if (sorte === "accord-hasard") reglages["hasard.Plan"] = v.plan;
    if (sorte === "melodie" || sorte === "melodie-fragments") reglages["Mélodies par section"] = v.melodies;
    // LA GAMME DE LA MÉLODIE (décisions 2 à 4 de Fabien du 2026-11-30) se pose sur le centre du mode joué,
    // et la tonalité la transpose ensuite avec le reste. « Du mode » n'écrit rien : le nœud garde le majeur
    // sur do, les notes blanches, qui sont la gamme de chaque mode, et aucun morceau ne change.
    if ((sorte === "melodie" || sorte === "melodie-fragments") && r.gammeMelodie !== undefined && r.gammeMelodie !== "mode") {
      reglages["Gamme"] = r.gammeMelodie;
      reglages["Tonique"] = CENTRES[mode];
    }
    for (const sous of AVEC_TICS[sorte] ?? []) reglages[sous ? `${sous}.Tics par temps` : "Tics par temps"] = tics;

    const echelle = (presence === "discrete" ? 0.7 : 1) * (r.couleur === "sombre" ? 0.85 : r.couleur === "claire" ? 1.1 : 1);
    if (reglages["Vélocité"] !== undefined) reglages["Vélocité"] = Math.min(100, Math.max(1, Math.round(Number(reglages["Vélocité"]) * echelle)));
    const percussive = sorte === "batterie" || sorte === "percussions";
    const octave = rv.octave === "style" ? (vs?.octave ?? 0) : rv.octave;
    if (!percussive) reglages["Transposition"] = Number(reglages["Transposition"] ?? 0) + 12 * octave;

    // SOUS « DU STYLE », une voix dont le style écrit un préréglage joue au synthé (décision 7 du plan du synthé).
    const instrument: InstrumentVoix | undefined = rv.instrument !== "style" ? rv.instrument
      : vs?.synthe !== undefined && !percussive ? `synthe-${vs.synthe}` : vs?.instrument;
    // UNE VOIX JOUÉE PAR UN SON GARDE L'INSTRUMENT DE SON STYLE : c'est lui qu'elle joue quand le son n'est
    // pas branché, et le constructeur le dit en écart. Une voix au synthé le garde dans son fichier MIDI.
    if (typeof instrument === "string" && vs?.instrument !== undefined && !percussive) reglages["Instrument"] = vs.instrument;
    if (percussive && kitSynthe !== undefined) {
      // LA BATTERIE ET LES PERCUSSIONS À LA BATTERIE SYNTHÉTISÉE : les vingt-sept réglages du préréglage, dosés
      // au lot 2 face aux kits du SoundFont, puis les corrections du style quand il joue le sien.
      poser(role, "synthe", kitSynthe);
      auSynthe.push(role);
      for (const [nom, valeur] of Object.entries(COMMUNS.batteries[kitSynthe] ?? {})) reglages[`synthe.${nom}`] = valeur;
      if (kitSynthe === s.voix.batterie?.kitSynthe) Object.assign(reglages, corrections);
    }
    if (typeof instrument === "string" && instrument.startsWith("synthe-")) {
      // TOUS LES RÉGLAGES DU PRÉRÉGLAGE se posent sur le synthé de la voix (décision 6), son « Volume » dosé
      // pour le rôle (`dosageSynthe` de `communs.json`), puis les corrections du style.
      const prereglage = instrument.slice("synthe-".length) as PrereglageSynthe;
      poser(role, "synthe", prereglage);
      auSynthe.push(role);
      for (const [nom, valeur] of Object.entries(COMMUNS.synthes[prereglage] ?? {})) reglages[`synthe.${nom}`] = valeur;
      const volume = Number(reglages["synthe.Volume"]);
      if (Number.isFinite(volume)) reglages["synthe.Volume"] = Math.min(100, Math.max(0, Math.round(volume * 10 ** ((COMMUNS.dosageSynthe[role] ?? 0) / 20))));
      if (prereglage === vs?.synthe) Object.assign(reglages, corrections);
    } else if (typeof instrument === "string" && instrument.startsWith("son")) poser(role, "son", instrument.slice(3));
    // UNE BATTERIE SYNTHÉTISÉE garde le kit de son style dans son fichier MIDI.
    else if (typeof instrument === "string") { if (sorte === "batterie" && vs?.instrument !== undefined) reglages["Kit"] = vs.instrument; }
    else if (instrument !== undefined && sorte === "percussions") reglages["Lignes"] = String(reglages["Lignes"] ?? "").replace(/^\s*\d+/gm, String(instrument));
    // LE KIT DE LA BATTERIE (lot L2, sur l'ordre de Fabien) : le programme de la banque 128, sur le canal 10.
    else if (instrument !== undefined && sorte === "batterie") reglages["Kit"] = instrument;
    else if (instrument !== undefined) reglages["Instrument"] = instrument;
    // LES PIÈCES DE LA BATTERIE, rejouées sur le son choisi ; les roulements suivent la caisse claire, qu'ils
    // remplacent avant chaque section, sans quoi ils ne la trouveraient plus.
    if (sorte === "batterie" && typeof reglages["Lignes"] === "string") {
      reglages["Lignes"] = rejouerLesPieces(reglages["Lignes"], r.pieces);
      if (typeof r.pieces?.caisseClaire === "number") reglages["roulement.Percussions visées"] = String(r.pieces.caisseClaire);
    }

    for (const [nom, valeur] of Object.entries(reglages)) {
      const k = nom.indexOf(".");
      poser(k < 0 ? role : `${role}.${nom.slice(0, k)}`, k < 0 ? nom : nom.slice(k + 1), valeur);
    }
  }
  poser(null, "ensemble", presentes.join(","));

  // ─── LA CHAÎNE DE FIN ─── (décision S4 de Fabien, 2026-11-30) : les réglages communs, que le style corrige.
  for (const [nom, valeur] of Object.entries({ ...COMMUNS.fin, ...s.fin })) {
    const k = nom.indexOf(".");
    poser(nom.slice(0, k), nom.slice(k + 1), valeur);
  }
  // ─── LA SALLE ─── (lot 5 du plan du mélangeur MIDI, décision 2 de Fabien du 2026-12-03) : la même sur
  // tous les nœuds de rendu, le point d'écoute et le synthé de chaque voix qui en joue un. Aucun envoi
  // n'est posé : sans envoi la salle ne tourne pas. Le point d'écoute absent, ses réglages ne vont nulle part.
  const salle = { ...COMMUNS.salle, ...s.salle };
  for (const cible of ["ecoute", ...auSynthe.map((role) => `${role}.synthe`)]) {
    for (const [nom, valeur] of Object.entries(salle)) poser(cible, nom, valeur);
  }

  const lecture: Lecture = { affectations, rolesNommes: [] };
  return { lecture, ecarts, graineDe, titre: { fr: `${s.nom} · graine ${r.graine}`, en: `${s.nomEn} · seed ${r.graine}` } };
}

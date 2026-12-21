// audio/compositeur-graphe.ts — Bâtir le graphe SoundHelix qu'une lecture décrit : les nœuds, leurs
// réglages, leurs câbles.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 3 (plan du 2026-11-28), décision (c) de Fabien : la phrase
// produit un graphe COMPLET, réglages posés, qu'il retouche ensuite à la main. Le module est pur : les
// fiches et la canonisation des choix lui sont données par un `Catalogue`.
//
// CE QUE LA GRILLE DIT, ET CE QUI SE DÉDUIT. Une affectation de la lecture va au nœud de sa cible, sous
// le nom français du réglage ; un nombre est borné à la plage du réglage, un choix ramené à son
// identifiant, une case lue comme oui ou non, et chaque écart se dit. Le reste se déduit, sauf quand la
// grille l'écrit : la ligne de chaque voix dans la matrice, sa « Voix », les tics des motifs (une
// mesure), la cymbale au dernier tic, les conditions du roulement, le tempo du rythme euclidien égal à
// celui de l'harmonie, les graines (la graine de base, puis une de plus par nœud), et la transposition
// du mélangeur, qui porte la tonalité (décision D6 : tout s'écrit en la mineur, do central à 60).

import type { ParametreDef } from "../core/types";
import {
  CHAINE_DE_FIN, CONTRAINTES, FIXES, FIXES_SONS, NOEUD_DE_PLACE, NOEUDS_DU_SON, NOEUDS_DU_SYNTHE, ORDRE_CONTRAINTES, PSEUDO_ROLE, SONS_MAX, SORTES, type Sorte,
  VOIX_MAX,
} from "./compositeur-roles";
import { canalDuSon, choisirLesSons, type VoixSurSon } from "./compositeur-sons";
import { choisirLesSynthes, type VoixAuSynthe } from "./compositeur-synthes";
import { disposer } from "./compositeur-disposition";
import { comptesTenables, ouvrirLaLigne } from "./compositeur-matrice";
import { CENTRES } from "./compositeur-styles";
import { type ContraintesVoix, FauteArrangement, lireVoix } from "./soundhelix-arrangement";

/** Un réglage à poser : sa cible (`harmonie`, un rôle, `batterie.roulement`), ou aucune pour un réglage global. */
export interface Affectation { cible: string | null; reglage: string; valeur: string }

/**
 * Ce que le constructeur reçoit : les réglages à poser, dans l'ordre, le plus tardif l'emportant, et les
 * rôles nommés, qui passent d'abord quand des voix se disputent un son. LOT L2 DU 2026-11-29 : la grille
 * de texte qui produisait cette lecture est retirée, et `compositeur-dimensions.ts` la produit seul.
 */
export interface Lecture { affectations: Affectation[]; rolesNommes: string[] }

/** Une clé sans accents ni casse, ses espaces réduites : « Vélocité » et « velocite » se valent. */
export function plierCle(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Les contraintes des voix de la matrice ; aucune quand une ligne est illisible, la matrice le dira au run. */
function contraintesDeLaMatrice(texte: string): ContraintesVoix[] {
  try {
    return lireVoix(texte);
  } catch (e) {
    if (e instanceof FauteArrangement) return [];
    throw e;
  }
}

/** Ce que le constructeur sait des fiches. */
export interface Catalogue {
  parametres(ficheId: string): readonly ParametreDef[] | undefined;
  canoniserChoix(p: ParametreDef, valeur: string): string | number;
}

/** Un écart entre la lecture et le graphe bâti, dit dans les deux langues ; `auMessage`, dit en clair dans le message du nœud. */
export interface Ecart { fr: string; en: string; auMessage?: true }

export interface NoeudBati {
  cle: string;
  ficheId: string;
  parametres: Record<string, number | string>;
  position: { x: number; y: number };
  role?: string;
  sous?: string;
  nom?: string;
  nomEn?: string;
}

export interface AreteBatie { de: string; sortie: number; vers: string; entree: number }

/** Un réglage que le constructeur a posé de lui-même, ou retouché après la grille. */
export interface Deduit { cle: string; reglage: string; valeur: number | string }

/** Le câble qui nourrit l'entrée `entreeDuDemandeur` du compositeur, recopié vers un nœud bâti. */
export interface RepriseBatie { entreeDuDemandeur: number; vers: string; entree: number }

export interface GrapheBati {
  noeuds: NoeudBati[];
  aretes: AreteBatie[];
  reprises: RepriseBatie[];
  ecarts: Ecart[];
  deduits: Deduit[];
  /** Les voix jouées par un son, et les sons demandés que rien n'a branchés. */
  sons: VoixSurSon[];
  sonsAbsents: number[];
  /** Les voix jouées au « Synthé soustractif », et leur préréglage. */
  synthes: VoixAuSynthe[];
  voix: { role: string; sorte: string }[];
  transposition: number;
}

const NON = new Set(["non", "no", "0", "false", "faux"]);
const OUI = new Set(["oui", "yes", "1", "true", "vrai", "coche"]);

/** La transposition qui mène du centre d'un mode à la tonique dite, entre −6 et +5. */
export function transpositionDepuis(centre: number, tonique: number): number {
  return ((((tonique - centre) + 18) % 12) + 12) % 12 - 6;
}

/** La transposition qui mène de la mineur (ou do majeur) à la tonalité dite, entre −6 et +5. */
export function transpositionDeTonalite(tonique: number, majeur: boolean): number {
  return transpositionDepuis(majeur ? 0 : 9, tonique);
}

/** Ce que le constructeur reçoit en plus de la lecture. */
export interface OptionsBatir {
  /**
   * La graine d'un nœud par sa clé (lot L1, décision 7). Sans elle, la graine de base de la lecture,
   * puis une de plus par nœud, comme le fait l'ancienne grille de texte.
   */
  graineDe?: (cle: string) => number;
}

// UN PRÉRÉGLAGE DU SOUNDFONT EST UN NOMBRE, banque × 128 + programme. Laissé en texte, « Instrument »
// retombait au défaut dans `paramNombre`, le piano, sur toutes les voix (relevé le 2026-11-30). UN
// RÉGLAGE SANS GENRE NI PLAGE DONT LE DÉFAUT EST UN NOMBRE en est un aussi : c'est la forme des effets
// écrits par `param()`, dont la « Taille », le « Decay » et le « Mix » de la réverbération se posaient
// en texte, « 30 » au lieu de 30.
const estNombre = (p: ParametreDef) => p.plage !== undefined || p.type === "nombre" || p.type === "curseur" || p.type === "sf2instrument"
  || (p.type === undefined && typeof p.defaut === "number");

/** Une valeur écrite, mise dans la forme du réglage ; null et un écart quand elle n'y entre pas. */
function convertir(p: ParametreDef, brute: string, ou: string, cat: Catalogue, ecarts: Ecart[]): number | string | null {
  if (p.type === "choix") {
    const v = cat.canoniserChoix(p, brute);
    if (p.optionIds && !p.optionIds.includes(String(v))) {
      ecarts.push({ fr: `${ou} : « ${brute} » n'est pas un choix de « ${p.nom} »`, en: `${ou}: « ${brute} » is not a choice of « ${p.nomEn ?? p.nom} »` });
      return null;
    }
    return v;
  }
  if (p.type === "case") {
    const v = plierCle(brute);
    if (OUI.has(v)) return 1;
    if (NON.has(v)) return 0;
    ecarts.push({ fr: `${ou} : « ${brute} » n'est ni oui ni non`, en: `${ou}: « ${brute} » is neither yes nor no` });
    return null;
  }
  if (estNombre(p)) {
    const n = Number(brute.replace(",", "."));
    if (!Number.isFinite(n) || brute.trim() === "") {
      ecarts.push({ fr: `${ou} : « ${brute} » n'est pas un nombre`, en: `${ou}: « ${brute} » is not a number` });
      return null;
    }
    if (p.plage && (n < p.plage[0] || n > p.plage[1])) {
      const b = Math.min(p.plage[1], Math.max(p.plage[0], n));
      ecarts.push({ fr: `${ou} : ${n} borné à ${b}`, en: `${ou}: ${n} clamped to ${b}` });
      return b;
    }
    return n;
  }
  return brute;
}

/** Les affectations de la lecture, rangées par cible ; les globales sous la clé "". */
function parCible(lecture: Lecture): Map<string, { reglage: string; valeur: string }[]> {
  const m = new Map<string, { reglage: string; valeur: string }[]>();
  for (const a of lecture.affectations) {
    const cle = a.cible ?? "";
    m.set(cle, [...(m.get(cle) ?? []), { reglage: a.reglage, valeur: a.valeur }]);
  }
  return m;
}

const liste = (s: string | undefined) => (s ?? "").split(",").map((x) => plierCle(x)).filter((x) => x !== "");

/**
 * Bâtit le graphe d'une lecture. `phrase` va dans la note posée au-dessus du graphe ; `branches` dit
 * quelles entrées « Son k » du compositeur reçoivent un son.
 */
export function batirGraphe(lecture: Lecture, cat: Catalogue, phrase = "", branches: readonly number[] = [], o: OptionsBatir = {}): GrapheBati {
  const ecarts: Ecart[] = [];
  const cibles = parCible(lecture);
  const globale = (cle: string) => cibles.get("")?.filter((a) => plierCle(a.reglage) === cle).at(-1)?.valeur;
  const pseudo = (cible: string, cle: string) => cibles.get(cible)?.filter((a) => plierCle(a.reglage) === cle).at(-1)?.valeur;

  // ─── LES VOIX PRÉSENTES ───
  const ensemble = liste(globale("ensemble"));
  const candidates = globale("seulement") !== undefined && lecture.rolesNommes.length > 0
    ? lecture.rolesNommes : [...ensemble, ...lecture.rolesNommes.filter((r) => !ensemble.includes(r))];
  const voix: { role: string; sorte: string }[] = [];
  for (const role of candidates) {
    if (NON.has(plierCle(pseudo(role, "present") ?? "oui"))) continue;
    const genre = plierCle(pseudo(role, "genre") ?? "");
    if (!SORTES[genre]) {
      ecarts.push({ fr: `le rôle « ${role} » n'a pas de genre connu`, en: `the role « ${role} » has no known genre` });
      continue;
    }
    if (voix.length === VOIX_MAX) {
      ecarts.push({ fr: `« ${role} » écarté : le mélangeur n'a que ${VOIX_MAX} entrées`, en: `« ${role} » left out: the mixer has only ${VOIX_MAX} inputs` });
      continue;
    }
    voix.push({ role, sorte: genre });
  }
  // LES VOIX AU SYNTHÉ (décision 7 du plan du synthé, 2026-12-02) ne passent pas par le mélangeur MIDI :
  // les autres y gardent un rang qui se suit, et seules elles peuvent jouer sur un son.
  const synthes = choisirLesSynthes(voix, (role) => pseudo(role, "synthe"), ecarts);
  const auSynthe = (role: string) => synthes.some((s) => s.role === role);
  const parMidi = voix.filter((v) => !auSynthe(v.role));
  const { surSons, absents } = choisirLesSons(parMidi, (role) => pseudo(role, "son"), branches, ecarts, lecture.rolesNommes);

  // ─── LES NŒUDS ───
  const noeuds: NoeudBati[] = [];
  const poses = new Set<string>();
  const poser = (cle: string, ficheId: string, role?: string, sous?: string) => {
    noeuds.push({ cle, ficheId, parametres: {}, position: { x: 0, y: 0 }, role, sous });
    poses.add(cle);
  };
  poser("harmonie", FIXES.harmonie);
  poser("matrice", FIXES.matrice);
  for (const { role, sorte } of voix) {
    const s: Sorte = SORTES[sorte];
    for (const n of s.noeuds) {
      const cle = n.sous ? `${role}.${n.sous}` : role;
      const retire = n.facultatif && NON.has(plierCle(pseudo(cle, "present") ?? "oui"));
      const sansAppui = n.avec !== undefined && !poses.has(`${role}.${n.avec}`);
      if (!retire && !sansAppui) poser(cle, n.ficheId, role, n.sous);
    }
    if (!surSons.some((v) => v.role === role)) poser(`${role}.${NOEUD_DE_PLACE.sous}`, NOEUD_DE_PLACE.ficheId, role, NOEUD_DE_PLACE.sous);
    // LE SYNTHÉ D'UNE VOIX est le synthé soustractif, ou la batterie synthétisée pour une voix percussive.
    const auSien = synthes.find((x) => x.role === role);
    if (auSien) for (const n of NOEUDS_DU_SYNTHE) poser(`${role}.${n.sous}`, n.sous === "synthe" ? auSien.ficheId : n.ficheId, role, n.sous);
  }
  // TOUTES LES VOIX AU SYNTHÉ, le mélangeur MIDI n'aurait rien à mêler : ni lui, ni le groove du morceau,
  // ni le point d'écoute ne se posent.
  const parLeMelange = parMidi.length > 0 || synthes.length === 0;
  if (parLeMelange) {
    poser("melange", FIXES.melange);
    poser("groove", FIXES.groove);
    poser("ecoute", FIXES.ecoute);
  }
  if (surSons.length > 0) {
    poser("repartition", FIXES_SONS.repartition);
    for (const s of surSons) for (const n of NOEUDS_DU_SON) poser(`${s.role}.${n.sous}`, n.ficheId, s.role, n.sous);
  }
  // LE MÉLANGEUR AUDIO réunit le point d'écoute, les samplers et les synthés, dès qu'ils sont deux.
  const sources = [...(parLeMelange ? ["ecoute"] : []), ...surSons.map((s) => `${s.role}.sampler`), ...synthes.map((s) => `${s.role}.synthe`)];
  if (sources.length > 1) poser("mix", FIXES_SONS.mix);
  for (const n of CHAINE_DE_FIN) poser(n.cle, n.ficheId);
  if (surSons.length > 0 || synthes.length > 0) poser("sortie", FIXES_SONS.sortie);

  // ─── LES RÉGLAGES ÉCRITS ───
  const ecrits = new Map<string, Set<string>>();
  for (const n of noeuds) {
    const defs = cat.parametres(n.ficheId) ?? [];
    const faits = new Set<string>();
    // LE GROOVE D'UNE VOIX AU SYNTHÉ prend les réglages du groove du morceau, puis les siens.
    const aPoser = n.sous === "groove" ? [...(cibles.get("groove") ?? []), ...(cibles.get(n.cle) ?? [])] : cibles.get(n.cle) ?? [];
    for (const a of aPoser) {
      const pli = plierCle(a.reglage);
      if (n.role !== undefined && (PSEUDO_ROLE.has(pli) || (n.sous === "" && pli in CONTRAINTES))) continue;
      const p = defs.find((d) => plierCle(d.nom) === pli || (d.nomEn !== undefined && plierCle(d.nomEn) === pli));
      if (!p) {
        ecarts.push({ fr: `${n.cle} : réglage inconnu « ${a.reglage} »`, en: `${n.cle}: unknown setting « ${a.reglage} »` });
        continue;
      }
      const brute = n.role !== undefined ? a.valeur.replace(/\{voix\}/g, n.role) : a.valeur;
      const v = convertir(p, brute, `${n.cle}.${p.nom}`, cat, ecarts);
      if (v !== null) { n.parametres[p.nom] = v; faits.add(p.nom); }
    }
    ecrits.set(n.cle, faits);
  }
  // CE QUE LA GRILLE A ÉCRIT, gardé pour dire ensuite ce qui s'est déduit ou a été retouché.
  const ecritsTels = new Map(noeuds.map((nd) => [nd.cle, { ...nd.parametres }]));
  // UNE SOUS-CIBLE QUE LA SORTE DE SA VOIX N'A PAS se dit ; un rôle absent du morceau se tait, puisque
  // la grille par défaut règle aussi les rôles que la phrase ne retient pas. La banque et le sampler
  // d'une voix sans percussions se taisent de même quand elle ne joue sur aucun son, son groove et son
  // synthé quand elle ne joue pas au synthé, et la place d'une voix quand elle joue sur un son, qui ne
  // la lit pas.
  for (const [cle] of cibles) {
    const [role, ...reste] = cle.split(".");
    const v = voix.find((x) => x.role === role);
    const sous = reste.join(".");
    const duSon = (!SORTES[v?.sorte ?? ""]?.percussions && NOEUDS_DU_SON.some((nd) => nd.sous === sous)) || NOEUDS_DU_SYNTHE.some((nd) => nd.sous === sous);
    if (v && reste.length > 0 && !duSon && sous !== NOEUD_DE_PLACE.sous && !SORTES[v.sorte].noeuds.some((nd) => nd.sous === sous)) {
      ecarts.push({ fr: `${cle} : la voix « ${role} » n'a pas de nœud « ${reste.join(".")} »`, en: `${cle}: the voice « ${role} » has no node « ${reste.join(".")} »` });
    }
  }

  // ─── LES RÉGLAGES DÉDUITS ───
  const noeud = (cle: string) => noeuds.find((n) => n.cle === cle);
  const valeur = (cle: string, nom: string): number | string | undefined => {
    const n = noeud(cle);
    if (!n) return undefined;
    if (n.parametres[nom] !== undefined) return n.parametres[nom];
    const p = cat.parametres(n.ficheId)?.find((d) => d.nom === nom);
    // LE DÉFAUT D'UN CHOIX EST UN LIBELLÉ, « Croche » ; la valeur posée est son identifiant, « croche ».
    return p === undefined ? undefined : p.type === "choix" ? cat.canoniserChoix(p, String(p.defaut)) : p.defaut;
  };
  const deduire = (cle: string, nom: string, v: number | string) => {
    const n = noeud(cle);
    if (n && !ecrits.get(cle)?.has(nom)) n.parametres[nom] = v;
  };
  const tics = Number(valeur("harmonie", "Temps par mesure")) * Number(valeur("harmonie", "Tics par temps"));
  const tempo = Number(valeur("harmonie", "Tempo"));

  const lignes: string[] = [];
  for (const { role, sorte } of voix) {
    const contraintes = ORDRE_CONTRAINTES.flatMap((cleC) => {
      const v = (cibles.get(role) ?? []).filter((a) => CONTRAINTES[plierCle(a.reglage)] === cleC).at(-1)?.valeur;
      if (v === undefined) return [];
      if (cleC === "muette") return OUI.has(plierCle(v)) ? ["muette"] : [];
      return [`${cleC}=${v}`];
    });
    lignes.push(`${role.padEnd(9)} ${contraintes.join(" ")}`.trimEnd());
    // LA « VOIX » D'UN NŒUD NOMME SA LIGNE DANS LA MATRICE ; une batterie lit le nom de chacune de ses lignes.
    const principal = noeud(role);
    if (principal && cat.parametres(principal.ficheId)?.some((d) => d.nom === "Voix")) principal.parametres["Voix"] = role;
    if (sorte === "accord-hasard") deduire(`${role}.hasard`, "Tics", tics);
    if (sorte === "accord-fragments" || sorte === "melodie-fragments" || sorte === "arpege-fragments") deduire(`${role}.fragments`, "Tics", tics);
    if (sorte === "batterie") {
      deduire(`${role}.fragments`, "Tics", tics);
      deduire(`${role}.crescendo`, "Tics", tics);
      deduire(`${role}.roulement`, "Avant", `-${role}`);
      deduire(`${role}.roulement`, "Après", `+${role}`);
      deduire(`${role}.cymbale`, "Motif", `-/${tics - 1},0/1:900`);
      deduire(`${role}.cymbale`, "Avant", "");
      deduire(`${role}.cymbale`, "Après", `+${role}`);
    }
    if (sorte === "claves" && noeud(`${role}.euclide`)) {
      noeud(`${role}.euclide`)!.parametres["Tempo"] = tempo;
      const duree = String(valeur(`${role}.euclide`, "Durée d'un pas"));
      const parTemps = ({ noire: 1, croche: 2, double: 4, triolet: 3 } as Record<string, number>)[duree];
      const pas = Number(valeur(`${role}.euclide`, "Pas")) || 1;
      if (parTemps === undefined) {
        ecarts.push({ fr: `${role} : durée d'un pas inconnue « ${duree} »`, en: `${role}: unknown step length « ${duree} »` });
      } else {
        const voulues = Math.ceil(Number(valeur("harmonie", "Mesures")) * Number(valeur("harmonie", "Temps par mesure")) * parTemps / pas);
        if (voulues > 32) ecarts.push({ fr: `${role} : le rythme euclidien s'arrête avant la fin, à 32 répétitions`, en: `${role}: the Euclidean rhythm stops before the end, at 32 repeats` });
        deduire(`${role}.euclide`, "Répétitions", Math.min(32, voulues));
      }
    }
  }
  deduire("matrice", "Voix", lignes.join("\n"));
  // LES COMPTES DE LA MATRICE SE BORNENT À CE QUE LES VOIX PRÉSENTES TIENNENT (lot L0 du 2026-11-29,
  // `compositeur-matrice.ts`) : leur nombre, leurs fenêtres d'entrée et de sortie, leurs parts. Borner
  // au seul nombre laissait « seulement la mélodie et la basse » demander deux voix à la deuxième
  // section, quand la mélodie n'entre qu'à la cinquième : aucune matrice ne se trouvait.
  const matrice = noeud("matrice")!;
  const comptes = (nom: string) => String(valeur("matrice", nom) ?? "").split(",").map((x) => x.trim()).filter((x) => x !== "").map(Number);
  const contraintes = contraintesDeLaMatrice(String(valeur("matrice", "Voix") ?? ""));
  const voixEcrites = ecrits.get("matrice")?.has("Voix") === true;
  if (contraintes.length > 0) {
    const avant = { entree: comptes("Entrée"), sortie: comptes("Sortie"),
      min: Number(valeur("matrice", "Voix actives min")), max: Number(valeur("matrice", "Voix actives max")) };
    const t = comptesTenables(contraintes, avant, !voixEcrites);
    if (t.entree.join() !== avant.entree.join()) matrice.parametres["Entrée"] = t.entree.join(",");
    if (t.sortie.join() !== avant.sortie.join()) matrice.parametres["Sortie"] = t.sortie.join(",");
    if (t.min !== avant.min) matrice.parametres["Voix actives min"] = t.min;
    if (t.max !== avant.max) matrice.parametres["Voix actives max"] = t.max;
    // UNE LIGNE ÉCRITE PAR LA GRILLE N'EST PAS RÉCRITE : seules les lignes déduites s'ouvrent.
    if (!voixEcrites) matrice.parametres["Voix"] = lignes.map((l) => ouvrirLaLigne(l, t)).join("\n");
  }

  // LA TONALITÉ, au mélangeur, sur toutes les voix hors du canal 10. Elle part du centre du mode : un
  // dorien s'écrit autour de ré, et sa tonique dite le transpose depuis ré (lot L1, décision 6).
  const tonique = globale("tonalite");
  const mode = plierCle(globale("mode") ?? "mineur");
  const centre = Object.hasOwn(CENTRES, mode) ? CENTRES[mode as keyof typeof CENTRES] : ["majeur", "major"].includes(mode) ? 0 : 9;
  const transposition = tonique === undefined || !Number.isFinite(Number(tonique)) ? 0 : transpositionDepuis(centre, Number(tonique));
  parMidi.forEach((v, k) => {
    if (transposition !== 0 && !SORTES[v.sorte].percussions) noeud("melange")!.parametres[`Transposition ${k + 1}`] = transposition;
  });
  // UNE VOIX AU SYNTHÉ ne passe pas par le mélangeur : la tonalité s'ajoute à la « Transposition » de sa
  // voix, qui décale toutes ses notes comme le mélangeur l'aurait fait, bornée à la plage du réglage. Une
  // batterie n'a pas de « Transposition » : ses notes nomment des frappes, et rien ne s'y ajoute.
  for (const s of synthes) {
    const n = noeud(s.role);
    const p = n === undefined ? undefined : cat.parametres(n.ficheId)?.find((d) => d.nom === "Transposition");
    if (transposition !== 0 && n !== undefined && p !== undefined) {
      const [min, max] = p.plage ?? [-Infinity, Infinity];
      n.parametres["Transposition"] = Math.min(max, Math.max(min, Number(valeur(s.role, "Transposition")) + transposition));
    }
  }

  // LA CHAÎNE DES SONS : chaque voix jouée par un son passe sur le canal 10 + k, et le répartiteur envoie
  // ce canal à sa partie k ; les parties libres et la batterie n'ont aucun canal, et leurs notes vont au
  // « Reste », que le point d'écoute rend par le SoundFont. La tonalité et le groove s'appliquent avant
  // la coupure, si bien que les voix sur un son restent au ton et au pas des autres.
  for (const s of surSons) deduire("melange", `Canal ${s.rang + 1}`, String(canalDuSon(s.son)));
  if (surSons.length > 0) {
    deduire("repartition", "Répartition", "canaux");
    for (let k = 1; k <= SONS_MAX; k++) {
      deduire("repartition", `Partie ${k}`, surSons.some((s) => s.son === k) ? String(canalDuSon(k)) : "");
    }
    deduire("repartition", "Batterie", "");
  }

  // LES GRAINES : celle de chaque nœud par sa clé quand on la donne ; sinon la graine de base, puis une
  // de plus par nœud qui en porte une.
  const base = Math.max(1, Math.round(Number(globale("graine") ?? 1)) || 1);
  let k = 0;
  for (const nd of noeuds) {
    if (cat.parametres(nd.ficheId)?.some((d) => d.nom === "Graine")) deduire(nd.cle, "Graine", o.graineDe ? o.graineDe(nd.cle) : base + k++);
  }

  // ─── LES CÂBLES ───
  const aretes: AreteBatie[] = [{ de: "harmonie", sortie: 0, vers: "matrice", entree: 0 }];
  const relier = (de: string, sortie: number, vers: string, entree: number) => {
    if (poses.has(de) && poses.has(vers)) aretes.push({ de, sortie, vers, entree });
  };
  voix.forEach(({ role, sorte }) => {
    const s = SORTES[sorte];
    const cle = (sous: string) => (sous ? `${role}.${sous}` : role);
    for (const h of s.harmonie) relier("harmonie", 0, cle(h.vers), h.entree);
    for (const m of s.matrice) relier("matrice", 0, cle(m.vers), m.entree);
    for (const c of s.cables) relier(cle(c.de), c.sortie, cle(c.vers), c.entree);
    // UNE VOIX AU SYNTHÉ prolonge sa chaîne par son groove et son synthé ; les autres vont au mélangeur MIDI.
    const chaine = [...s.chaine, NOEUD_DE_PLACE.sous, ...(auSynthe(role) ? NOEUDS_DU_SYNTHE.map((n) => n.sous) : [])].map(cle).filter((c) => poses.has(c));
    for (let j = 1; j < chaine.length; j++) relier(chaine[j - 1], 0, chaine[j], 0);
    if (!auSynthe(role)) relier(chaine[chaine.length - 1], 0, "melange", parMidi.findIndex((v) => v.role === role));
  });
  relier("melange", 0, "groove", 0);
  const reprises: RepriseBatie[] = [];
  if (surSons.length === 0) {
    relier("groove", 0, "ecoute", 0);
    relier("ecoute", 0, "mix", 0);
  } else {
    // LE RÉPARTITEUR A QUATRE SORTIES AVANT LE RESTE : trois parties, puis la batterie.
    relier("groove", 0, "repartition", 0);
    relier("repartition", SONS_MAX + 1, "ecoute", 0);
    relier("ecoute", 0, "mix", 0);
    for (const s of surSons) {
      relier("repartition", s.son - 1, `${s.role}.sampler`, 0);
      relier(`${s.role}.banque`, 0, `${s.role}.sampler`, 1);
      // LE MÉLANGEUR AUDIO A UNE ENTRÉE DYNAMIQUE : toutes ses pistes arrivent sur in:0.
      relier(`${s.role}.sampler`, 0, "mix", 0);
      reprises.push({ entreeDuDemandeur: s.son, vers: `${s.role}.banque`, entree: 0 });
    }
  }
  // LE MÉLANGEUR AUDIO A UNE ENTRÉE DYNAMIQUE : chaque synthé y arrive sur in:0, comme chaque sampler.
  for (const s of synthes) relier(`${s.role}.synthe`, 0, "mix", 0);
  // LA CHAÎNE DE FIN suit le dernier nœud audio, le mélangeur audio quand il est posé, sinon la seule
  // source, le point d'écoute ou un synthé ; la sortie, posée quand des voix jouent un son ou au synthé,
  // vient après elle.
  const fin = [poses.has("mix") ? "mix" : sources[0], ...CHAINE_DE_FIN.map((n) => n.cle), "sortie"].filter((c) => poses.has(c));
  for (let j = 1; j < fin.length; j++) relier(fin[j - 1], 0, fin[j], 0);

  const note: NoeudBati = {
    cle: "note", ficheId: "comment", parametres: {}, position: { x: 0, y: 0 },
    nom: `COMPOSÉ À LA SOUNDHELIX\n\n« ${phrase} »\n\nVoix : ${voix.map((v) => v.role).join(", ")}.`,
    nomEn: `COMPOSED IN THE SOUNDHELIX WAY\n\n« ${phrase} »\n\nVoices: ${voix.map((v) => v.role).join(", ")}.`,
  };
  const deduits = noeuds.flatMap((nd) => Object.entries(nd.parametres)
    .filter(([nom, v]) => ecritsTels.get(nd.cle)?.[nom] !== v)
    .map(([reglage, valeur]) => ({ cle: nd.cle, reglage, valeur })));
  const tous = disposer([note, ...noeuds], voix.map((v) => v.role));
  return { noeuds: tous, aretes, reprises, ecarts, deduits, voix, transposition, sons: surSons, sonsAbsents: absents, synthes };
}

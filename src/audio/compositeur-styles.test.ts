// audio/compositeur-styles.test.ts — Les fichiers de styles se lisent : leurs champs sont des valeurs
// que le compositeur connaît, leurs banques se tirent, et leurs motifs se jouent sans faute de nœud.
//
// LOT L1 DU PLAN DU 2026-11-29 (« Composer par styles »), décision 8 de Fabien : un fichier JSON par
// style, tenu par un garde. UN MOTIF SE LIT PAR SON VRAI NŒUD : chaque style est joué à chacun des
// quatre niveaux de rythme, toutes ses voix à la fois, et un motif illisible fait rendre une erreur au
// nœud qui le lit. Un lecteur recopié ici serait un second lecteur, qui vieillirait sans le dire.

import { parseMidi } from "midi-file";
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, composer, reglagesDuStyle } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange, notesDuRole } from "./compositeur-jeu";
import { SORTES } from "./compositeur-roles";
import {
  type Banque, COMMUNS, GROOVES, MESURES, MODES, NIVEAUX_HARMONIE, NIVEAUX_RYTHME, PRESENCES, ROLES, type Role, STYLES,
} from "./compositeur-styles";
import { calculerHarmonie, tirerMotifAccords } from "./soundhelix-harmonie";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

/** Les kits que « Batterie à motifs » offre, lus sur sa fiche. */
const KITS = (fiches.get("batterie-motifs")?.parametres as ParametreDef[] | undefined)?.find((p) => p.nom === "Kit")?.optionIds ?? [];

/** Chaque motif d'une banque tiré seul sur trois graines, puis posé sur 64 mesures : une faute lève. */
function tirerChaqueMotif(b: Banque) {
  const tables = b.tables.map((t) => t.split(",").map((a) => a.trim()));
  for (const motif of b.motifs) {
    for (const graine of [1, 2, 3]) {
      const t = tirerMotifAccords([motif], tables, 3, creerAleatoire(graine));
      calculerHarmonie({ motif: t.motif, ticsParTemps: 4, tics: 64 * 16, registre: 3, rapprocher: true });
    }
  }
}

describe("les fichiers de styles", () => {
  it("chaque style a un identifiant à lui, et des valeurs que le compositeur connaît", () => {
    expect(new Set(STYLES.map((s) => s.id)).size).toBe(STYLES.length);
    for (const s of STYLES) {
      expect(Object.keys(MESURES), s.id).toContain(s.mesure);
      expect(Object.keys(GROOVES), s.id).toContain(s.groove);
      expect(MODES, s.id).toContain(s.mode);
      expect(40 <= s.tempo.min && s.tempo.min <= s.tempo.defaut && s.tempo.defaut <= s.tempo.max && s.tempo.max <= 240, s.id).toBe(true);
      expect(s.harmonie[s.mode], `${s.id} : aucune banque dans son propre mode`).toBeDefined();
      for (const [mode, niveaux] of Object.entries(s.harmonie)) {
        expect(MODES, s.id).toContain(mode);
        for (const n of Object.keys(niveaux ?? {})) expect(NIVEAUX_HARMONIE, `${s.id} ${mode}`).toContain(n);
      }
      for (const [role, v] of Object.entries(s.voix)) {
        expect(ROLES, s.id).toContain(role);
        expect(PRESENCES, `${s.id} ${role}`).toContain(v!.presence);
        // L'INSTRUMENT DE LA BATTERIE EST UN KIT depuis le lot L2 : un programme de la banque 128 que
        // « Batterie à motifs » offre. Celui des percussions est la hauteur d'une frappe General MIDI.
        if (v!.instrument !== undefined && role === "batterie") expect(KITS, `${s.id} : kit ${v!.instrument}`).toContain(String(v!.instrument));
        const borne = role === "percussions" ? [27, 87] : [0, 127];
        if (v!.instrument !== undefined && role !== "batterie") expect(v!.instrument >= borne[0] && v!.instrument <= borne[1], `${s.id} ${role} : instrument ${v!.instrument}`).toBe(true);
        if (v!.octave !== undefined) expect(Math.abs(v!.octave) <= 2 && Number.isInteger(v!.octave), `${s.id} ${role}`).toBe(true);
        for (const n of Object.keys(v!.rythmes ?? {})) expect(NIVEAUX_RYTHME, `${s.id} ${role}`).toContain(n);
      }
    }
  });

  it("les rôles communs ont une sorte que le constructeur câble, et les banques communes couvrent chaque mode à chaque niveau", () => {
    for (const role of ROLES) expect(Object.keys(SORTES), role).toContain(COMMUNS.roles[role].sorte);
    for (const mode of MODES) for (const n of NIVEAUX_HARMONIE) expect(COMMUNS.harmonies[mode]?.[n]?.motifs.length, `${mode} ${n}`).toBeGreaterThan(0);
  });

  it("chaque banque se tire, motif par motif, celles des styles comme les communes", () => {
    for (const s of STYLES) for (const niveaux of Object.values(s.harmonie)) for (const b of Object.values(niveaux ?? {})) tirerChaqueMotif(b!);
    for (const mode of MODES) for (const n of NIVEAUX_HARMONIE) tirerChaqueMotif(COMMUNS.harmonies[mode][n]);
  });
});

describe("chaque style se joue à chaque niveau de rythme", () => {
  for (const s of STYLES) {
    for (const niveau of NIVEAUX_RYTHME) {
      it(`${s.id}, rythme ${niveau} : aucun nœud en faute, chaque voix présente joue`, async () => {
        const base = reglagesDuStyle(s.id, 3);
        const r: ReglagesComposition = { ...base, voix: Object.fromEntries(ROLES.map((role) => [role, { ...base.voix[role], rythme: niveau }])) as ReglagesComposition["voix"] };
        const c = composer(r);
        const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
        expect(g.ecarts).toEqual([]);
        const jeu = await jouerJusquAuMelange(g, fiches);
        expect(jeu.fautes).toEqual([]);
        for (const { role } of g.voix) expect((await notesDuRole(jeu, g, role)).length, `${s.id} ${niveau} : « ${role} » ne joue rien`).toBeGreaterThan(0);
      }, 120_000);
    }
  }
});

// LA MATRICE DE CHAQUE STYLE SE TROUVE, à ses réglages par défaut, sur quarante graines (lot L3, 2026-11-29).
// Le rock et la valse tombaient sur 11 et 7 graines sur 40, une voix discrète dans un petit ensemble :
// « Voix actives min » vaut 3, et la recherche exacte ne trouvait aucune matrice. Leurs présences ont
// été changées sur cette mesure ; ce cas la refait pour chaque style neuf.
describe("chaque style trouve sa matrice sur quarante graines", () => {
  for (const s of STYLES) {
    it(`${s.id} : aucun nœud en faute, de la graine 1 à 40`, async () => {
      const fautives: string[] = [];
      for (let graine = 1; graine <= 40; graine++) {
        const c = composer(reglagesDuStyle(s.id, graine));
        const jeu = await jouerJusquAuMelange(batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe }), fiches);
        if (jeu.fautes.length > 0) fautives.push(`graine ${graine} : ${jeu.fautes.map((f) => f.cle).join(", ")}`);
      }
      expect(fautives).toEqual([]);
    }, 300_000);
  }
});

// CHAQUE STYLE ÉCRIT CHAQUE VOIX, celles qu'il tait comprises (décision de Fabien du 2026-11-29) : posée à
// la main, une voix que le style tait jouait le motif par défaut de son nœud, et son « Rythme » était sans effet.
// « Sobre » et « Régulier » diffèrent : le croisement n'essaie que les deux premières valeurs d'un réglage.
describe("chaque style écrit ses huit voix", () => {
  it("un instrument, et des rythmes dont le sobre n'est pas le régulier", () => {
    const fautes: string[] = [];
    for (const s of STYLES) for (const role of ROLES) {
      const v = s.voix[role];
      if (v?.instrument === undefined) fautes.push(`${s.id} ${role} : sans instrument`);
      const [sobre, regulier] = [v?.rythmes?.sobre, v?.rythmes?.regulier];
      if (sobre === undefined || regulier === undefined) fautes.push(`${s.id} ${role} : sans rythme sobre ou régulier`);
      else if (JSON.stringify(sobre) === JSON.stringify(regulier)) fautes.push(`${s.id} ${role} : le sobre est le régulier`);
    }
    expect(fautes).toEqual([]);
  });
  for (const s of STYLES) {
    it(`${s.id}, ses huit voix posées : aucun écart, aucun nœud en faute, chaque voix joue`, async () => {
      const base = reglagesDuStyle(s.id, 3);
      const r: ReglagesComposition = { ...base, voix: Object.fromEntries(ROLES.map((role) => [role, { ...base.voix[role], presence: "presente" }])) as ReglagesComposition["voix"] };
      const c = composer(r);
      const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
      expect([...c.ecarts, ...g.ecarts]).toEqual([]);
      const jeu = await jouerJusquAuMelange(g, fiches);
      expect(jeu.fautes).toEqual([]);
      expect(g.voix.map((v) => v.role)).toEqual([...ROLES]);
      for (const role of ROLES) {
        // UNE VOIX `muette` PEUT SE TAIRE TOUT LE MORCEAU : c'est ce que dit sa contrainte, comme au garde de la matrice.
        if (/\bmuette\b/.test(s.voix[role]?.contraintes ?? COMMUNS.roles[role].contraintes)) continue;
        expect((await notesDuRole(jeu, g, role)).length, `${s.id} : « ${role} » ne joue rien`).toBeGreaterThan(0);
      }
    }, 120_000);
  }
});

// LES MESURES QU'UN STYLE ACCEPTE (réponse de Fabien du 2026-11-29). Un motif se compte en tics sur la grille
// de la mesure : une voix écrite en motifs se réécrit donc dans chaque variante, et seule une voix réglée sans
// motif, la nappe ou le contrechant, garde ceux du style.
// L'INSTRUMENT S'ÉCRIT DANS LE FICHIER DE LA VOIX (relevé le 2026-11-30, sur le rapport de Fabien) : le
// constructeur laissait « Instrument » en texte, `paramNombre` le lisait au défaut, et toutes les voix
// jouaient le piano. Le garde du lot des instruments ne lisait que la Lecture, la demande ; celui-ci lit
// le programme dans le MIDI que la voix rend.
describe("chaque voix à hauteur joue l'instrument de son style, ou celui qu'on choisit", () => {
  const programmes = async (v: unknown) => (v instanceof File
    ? parseMidi(new Uint8Array(await v.arrayBuffer())).tracks.flat()
      .flatMap((e) => (e.type === "programChange" ? [e.programNumber] : []))
    : []);
  for (const s of STYLES) {
    it(`${s.id} : le programme de chaque voix est dans son fichier MIDI`, async () => {
      const base = reglagesDuStyle(s.id, 7);
      // La mélodie reçoit un instrument choisi, la flûte 73 : celui de l'inspecteur, et non celui du style.
      const r: ReglagesComposition = { ...base, voix: { ...base.voix, melodie: { ...base.voix.melodie, instrument: 73 } } };
      const c = composer(r);
      const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
      const jeu = await jouerJusquAuMelange(g, fiches);
      const roles = g.voix.map((v) => v.role).filter((role) => role !== "batterie" && role !== "percussions");
      expect(roles.length, s.id).toBeGreaterThan(1);
      for (const role of roles) {
        const attendu = role === "melodie" ? 73 : Number(s.voix[role as Role]!.instrument);
        expect(await programmes(jeu.valeurs.get(role)?.[0]), `${s.id} « ${role} »`).toEqual(attendu > 0 ? [attendu] : []);
      }
    }, 120_000);
  }
});

describe("les mesures qu'un style accepte", () => {
  const variantes = STYLES.flatMap((s) => Object.entries(s.mesures ?? {}).map(([m, v]) => ({ s, m: m as keyof typeof MESURES, v: v! })));
  it("une autre mesure que celle du style, connue, où chaque voix en motifs est réécrite", () => {
    expect(variantes.length).toBeGreaterThan(0);
    const fautes: string[] = [];
    for (const { s, m, v } of variantes) {
      if (!(m in MESURES) || m === s.mesure) fautes.push(`${s.id} ${m} : mesure inconnue ou la sienne`);
      for (const role of ROLES) {
        const enMotifs = Object.values(s.voix[role]?.rythmes ?? {}).some((x) => typeof x === "string");
        const r = v.voix[role]?.rythmes;
        if (enMotifs && (r?.sobre === undefined || r.regulier === undefined)) fautes.push(`${s.id} ${m} ${role} : non réécrite`);
        else if (r && JSON.stringify(r.sobre) === JSON.stringify(r.regulier)) fautes.push(`${s.id} ${m} ${role} : le sobre est le régulier`);
      }
    }
    expect(fautes).toEqual([]);
  });
  for (const { s, m } of variantes) {
    for (const niveau of NIVEAUX_RYTHME) {
      it(`${s.id} en ${m}, rythme ${niveau} : la mesure tenue, aucun nœud en faute, chaque voix présente joue`, async () => {
        const base = reglagesDuStyle(s.id, 3);
        const r: ReglagesComposition = { ...base, mesure: m, voix: Object.fromEntries(ROLES.map((role) => [role, { ...base.voix[role], rythme: niveau }])) as ReglagesComposition["voix"] };
        const c = composer(r);
        const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
        // COMME AU GARDE DES NIVEAUX : un niveau qu'une voix n'écrit pas prend le plus proche, et le dit, la
        // nappe n'ayant pas de syncope ; seuls un refus de la mesure et un écart du graphe sont des fautes.
        expect(c.ecarts.filter((e) => e.fr.includes("pas de motifs en"))).toEqual([]);
        expect(g.ecarts).toEqual([]);
        expect(c.lecture.affectations.find((a) => a.cible === "harmonie" && a.reglage === "Tics par temps")?.valeur).toBe(MESURES[m].tics);
        const jeu = await jouerJusquAuMelange(g, fiches);
        expect(jeu.fautes).toEqual([]);
        for (const { role } of g.voix) expect((await notesDuRole(jeu, g, role)).length, `${s.id} ${m} ${niveau} : « ${role} » ne joue rien`).toBeGreaterThan(0);
      }, 120_000);
    }
  }
});

// audio/compositeur-salle.test.ts — La salle que le compositeur pose sur ses nœuds de rendu.
//
// LOT 5 DU PLAN DU MÉLANGEUR MIDI, sur la décision 2 de Fabien du 2026-12-03 (« Option B ») : la salle se
// règle sur chaque nœud qui rend le son, et chaque style donne la même à tous ses rendus. `communs.json`
// la porte, un style la corrige. CE QUE CE FICHIER GARDE :
// - dans les vingt styles, avec leurs voix et avec toutes les voix, chaque nœud de rendu porte la salle
//   commune, et aucun ne reçoit d'envoi : ni sa « Réverbe », ni les « Réverbe k » du mélangeur MIDI ;
// - un nœud de rendu se reconnaît à sa forme, un réglage « Taille de la salle », non à son nom ;
// - la salle d'un style corrige la commune, sur tous ses rendus à la fois ;
// - sans point d'écoute, quand toutes les voix jouent au synthé, la salle ne fait aucun écart ;
// - le synthé et la batterie d'une techno composée rendent, salle posée, le son d'avant au bit près.
// `salle-des-synthes.test.ts` tient la salle elle-même : sans envoi, elle ne tourne pas.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, type GrapheBati, type NoeudBati, batirGraphe } from "./compositeur-graphe";
import { type ReglagesVoix, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { COMMUNS, ROLES, type Role, STYLES, styleDe } from "./compositeur-styles";
import { lancerFiche, type FicheLancable } from "./lancer-fiche";

const fiches = new Map((toutesLesFiches as unknown as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

type Voix = Partial<Record<Role, Partial<ReglagesVoix>>>;
const batir = (style: string, voix: Voix = {}, sons: number[] = []): GrapheBati => {
  const c = composer(retoucher(reglagesDuStyle(style, 7), {}, voix));
  return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, sons, { graineDe: c.graineDe });
};
const TOUTES = Object.fromEntries(ROLES.map((r) => [r, { presence: "presente" }])) as Voix;

/** UN NŒUD DE RENDU se reconnaît à sa forme : sa fiche a une salle. */
const rendus = (g: GrapheBati): NoeudBati[] =>
  g.noeuds.filter((n) => (CATALOGUE.parametres(n.ficheId) ?? []).some((p) => p.nom === "Taille de la salle"));

/** Ce que chaque nœud de rendu doit porter : la salle commune, corrigée par le style. */
const salleDe = (style: string): Record<string, number> => ({ ...COMMUNS.salle, ...styleDe(style)?.salle });

function verifier(g: GrapheBati, style: string, cas: string): void {
  const salle = salleDe(style);
  expect(Object.keys(salle).sort(), "la salle commune").toEqual(["Durée de la réverbe", "Taille de la salle"]);
  expect(rendus(g).length, `${cas} : aucun nœud de rendu`).toBeGreaterThan(0);
  for (const n of rendus(g)) {
    for (const [nom, valeur] of Object.entries(salle)) expect(n.parametres[nom], `${cas} ${n.cle} « ${nom} »`).toBe(valeur);
    // AUCUN ENVOI : les morceaux ne changent pas d'un bit.
    expect(n.parametres["Réverbe"] ?? 0, `${cas} ${n.cle} « Réverbe »`).toBe(0);
  }
  const melange = g.noeuds.find((n) => n.ficheId === "melangeur-midi");
  for (const [nom, valeur] of Object.entries(melange?.parametres ?? {})) {
    if (/^Réverbe \d+$/.test(nom)) expect(valeur, `${cas} melange « ${nom} »`).toBe(0);
  }
  expect(g.ecarts.filter((e) => /salle|réverbe/i.test(e.fr)), `${cas} : écarts`).toEqual([]);
}

describe("la salle des nœuds de rendu du compositeur", () => {
  for (const s of STYLES) {
    it(`${s.id} : la même salle sur chaque rendu, sans envoi`, () => {
      verifier(batir(s.id), s.id, `${s.id} (ses voix)`);
      verifier(batir(s.id, TOUTES), s.id, `${s.id} (toutes)`);
    });
  }

  it("LE POINT D'ÉCOUTE ET CHAQUE SYNTHÉ la portent : ceux de la techno sont de trois fiches", () => {
    const g = batir("techno", { ...TOUTES, melodie: { presence: "presente", instrument: "synthe-lead" } });
    const fiches = new Set(rendus(g).map((n) => n.ficheId));
    expect([...fiches].sort()).toEqual(["batterie-synthetisee", "point-ecoute-midi", "synthe-soustractif"]);
    expect(rendus(g).map((n) => n.cle)).toEqual(expect.arrayContaining(["ecoute", "melodie.synthe", "batterie.synthe"]));
  });

  it("TOUTES LES VOIX AU SYNTHÉ, sans point d'écoute : chaque synthé porte la salle, sans écart", () => {
    const voix: Voix = Object.fromEntries(ROLES.map((r) => [r, { presence: "absente" }]));
    Object.assign(voix, {
      melodie: { presence: "presente", instrument: "synthe-lead" }, basse: { presence: "presente", instrument: "synthe-basse" },
      batterie: { presence: "presente", instrument: "synthetisee-909" },
    });
    const g = batir("techno", voix);
    expect(g.noeuds.some((n) => n.cle === "ecoute"), "le point d'écoute est posé").toBe(false);
    expect(rendus(g).map((n) => n.cle).sort()).toEqual(["basse.synthe", "batterie.synthe", "melodie.synthe"]);
    verifier(g, "techno", "techno au synthé");
  });

  it("UNE VOIX SUR UN SON n'a pas de salle : son sampler n'en a pas, et rien ne s'y écrit", () => {
    const g = batir("tango", { ...TOUTES, melodie: { presence: "presente", instrument: "son1" } }, [1]);
    const sampler = g.noeuds.find((n) => n.cle === "melodie.sampler");
    expect(sampler, "le sampler de la mélodie").toBeDefined();
    expect(Object.keys(sampler!.parametres).filter((nom) => /salle|réverbe/i.test(nom))).toEqual([]);
    verifier(g, "tango", "tango sur un son");
  });

  it("LA SALLE D'UN STYLE CORRIGE LA COMMUNE, sur tous ses rendus à la fois", () => {
    const ambient = styleDe("ambient")! as { salle?: Record<string, number> };
    const avant = ambient.salle;
    ambient.salle = { "Durée de la réverbe": 4.5 };
    try {
      const g = batir("ambient", TOUTES);
      expect(rendus(g).length).toBeGreaterThan(1);
      for (const n of rendus(g)) {
        expect(n.parametres["Durée de la réverbe"], n.cle).toBe(4.5);
        expect(n.parametres["Taille de la salle"], n.cle).toBe(COMMUNS.salle["Taille de la salle"]);
      }
      // UN AUTRE STYLE GARDE LA COMMUNE.
      for (const n of rendus(batir("techno"))) expect(n.parametres["Durée de la réverbe"], n.cle).toBe(COMMUNS.salle["Durée de la réverbe"]);
    } finally {
      ambient.salle = avant;
    }
  });
});

/** Un fichier de format 0 : des notes sur un canal, à 120 à la noire et 480 par noire. */
function fichier(canal: number, hauteurs: readonly number[]): File {
  const piste: unknown[] = [];
  for (const h of hauteurs) {
    piste.push({ deltaTime: 0, type: "noteOn", channel: canal, noteNumber: h, velocity: 100 });
    piste.push({ deltaTime: 240, type: "noteOff", channel: canal, noteNumber: h, velocity: 0 });
  }
  piste.push({ deltaTime: 0, type: "endOfTrack", meta: true });
  return new File([new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never))], "essai.mid");
}

const identiques = (a: AudioBuffer, b: AudioBuffer) =>
  a.length === b.length && [0, 1].every((c) => a.getChannelData(c).every((v, i) => v === b.getChannelData(c)[i]));

describe("le son d'une techno composée, salle posée", () => {
  const g = batir("techno", { ...TOUTES, melodie: { presence: "presente", instrument: "synthe-lead" } });
  for (const [cle, midi] of [["melodie.synthe", fichier(0, [60, 64, 67, 72])], ["batterie.synthe", fichier(9, [36, 38, 42, 36])]] as const) {
    it(`${cle} rend le son d'avant, au bit près`, async () => {
      const n = g.noeuds.find((x) => x.cle === cle)!;
      const fiche = fiches.get(n.ficheId) as unknown as FicheLancable;
      const sans = Object.fromEntries(Object.entries(n.parametres).filter(([nom]) => !(nom in COMMUNS.salle)));
      const avec = await lancerFiche(fiche, n.parametres, { entrees: [midi] });
      const avant = await lancerFiche(fiche, sans, { entrees: [midi] });
      expect(avec.erreurRendue, avec.message).toBeFalsy();
      expect(identiques(avec.valeurs[0] as AudioBuffer, avant.valeurs[0] as AudioBuffer)).toBe(true);
    }, 60_000);
  }
});

// src/plugins/dcw-rendu.test.ts — La correction DCW des rendus, de la case au plan écrit.
//
// LE RÉGLAGE AJOUTE TROIS CHAMPS À UNE REQUÊTE, ET IL N'EN AJOUTE AUCUN TANT QU'IL EST DÉCOCHÉ. C'est
// sa seule promesse envers les graphes déjà enregistrés : aucun ne porte la clé, et chacun doit
// rendre ce qu'il rendait. La page tait donc la case décochée, et le processus principal n'écrit
// les champs du moteur que sur un `true` (`electron/acestep-plan.cjs`, `DCW_OFFICIEL`).
//
// QUATRE RENDUS L'OFFRENT, ET PAS LE CINQUIÈME, par décision du propriétaire du 2026-12-07 :
// « Accompagner une voix » étale la liste partagée des réglages de rendu, et la correction en est
// tenue à l'écart pour cette raison. Les cas ci-dessous cherchent les rendus par la FORME, ceux qui
// choisissent leur débruiteur, et non par une liste de noms.
import "node-web-audio-api/polyfill.js";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { dcwDe, MODELES_RENDU, PARAMETRES_RENDU, PARAMETRE_DCW } from "./chanson-aides";
import { toutesLesFiches } from "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";

const { MODELES, DCW_OFFICIEL, appliquerTache } =
  createRequire(import.meta.url)("../../electron/acestep-plan.cjs") as {
    MODELES: Record<string, string>;
    DCW_OFFICIEL: { dcw_mode: string; dcw_scaler: number; dcw_high_scaler: number };
    appliquerTache: (plan: unknown, options?: Record<string, unknown>) => { ok: boolean; plan?: Record<string, unknown> };
  };

type Fiche = {
  id: string; notice?: string; noticeEn?: string;
  parametres?: { nom: string; nomEn?: string; type?: string; defaut?: unknown; doc?: string; docEn?: string }[];
};
const fiches = toutesLesFiches as unknown as Fiche[];
const NOM = PARAMETRE_DCW.nom;
const porte = (f: Fiche, nom: string) => f.parametres?.some((p) => p.nom === nom) ?? false;
/** Tout champ qui règle la correction DCW, cherché par sa FORME, dans une requête comme dans des options. */
const champsDcw = (objet: Record<string, unknown> = {}) => Object.keys(objet).filter((c) => c.startsWith("dcw")).sort();

describe("dcwDe", () => {
  // Un faux contexte réduit au seul lecteur que l'aide emploie : l'aide exige un contexte de fiche
  // qui déclare « Correction DCW », ce que le compilateur vérifie sur les vraies fiches.
  const ctx = (valeur: number) => ({ paramNombre: () => valeur }) as never;

  it("DÉCOCHÉE, NE TRANSMET RIEN : la requête reste celle d'avant le réglage", () => {
    for (const valeur of [0, 0.4, -1, Number.NaN]) expect(dcwDe(ctx(valeur)), String(valeur)).toEqual({});
  });

  it("cochée, transmet le seul oui que le processus principal reconnaît", () => {
    expect(dcwDe(ctx(1))).toEqual({ dcw: true });
  });
});

/**
 * Les rendus qui choisissent leur débruiteur, relevés par la FORME et non par une liste : « Modèle »
 * et « Guidage » ensemble. « Modèle » seul désigne aussi des composants sans rapport, un séparateur
 * de sources par exemple.
 */
const aChoixDeModele = fiches.filter((f) => porte(f, "Modèle") && porte(f, "Guidage"));

describe("le réglage, rendu par rendu", () => {
  it("ils sont quatre à choisir leur débruiteur", () => {
    expect(aChoixDeModele.map((f) => f.id).sort()).toEqual(
      ["prolonger-chanson", "rendre-chanson", "reprendre-chanson", "retoucher-chanson"]);
  });

  it("CES QUATRE-LÀ L'OFFRENT, ET AUCUN AUTRE COMPOSANT", () => {
    expect(fiches.filter((f) => porte(f, NOM)).map((f) => f.id).sort()).toEqual(aChoixDeModele.map((f) => f.id).sort());
    // LA RAISON DE STRUCTURE : « Accompagner une voix » étale cette liste. Un réglage qu'on y
    // verserait lui arriverait sans que rien, sur sa fiche, ne le dise.
    // Le compilateur le sait déjà par les noms de la liste ; le cas le dit pour qui lit le relevé.
    expect((PARAMETRES_RENDU as readonly { nom: string }[]).some((p) => p.nom === NOM),
      "la liste partagée ne porte pas la correction").toBe(false);
    expect(porte(fiches.find((f) => f.id === "accompagner-voix")!, NOM)).toBe(false);
  });

  it("C'EST UNE CASE, DÉCOCHÉE PAR DÉFAUT, sur les quatre", () => {
    for (const f of aChoixDeModele) {
      const p = f.parametres?.find((q) => q.nom === NOM);
      expect([p?.type, p?.defaut, p?.nomEn], f.id).toEqual(["case", 0, "DCW correction"]);
    }
  });

  it("LA NOTICE ET L'INFOBULLE DISENT LES VALEURS DE LA TABLE, dans les deux langues", () => {
    // LA PAGE NE PORTE PAS CES TROIS VALEURS : elles sont dans `DCW_OFFICIEL`, au processus
    // principal. Sans cet appariement, la table changerait et la notice annoncerait l'ancienne.
    const virgule = (n: number) => String(n).replace(".", ",");
    const fr = [DCW_OFFICIEL.dcw_mode, virgule(DCW_OFFICIEL.dcw_scaler), virgule(DCW_OFFICIEL.dcw_high_scaler)];
    const en = [DCW_OFFICIEL.dcw_mode, String(DCW_OFFICIEL.dcw_scaler), String(DCW_OFFICIEL.dcw_high_scaler)];
    expect([fr, en]).toEqual([["double", "0,05", "0,02"], ["double", "0.05", "0.02"]]);
    // LE PARAGRAPHE DE LA CORRECTION SEUL, et non la notice entière : un nombre de la table qui se
    // trouverait ailleurs dans la notice ne doit pas faire passer le cas.
    const paragraphe = (texte: string | undefined, nom: string) =>
      (texte ?? "").split("\n\n").find((p) => p.startsWith(`« ${nom} »`)) ?? "";

    let eprouves = 0;
    for (const f of aChoixDeModele) {
      const p = f.parametres?.find((q) => q.nom === NOM);
      const textes: [string, string | undefined, string[]][] = [
        ["infobulle", p?.doc, fr], ["infobulle anglaise", p?.docEn, en],
        ["notice", paragraphe(f.notice, NOM), fr], ["notice anglaise", paragraphe(f.noticeEn, "DCW correction"), en],
      ];
      for (const [quoi, texte, valeurs] of textes) {
        for (const valeur of valeurs) expect(texte, `${f.id}, ${quoi}`).toContain(valeur);
        eprouves++;
      }
    }
    expect(eprouves, "quatre textes sur quatre rendus").toBe(16);
  });
});

// LES DEUX MOITIÉS ENSEMBLE, parce que chacune prise seule est juste sans que le tout le soit : elles
// ne se tiennent que par le nom d'un champ, `dcw`, et par la valeur `true`. Le pont factice fait ce
// que fait `rendre` dans `electron/acestep.cjs` : il lit le plan reçu et le passe à `appliquerTache`
// avec les options telles que la page les envoie.
describe("de la case au plan écrit", () => {
  const recus: Record<string, unknown>[] = [];
  const ecrits: (Record<string, unknown> | undefined)[] = [];
  const pont = {
    acestepRendre: async (o: Record<string, unknown>) => {
      recus.push(o);
      ecrits.push(appliquerTache(JSON.parse(String(o.plan)), o).plan);
      return { ok: false, journal: "pont factice" };
    },
  };
  const global = globalThis as unknown as { api?: unknown };
  beforeAll(() => { global.api = pont; });
  afterAll(() => { delete global.api; });
  afterEach(() => { recus.length = 0; ecrits.length = 0; });

  const plan = JSON.stringify({ caption: "une ballade", duration: 4 });
  const audio = () => new AudioBuffer({ length: 4800, numberOfChannels: 1, sampleRate: 48000 });
  const lancer = (id: string, reglages: Record<string, number | string>) =>
    (toutesLesFiches.find((f) => f.id === id) as unknown as { executer: (ctx: unknown) => Promise<unknown> })
      .executer(ctxDEssai([plan, id === "rendre-chanson" ? null : audio()], reglages));
  const RENDUS = aChoixDeModele.map((f) => f.id);

  it("DÉCOCHÉE, OU ABSENTE D'UN GRAPHE D'AVANT : ni la page ni le plan ne portent un champ de la correction", async () => {
    for (const id of RENDUS) {
      for (const m of MODELES_RENDU) {
        const deuxFormes: Record<string, number | string>[] = [{ "Modèle": m.id }, { "Modèle": m.id, [NOM]: 0 }];
        for (const reglages of deuxFormes) {
          await lancer(id, reglages);
          expect(ecrits.at(-1)?.synth_model, `${id} sur « ${m.id} »`).toBe(MODELES[m.id]);
          expect(champsDcw(recus.at(-1)), `${id} sur « ${m.id} », options`).toEqual([]);
          expect(champsDcw(ecrits.at(-1)), `${id} sur « ${m.id} », plan`).toEqual([]);
        }
      }
    }
    expect(ecrits.length, "quatre rendus, deux débruiteurs, la clé absente puis à zéro").toBe(16);
  });

  it("COCHÉE, chaque rendu écrit les trois champs, sur « Rapide » comme sur « Base »", async () => {
    for (const id of RENDUS) {
      for (const m of MODELES_RENDU) {
        await lancer(id, { "Modèle": m.id, [NOM]: 1 });
        expect(ecrits.at(-1)?.synth_model, `${id} sur « ${m.id} »`).toBe(MODELES[m.id]);
        expect(ecrits.at(-1), `${id} sur « ${m.id} »`).toMatchObject(DCW_OFFICIEL);
      }
    }
    expect(ecrits.length, "quatre rendus, deux débruiteurs").toBe(8);
  });

  it("LA CASE NE CHANGE QUE SES TROIS CHAMPS : le reste du plan écrit est le même, cochée ou non", async () => {
    for (const id of RENDUS) {
      await lancer(id, { "Modèle": "rapide", [NOM]: 0 });
      await lancer(id, { "Modèle": "rapide", [NOM]: 1 });
      const [sans, avec] = [ecrits.at(-2) ?? {}, ecrits.at(-1) ?? {}];
      expect(Object.fromEntries(Object.entries(avec).filter(([champ]) => !champ.startsWith("dcw"))), id).toEqual(sans);
    }
  });

  it("« Accompagner une voix » ne l'offre pas : la clé posée dans un graphe n'y écrit rien", async () => {
    await lancer("accompagner-voix", { [NOM]: 1 });
    expect(ecrits.at(-1)?.synth_model).toBe(MODELES.base);
    expect(champsDcw(recus.at(-1))).toEqual([]);
    expect(champsDcw(ecrits.at(-1))).toEqual([]);
  });
});

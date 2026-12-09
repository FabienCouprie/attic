// src/plugins/guidage-rendu.test.ts — Le guidage du rendu, et le doublon qu'il a failli créer.
//
// LE RÉGLAGE AJOUTE UN CHAMP À UNE REQUÊTE, et c'est ce qui le rend délicat : une valeur de zéro
// transmise ne serait pas « la valeur du modèle », le moteur la lit comme 1,0 pour tous. Le zéro
// doit donc laisser le champ ABSENT de ce que la page envoie, et c'est le processus principal qui
// pose alors le guidage du débruiteur retenu (`electron/acestep-plan.cjs`).
//
// ET IL A FAILLI EN EXISTER DEUX. « Accompagner une voix » déclarait son propre « Guidage » avant
// que la liste partagée en porte un ; les ajouter l'un et l'autre aurait donné deux réglages de
// même nom sur un même composant, dont un seul aurait été lu. Le second cas ci-dessous cherche
// cette forme sur TOUS les composants, et non sur celui-là.
import "node-web-audio-api/polyfill.js";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { guidageDe, MODELES_RENDU, PARAMETRES_RENDU } from "./chanson-aides";
import { toutesLesFiches } from "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";

const { MODELES, GUIDAGE_DU_MODELE, appliquerTache } =
  createRequire(import.meta.url)("../../electron/acestep-plan.cjs") as {
    MODELES: Record<string, string>;
    GUIDAGE_DU_MODELE: Record<string, number>;
    appliquerTache: (plan: unknown, options?: Record<string, unknown>) => { ok: boolean; plan?: Record<string, unknown> };
  };

describe("guidageDe", () => {
  // Un faux contexte réduit au seul lecteur que l'aide emploie : l'aide exige un contexte de fiche
  // qui déclare « Guidage », ce que le compilateur vérifie sur les vraies fiches.
  const ctx = (valeur: number) => ({ paramNombre: () => valeur }) as never;

  it("ZÉRO NE TRANSMET RIEN : le processus principal pose alors le guidage du modèle", () => {
    expect(guidageDe(ctx(0))).toEqual({});
  });

  it("une valeur négative ou non finie ne transmet rien non plus", () => {
    expect(guidageDe(ctx(-1))).toEqual({});
    expect(guidageDe(ctx(Number.NaN))).toEqual({});
    expect(guidageDe(ctx(Number.POSITIVE_INFINITY))).toEqual({});
  });

  it("une valeur posée se transmet telle quelle", () => {
    expect(guidageDe(ctx(7.5))).toEqual({ guidage: 7.5 });
    expect(guidageDe(ctx(15))).toEqual({ guidage: 15 });
    expect(guidageDe(ctx(0.5))).toEqual({ guidage: 0.5 });
  });

  it("la liste partagée porte le réglage, et le zéro reste atteignable", () => {
    const g = PARAMETRES_RENDU.find((p) => p.nom === "Guidage") as { plage?: number[] } | undefined;
    expect(g, "« Guidage » doit être dans PARAMETRES_RENDU").toBeDefined();
    // LE ZÉRO DOIT RESTER DANS LA PLAGE : c'est la valeur qui suit le modèle, et une plage qui
    // partirait de 0,5 la rendrait injoignable sans que rien ne le dise.
    expect(g!.plage?.[0]).toBe(0);
  });
});

// LES QUATRE RENDUS À CHOIX DE MODÈLE PARTENT DE ZÉRO, la valeur de leur débruiteur, par décision
// du propriétaire du 2026-12-07, et ces cas sont là pour que la décision se VOIE plutôt que de se
// découvrir à l'oreille le jour où quelqu'un la change. Le défaut était de 7,5 sur les deux
// débruiteurs. Mesuré sur une voix seule, quatre plans : de 1 à 7,5, le rapport harmoniques sur
// bruit médian du rapide baisse sur quatre plans sur quatre, de 1,8 dB en moyenne ; celui de la
// base passe de 15,5 à 18,4 dB, une prise.
//
// CE QUE 7,5 COÛTAIT AUX TROIS QUI PARTENT D'UN AUDIO est mesuré et écrit dans `chanson-aides.ts` :
// sur une reprise, la corrélation avec l'audio source tombe de 0,2099 à 0,1408, et le rendu devient
// MOINS brillant, 4 995 Hz de centroïde contre 4 461.
//
// LA NOTICE DIT DEUX NOMBRES QUE LA PAGE NE PORTE PAS : ils sont dans `GUIDAGE_DU_MODELE`, au
// processus principal. Le dernier cas les apparie, sans quoi la table changerait et la notice
// continuerait d'annoncer l'ancienne valeur.
describe("le défaut du guidage, rendu par rendu", () => {
  type Fiche = {
    id: string; notice?: string; noticeEn?: string;
    parametres?: { nom: string; defaut?: unknown; plage?: number[]; doc?: string; docEn?: string }[];
  };
  const fiches = toutesLesFiches as unknown as Fiche[];
  const guidageDeFiche = (id: string) =>
    fiches.find((x) => x.id === id)?.parametres?.find((p) => p.nom === "Guidage");

  /** Les rendus qui offrent le choix du débruiteur, relevés par la FORME et non par une liste. */
  const aChoixDeModele = fiches.filter((f) =>
    ["Modèle", "Guidage"].every((nom) => f.parametres?.some((p) => p.nom === nom)));

  it("ils sont quatre à offrir le choix du débruiteur avec le guidage", () => {
    expect(aChoixDeModele.map((f) => f.id).sort()).toEqual(
      ["prolonger-chanson", "rendre-chanson", "reprendre-chanson", "retoucher-chanson"]);
  });

  it("LES QUATRE PARTENT DE ZÉRO, la valeur de leur débruiteur", () => {
    for (const f of aChoixDeModele) expect(guidageDeFiche(f.id)?.defaut, f.id).toBe(0);
  });

  it("celui qui part d'une voix garde 7,5 écrit en clair, et sa plage propre, où zéro n'est pas offert", () => {
    expect(guidageDeFiche("accompagner-voix")?.defaut).toBe(7.5);
    expect(guidageDeFiche("accompagner-voix")?.plage).toEqual([1, 10]);
    // SA TÂCHE NE TOURNE QUE SUR LA BASE : le défaut écrit en clair est celui de ce débruiteur.
    expect(guidageDeFiche("accompagner-voix")?.defaut).toBe(GUIDAGE_DU_MODELE[MODELES.base]);
  });

  it("LA NOTICE ET L'INFOBULLE DISENT LES VALEURS DE LA TABLE, débruiteur par débruiteur", () => {
    // LES NOTICES ÉCRIVENT LES NOMBRES EN LETTRES. Une valeur de la table qui n'a pas son écriture
    // ici fait tomber le cas : c'est le moment d'écrire la nouvelle dans les deux langues.
    const EN_LETTRES: Record<string, { fr: string; en: string }> = {
      "1": { fr: "un", en: "one" }, "7.5": { fr: "sept et demi", en: "seven and a half" },
      "7": { fr: "sept", en: "seven" },
    };
    // LE PARAGRAPHE DU GUIDAGE SEUL, et non la notice entière : « trois pour « Rapide » » y est
    // aussi, à propos du glissement, et une table passée à trois s'y retrouverait par hasard.
    const paragraphe = (texte: string | undefined, nom: string) =>
      (texte ?? "").split("\n\n").find((p) => p.startsWith(`« ${nom} »`)) ?? "";

    let eprouves = 0;
    for (const m of MODELES_RENDU) {
      const valeur = GUIDAGE_DU_MODELE[MODELES[m.id]];
      const mots = EN_LETTRES[String(valeur)];
      expect(mots, `le guidage ${valeur} de « ${m.id} » n'a pas son écriture en lettres dans ce cas`).toBeDefined();
      for (const f of aChoixDeModele) {
        const p = guidageDeFiche(f.id);
        expect(p?.doc, `${f.id}, infobulle`).toContain(`${mots.fr} pour « ${m.fr} »`);
        expect(p?.docEn, `${f.id}, infobulle anglaise`).toContain(`${mots.en} for « ${m.en} »`);
        expect(paragraphe(f.notice, "Guidage"), `${f.id}, notice`).toContain(`${mots.fr} pour « ${m.fr} »`);
        expect(paragraphe(f.noticeEn, "Guidance"), `${f.id}, notice anglaise`).toContain(`${mots.en} for « ${m.en} »`);
        eprouves += 4;
      }
    }
    expect(eprouves, "quatre textes, quatre rendus, trois débruiteurs").toBe(48);
  });
});

// LES DEUX MOITIÉS ENSEMBLE, parce que chacune prise seule est juste sans que le tout le soit : la
// page tait le zéro, le processus principal pose la valeur du débruiteur, et c'est par les noms de
// deux champs, `modele` et `guidage`, qu'elles se tiennent. Le pont factice fait ce que fait
// `rendre` dans `electron/acestep.cjs` : il lit le plan reçu et le passe à `appliquerTache` avec
// les options telles que la page les envoie.
describe("de la page au plan écrit", () => {
  const ecrits: (Record<string, unknown> | undefined)[] = [];
  const pont = {
    acestepRendre: async (o: Record<string, unknown>) => {
      ecrits.push(appliquerTache(JSON.parse(String(o.plan)), o).plan);
      return { ok: false, journal: "pont factice" };
    },
  };
  const global = globalThis as unknown as { api?: unknown };
  beforeAll(() => { global.api = pont; });
  afterAll(() => { delete global.api; });
  afterEach(() => { ecrits.length = 0; });

  const plan = JSON.stringify({ caption: "une ballade", duration: 4 });
  const audio = () => new AudioBuffer({ length: 4800, numberOfChannels: 1, sampleRate: 48000 });
  const lancer = (id: string, reglages: Record<string, number | string>) =>
    (toutesLesFiches.find((f) => f.id === id) as unknown as { executer: (ctx: unknown) => Promise<unknown> })
      .executer(ctxDEssai([plan, id === "rendre-chanson" ? null : audio()], reglages));
  const RENDUS = ["rendre-chanson", "reprendre-chanson", "retoucher-chanson", "prolonger-chanson"];

  it("AU DÉFAUT, chaque rendu écrit le guidage de son débruiteur : 1 sur « Rapide », 7,5 sur « Base », 7 sur « SFT »", async () => {
    for (const id of RENDUS) {
      for (const m of MODELES_RENDU) {
        await lancer(id, { "Modèle": m.id, "Guidage": 0 });
        expect(ecrits.at(-1)?.synth_model, `${id} sur « ${m.id} »`).toBe(MODELES[m.id]);
        expect(ecrits.at(-1)?.guidance_scale, `${id} sur « ${m.id} »`).toBe(GUIDAGE_DU_MODELE[MODELES[m.id]]);
      }
    }
    expect(ecrits.length).toBe(RENDUS.length * MODELES_RENDU.length);
    expect([GUIDAGE_DU_MODELE[MODELES.rapide], GUIDAGE_DU_MODELE[MODELES.base], GUIDAGE_DU_MODELE[MODELES.sft]])
      .toEqual([1, 7.5, 7]);
  });

  it("un guidage posé sur le nœud passe devant celui du débruiteur, sur chacun", async () => {
    for (const id of RENDUS) {
      for (const m of MODELES_RENDU) {
        await lancer(id, { "Modèle": m.id, "Guidage": 4 });
        expect(ecrits.at(-1)?.guidance_scale, `${id} sur « ${m.id} »`).toBe(4);
      }
    }
  });

  it("« Accompagner une voix », dont la tâche retient la base, écrit le guidage posé sur le nœud", async () => {
    await lancer("accompagner-voix", { "Guidage": 6 });
    expect(ecrits.at(-1)?.synth_model).toBe(MODELES.base);
    expect(ecrits.at(-1)?.guidance_scale).toBe(6);
  });
});

describe("les paramètres d'un composant", () => {
  const avecParametres = toutesLesFiches.filter((f) => Array.isArray((f as { parametres?: unknown[] }).parametres)
    && ((f as { parametres: unknown[] }).parametres.length > 0));

  it("des composants en déclarent, sans quoi ce garde ne regarderait rien", () => {
    expect(avecParametres.length).toBeGreaterThan(200);
  });

  it("AUCUN NE PORTE DEUX RÉGLAGES DE MÊME NOM", () => {
    const fautifs: string[] = [];
    for (const f of avecParametres as { id: string; parametres: { nom: string }[] }[]) {
      const vus = new Set<string>();
      for (const p of f.parametres) {
        if (vus.has(p.nom)) fautifs.push(`${f.id} : « ${p.nom} »`);
        vus.add(p.nom);
      }
    }
    expect(fautifs, [
      "Ces composants déclarent deux réglages portant le même nom. L'exécuteur les lit par leur",
      "nom : un seul des deux sera donc lu, l'autre restera un curseur qui ne peut rien changer,",
      "et rien ne le dira. La cause habituelle est un réglage ajouté à une liste partagée alors",
      "qu'un composant le déclarait déjà pour son compte ; le remède est de passer par",
      "« parametresRenduAvec », qui remplace au lieu d'ajouter.",
    ].join("\n")).toEqual([]);
  });
});

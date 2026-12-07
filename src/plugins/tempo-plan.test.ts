// src/plugins/tempo-plan.test.ts — Le tempo imposé au plan d'une chanson.
//
// LE DÉFAUT, relevé le 2026-12-07 sur onze plans du planificateur : le tempo qu'il écrit n'a pas de
// rapport avec la description. Pour « slow », « calm » ou « ballad », il a rendu 188, 100, 158, 111,
// 136, 30 et 37 battements par minute. « Planifier une chanson » n'offrait rien pour l'imposer, alors
// que le moteur le garde quand la requête le porte : le champ `bpm` force la valeur dans l'automate
// des métadonnées (`metadata-fsm.h` d'acestep.cpp), dont l'arbre va de 30 à 300.
//
// LES DEUX MOITIÉS ENSEMBLE, parce que chacune prise seule est juste sans que le tout le soit : la
// page lit « Tempo » et l'envoie, le processus principal le borne et l'écrit, et c'est par le nom
// d'un champ, `tempo`, qu'elles se tiennent. Le pont factice fait ce que fait `planifier` dans
// `electron/acestep.cjs` : il passe les options reçues à `requetePlanification`.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { toutesLesFiches } from "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";

const { TEMPO_DU_PLAN, requetePlanification } =
  createRequire(import.meta.url)("../../electron/acestep-plan.cjs") as {
    TEMPO_DU_PLAN: { min: number; max: number };
    requetePlanification: (options?: Record<string, unknown>) => Record<string, unknown>;
  };

type Reglage = {
  nom: string; type?: string; plage?: number[]; pas?: number; defaut?: unknown; unite?: string; doc?: string; docEn?: string;
};
type Fiche = {
  id: string; notice?: string; noticeEn?: string; parametres?: Reglage[];
  executer: (ctx: unknown) => Promise<unknown>;
};
const fiche = (id: string): Fiche => {
  const f = toutesLesFiches.find((x) => x.id === id);
  if (!f) throw new Error(`fiche introuvable : ${id}`);
  return f as unknown as Fiche;
};
const tempoDe = (id: string) => fiche(id).parametres?.find((p) => p.nom === "Tempo");

describe("le réglage « Tempo » de « Planifier une chanson »", () => {
  it("la table du processus principal porte les bornes du moteur, 30 et 300", () => {
    expect(TEMPO_DU_PLAN).toEqual({ min: 30, max: 300 });
  });

  it("PART DE ZÉRO, le planificateur choisit, et monte jusqu'à la borne haute de la table", () => {
    const t = tempoDe("planifier-chanson");
    expect(t, "« Planifier une chanson » doit déclarer « Tempo »").toBeDefined();
    expect(t!.defaut).toBe(0);
    // LE ZÉRO DOIT RESTER DANS LA PLAGE : c'est la valeur qui laisse le choix au planificateur, et
    // une plage qui partirait de 30 la rendrait injoignable sans que rien ne le dise.
    expect(t!.plage).toEqual([0, TEMPO_DU_PLAN.max]);
    expect(t!.pas).toBe(1);
    expect(t!.unite).toBe("BPM");
  });

  it("L'INFOBULLE ET LA NOTICE DISENT LES BORNES DE LA TABLE, dans les deux langues", () => {
    const f = fiche("planifier-chanson");
    const t = tempoDe("planifier-chanson")!;
    // Le paragraphe de la notice qui parle du réglage, et lui seul : les bornes écrites ailleurs
    // dans la notice ne diraient rien du tempo.
    const paragraphe = (notice: string | undefined, guillemets: string) =>
      (notice ?? "").split("\n\n").find((p) => p.includes(guillemets)) ?? "";
    const textes: [string, string][] = [
      ["infobulle française", t.doc ?? ""],
      ["infobulle anglaise", t.docEn ?? ""],
      ["notice française", paragraphe(f.notice, "« Tempo »")],
      ["notice anglaise", paragraphe(f.noticeEn, "« Tempo »")],
    ];
    for (const [nom, texte] of textes) {
      expect(texte, `${nom} : aucun texte ne parle de « Tempo »`).not.toBe("");
      const nombres = (texte.match(/\d+/g) ?? []).map(Number);
      expect(nombres, `${nom} : « ${texte} »`).toContain(TEMPO_DU_PLAN.min);
      expect(nombres, `${nom} : « ${texte} »`).toContain(TEMPO_DU_PLAN.max);
    }
  });
});

describe("de la page à la requête écrite", () => {
  const ecrites: Record<string, unknown>[] = [];
  const recues: Record<string, unknown>[] = [];
  const pont = {
    acestepPlanifier: async (o: Record<string, unknown>) => {
      recues.push(o);
      ecrites.push(requetePlanification(o));
      return { ok: false, journal: "pont factice" };
    },
  };
  const global = globalThis as unknown as { api?: unknown };
  beforeAll(() => { global.api = pont; });
  afterAll(() => { delete global.api; });
  afterEach(() => { ecrites.length = 0; recues.length = 0; });

  const lancer = (id: string, reglages: Record<string, number | string>) =>
    fiche(id).executer(ctxDEssai([null, null], reglages));
  const BASE = { "Description": "solo violin, slow", "Paroles": "[Instrumental]", "Durée": 30, "Graine": 4242 };

  it("SANS LA CLÉ, COMME À ZÉRO, LA REQUÊTE NE PORTE PAS DE TEMPO : c'est celle d'avant le réglage", async () => {
    await lancer("planifier-chanson", BASE);
    await lancer("planifier-chanson", { ...BASE, "Tempo": 0 });
    expect(ecrites.length).toBe(2);
    for (const requete of ecrites) {
      expect(Object.hasOwn(requete, "bpm"), JSON.stringify(requete)).toBe(false);
      // Champ par champ, la requête qu'écrivait le composant avant de connaître le tempo.
      expect(requete).toEqual({
        caption: "solo violin, slow", lyrics: "[Instrumental]", duration: 30,
        seed: 4242, lm_seed: 4242, vocal_language: "fr", output_format: "wav16",
      });
    }
  });

  it("UN TEMPO POSÉ S'ÉCRIT DANS LA REQUÊTE, et rien d'autre n'y change", async () => {
    for (const tempo of [TEMPO_DU_PLAN.min, 60, 120, TEMPO_DU_PLAN.max]) {
      await lancer("planifier-chanson", { ...BASE, "Tempo": tempo });
      expect(ecrites.at(-1), `tempo ${tempo}`).toEqual({
        caption: "solo violin, slow", lyrics: "[Instrumental]", duration: 30,
        seed: 4242, lm_seed: 4242, vocal_language: "fr", output_format: "wav16", bpm: tempo,
      });
    }
  });

  it("un tempo hors des bornes, venu d'un graphe écrit à la main, est ramené à la borne", async () => {
    await lancer("planifier-chanson", { ...BASE, "Tempo": 12 });
    expect(ecrites.at(-1)?.bpm).toBe(TEMPO_DU_PLAN.min);
    await lancer("planifier-chanson", { ...BASE, "Tempo": 400 });
    expect(ecrites.at(-1)?.bpm).toBe(TEMPO_DU_PLAN.max);
  });

  it("un tempo à virgule s'écrit arrondi : le moteur lit un entier, et le tronquerait", async () => {
    await lancer("planifier-chanson", { ...BASE, "Tempo": 72.6 });
    expect(ecrites.at(-1)?.bpm).toBe(73);
  });

  it("« Écrire une chanson », qui n'a pas ce réglage, n'envoie ni n'écrit de tempo", async () => {
    expect(tempoDe("ecrire-chanson")).toBeUndefined();
    await lancer("ecrire-chanson", { "Phrase": "une ballade lente", "Graine": 7 });
    expect(recues.length).toBe(1);
    expect(Object.hasOwn(recues[0], "tempo")).toBe(false);
    expect(Object.hasOwn(ecrites[0], "bpm")).toBe(false);
  });
});

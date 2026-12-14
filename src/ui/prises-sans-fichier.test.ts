// ui/prises-sans-fichier.test.ts — Une prise qu'aucun fichier ne garde s'offre à l'enregistrement (D49-A, D50-A).
//
// MESURÉ DANS L'APPLICATION LE 2026-12-13, la clé du dossier de travail absente à l'arrêt d'une prise :
// une alerte conseillait de « refaire la prise », et fermer puis relancer rendait le nœud vide, sans
// un mot. Ces cas tiennent la question de l'arrêt et celle du départ, sur un faux dialogue.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  brancherLaPose, direLaPriseSansFichier, oublierLaPriseSansFichier, oublierLesPrisesParties, preparerLeDepart,
  prisesSansFichier, suivreLEcriture, type PriseSansFichier,
} from "./prises-sans-fichier";
import { PRISE_AU_MICRO } from "./prises";

let questions: string[];
let reponses: boolean[];
let dialogues: { defaultPath: string; extensions: string[] }[];
/** Les chemins que les dialogues successifs rendent ; `null`, fermé sans choisir. */
let choix: (string | null)[];
let poses: [string, string][];
let debrancher: () => void;

const demander = (m: string) => { questions.push(m); return reponses.shift() ?? false; };
const api = {
  sauvegarderBinaire: async (o: { defaultPath: string; filters: { extensions: string[] }[] }) => {
    dialogues.push({ defaultPath: o.defaultPath, extensions: o.filters[0].extensions });
    return choix.shift() ?? null;
  },
};
const prise = (id: string): PriseSansFichier => ({ id, blob: new Blob([new Uint8Array([7])], { type: "audio/webm" }), champs: PRISE_AU_MICRO });
const rien = async () => {};

beforeEach(() => {
  questions = [];
  reponses = [];
  dialogues = [];
  choix = [];
  poses = [];
  debrancher = brancherLaPose((p, chemin) => { poses.push([p.id, chemin]); });
});

afterEach(() => {
  debrancher();
  for (const p of prisesSansFichier()) oublierLaPriseSansFichier(p.id);
});

describe("à l'arrêt, une prise refusée par le disque (D49-A)", () => {
  it("« NON » : la question est posée, aucun dialogue, et le registre la garde", async () => {
    await direLaPriseSansFichier(api, prise("r"), "refusée, l'enregistrer ailleurs ?", demander);
    expect(questions).toEqual(["refusée, l'enregistrer ailleurs ?"]);
    expect(dialogues).toEqual([]);
    expect(prisesSansFichier().map((p) => p.id)).toEqual(["r"]);
  });

  it("« OUI » : le dialogue propose son nom, le chemin choisi va au nœud, et elle quitte le registre", async () => {
    reponses = [true];
    choix = ["E:\\ailleurs\\r.webm"];
    await direLaPriseSansFichier(api, prise("r"), "?", demander);
    expect(dialogues).toHaveLength(1);
    expect(dialogues[0].defaultPath).toMatch(/^prise-.+-r\.webm$/);
    expect(dialogues[0].extensions).toEqual(["webm"]);
    expect(poses).toEqual([["r", "E:\\ailleurs\\r.webm"]]);
    expect(prisesSansFichier()).toEqual([]);
  });

  it("LE DIALOGUE FERMÉ SANS CHOISIR : rien ne va au nœud, et le registre la garde", async () => {
    reponses = [true];
    await direLaPriseSansFichier(api, prise("r"), "?", demander);
    expect(poses).toEqual([]);
    expect(prisesSansFichier().map((p) => p.id)).toEqual(["r"]);
  });

  it("UNE PRISE REFAITE SUR LE NŒUD, OU SON NŒUD SUPPRIMÉ, LA RETIRENT ; un autre niveau de méta la garde", async () => {
    await direLaPriseSansFichier(api, prise("r"), "?", demander);
    await direLaPriseSansFichier(api, prise("s"), "?", demander);
    oublierLaPriseSansFichier("r");
    expect(prisesSansFichier().map((p) => p.id)).toEqual(["s"]);
    oublierLesPrisesParties({ ids: new Set(["s"]), niveau: "" }, { ids: new Set(["m"]), niveau: "m1" });
    expect(prisesSansFichier().map((p) => p.id), "entrer dans un méta ne supprime rien").toEqual(["s"]);
    oublierLesPrisesParties({ ids: new Set(["s"]), niveau: "" }, { ids: new Set(), niveau: "" });
    expect(prisesSansFichier()).toEqual([]);
  });
});

describe("avant de fermer ou de recharger (D50-A)", () => {
  it("AUCUNE PRISE SANS FICHIER : on part, sans question ni retenue", async () => {
    let retenue = false;
    expect(await preparerLeDepart(api, { arreter: rien, demander, retenir: () => { retenue = true; } })).toBe(true);
    expect(questions).toEqual([]);
    expect(retenue).toBe(false);
  });

  it("LA FERMETURE EST RETENUE AVANT LA QUESTION ; « OUI », chaque prise enregistrée, et l'on part", async () => {
    await direLaPriseSansFichier(api, prise("r"), "?", () => false);
    await direLaPriseSansFichier(api, prise("s"), "?", () => false);
    const ordre: string[] = [];
    reponses = [true];
    choix = ["E:\\a\\r.webm", "E:\\a\\s.webm"];
    const partir = await preparerLeDepart(api, {
      arreter: rien, retenir: () => ordre.push("retenue"), demander: (m) => { ordre.push("question"); return demander(m); },
    });
    expect(partir).toBe(true);
    expect(ordre).toEqual(["retenue", "question"]);
    expect(questions).toEqual([expect.stringMatching(/^2 prises ne sont écrites nulle part/)]);
    expect(poses).toEqual([["r", "E:\\a\\r.webm"], ["s", "E:\\a\\s.webm"]]);
  });

  it("UN DIALOGUE FERMÉ SANS CHOISIR : « continuer sans elle ? » ; « non », on reste, et elle aussi", async () => {
    await direLaPriseSansFichier(api, prise("r"), "?", () => false);
    reponses = [true, false];
    expect(await preparerLeDepart(api, { arreter: rien, demander })).toBe(false);
    expect(questions).toHaveLength(2);
    expect(questions[1]).toMatch(/^Continuer sans cette prise/);
    expect(prisesSansFichier().map((p) => p.id)).toEqual(["r"]);
  });

  it("« NON » À LA PREMIÈRE, « OUI » À LA SECONDE : on part sans elle, et sans dialogue", async () => {
    await direLaPriseSansFichier(api, prise("r"), "?", () => false);
    reponses = [false, true];
    expect(await preparerLeDepart(api, { arreter: rien, demander })).toBe(true);
    expect(dialogues).toEqual([]);
  });

  it("LA PRISE QUE L'ARRÊT N'A PAS PU ÉCRIRE COMPTE, MÊME QUAND SON ÉCRITURE REVIENT APRÈS L'ARRÊT ; et l'arrêt ne pose pas sa propre question", async () => {
    // L'arrêt rend la main avant que l'écriture d'un bloc ne revienne refusée : le départ l'attend.
    const arreter = async () => {
      void suivreLEcriture(new Promise((r) => setTimeout(r, 20))).then(() =>
        direLaPriseSansFichier(api, prise("r"), "question de l'arrêt", demander));
    };
    reponses = [false, false];
    expect(await preparerLeDepart(api, { arreter, demander })).toBe(false);
    expect(questions[0]).toMatch(/^Une prise n'est écrite nulle part/);
    expect(questions).not.toContain("question de l'arrêt");
  });

  it("LE DÉPART FINI, L'ARRÊT REPOSE SA QUESTION", async () => {
    expect(await preparerLeDepart(api, { arreter: rien, demander })).toBe(true);
    await direLaPriseSansFichier(api, prise("r"), "question de l'arrêt", demander);
    expect(questions).toEqual(["question de l'arrêt"]);
  });
});

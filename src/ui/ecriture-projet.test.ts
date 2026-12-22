// @vitest-environment jsdom
// ui/ecriture-projet.test.ts — Chaque chemin de la cascade qui choisit où un projet s'écrit.
//
// LA CASCADE VIVAIT DANS `sauvegarder`, au milieu d'un crochet : aucun test ne la parcourait, et ses
// chemins ne s'éprouvaient que dans l'application, un par épreuve. Sortie dans `ui/ecriture-projet.ts`
// avec un pont prêté, elle se parcourt ici entière, avec un pont témoin qui note ce qu'on lui
// demande et répond ce que chaque cas veut : un dialogue accepté ou fermé, une écriture acceptée ou
// refusée, un pont sans écriture directe.
//
// CE QUE CHAQUE CAS EXIGE : les appels au pont, dans leur ordre et avec leurs arguments, l'alerte,
// et ce que la cascade rend. C'est ce que `sauvegarder` lit ensuite pour poser le fichier courant,
// écrire l'en-cours ou s'arrêter avant.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELAI_AVANT_REVOCATION_MS, ecrireParLePont, telechargerProjet, type DemandeEcriture, type PontDEcriture } from "./ecriture-projet";
import { SANS_CREER_DOSSIER } from "./dossier-du-projet";

const FILTRES = [{ name: "Workflow Attic", extensions: ["json"] }];
const JSON_PROJET = '{"formatVersion":3,"nodes":[]}';
const NOM_DU_JOUR = "attic-2026-11-09.json";
/** Le message que le dialogue montre si l'on y désigne le dossier des exemples ; le témoin rend la clé. */
const MSG = "persistance.exemplesDossierProtege";
const EXEMPLE = "E:\\attic\\exemples\\un-tango.json";

type Appel = [string, ...unknown[]];

/**
 * Un pont témoin : il note chaque appel et rend, dans l'ordre, les réponses qu'on lui donne.
 * `protege` dit ce que le pont répond à « ce fichier est-il un exemple livré ? » ; absent, le pont
 * ne sait pas le dire, comme avant le 2026-12-01.
 */
function pont(reponses: { dialogue?: (string | undefined)[]; ecriture?: unknown[]; dossier?: string | undefined; protege?: boolean; nature?: string },
  sans: { ecriture?: boolean; dossier?: boolean } = {}) {
  const appels: Appel[] = [];
  const dialogues = [...(reponses.dialogue ?? [])];
  const ecritures = [...(reponses.ecriture ?? [])];
  const api: Record<string, unknown> = {
    sauvegarderFichier: async (o: unknown) => { appels.push(["sauvegarderFichier", o]); return dialogues.shift(); },
  };
  // L'OPTION SE NOTE QUAND IL Y EN A UNE : c'est par elle que le dossier n'est pas recréé (D26-A).
  if (!sans.ecriture) api.ecrireFichier = async (c: string, d: string, o?: unknown) => {
    appels.push(o === undefined ? ["ecrireFichier", c, d] : ["ecrireFichier", c, d, o]);
    return ecritures.shift();
  };
  if (reponses.nature !== undefined) api.natureDuChemin = async (c: string) => { appels.push(["natureDuChemin", c]); return reponses.nature; };
  if (!sans.dossier) api.obtenirRepertoireTravail = async () => { appels.push(["obtenirRepertoireTravail"]); return reponses.dossier; };
  if (reponses.protege !== undefined) api.exempleProtege = async (c: string) => { appels.push(["exempleProtege", c]); return reponses.protege; };
  return { api: api as unknown as PontDEcriture, appels };
}

const demande = (d: Partial<DemandeEcriture> = {}): DemandeEcriture => ({
  json: JSON_PROJET,
  currentFilePath: null,
  forceDialog: false,
  defaultName: d.currentFilePath ? undefined : NOM_DU_JOUR,
  repertoire: "",
  t: (cle) => ({
    "persistance.ecritureRefusee": "refusé : {chemin}",
    "persistance.exempleProtege": "exemple : {nom}",
    "persistance.ecritureSansDossier": "pas écrit : {chemin} — {cause}",
    "persistance.dossier.absent": "absent {dossier}",
  } as Record<string, string>)[cle] ?? cle,
  ...d,
});

let alertes: string[];
beforeEach(() => {
  alertes = [];
  vi.stubGlobal("alert", (m: string) => { alertes.push(m); });
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("la cascade qui choisit où un projet s'écrit", () => {
  it("SANS FICHIER COURANT, LE DIALOGUE S'OUVRE DANS LE DOSSIER DE TRAVAIL, sous le nom du jour", async () => {
    const { api, appels } = pont({ dialogue: ["D:\\travail\\choisi.json"] });
    const issue = await ecrireParLePont(api, demande({ repertoire: "D:\\travail" }));
    expect(appels).toEqual([["sauvegarderFichier", { defaultPath: `D:\\travail\\${NOM_DU_JOUR}`, filters: FILTRES, data: JSON_PROJET, messageExemple: MSG, dossierTravail: "D:\\travail" }]]);
    expect(issue).toEqual({ abandon: false, chemin: "D:\\travail\\choisi.json" });
    expect(alertes).toEqual([]);
  });

  it("SANS DOSSIER RÉGLÉ, LE PONT DIT LE SIEN ; sans réponse, le nom du jour seul", async () => {
    const a = pont({ dialogue: ["E:\\w\\x.json"], dossier: "E:\\w" });
    await ecrireParLePont(a.api, demande());
    expect(a.appels).toEqual([
      ["obtenirRepertoireTravail"],
      ["sauvegarderFichier", { defaultPath: `E:\\w\\${NOM_DU_JOUR}`, filters: FILTRES, data: JSON_PROJET, messageExemple: MSG, dossierTravail: "E:\\w" }],
    ]);
    const b = pont({ dialogue: ["x.json"], dossier: undefined });
    await ecrireParLePont(b.api, demande());
    expect(b.appels[1]).toEqual(["sauvegarderFichier", { defaultPath: NOM_DU_JOUR, filters: FILTRES, data: JSON_PROJET, messageExemple: MSG }]);
    // Un pont qui ne sait pas dire son dossier : la même chose, sans erreur.
    const c = pont({ dialogue: ["x.json"] }, { dossier: true });
    await ecrireParLePont(c.api, demande());
    expect(c.appels).toEqual([["sauvegarderFichier", { defaultPath: NOM_DU_JOUR, filters: FILTRES, data: JSON_PROJET, messageExemple: MSG }]]);
  });

  it("LE CHEMIN PROPOSÉ PREND LE SÉPARATEUR DU DOSSIER : « / » hors de Windows, pour un projet neuf comme pour un exemple", async () => {
    // RELEVÉ PAR UNE REVUE LE 2026-12-22 : « \ » était écrit en dur. Sous Linux et sous macOS, le
    // dialogue recevait « /home/moi/Attic\attic-….json », un nom de fichier d'un seul tenant.
    const a = pont({ dialogue: [undefined] });
    await ecrireParLePont(a.api, demande({ repertoire: "/home/moi/Attic" }));
    expect((a.appels[0][1] as { defaultPath: string }).defaultPath).toBe(`/home/moi/Attic/${NOM_DU_JOUR}`);
    const b = pont({ dialogue: [undefined], dossier: "/Users/moi/Attic/" });
    await ecrireParLePont(b.api, demande());
    expect((b.appels[1][1] as { defaultPath: string }).defaultPath, "la barre finale du dossier n'est pas doublée").toBe(`/Users/moi/Attic/${NOM_DU_JOUR}`);
    const c = pont({ protege: true, dialogue: [undefined] });
    await ecrireParLePont(c.api, demande({ currentFilePath: "/opt/Attic/exemples/un-tango.json", repertoire: "/home/moi/Attic" }));
    expect((c.appels[1][1] as { defaultPath: string }).defaultPath).toBe("/home/moi/Attic/un-tango.json");
    for (const { appels } of [a, b, c]) {
      const propose = (appels.find((x) => x[0] === "sauvegarderFichier")![1] as { defaultPath: string }).defaultPath;
      expect(propose, "une barre inverse dans un chemin de Linux").not.toContain("\\");
    }
  });

  it("UN DIALOGUE FERMÉ REND UN CHEMIN VIDE, ET NON UN ABANDON : la sauvegarde écrit quand même l'en-cours", async () => {
    const { api } = pont({ dialogue: [undefined] });
    expect(await ecrireParLePont(api, demande({ repertoire: "D:\\travail" }))).toEqual({ abandon: false, chemin: undefined });
    expect(alertes).toEqual([]);
  });

  it("« ENREGISTRER SOUS » OUVRE LE DIALOGUE SUR LE FICHIER COURANT, sans écriture directe", async () => {
    const { api, appels } = pont({ dialogue: ["D:\\p\\copie.json"] });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json", forceDialog: true, repertoire: "D:\\travail" }));
    expect(appels).toEqual([["sauvegarderFichier", { defaultPath: "D:\\p\\projet.json", filters: FILTRES, data: JSON_PROJET, messageExemple: MSG, dossierTravail: "D:\\travail" }]]);
    expect(issue).toEqual({ abandon: false, chemin: "D:\\p\\copie.json" });
  });

  it("UN FICHIER COURANT S'ÉCRIT DIRECTEMENT, sans dialogue, ET SANS RECRÉER SON DOSSIER (D26-A)", async () => {
    const { api, appels } = pont({ ecriture: [true] });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(appels).toEqual([["ecrireFichier", "D:\\p\\projet.json", JSON_PROJET, SANS_CREER_DOSSIER]]);
    expect(issue).toEqual({ abandon: false, chemin: "D:\\p\\projet.json" });
  });

  it("UN REFUS DU PONT OUVRE LE DIALOGUE PRÉREMPLI DU MÊME CHEMIN, et le chemin choisi est retenu", async () => {
    const { api, appels } = pont({ ecriture: [null], dialogue: ["D:\\p\\projet.json"] });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(appels).toEqual([
      ["ecrireFichier", "D:\\p\\projet.json", JSON_PROJET, SANS_CREER_DOSSIER],
      ["sauvegarderFichier", { defaultPath: "D:\\p\\projet.json", filters: FILTRES, data: JSON_PROJET, messageExemple: MSG }],
    ]);
    expect(issue).toEqual({ abandon: false, chemin: "D:\\p\\projet.json" });
    expect(alertes).toEqual([]);
  });

  it("UN REFUS DONT ON ANNULE LE DIALOGUE SE DIT, ET ABANDONNE : rien n'est tenu pour écrit", async () => {
    const { api, appels } = pont({ ecriture: [null], dialogue: [undefined] });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(appels.map((a) => a[0])).toEqual(["ecrireFichier", "sauvegarderFichier"]);
    expect(issue).toEqual({ abandon: true });
    expect(alertes).toEqual(["refusé : D:\\p\\projet.json"]);
  });

  it("UN REFUS DONT LE DOSSIER A DISPARU DIT CETTE CAUSE-LÀ, et non les trois générales (D27-A)", async () => {
    const { api, appels } = pont({ ecriture: [null], dialogue: [undefined], nature: "absent" });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(appels.map((a) => a[0])).toEqual(["ecrireFichier", "sauvegarderFichier", "natureDuChemin"]);
    expect(appels[2]).toEqual(["natureDuChemin", "D:\\p"]);
    expect(issue).toEqual({ abandon: true });
    expect(alertes).toEqual(["pas écrit : D:\\p\\projet.json — absent D:\\p"]);
  });

  it("UN DOSSIER PRÉSENT GARDE LE MESSAGE GÉNÉRAL : ses trois causes restent les bonnes", async () => {
    const { api } = pont({ ecriture: [null], dialogue: [undefined], nature: "dossier" });
    await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(alertes).toEqual(["refusé : D:\\p\\projet.json"]);
  });

  it("SANS ÉCRITURE DIRECTE, LE DIALOGUE S'OUVRE PRÉREMPLI DU FICHIER COURANT", async () => {
    const { api, appels } = pont({ dialogue: ["D:\\p\\projet.json"] }, { ecriture: true });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(appels).toEqual([["sauvegarderFichier", { defaultPath: "D:\\p\\projet.json", filters: FILTRES, data: JSON_PROJET, messageExemple: MSG }]]);
    expect(issue).toEqual({ abandon: false, chemin: "D:\\p\\projet.json" });
  });

  it("UN EXEMPLE LIVRÉ NE S'ÉCRIT PAS : le message le dit, puis le dialogue s'ouvre dans le dossier de travail, sous le même nom", async () => {
    // DÉCIDÉ PAR FABIEN LE 2026-12-01 : l'édition reste libre, l'écriture sur le fichier est refusée.
    const { api, appels } = pont({ protege: true, ecriture: [true], dialogue: ["D:\\travail\\un-tango.json"] });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: EXEMPLE, repertoire: "D:\\travail" }));
    expect(appels).toEqual([
      ["exempleProtege", EXEMPLE],
      ["sauvegarderFichier", { defaultPath: "D:\\travail\\un-tango.json", filters: FILTRES, data: JSON_PROJET, messageExemple: MSG, dossierTravail: "D:\\travail" }],
    ]);
    expect(alertes, "le message nomme l'exemple").toEqual(["exemple : un-tango.json"]);
    expect(issue, "la copie devient le fichier courant").toEqual({ abandon: false, chemin: "D:\\travail\\un-tango.json" });
  });

  it("SANS DOSSIER RÉGLÉ, la copie d'un exemple va dans celui du pont ; un dialogue fermé n'écrit rien", async () => {
    const { api, appels } = pont({ protege: true, dossier: "E:\\attic\\work", dialogue: [undefined] });
    const issue = await ecrireParLePont(api, demande({ currentFilePath: EXEMPLE }));
    expect(appels.map((a) => a[0])).toEqual(["exempleProtege", "obtenirRepertoireTravail", "sauvegarderFichier"]);
    expect((appels[2][1] as { defaultPath: string }).defaultPath).toBe("E:\\attic\\work\\un-tango.json");
    expect(issue).toEqual({ abandon: false, chemin: undefined });
  });

  it("« EXPORTER LE PROJET » SUR UN EXEMPLE ne répète pas le message, et propose aussi le dossier de travail", async () => {
    const { api, appels } = pont({ protege: true, dialogue: ["D:\\travail\\autre.json"] });
    await ecrireParLePont(api, demande({ currentFilePath: EXEMPLE, forceDialog: true, repertoire: "D:\\travail" }));
    expect(appels[1]).toEqual(["sauvegarderFichier", { defaultPath: "D:\\travail\\un-tango.json", filters: FILTRES, data: JSON_PROJET, messageExemple: MSG, dossierTravail: "D:\\travail" }]);
    expect(alertes).toEqual([]);
  });

  it("UN FICHIER QUI N'EST PAS UN EXEMPLE s'écrit directement, la question posée", async () => {
    const { api, appels } = pont({ protege: false, ecriture: [true] });
    await ecrireParLePont(api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(appels).toEqual([["exempleProtege", "D:\\p\\projet.json"], ["ecrireFichier", "D:\\p\\projet.json", JSON_PROJET, SANS_CREER_DOSSIER]]);
    expect(alertes).toEqual([]);
  });

  it("LA CONSOLE DIT, COMME AVANT, SI LE PONT ÉCRIT DIRECTEMENT", async () => {
    const journal = vi.spyOn(console, "log").mockImplementation(() => {});
    await ecrireParLePont(pont({ ecriture: [true] }).api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    await ecrireParLePont(pont({ dialogue: ["x"] }, { ecriture: true }).api, demande({ currentFilePath: "D:\\p\\projet.json" }));
    expect(journal.mock.calls).toEqual([
      ["[persistance] api available, ecrireFichier=", true],
      ["[persistance] api available, ecrireFichier=", false],
    ]);
  });
});

describe("le téléchargement du mode web", () => {
  it("TÉLÉCHARGE LE PROJET SOUS LE NOM DU JOUR, ou « attic.json » sans nom", () => {
    const liens: HTMLAnchorElement[] = [];
    const creer = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const e = creer(tag);
      if (tag === "a") { (e as HTMLAnchorElement).click = vi.fn(); liens.push(e as HTMLAnchorElement); }
      return e;
    });
    const contenus: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(Object.create(URL), { createObjectURL: (b: Blob) => { contenus.push(b); return "blob:projet"; } }));
    telechargerProjet(JSON_PROJET, NOM_DU_JOUR);
    telechargerProjet(JSON_PROJET, undefined);
    expect(liens.map((a) => a.download)).toEqual([NOM_DU_JOUR, "attic.json"]);
    expect(liens.map((a) => a.href)).toEqual(["blob:projet", "blob:projet"]);
    expect(liens.every((a) => (a.click as unknown as { mock: { calls: unknown[] } }).mock.calls.length === 1)).toBe(true);
    expect(contenus.map((b) => b.type)).toEqual(["application/json", "application/json"]);
  });

  it("ET L'ADRESSE DU TÉLÉCHARGEMENT EST RÉVOQUÉE, une fois le clic passé : elle restait au navigateur", () => {
    vi.useFakeTimers();
    try {
      const creer = document.createElement.bind(document);
      vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
        const e = creer(tag);
        if (tag === "a") (e as HTMLAnchorElement).click = vi.fn();
        return e;
      });
      const revoquees: string[] = [];
      vi.stubGlobal("URL", Object.assign(Object.create(URL), {
        createObjectURL: () => "blob:projet", revokeObjectURL: (u: string) => { revoquees.push(u); },
      }));
      telechargerProjet(JSON_PROJET, NOM_DU_JOUR);
      expect(revoquees, "pas avant que le navigateur ait pris le fichier").toEqual([]);
      vi.advanceTimersByTime(DELAI_AVANT_REVOCATION_MS);
      expect(revoquees).toEqual(["blob:projet"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

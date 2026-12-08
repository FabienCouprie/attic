// electron/exemples-proteges.test.ts — Un exemple livré ne s'écrase pas, quel que soit le canal.
//
// CE QUE CES CAS GARDENT, décidé par Fabien le 2026-12-01 : « Interdit leur modification à
// l'utilisateur s'il ne fait pas un enregistrer sous dans son work avant. Avec un message clair. »
// L'édition reste libre ; c'est l'ÉCRITURE sous le dossier des exemples qui est refusée, du côté
// qui écrit. Les exemples se réécrivaient par `fichier:ecrire`, la sauvegarde automatique passant
// par lui, et la barrière des racines ne l'arrêtait pas : le dossier y était accordé.
//
// DEUX ÉTAGES. Le premier éprouve la comparaison de chemins, comme `capacites-chemins.test.ts`
// éprouve la sienne : préfixe, `..`, casse, liens. Le second installe les vingt et un canaux de
// `ipc-fichiers.cjs` avec des témoins à la place d'Electron, et frappe les cinq qui écrivent ou
// effacent, CHACUN AVEC SON TÉMOIN QUI ÉCRIT VRAIMENT À CÔTÉ : un refus ne prouve rien si le canal
// ne sait plus écrire du tout.
//
// AUCUN EXEMPLE N'EST TOUCHÉ, MÊME SI LE GARDE TOMBE : le dossier des exemples est celui du dépôt,
// et les cas n'y visent qu'un fichier-sonde qui n'existe pas, effacé en fin de cas s'il est apparu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { traduireDans } from "../src/i18n";

const exiger = createRequire(import.meta.url);
const ex = exiger("./exemples-proteges.cjs");
const cap = exiger("./capacites-chemins.cjs");
const { installerIpcFichiers } = exiger("./ipc-fichiers.cjs");

const win = process.platform === "win32";
/** Le dossier que `ipc-fichiers.cjs` déclare hors empaquetage : celui du dépôt. */
const EXEMPLES_DU_DEPOT = resolve(__dirname, "..", "exemples");

let bac: string;
beforeEach(() => {
  bac = mkdtempSync(join(tmpdir(), "attic-exemples-proteges-"));
  cap.oublierLesRacines();
  ex.oublierLesExemples();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  rmSync(bac, { recursive: true, force: true });
  cap.oublierLesRacines();
  ex.oublierLesExemples();
  vi.restoreAllMocks();
});

describe("un dossier d'exemples déclaré", () => {
  it("PROTÈGE CE QU'IL CONTIENT, sous-dossiers à venir compris, et lui-même", () => {
    const d = join(bac, "exemples");
    mkdirSync(d);
    ex.declarerDossierExemples(d);
    expect(ex.sousLesExemples(join(d, "un-tango.json"))).toBe(true);
    expect(ex.sousLesExemples(join(d, "theme", "pas-encore-cree", "x.json"))).toBe(true);
    expect(ex.sousLesExemples(d)).toBe(true);
    expect(ex.verdictExemple(join(d, "x.json"))).toMatchObject({ ok: false, raison: expect.stringContaining("Enregistrer sous") });
  });

  it("NE PROTÈGE PAS UN VOISIN DE MÊME PRÉFIXE, ni ce qu'un `..` fait sortir", () => {
    const d = join(bac, "exemples");
    mkdirSync(d);
    ex.declarerDossierExemples(d);
    expect(ex.sousLesExemples(join(bac, "exemples-perso", "x.json"))).toBe(false);
    expect(ex.sousLesExemples(join(d, "..", "work", "x.json"))).toBe(false);
    expect(ex.sousLesExemples(join(bac, "work", "..", "exemples", "x.json")), "et un détour qui y revient y est").toBe(true);
    expect(ex.verdictExemple(join(bac, "work", "x.json"))).toEqual({ ok: true });
  });

  it("SOUS WINDOWS, LA CASSE NE LE CONTOURNE PAS", () => {
    if (!win) return;
    const d = join(bac, "exemples");
    mkdirSync(d);
    ex.declarerDossierExemples(d);
    expect(ex.sousLesExemples(join(d, "UN-TANGO.JSON").toUpperCase())).toBe(true);
  });

  it("UN LIEN QUI Y MÈNE NE LE CONTOURNE PAS : le chemin est résolu avant d'être comparé", () => {
    const d = join(bac, "exemples");
    mkdirSync(d);
    mkdirSync(join(bac, "work"));
    // Une jonction sous Windows, qui se pose sans aucun droit ; un lien symbolique ailleurs.
    symlinkSync(d, join(bac, "work", "raccourci"), win ? "junction" : "dir");
    ex.declarerDossierExemples(d);
    expect(ex.sousLesExemples(join(bac, "work", "raccourci", "un-tango.json"))).toBe(true);
  });

  it("UN CHEMIN VIDE N'EST PAS UN EXEMPLE, ni un dossier `exemples` qui n'est ni déclaré ni d'un dépôt", () => {
    expect(ex.sousLesExemples("")).toBe(false);
    expect(ex.sousLesExemples(null)).toBe(false);
    mkdirSync(join(bac, "exemples"));
    expect(ex.sousLesExemples(join(bac, "exemples", "x.json"))).toBe(false);
  });
});

/** Un dépôt d'Attic factice : un `package.json` au nom d'Attic, et son dossier `exemples`. */
function depot(dossier: string, nom = "attic"): string {
  mkdirSync(join(dossier, "exemples"), { recursive: true });
  writeFileSync(join(dossier, "package.json"), JSON.stringify({ name: nom, version: "0.0.0" }));
  return dossier;
}

describe("le dossier `exemples` d'un dépôt d'Attic", () => {
  // DÉCIDÉ PAR FABIEN LE 2026-12-01 : « protège aussi les exemples du dépot ». Rien n'est déclaré
  // dans ces cas : c'est la forme du dépôt qui protège, quelle que soit l'application qui l'ouvre.
  it("EST PROTÉGÉ SANS ÊTRE DÉCLARÉ : le dépôt, et un arbre de session dans le dépôt", () => {
    const d = depot(join(bac, "attic"));
    expect(ex.sousLesExemples(join(d, "exemples", "un-tango.json"))).toBe(true);
    expect(ex.sousLesExemples(join(d, "exemples", "theme", "pas-encore-cree.json"))).toBe(true);
    expect(ex.sousLesExemples(join(d, "exemples"))).toBe(true);
    const arbre = depot(join(d, ".claude", "worktrees", "une-session"));
    expect(ex.sousLesExemples(join(arbre, "exemples", "un-tango.json"))).toBe(true);
  });

  it("CE QUI EST À CÔTÉ NE L'EST PAS : le dépôt lui-même, son travail, un voisin de même préfixe", () => {
    const d = depot(join(bac, "attic"));
    expect(ex.sousLesExemples(join(d, "work", "un-tango.json"))).toBe(false);
    expect(ex.sousLesExemples(join(d, "package.json"))).toBe(false);
    expect(ex.sousLesExemples(join(d, "exemples-perso", "x.json"))).toBe(false);
    // UN DOSSIER `exemples` RANGÉ DANS LE TRAVAIL n'a pas le `package.json` à côté de lui.
    mkdirSync(join(d, "work", "exemples"), { recursive: true });
    expect(ex.sousLesExemples(join(d, "work", "exemples", "x.json"))).toBe(false);
  });

  it("UN AUTRE PAQUET, OU UN `package.json` ILLISIBLE, NE FAIT PAS UN DÉPÔT D'ATTIC", () => {
    const autre = depot(join(bac, "autre"), "un-autre-paquet");
    expect(ex.sousLesExemples(join(autre, "exemples", "x.json"))).toBe(false);
    const casse = depot(join(bac, "casse"));
    writeFileSync(join(casse, "package.json"), "{ illisible");
    expect(ex.sousLesExemples(join(casse, "exemples", "x.json"))).toBe(false);
  });

  it("UN LIEN QUI MÈNE DANS UN DÉPÔT NE LE CACHE PAS : la forme se cherche sur le chemin résolu", () => {
    const d = depot(join(bac, "attic"));
    mkdirSync(join(bac, "work"));
    symlinkSync(d, join(bac, "work", "raccourci"), win ? "junction" : "dir");
    expect(ex.sousLesExemples(join(bac, "work", "raccourci", "exemples", "un-tango.json"))).toBe(true);
  });
});

describe("le message du dialogue", () => {
  it("EST LE TEXTE DE L'INTERFACE, dans les deux langues : un seul texte existe", () => {
    expect(ex.MESSAGE_DOSSIER.fr).toBe(traduireDans("fr", "persistance.exemplesDossierProtege"));
    expect(ex.MESSAGE_DOSSIER.en).toBe(traduireDans("en", "persistance.exemplesDossierProtege"));
  });

  it("SON REPLI SUIT LA LANGUE DU SYSTÈME : le français pour une locale française, l'anglais sinon", () => {
    expect(ex.messageDuDossier("fr-FR")).toBe(ex.MESSAGE_DOSSIER.fr);
    expect(ex.messageDuDossier("fr")).toBe(ex.MESSAGE_DOSSIER.fr);
    expect(ex.messageDuDossier("en-US")).toBe(ex.MESSAGE_DOSSIER.en);
    expect(ex.messageDuDossier(undefined)).toBe(ex.MESSAGE_DOSSIER.en);
  });
});

type Canal = (...args: unknown[]) => Promise<unknown> | unknown;

/**
 * Les canaux de `ipc-fichiers.cjs`, installés avec des témoins à la place d'Electron.
 *
 * `dialogues` : ce que le dialogue d'enregistrement rend, tour après tour ; `undefined`, il est
 * fermé. Le témoin note ce qu'on lui propose, et les messages montrés.
 */
function installer(o: { dialogues?: (string | undefined)[]; locale?: string } = {}) {
  const canaux = new Map<string, Canal>();
  const propositions: (string | undefined)[] = [];
  const messages: string[] = [];
  const dialogues = [...(o.dialogues ?? [])];
  installerIpcFichiers({
    ipcMain: { handle: (canal: string, f: Canal) => canaux.set(canal, f) },
    app: { isPackaged: false, getPath: () => bac, getLocale: () => o.locale ?? "fr-FR" },
    BrowserWindow: { fromWebContents: () => null },
    dialog: {
      showMessageBox: async (a: { message: string }, b?: { message: string }) => { messages.push((b ?? a).message); return { response: 0 }; },
    },
    shell: {},
    showSaveDialogSuivi: async (_fenetre: unknown, opts: { defaultPath?: string }) => {
      propositions.push(opts.defaultPath);
      const choisi = dialogues.shift();
      return choisi ? { canceled: false, filePath: choisi } : { canceled: true, filePath: undefined };
    },
    showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }),
    contexteRessources: () => ({}),
  });
  const canal = (nom: string): Canal => {
    const f = canaux.get(nom);
    if (!f) throw new Error(`canal absent : ${nom}`);
    return f;
  };
  return { canal, propositions, messages };
}

/** Un fichier-sonde du dossier des exemples du dépôt, qui n'existe pas. Effacé par `nettoyer`. */
function sonde(): string {
  const chemin = join(EXEMPLES_DU_DEPOT, `__sonde-exemple-protege-${process.pid}-${Date.now()}.json`);
  expect(existsSync(chemin), "la sonde existe déjà : le cas ne prouverait rien").toBe(false);
  return chemin;
}
const nettoyer = (chemin: string) => { if (existsSync(chemin)) rmSync(chemin, { force: true }); };

describe("les canaux qui écrivent, devant un exemple livré", () => {
  it("DÉCLARENT LE DOSSIER DES EXEMPLES DE L'APPLICATION en s'installant", () => {
    const { canal } = installer();
    expect(ex.dossiersDExemples().length).toBe(1);
    expect(canal("exemples:protege")({}, join(EXEMPLES_DU_DEPOT, "un-tango.json"))).toBe(true);
    expect(canal("exemples:protege")({}, join(bac, "un-tango.json"))).toBe(false);
  });

  it("`fichier:ecrire` REFUSE UN EXEMPLE MÊME SOUS UNE RACINE ACCORDÉE, et écrit à côté", async () => {
    const { canal } = installer();
    // LA RACINE EST ACCORDÉE, comme dans le profil de Fabien le 2026-11-29 : sans le garde, le
    // fichier s'écrirait. C'est la condition du cas.
    cap.declarerRacine(EXEMPLES_DU_DEPOT);
    cap.declarerRacine(bac);
    const s = sonde();
    try {
      expect(await canal("fichier:ecrire")({}, { chemin: s, buffer: "{}" })).toBeNull();
      expect(existsSync(s), "l'exemple a été écrit").toBe(false);
      const temoin = join(bac, "projet.json");
      expect(await canal("fichier:ecrire")({}, { chemin: temoin, buffer: "{}" }), "le canal n'écrit plus rien").toBe(temoin);
      expect(readFileSync(temoin, "utf8")).toBe("{}");
    } finally { nettoyer(s); }
  });

  it("`fichier:ecrire` REFUSE AUSSI LES EXEMPLES D'UN AUTRE DÉPÔT : l'Attic installé qui ouvre ceux de `E:\\attic`", async () => {
    // L'APPLICATION INSTALLÉE ICI EST CELLE DE CET ARBRE ; le dépôt visé en est un autre, que rien ne
    // déclare, et son dossier est accordé, comme `e:/attic/exemples` l'était dans le profil de Fabien.
    const { canal } = installer();
    const autre = depot(join(bac, "attic"));
    cap.declarerRacine(autre);
    const cible = join(autre, "exemples", "un-tango.json");
    expect(await canal("exemples:protege")({}, cible)).toBe(true);
    expect(await canal("fichier:ecrire")({}, { chemin: cible, buffer: "{}" })).toBeNull();
    expect(existsSync(cible)).toBe(false);
    const temoin = join(autre, "work.json");
    expect(await canal("fichier:ecrire")({}, { chemin: temoin, buffer: "{}" }), "le canal n'écrit plus rien dans ce dépôt").toBe(temoin);
  });

  it("`fichier:copier` REFUSE UNE CIBLE SOUS LES EXEMPLES, et copie à côté", async () => {
    const { canal } = installer();
    cap.declarerRacine(EXEMPLES_DU_DEPOT);
    cap.declarerRacine(bac);
    const source = join(bac, "source.json");
    writeFileSync(source, "{}");
    const s = sonde();
    try {
      expect(await canal("fichier:copier")({}, { source, cible: s })).toBeNull();
      expect(existsSync(s)).toBe(false);
      const temoin = join(bac, "copie.json");
      expect(await canal("fichier:copier")({}, { source, cible: temoin })).toBe(temoin);
    } finally { nettoyer(s); }
  });

  it("`fichier:supprimer` REFUSE D'EFFACER SOUS LES EXEMPLES, et efface à côté", async () => {
    const { canal } = installer();
    cap.declarerRacine(EXEMPLES_DU_DEPOT);
    cap.declarerRacine(bac);
    // UNE SONDE ABSENTE SUFFIT : le canal rend vrai pour un fichier absent qu'il avait le droit
    // d'effacer, faux pour un refus. Aucun exemple n'est donc exposé si le garde tombe.
    expect(await canal("fichier:supprimer")({}, sonde())).toBe(false);
    const temoin = join(bac, "jetable.json");
    writeFileSync(temoin, "{}");
    expect(await canal("fichier:supprimer")({}, temoin)).toBe(true);
    expect(existsSync(temoin)).toBe(false);
  });

  it("`fichier:sauvegarder` MONTRE LE MESSAGE, ROUVRE LE DIALOGUE SUR LE DOSSIER DE TRAVAIL, et écrit la copie", async () => {
    const s = sonde();
    const copie = join(bac, "travail", "copie.json");
    mkdirSync(join(bac, "travail"));
    const { canal, propositions, messages } = installer({ dialogues: [s, copie] });
    try {
      const rendu = await canal("fichier:sauvegarder")({}, {
        defaultPath: join(bac, "travail", "propose.json"), data: '{"a":1}',
        messageExemple: "MESSAGE TRADUIT", dossierTravail: join(bac, "travail"),
      });
      expect(rendu).toBe(copie);
      expect(readFileSync(copie, "utf8")).toBe('{"a":1}');
      expect(existsSync(s), "l'exemple a été écrit").toBe(false);
      expect(messages, "le message du rendu est montré, une fois").toEqual(["MESSAGE TRADUIT"]);
      expect(propositions, "le dialogue se rouvre dans le dossier de travail, sous le même nom")
        .toEqual([join(bac, "travail", "propose.json"), join(bac, "travail", basename(s))]);
    } finally { nettoyer(s); }
  });

  it("UN DIALOGUE FERMÉ APRÈS LE MESSAGE N'ÉCRIT RIEN ; sans message du rendu, celui de la langue du système", async () => {
    for (const [locale, attendu] of [["fr-FR", ex.MESSAGE_DOSSIER.fr], ["en-GB", ex.MESSAGE_DOSSIER.en]]) {
      const s = sonde();
      const { canal, messages } = installer({ dialogues: [s, undefined], locale });
      try {
        expect(await canal("fichier:sauvegarder")({}, { data: "{}", dossierTravail: bac })).toBeNull();
        expect(existsSync(s)).toBe(false);
        expect(messages).toEqual([attendu]);
      } finally { nettoyer(s); }
    }
  });

  it("`fichier:sauvegarder-binaire` NE LAISSE RIEN ENREGISTRER SOUS LES EXEMPLES non plus", async () => {
    const s = sonde();
    const copie = join(bac, "film.mp4");
    const { canal, messages } = installer({ dialogues: [s, copie] });
    try {
      const rendu = await canal("fichier:sauvegarder-binaire")({}, { buffer: new Uint8Array([1, 2, 3]), dossierTravail: bac });
      expect(rendu).toBe(copie);
      expect([...readFileSync(copie)]).toEqual([1, 2, 3]);
      expect(existsSync(s)).toBe(false);
      expect(messages.length).toBe(1);
    } finally { nettoyer(s); }
  });
});

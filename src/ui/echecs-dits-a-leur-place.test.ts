// @vitest-environment jsdom
// ui/echecs-dits-a-leur-place.test.ts — Les chemins graves disent leur échec là où il a eu lieu (D29-C).
//
// LE FILET DE `ui/rejets-non-tenus.ts` DIT QU'UNE ACTION N'A PAS ABOUTI, sans savoir laquelle. Les
// chemins qu'un utilisateur rencontre le plus le disent donc à leur place, relevés le 2026-12-13 :
// - l'enregistrement du projet. Mesuré dans l'application : Ctrl+S sur un projet en lecture seule,
//   le dialogue prérempli confirmé, n'écrivait rien et ne disait rien ;
// - les 💾 et l'export du paquet, par `sauvegarderBinaire`, dont le gestionnaire n'attrape rien ;
// - le micro qui ne s'ouvre pas, dont le bouton semblait mort ;
// - le téléchargement des modèles, dont le bouton restait mort jusqu'au rechargement.
// Aucun de ces cas ne doit laisser de rejet : vitest en ferait un échec.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { traduire } from "../i18n";
import { ecrireParLePont } from "./ecriture-projet";
import { enregistrerParLeDialogue, type PontBinaire } from "./enregistrer-par-le-dialogue";
import { EnregistreurInspecteur } from "./InspecteurCaptures";
import { arreterLesCaptures } from "./captures-en-cours";
import { BoutonModeles } from "./BoutonModeles";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// `__dirname`, et non `import.meta.url` : sous jsdom, celle-ci n'est pas une adresse `file:`.
const SRC = resolve(__dirname, "..");
const IPC = (canal: string, e: string) => new Error(`Error invoking remote method '${canal}': Error: ${e}`);
const EPERM = "EPERM: operation not permitted, open 'C:\\t\\projet.json'";

let alertes: string[];
beforeEach(() => {
  alertes = [];
  localStorage.clear();
  vi.stubGlobal("alert", (m: string) => { alertes.push(m); });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const demande = (currentFilePath: string | null, forceDialog = false) => ({
  json: "{}", currentFilePath, forceDialog, defaultName: currentFilePath ? undefined : "attic.json", repertoire: "D:\\t",
  t: (c: string) => traduire(c),
});

describe("l'enregistrement du projet", () => {
  it("CTRL+S SUR UN FICHIER QUE LE PONT NE PEUT PAS ÉCRIRE : l'échec se dit, et rien n'est tenu pour écrit", async () => {
    const api = {
      ecrireFichier: async () => null,
      sauvegarderFichier: async () => { throw IPC("fichier:sauvegarder", EPERM); },
    };
    await expect(ecrireParLePont(api, demande("C:\\t\\projet.json"))).resolves.toEqual({ abandon: false, chemin: null });
    expect(alertes).toEqual([`Le projet n'a pas été enregistré : ${EPERM}`]);
  });
  it("« Enregistrer sous » vers un fichier verrouillé, de même, en anglais", async () => {
    localStorage.setItem("attic-lang", "en");
    const api = { sauvegarderFichier: async () => { throw IPC("fichier:sauvegarder", EPERM); } };
    await expect(ecrireParLePont(api, demande("C:\\t\\projet.json", true))).resolves.toEqual({ abandon: false, chemin: null });
    expect(alertes).toEqual([`The project was not saved: ${EPERM}`]);
  });
  it("un enregistrement qui réussit ne dit rien", async () => {
    const api = { sauvegarderFichier: async () => "C:\\t\\neuf.json" };
    await expect(ecrireParLePont(api, demande(null))).resolves.toEqual({ abandon: false, chemin: "C:\\t\\neuf.json" });
    expect(alertes).toEqual([]);
  });
});

describe("les 💾 et le paquet", () => {
  const options = { defaultPath: "film.mp4", filters: [{ name: "MP4", extensions: ["mp4"] }] };
  it("UN FICHIER TENU PAR UN AUTRE PROGRAMME : l'échec se dit, et rend ce que rend un dialogue fermé", async () => {
    const api: PontBinaire = { sauvegarderBinaire: async () => { throw IPC("fichier:sauvegarder-binaire", "EBUSY: resource busy or locked"); } };
    await expect(enregistrerParLeDialogue(api, options, () => new ArrayBuffer(4))).resolves.toBeNull();
    expect(alertes).toEqual(["Le fichier n'a pas été enregistré : EBUSY: resource busy or locked"]);
  });
  it("des octets qu'on ne peut plus lire : l'échec se dit, et le dialogue ne s'ouvre pas", async () => {
    const sauvegarderBinaire = vi.fn(async () => "x");
    await expect(enregistrerParLeDialogue({ sauvegarderBinaire }, options, async () => { throw new TypeError("Failed to fetch"); })).resolves.toBeNull();
    expect(sauvegarderBinaire).not.toHaveBeenCalled();
    expect(alertes).toEqual(["Le fichier n'a pas été enregistré : Failed to fetch"]);
  });
  it("un enregistrement qui réussit rend son chemin, et passe les octets", async () => {
    const octets = new Uint8Array([1, 2, 3]);
    const sauvegarderBinaire = vi.fn(async () => "C:\\t\\film.mp4");
    await expect(enregistrerParLeDialogue({ sauvegarderBinaire }, options, () => octets)).resolves.toBe("C:\\t\\film.mp4");
    expect(sauvegarderBinaire).toHaveBeenCalledWith({ ...options, buffer: octets });
    expect(alertes).toEqual([]);
  });

  // UNE FORME, ET NON UN NOM : tout appel à `sauvegarderBinaire` passe par l'aide. Le garde compte
  // aussi ce qu'il a vu, pour ne pas passer au vert en ne trouvant plus rien.
  it("SEULE L'AIDE APPELLE `sauvegarderBinaire` : un 💾 de plus ne peut pas se taire", () => {
    const appels: string[] = [];
    const parcourir = (dossier: string) => {
      for (const nom of readdirSync(dossier)) {
        const chemin = join(dossier, nom);
        if (statSync(chemin).isDirectory()) { parcourir(chemin); continue; }
        if (!/\.(ts|tsx)$/.test(nom) || /\.test\.tsx?$/.test(nom)) continue;
        const texte = readFileSync(chemin, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
        const n = texte.match(/\.sauvegarderBinaire\??\.?\s*\(/g)?.length ?? 0;
        appels.push(...Array<string>(n).fill(relative(SRC, chemin).replace(/\\/g, "/")));
      }
    };
    parcourir(SRC);
    expect(appels).toEqual(["ui/enregistrer-par-le-dialogue.ts"]);
  });
});

describe("le micro", () => {
  let conteneur: HTMLDivElement;
  let racine: Root;
  let pistes: { stopped: boolean }[];
  const montrer = async (parametres: Record<string, string>) => {
    await act(async () => {
      racine.render(createElement(EnregistreurInspecteur, {
        noeud: { id: "micro", data: { ficheId: "enregistreur-audio", parametres } } as never,
        onEnregistrer: () => {}, onOuvrirPrise: () => ({ ajouter() {}, remplacer() {}, terminer: async () => null, abandonner: async () => {} }),
      }));
    });
  };
  const enregistrer = async () => {
    await act(async () => { conteneur.querySelector<HTMLButtonElement>("button.attic-node-btn-record")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  };
  const micro = (getUserMedia: () => Promise<unknown>) => Object.defineProperty(navigator, "mediaDevices", {
    configurable: true, value: { getUserMedia, enumerateDevices: async () => [] },
  });
  beforeEach(() => {
    pistes = [];
    conteneur = document.createElement("div");
    racine = createRoot(conteneur);
  });
  afterEach(async () => { await act(async () => { racine.unmount(); }); arreterLesCaptures(); });

  it("UN MICRO TENU PAR UN AUTRE PROGRAMME : le refus se dit, au lieu d'un bouton qui semble mort", async () => {
    micro(async () => { throw Object.assign(new Error("Could not start audio source"), { name: "NotReadableError" }); });
    await montrer({});
    await enregistrer();
    expect(alertes.at(-1)).toBe("Le micro n'a pas pu s'ouvrir : Could not start audio source");
  });
  it("LE « PÉRIPHÉRIQUE » D'UNE AUTRE MACHINE : la phrase dit de quoi il s'agit", async () => {
    micro(async () => { throw Object.assign(new Error(""), { name: "OverconstrainedError", constraint: "deviceId" }); });
    await montrer({ "Périphérique": "carte-usb-absente" });
    await enregistrer();
    expect(alertes.at(-1)).toBe(traduire("msg.microAbsent"));
  });
  it("UN FLUX OUVERT DONT LA CAPTURE NE DÉMARRE PAS EST REFERMÉ : le micro ne reste pas allumé", async () => {
    micro(async () => {
      const piste = { stopped: false, stop() { piste.stopped = true; } };
      pistes.push(piste);
      return { getTracks: () => [piste] };
    });
    vi.stubGlobal("MediaRecorder", class { constructor() { throw new Error("NotSupportedError: format refusé"); } });
    await montrer({});
    await enregistrer();
    expect(alertes.at(-1)).toBe("Le micro n'a pas pu s'ouvrir : NotSupportedError: format refusé");
    expect(pistes.map((p) => p.stopped)).toContain(true);
    expect(pistes.at(-1)!.stopped).toBe(true);
  });
});

describe("les modèles", () => {
  const ETAT = {
    complets: 0, total: 1, octetsAPrendre: 10, manquants: ["m1"], sansAdresse: [],
    modeles: [{ id: "m1", nom: "M1", octets: 10, complet: false, partiel: false, telechargeable: true }],
  };

  /** Le bouton, monté sur ce faux pont, et de quoi cliquer dedans. */
  async function monter(pont: object) {
    vi.stubGlobal("api", { modelesEtat: async () => ETAT, modelesProgression: () => () => {}, ...pont });
    const conteneur = document.createElement("div");
    const racine = createRoot(conteneur);
    const attendre = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
    const cliquer = async (selecteur: string) => {
      await act(async () => { conteneur.querySelector<HTMLElement>(selecteur)!.click(); });
      await attendre();
    };
    await act(async () => { racine.render(createElement(BoutonModeles, { etiquette: "Modèles" })); });
    await attendre();
    return { conteneur, cliquer, demonter: () => act(async () => { racine.unmount(); }) };
  }

  it("UN PONT QUI LÈVE NE LAISSE PLUS LE BOUTON MORT : l'échec se dit, et un second clic repart", async () => {
    const modelesTelecharger = vi.fn(async () => { throw IPC("modeles:telecharger", "ECONNRESET"); });
    const { conteneur, cliquer, demonter } = await monter({ modelesTelecharger });
    await cliquer("button.attic-btn-icon");
    await cliquer("button.attic-modeles-tout");
    expect(modelesTelecharger).toHaveBeenCalledTimes(1);
    expect(conteneur.querySelector("button.attic-btn-icon")!.getAttribute("aria-label")).toContain("ECONNRESET");
    await cliquer("button.attic-btn-icon");
    await cliquer("button.attic-modeles-tout");
    expect(modelesTelecharger).toHaveBeenCalledTimes(2);
    await demonter();
  });

  it("LES MODÈLES RESTÉS DANS L'ANCIEN DOSSIER SE DISENT EN TÊTE, « Déplacer » les amène, et son échec s'écrit là", async () => {
    let ancien: object | null = { dossier: "C:\\vieux", vers: "E:\\neuf", octets: 30.1e9, nombre: 412, sert: false };
    const modelesDeplacer = vi.fn(async () => {
      if (modelesDeplacer.mock.calls.length === 1) return { ok: false, erreur: "x", place: { besoin: 30.1e9, libre: 12e9 } };
      ancien = null;
      return { ok: true, nombre: 412, octets: 30.1e9 };
    });
    const { conteneur, cliquer, demonter } = await monter({ modelesEtat: async () => ({ ...ETAT, ancien }), modelesDeplacer });
    const avis = () => conteneur.querySelector(".attic-modeles-panneau > :first-child")!;
    await cliquer("button.attic-btn-icon");
    expect(avis().textContent).toMatch(/30,1 Go.*C:\\vieux.*E:\\neuf.*Déplacer/);
    await cliquer(".attic-modeles-ancien button");
    await cliquer("button.attic-btn-icon");
    expect(avis().textContent).toMatch(/Place insuffisante.*30,1 Go.*12,0 Go/);
    await cliquer(".attic-modeles-ancien button");
    await cliquer("button.attic-btn-icon");
    expect(modelesDeplacer).toHaveBeenCalledTimes(2);
    expect(conteneur.querySelector(".attic-modeles-ancien")).toBeNull();
    await demonter();
  });
});

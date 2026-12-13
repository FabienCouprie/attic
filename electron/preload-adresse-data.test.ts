// electron/preload-adresse-data.test.ts — Un gros son ne tue plus la page par son adresse `data:` (D23-A′).
//
// `lireFichierAudio` fabriquait l'adresse `data:` de tout son qu'il lisait. Mesuré dans Electron 43 le
// 2026-12-13 : jusqu'à 536 870 888 caractères (la plus longue chaîne de V8) elle est rendue ; au-delà
// elle revient vide ; à partir de 1,62 Go de fichier, la page plante, et la relecture d'un projet qui
// nomme ce fichier la refait planter à chaque ouverture. Les bornes sont dans `preload.cjs`.
//
// Le préchargement n'est chargé que par Electron. Il est chargé ici sur un faux « electron », comme
// dans `preload-fermeture.test.ts`, et `FileReader` est une doublure qui note ce qu'on lui donne :
// des octets qui annoncent leur taille suffisent, sans qu'aucun gigaoctet soit alloué.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const exiger = createRequire(import.meta.url);

/** Ce que `fichier:lire-audio` rend au pont : des octets d'une taille donnée, un type et un nom. */
type Rendu = { donnees: { byteLength: number }; mime: string; nom: string };

/** Charge le préchargement sur un faux « electron » dont `invoke` rend `rendu`. */
function chargerLePont(rendu: Rendu | null) {
  let api: Record<string, (...args: unknown[]) => Promise<any>> = {};
  const electron = {
    contextBridge: { exposeInMainWorld: (_nom: string, a: typeof api) => { api = a; } },
    ipcRenderer: { on: () => undefined, removeListener: () => undefined, send: () => undefined, invoke: async () => rendu, sendSync: () => undefined },
    webUtils: {},
  };
  const cheminElectron = exiger.resolve("electron");
  const cheminPont = exiger.resolve("./preload.cjs");
  const avant = exiger.cache[cheminElectron];
  exiger.cache[cheminElectron] = { id: cheminElectron, filename: cheminElectron, loaded: true, exports: electron } as unknown as NodeJS.Module;
  delete exiger.cache[cheminPont];
  try {
    exiger(cheminPont);
  } finally {
    if (avant) exiger.cache[cheminElectron] = avant; else delete exiger.cache[cheminElectron];
    delete exiger.cache[cheminPont];
  }
  return api;
}

/** Les adresses demandées à la doublure de `FileReader`, par le type et la taille annoncée. */
let demandees: { type: string; octets: number }[];

beforeEach(() => {
  demandees = [];
  vi.stubGlobal("Blob", class {
    type: string; octets: number;
    constructor(parts: { byteLength: number }[], o: { type?: string } = {}) { this.type = o.type ?? ""; this.octets = parts[0].byteLength; }
  });
  vi.stubGlobal("FileReader", class {
    result: string | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL(b: { type: string; octets: number }) {
      demandees.push({ type: b.type, octets: b.octets });
      this.result = `data:${b.type};base64,AAAA`;
      queueMicrotask(() => this.onload?.());
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

const lire = (octets: number, mime = "audio/wav") =>
  chargerLePont({ donnees: { byteLength: octets }, mime, nom: "son.wav" }).lireFichierAudio("C:/sons/son.wav");

describe("lireFichierAudio : l'adresse data: n'est fabriquée que là où elle peut l'être", () => {
  it("un son ordinaire reçoit son adresse, comme avant", async () => {
    const r = await lire(1_000_000);
    expect(r.url).toBe("data:audio/wav;base64,AAAA");
    expect(demandees).toEqual([{ type: "audio/wav", octets: 1_000_000 }]);
  });

  it("LES DEUX POINTS MESURÉS, sans type comme à la mesure : 536 870 881 caractères rendus, 536 870 889 non", async () => {
    // 37 caractères d'en-tête (« data:application/octet-stream;base64, ») et 4 par tranche de 3 octets.
    const rendu = await lire(402_653_133, "");
    expect(demandees, "l'adresse de 536 870 881 caractères est demandée").toHaveLength(1);
    expect(rendu.url).not.toBe("");
    const vide = await lire(402_653_139, "");
    expect(demandees, "celle de 536 870 889 caractères ne l'est plus").toHaveLength(1);
    expect(vide.url).toBe("");
  });

  it("LA BORNE EST LA PLUS LONGUE CHAÎNE PERMISE, ELLE COMPRISE : 536 870 888 caractères tout juste se demandent", async () => {
    // « audio/x-wav » : 13 + 11 + 4 × 134 217 716 = 536 870 888.
    await lire(402_653_148, "audio/x-wav");
    expect(demandees).toHaveLength(1);
    await lire(402_653_149, "audio/x-wav");
    expect(demandees).toHaveLength(1);
  });

  it("L'EN-TÊTE COMPTE : le même nombre d'octets passe sous un type court et non sous un long", async () => {
    // 402 653 148 octets : 536 870 886 caractères sous « audio/wav », 536 870 901 sans type.
    await lire(402_653_148, "audio/wav");
    expect(demandees).toHaveLength(1);
    const r = await lire(402_653_148, "");
    expect(demandees).toHaveLength(1);
    expect(r.url).toBe("");
  });

  it("LE FICHIER MESURÉ, 2 073 600 044 octets, ne demande aucune adresse et rend ses octets et son nom", async () => {
    const donnees = { byteLength: 2_073_600_044 };
    const r = await chargerLePont({ donnees, mime: "audio/wav", nom: "six-1h.wav" }).lireFichierAudio("C:/sons/six-1h.wav");
    expect(demandees).toEqual([]);
    expect(r).toEqual({ url: "", donnees, nom: "six-1h.wav" });
    expect(r.donnees, "les octets mêmes, sans copie").toBe(donnees);
  });

  it("un fichier que le principal n'a pas lu reste null", async () => {
    expect(await chargerLePont(null).lireFichierAudio("C:/absent.wav")).toBeNull();
  });
});

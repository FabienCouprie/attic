// @vitest-environment jsdom
// ui/copie-du-stockage.test.ts — Un stockage revenu vide reprend sa copie, et elle seule la reprend (D79-A).
//
// LE PRINCIPAL EST UN TÉMOIN qui garde le dernier texte confié, comme `electron/copie-du-stockage.cjs` garde
// son fichier ; ce module-là a ses propres cas. Chaque séance relit le module : ce qu'il retient est perdu à
// la fermeture, comme dans l'application.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { CLE_TEMOIN } from "./sauvegarde-avant-maj";

let fichier: string | null;
let envois: string[];
let demandes: number;
let refuser: boolean;

const pont = {
  stockageCopier: async (texte: string) => { envois.push(texte); if (refuser) return false; fichier = texte; return true; },
  stockageReprendre: async () => { demandes++; return fichier === null ? null : JSON.parse(fichier); },
};
/** Une séance neuve : le module est relu, le stockage reste tel que la précédente l'a laissé. */
const seance = async () => { vi.resetModules(); return import("./copie-du-stockage"); };
const poser = (entrees: Record<string, string>) => { for (const [c, v] of Object.entries(entrees)) localStorage.setItem(c, v); };
const contenu = () => Object.fromEntries(Object.keys(localStorage).map((c) => [c, localStorage.getItem(c)]));

const TRAVAIL = {
  "attic-encours": '{"nodes":[{"id":"son"}],"fenetre":"f1"}',
  "attic-current-file-path": "C:\\projets\\B.json",
  "attic-reprise:f1": '{"encours":"…","fichier":null}',
  "attic-reprise:f2": '{"encours":"…","fichier":null}',
  "attic-meta:outil": '{"id":"outil"}',
  "attic-node:n": "{}",
  "attic-lang": "en",
  "attic-repertoire": "D:\\Musique",
  "attic-sf2-nom": "Piano.sf2",
  "une-cle-de-demain": "é\u0000\ud83c\udfb9",
};

beforeEach(() => {
  fichier = null; envois = []; demandes = 0; refuser = false;
  localStorage.clear();
  vi.stubGlobal("api", pont);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear(); });

describe("le stockage perdu revient de sa copie", () => {
  it("TOUTES LES CLÉS REVIENNENT, graphe, fenêtres, outils et réglages, avec la date de la copie", async () => {
    poser(TRAVAIL);
    await (await seance()).copierLeStockage();
    localStorage.clear();
    const date = await (await seance()).reprendreLaCopie();
    expect(contenu()).toEqual(TRAVAIL);
    expect(Math.abs(Date.parse(date!) - Date.now())).toBeLessThan(60_000);
  });

  it("UN STOCKAGE VIVANT NE DEMANDE RIEN : la copie, plus ancienne, ne recouvre aucun geste", async () => {
    poser(TRAVAIL);
    await (await seance()).copierLeStockage();
    // Son seul graphe fermé sans l'enregistrer (D64-A), il ne lui reste que le témoin de la séance.
    localStorage.clear();
    (await seance()).tenirLaCopie()();
    expect(Object.keys(localStorage)).toEqual([CLE_TEMOIN]);
    expect(await (await seance()).reprendreLaCopie()).toBeNull();
    expect(demandes).toBe(0);
    expect(Object.keys(localStorage)).toEqual([CLE_TEMOIN]);
  });

  it.each([["une reprise", true], ["un premier lancement", false]])("APRÈS %s, LA COPIE SE TIENT : le geste suivant y est", async (_nom, perdu) => {
    if (perdu) { poser(TRAVAIL); await (await seance()).copierLeStockage(); localStorage.clear(); }
    const m = await seance();
    await m.reprendreLaCopie();
    m.tenirLaCopie()();
    poser({ "attic-encours": "{}" });
    await m.copierLeStockage();
    expect(JSON.parse(fichier!).entrees).toEqual({ ...(perdu ? TRAVAIL : {}), "attic-encours": "{}", [CLE_TEMOIN]: "1" });
  });

  it("au premier lancement, rien n'est rendu ni dit", async () => {
    const m = await seance();
    const date = await m.reprendreLaCopie();
    expect([demandes, date, m.messageDeLaCopie(date)]).toEqual([1, null, []]);
    expect(contenu()).toEqual({});
  });

  it("hors d'Electron, rien ne se demande et rien ne lève", async () => {
    vi.stubGlobal("api", undefined);
    poser(TRAVAIL);
    const m = await seance();
    expect(await m.reprendreLaCopie()).toBeNull();
    await m.copierEnPartant();
    expect(envois).toEqual([]);
  });

  it("UNE REPRISE QUI ÉCHOUE EN ROUTE NE LÈVE PAS, et la copie entière n'est pas recouverte par sa moitié", async () => {
    poser(TRAVAIL);
    await (await seance()).copierLeStockage();
    const entiere = fichier;
    localStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ecrire = Storage.prototype.setItem;
    let reste = 3;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, c: string, v: string) {
      if (reste-- <= 0) throw new DOMException("plein", "QuotaExceededError");
      ecrire.call(this, c, v);
    });
    const m = await seance();
    expect(await m.reprendreLaCopie()).toBeNull();
    expect(Object.keys(localStorage).length).toBe(3);
    await m.copierLeStockage();
    expect(fichier).toBe(entiere);
  });

  it("UNE COPIE QUI NE SE LIT PAS SUR LE MOMENT EST GARDÉE : ni recouverte, ni oubliée au lancement suivant", async () => {
    poser(TRAVAIL);
    await (await seance()).copierLeStockage();
    const entiere = fichier;
    localStorage.clear();
    const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("api", { ...pont, stockageReprendre: async () => { throw new Error("EBUSY: resource busy or locked"); } });
    const m = await seance();
    expect(await m.reprendreLaCopie()).toBeNull();
    expect(String(erreur.mock.calls[0][0]), "le journal la compte en erreur").toContain(MARQUE_FRONTIERE);
    m.tenirLaCopie()();
    poser({ "attic-encours": "{}" });
    await m.copierLeStockage();
    expect(fichier).toBe(entiere);
    localStorage.removeItem("attic-encours");
    vi.stubGlobal("api", pont);
    expect(await (await seance()).reprendreLaCopie()).not.toBeNull();
    expect(contenu()).toEqual(TRAVAIL);
  });

  it("ELLE SE DIT, dans la langue qu'elle vient de rendre, avec sa date", async () => {
    poser(TRAVAIL);
    const { messageDeLaCopie } = await seance();
    const [anglais] = messageDeLaCopie("2026-12-20T10:15:00.000Z");
    expect(anglais).toMatch(/came back empty.*20 December 2026/);
    localStorage.setItem("attic-lang", "fr");
    const [francais] = messageDeLaCopie("2026-12-20T10:15:00.000Z");
    expect(francais).toMatch(/revenu vide.*20 décembre 2026/);
    expect(francais + anglais).not.toContain("{date}");
  });
});

describe("la copie se tient pendant la séance", () => {
  it("RIEN NE PART TANT QUE RIEN NE CHANGE ; une clé ajoutée, changée ou retirée suffit", async () => {
    poser(TRAVAIL);
    const m = await seance();
    await m.copierLeStockage(); await m.copierLeStockage();
    expect(envois.length).toBe(1);
    localStorage.setItem("attic-repertoire", "E:\\Sons"); await m.copierLeStockage();
    localStorage.setItem("attic-friction", "1"); await m.copierLeStockage();
    localStorage.removeItem("attic-reprise:f2"); await m.copierLeStockage();
    await m.copierLeStockage();
    expect(envois.length).toBe(4);
    expect(JSON.parse(fichier!).entrees).toEqual(contenu());
  });

  it("UNE COPIE REFUSÉE SE RETENTE au tour suivant, sans nouveau geste", async () => {
    poser(TRAVAIL);
    const m = await seance();
    refuser = true; await m.copierLeStockage();
    refuser = false; await m.copierLeStockage();
    expect(JSON.parse(fichier!).entrees).toEqual(TRAVAIL);
  });

  it("UN STOCKAGE VIDE NE RECOUVRE JAMAIS LA COPIE", async () => {
    poser(TRAVAIL);
    await (await seance()).copierLeStockage();
    const bonne = fichier;
    localStorage.clear();
    poser({ "attic-palette-ouverte": "true" });
    await (await seance()).copierLeStockage();
    expect(fichier).toBe(bonne);
  });

  it("un geste est dans la copie au bout d'un tour, et plus rien ne part une fois arrêtée", async () => {
    vi.useFakeTimers();
    poser(TRAVAIL);
    const m = await seance();
    const arreter = m.tenirLaCopie();
    await vi.advanceTimersByTimeAsync(m.PERIODE_DE_LA_COPIE_MS);
    localStorage.setItem("attic-encours", "{}");
    await vi.advanceTimersByTimeAsync(m.PERIODE_DE_LA_COPIE_MS);
    expect(JSON.parse(fichier!).entrees["attic-encours"]).toBe("{}");
    arreter();
    localStorage.setItem("attic-encours", "{ }");
    await vi.advanceTimersByTimeAsync(10 * m.PERIODE_DE_LA_COPIE_MS);
    expect(envois.length).toBe(2);
  });

  it("EN PARTANT, UN PRINCIPAL QUI NE RÉPOND PLUS NE RETIENT PAS LA FENÊTRE", async () => {
    vi.useFakeTimers();
    poser(TRAVAIL);
    vi.stubGlobal("api", { ...pont, stockageCopier: () => new Promise(() => {}) });
    const m = await seance();
    let partie = false;
    void m.copierEnPartant().then(() => { partie = true; });
    await vi.advanceTimersByTimeAsync(m.BORNE_A_LA_FERMETURE_MS - 1);
    expect(partie).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(partie).toBe(true);
  });
});

describe("l'ordre du lancement", () => {
  it("LA COPIE REVIENT AVANT QUE L'ATELIER NE LISE LE STOCKAGE, et ne se tient qu'ensuite", () => {
    const source = readFileSync(resolve(__dirname, "../main.tsx"), "utf8").replace(/\r\n/g, "\n");
    expect(source).toMatch(/Promise\.all\(\[domainePret, reprendreLaCopie\(\)\]\)\.then\(\(\[, copieDu\]\) => \{\n\s*demarrerAtelier\(copieDu\);\n\s*tenirLaCopie\(\);\n\s*createRoot/);
  });
});

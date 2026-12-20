// electron/copie-du-stockage.test.ts — La copie du stockage de la page s'écrit entière, se relit, et se dit (D79-A).
//
// SUR UN VRAI DOSSIER : ce qui compte est ce que le disque garde quand une écriture échoue. Les échecs sont
// provoqués par un `fs` dont un seul appel refuse.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, promises, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error module CommonJS sans types
import { creerCopieDuStockage, FICHIER, FICHIER_ILLISIBLE, installerCopieDuStockage } from "./copie-du-stockage.cjs";

let dossier: string;
let dites: { niveau: string; cle: string; message: string }[];
const journal = { noter: (e: { niveau: string; cle: string; message: string }) => { dites.push(e); } };
const copieDe = (fsp: unknown = promises, langue = "fr") => creerCopieDuStockage({ dossier, journal, etat: { langue }, fsp });
const texte = (x: number) => JSON.stringify({ date: "2026-12-20T10:00:00.000Z", entrees: { "attic-encours": `{"x":${x}}`, "attic-lang": "fr" } });
const chemin = () => join(dossier, FICHIER);

beforeEach(() => { dossier = mkdtempSync(join(tmpdir(), "copie-stockage-")); dites = []; });
afterEach(() => { rmSync(dossier, { recursive: true, force: true }); });

describe("la copie du stockage, dans un fichier à part", () => {
  it("SE RELIT À LA SÉANCE SUIVANTE, clé pour clé, et le journal le dit", async () => {
    expect(await copieDe().copier(texte(1))).toBe(true);
    expect(await copieDe().copier(texte(2))).toBe(true);
    expect(readdirSync(dossier), "rien ne reste à côté de la copie").toEqual([FICHIER]);
    expect(await copieDe().reprendre()).toEqual(JSON.parse(texte(2)));
    expect(dites.map((d) => [d.niveau, d.cle])).toEqual([["erreur", "stockage.copie.rendue"]]);
    expect(dites[0].message).not.toContain("{");
    expect(existsSync(chemin()), "elle reste : la base peut revenir vide encore une fois").toBe(true);
  });

  it("au premier lancement, pas de copie : rien à rendre, et rien à dire", async () => {
    expect(await copieDe().reprendre()).toBeNull();
    expect(dites).toEqual([]);
  });

  it("UN DISQUE QUI REFUSE LAISSE LA COPIE D'AVANT ENTIÈRE, et ne le dit qu'une fois par panne", async () => {
    await copieDe().copier(texte(1));
    let plein = true;
    const fsp = {
      ...promises,
      open: async (...a: Parameters<typeof promises.open>) => {
        const h = await promises.open(...a);
        if (plein) h.writeFile = async () => { await h.write("{\"date\":"); throw new Error("ENOSPC: no space left on device, write"); };
        return h;
      },
    };
    const copie = copieDe(fsp);
    expect([await copie.copier(texte(2)), await copie.copier(texte(3))]).toEqual([false, false]);
    expect(readFileSync(chemin(), "utf8")).toBe(texte(1));
    expect(dites.map((d) => d.cle)).toEqual(["stockage.copie.echec"]);
    expect(dites[0].message).toContain("ENOSPC");
    plein = false;
    expect(await copie.copier(texte(4))).toBe(true);
    expect(readFileSync(chemin(), "utf8")).toBe(texte(4));
    plein = true;
    await copie.copier(texte(5));
    expect(dites.length, "une seconde panne se dit aussi").toBe(2);
  });

  it("la copie est poussée sur le disque AVANT de prendre la place de l'ancienne", async () => {
    const ordre: string[] = [];
    const fsp = {
      ...promises,
      open: async (...a: Parameters<typeof promises.open>) => {
        const h = await promises.open(...a);
        const pousser = h.sync.bind(h);
        h.sync = async () => { await pousser(); ordre.push("poussée"); };
        return h;
      },
      rename: async (a: string, b: string) => { ordre.push("renommée"); return promises.rename(a, b); },
    };
    await copieDe(fsp).copier(texte(1));
    expect(ordre).toEqual(["poussée", "renommée"]);
  });

  it("DEUX FENÊTRES QUI COPIENT ENSEMBLE passent l'une après l'autre : la dernière demande l'emporte", async () => {
    const copie = copieDe();
    expect(await Promise.all([1, 2, 3, 4, 5].map((x) => copie.copier(texte(x))))).toEqual([true, true, true, true, true]);
    expect(readFileSync(chemin(), "utf8")).toBe(texte(5));
  });

  it("autre chose qu'un texte ne recouvre rien", async () => {
    const copie = copieDe();
    await copie.copier(texte(1));
    expect(await copie.copier({ date: "", entrees: {} })).toBe(false);
    expect(await copie.copier(undefined)).toBe(false);
    // Des octets, eux, s'écriraient sans erreur.
    expect(await copie.copier(new Uint8Array([123, 125]))).toBe(false);
    expect(readFileSync(chemin(), "utf8")).toBe(texte(1));
    expect(dites, "ce n'est pas une panne du disque").toEqual([]);
  });

  it.each([
    ["coupée", "{\"date\":\"2026-12-20T10:00:00.000Z\",\"entr"],
    ["à zéro", "\0\0\0\0\0\0\0\0"],
    ["sans entrées", "{\"date\":\"2026-12-20T10:00:00.000Z\"}"],
    ["aux valeurs qui ne sont pas des textes", "{\"date\":\"2026-12-20T10:00:00.000Z\",\"entrees\":{\"attic-encours\":{\"x\":1}}}"],
    ["nulle", "null"],
  ])("UNE COPIE %s EST MISE DE CÔTÉ, ET DITE : la suivante ne l'écrase pas", async (_nom, brut) => {
    writeFileSync(chemin(), brut);
    const copie = copieDe();
    expect(await copie.reprendre()).toBeNull();
    expect(readFileSync(join(dossier, FICHIER_ILLISIBLE), "utf8")).toBe(brut);
    expect(dites.map((d) => [d.niveau, d.cle])).toEqual([["erreur", "stockage.copie.illisible"]]);
    expect(dites[0].message).toContain(FICHIER_ILLISIBLE);
    await copie.copier(texte(1));
    expect(readdirSync(dossier).sort()).toEqual([FICHIER_ILLISIBLE, FICHIER].sort());
  });

  it("UNE COPIE QU'UN AUTRE PROGRAMME TIENT N'EST PAS MISE DE CÔTÉ : la demande lève, et le fichier reste", async () => {
    await copieDe().copier(texte(1));
    const tenue = { ...promises, readFile: async () => { throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }); } };
    await expect(copieDe(tenue).reprendre()).rejects.toThrow("EBUSY");
    expect(readdirSync(dossier)).toEqual([FICHIER]);
    expect(await copieDe().reprendre()).toEqual(JSON.parse(texte(1)));
  });

  it("le journal suit la langue de l'interface", async () => {
    await copieDe().copier(texte(1));
    await copieDe(promises, "en").reprendre();
    expect(dites[0].message).toMatch(/^The page storage came back empty/);
  });

  it("LES DEUX CANAUX écrivent et relisent dans le profil", async () => {
    const canaux = new Map<string, (...a: unknown[]) => unknown>();
    installerCopieDuStockage({
      ipcMain: { handle: (c: string, f: (...a: unknown[]) => unknown) => { canaux.set(c, f); } },
      app: { getPath: (quoi: string) => (quoi === "userData" ? dossier : "ailleurs") },
      plantages: { journal, etat: { langue: "fr" } },
    });
    expect(await canaux.get("stockage:copier")!({}, texte(7))).toBe(true);
    expect(await canaux.get("stockage:reprendre")!({})).toEqual(JSON.parse(texte(7)));
  });
});

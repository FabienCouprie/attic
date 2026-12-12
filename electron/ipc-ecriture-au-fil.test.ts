// electron/ipc-ecriture-au-fil.test.ts — Ajouter au bout et réécrire à une place, avec les refus de l'écriture.
//
// LES DEUX CANAUX SONT INSTALLÉS AVEC UN TÉMOIN À LA PLACE D'ELECTRON, et frappés sur de vrais
// fichiers d'un dossier temporaire. Chaque refus a son témoin qui passe à côté, sous les mêmes
// conditions moins une : un refus ne prouve rien si le canal ne sait plus écrire du tout.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const cap = exiger("./capacites-chemins.cjs");
const ex = exiger("./exemples-proteges.cjs");
const { installerIpcEcritureAuFil } = exiger("./ipc-ecriture-au-fil.cjs");

type Canal = (evenement: unknown, demande: unknown) => Promise<unknown>;

let bac: string;
let canaux: Map<string, Canal>;
beforeEach(() => {
  bac = mkdtempSync(join(tmpdir(), "attic-ecriture-au-fil-"));
  cap.oublierLesRacines();
  ex.oublierLesExemples();
  vi.spyOn(console, "error").mockImplementation(() => {});
  canaux = new Map();
  installerIpcEcritureAuFil({ ipcMain: { handle: (nom: string, f: Canal) => canaux.set(nom, f) } });
});
afterEach(() => {
  rmSync(bac, { recursive: true, force: true });
  cap.oublierLesRacines();
  ex.oublierLesExemples();
  vi.restoreAllMocks();
});

const ajouter = (chemin: string, octets: number[]) =>
  canaux.get("fichier:ajouter")!(null, { chemin, buffer: new Uint8Array(octets) });
const reecrire = (chemin: string, position: unknown, octets: number[]) =>
  canaux.get("fichier:reecrire")!(null, { chemin, position, buffer: new Uint8Array(octets) });
const contenu = (chemin: string) => [...readFileSync(chemin)];

/** Un fichier de quatre octets sous une racine déclarée. */
function fichierSousRacine(nom = "compilation.wav"): string {
  cap.declarerRacine(bac);
  const chemin = join(bac, nom);
  writeFileSync(chemin, Buffer.from([1, 2, 3, 4]));
  return chemin;
}

describe("les deux canaux de l'écriture au fil", () => {
  it("s'installent tous les deux", () => {
    expect([...canaux.keys()].sort()).toEqual(["fichier:ajouter", "fichier:reecrire"]);
  });

  it("AJOUTER ALLONGE LE FICHIER, dans l'ordre des appels", async () => {
    const f = fichierSousRacine();
    expect(await ajouter(f, [5, 6])).toBe(f);
    expect(await ajouter(f, [7])).toBe(f);
    expect(contenu(f)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("RÉÉCRIRE REMPLACE SANS ALLONGER, au début comme à la fin", async () => {
    const f = fichierSousRacine();
    expect(await reecrire(f, 0, [9, 9])).toBe(f);
    expect(await reecrire(f, 3, [8])).toBe(f);
    expect(contenu(f)).toEqual([9, 9, 3, 8]);
  });

  it("RÉÉCRIRE HORS DU FICHIER EST REFUSÉ, et le fichier reste tel quel", async () => {
    const f = fichierSousRacine();
    for (const position of [3.5, -1, "0", 4, 3]) {
      const octets = position === 3 ? [0, 0] : [0];
      expect(await reecrire(f, position, octets), `position ${String(position)}`).toBeNull();
    }
    expect(contenu(f)).toEqual([1, 2, 3, 4]);
  });

  it("AUCUN DES DEUX NE CRÉE DE FICHIER : la création reste à l'écriture entière", async () => {
    cap.declarerRacine(bac);
    const absent = join(bac, "absent.wav");
    expect(await ajouter(absent, [1])).toBeNull();
    expect(await reecrire(absent, 0, [1])).toBeNull();
    expect(existsSync(absent)).toBe(false);
  });

  it("HORS DES RACINES, LES DEUX REFUSENT ; sous la racine, le même fichier passe", async () => {
    const f = join(bac, "hors.wav");
    writeFileSync(f, Buffer.from([1, 2]));
    expect(await ajouter(f, [3])).toBeNull();
    expect(await reecrire(f, 0, [9])).toBeNull();
    expect(contenu(f)).toEqual([1, 2]);
    cap.declarerRacine(bac);
    expect(await ajouter(f, [3])).toBe(f);
    expect(contenu(f)).toEqual([1, 2, 3]);
  });

  it("UNE EXTENSION EXÉCUTABLE EST REFUSÉE MÊME SOUS UNE RACINE, et le voisin en .wav passe", async () => {
    const script = fichierSousRacine("piege.bat");
    expect(await ajouter(script, [10])).toBeNull();
    expect(await reecrire(script, 0, [10])).toBeNull();
    expect(contenu(script)).toEqual([1, 2, 3, 4]);
    const voisin = fichierSousRacine("voisin.wav");
    expect(await ajouter(voisin, [10])).toBe(voisin);
  });

  it("UN EXEMPLE LIVRÉ NE SE MODIFIE PAS, même sous une racine accordée", async () => {
    const exemples = join(bac, "exemples");
    mkdirSync(exemples);
    ex.declarerDossierExemples(exemples);
    cap.declarerRacine(bac);
    const protege = join(exemples, "un-exemple.wav");
    writeFileSync(protege, Buffer.from([1, 2]));
    expect(await ajouter(protege, [3])).toBeNull();
    expect(await reecrire(protege, 0, [9])).toBeNull();
    expect(contenu(protege)).toEqual([1, 2]);
    const dehors = join(bac, "dehors.wav");
    writeFileSync(dehors, Buffer.from([1, 2]));
    expect(await reecrire(dehors, 0, [9])).toBe(dehors);
  });
});

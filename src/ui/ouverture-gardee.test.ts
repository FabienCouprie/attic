// ui/ouverture-gardee.test.ts — La marque qui compte les morts de la page pendant la relecture (D23-B).
//
// Une séance qui nommait un WAV de 2,07 Go faisait planter la page à chaque reprise, et la reprise
// recommençait : mesuré dans Electron 43 le 2026-12-13, cinq morts de suite, et autant après une
// relance. Ces cas éprouvent la marque seule, sur un stockage et une fenêtre en double. UNE MORT, ICI,
// EST UNE OUVERTURE QU'ON NE FINIT PAS : la page morte n'appelle plus rien. Le crochet qui s'en sert est
// éprouvé par `hooks/reprise-sous-garde.test.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLE_OUVERTURE, cleDeLaMarque, MORTS_AVANT_SECOURS, ouvrirSousGarde, rapportDeSecours } from "./ouverture-gardee";
import { MARQUE_DE_FENETRE } from "./reprise-des-fenetres";
import type { Stockage } from "./fenetre";

let cases: Map<string, string>;
const stock: Stockage = {
  getItem: (c) => cases.get(c) ?? null,
  setItem: (c, v) => { cases.set(c, v); },
  removeItem: (c) => { cases.delete(c); },
};

/** Une fenêtre réduite à ses écoutes : `fermer()` émet `pagehide`, comme une fermeture propre. */
function fenetre() {
  const ecoutes = new Map<string, Set<() => void>>();
  return {
    addEventListener: (t: string, f: () => void) => { if (!ecoutes.has(t)) ecoutes.set(t, new Set()); ecoutes.get(t)!.add(f); },
    removeEventListener: (t: string, f: () => void) => { ecoutes.get(t)?.delete(f); },
    fermer: () => { for (const f of [...(ecoutes.get("pagehide") ?? [])]) f(); },
    ecoutes: () => ecoutes.get("pagehide")?.size ?? 0,
  };
}

/** Un chargement de la page : l'ouverture commence ; la finir ou non est l'affaire du cas. */
const charger = (f = fenetre()) => ouvrirSousGarde(stock, f as unknown as EventTarget);

beforeEach(() => { cases = new Map(); });

describe("ouvrirSousGarde : les morts pendant la relecture se comptent", () => {
  it("UNE OUVERTURE QUI VA AU BOUT ne laisse rien : la suivante relit comme avant", () => {
    const o = charger();
    expect(o).toMatchObject({ secours: false, morts: 0 });
    expect(cases.get(CLE_OUVERTURE), "la marque est posée AVANT la relecture").toBe(JSON.stringify({ morts: 0 }));
    o.finir();
    expect(cases.has(CLE_OUVERTURE)).toBe(false);
    expect(charger()).toMatchObject({ secours: false, morts: 0 });
  });

  it("DEUX MORTS DE SUITE, ET LA TROISIÈME OUVERTURE SE PASSE DES FICHIERS, sans plus laisser de marque", () => {
    expect(MORTS_AVANT_SECOURS).toBe(2);
    expect(charger()).toMatchObject({ secours: false, morts: 0 }); // meurt
    expect(charger()).toMatchObject({ secours: false, morts: 1 }); // meurt encore
    const troisieme = charger();
    expect(troisieme).toMatchObject({ secours: true, morts: 2 });
    expect(cases.has(CLE_OUVERTURE), "après le secours, la prochaine ouverture relira").toBe(false);
    troisieme.finir();
    expect(charger()).toMatchObject({ secours: false, morts: 0 });
  });

  it("UNE SEULE MORT, PUIS UNE OUVERTURE QUI ABOUTIT : le compte repart de zéro", () => {
    charger(); // meurt
    charger().finir();
    expect(charger()).toMatchObject({ secours: false, morts: 0 });
  });

  it("UNE FERMETURE PENDANT LA RELECTURE N'EST PAS UNE MORT : pagehide ôte la marque", () => {
    const f = fenetre();
    charger(f);
    f.fermer();
    expect(cases.has(CLE_OUVERTURE)).toBe(false);
    expect(charger()).toMatchObject({ secours: false, morts: 0 });
  });

  it("finir() retire l'écoute de pagehide : une fermeture plus tard n'ôte plus la marque d'une autre ouverture", () => {
    const f = fenetre();
    const o = charger(f);
    expect(f.ecoutes()).toBe(1);
    o.finir();
    expect(f.ecoutes()).toBe(0);
  });

  it("UNE MARQUE ILLISIBLE COMPTE POUR UNE MORT, sans en inventer d'autres", () => {
    cases.set(CLE_OUVERTURE, "{pas du json");
    expect(charger()).toMatchObject({ secours: false, morts: 1 });
    cases.set(CLE_OUVERTURE, JSON.stringify({ morts: -3 }));
    expect(charger()).toMatchObject({ secours: false, morts: 1 });
  });

  it("UN STOCKAGE QUI REFUSE ne fait rien tomber : l'ouverture relit, sans garde", () => {
    const refus: Stockage = { getItem: () => { throw new Error("refusé"); }, setItem: () => { throw new Error("refusé"); }, removeItem: () => { throw new Error("refusé"); } };
    const o = ouvrirSousGarde(refus, fenetre() as unknown as EventTarget);
    expect(o).toMatchObject({ secours: false, morts: 0 });
    expect(() => o.finir()).not.toThrow();
  });
});

describe("D63-A : une marque par fenêtre dans Electron", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("CHAQUE FENÊTRE A SA MARQUE, nommée comme sa reprise ; hors d'Electron, la marque unique d'avant", () => {
    expect(cleDeLaMarque("fa-1")).toBe(CLE_OUVERTURE);
    vi.stubGlobal("api", { nouvelleFenetre: () => {} });
    expect(cleDeLaMarque("fa-1")).toBe(`${CLE_OUVERTURE}:fa-1`);
    expect(MARQUE_DE_FENETRE + "fa-1", "la reprise oublie la même clé").toBe(cleDeLaMarque("fa-1"));
  });

  it("LA MORT DE L'UNE NE SE COMPTE PAS CHEZ L'AUTRE, et la fin de l'autre ne l'ôte pas", () => {
    const ouvrir = (id: string) => ouvrirSousGarde(stock, fenetre() as unknown as EventTarget, `${CLE_OUVERTURE}:${id}`);
    ouvrir("rouverte");
    const premiere = ouvrir("premiere");
    expect(premiere.morts).toBe(0);
    premiere.finir();
    expect(ouvrir("rouverte").morts, "la mort d'avant est restée à la rouverte").toBe(1);
    expect(ouvrir("rouverte").secours).toBe(true);
    expect(ouvrir("premiere").secours).toBe(false);
  });
});

describe("rapportDeSecours : la séance dit pourquoi ses fichiers ne sont pas là", () => {
  const audio = (id: string, chemin: string) => ({ id, data: { ficheId: "entree-audio", parametres: { Chemin: chemin } } });

  afterEach(() => vi.unstubAllGlobals());

  it("le nombre de morts, chaque fichier sauté par son nœud et son chemin, et ce qu'il reste à faire", () => {
    const r = rapportDeSecours([audio("a1", "C:/sons/six-1h.wav"), audio("a2", "C:/sons/voix.wav")], 2);
    expect(r).toContain("Attic s'est arrêté 2 fois de suite en rouvrant cette séance");
    expect(r).toContain("  • a1 (entree-audio) · C:/sons/six-1h.wav");
    expect(r).toContain("  • a2 (entree-audio) · C:/sons/voix.wav");
    expect(r).toContain("La prochaine ouverture les relira.");
    expect(r, "les fichiers ne sont pas dits introuvables : ils n'ont pas été cherchés").not.toContain("introuvable");
  });

  it("une séance sans fichier dit que la cause est ailleurs", () => {
    const r = rapportDeSecours([{ id: "c", data: { ficheId: "comment", parametres: {} } }], 2);
    expect(r).toContain("Elle ne nomme aucun fichier");
    expect(r).not.toContain("•");
  });

  /** Un fichier que le projet ne connaît que par son nom, sans chemin (R2) : aucune ouverture ne le relit. */
  const nomSeul = (id: string, nom: string) => ({ id, data: { ficheId: "entree-audio", audioNom: nom, parametres: {} } });

  it("LES DEUX SORTES SE DISENT : le fichier connu par son nom seul suit les fichiers sautés, sous son propre libellé", () => {
    const r = rapportDeSecours([audio("a1", "C:/sons/six-1h.wav"), nomSeul("b1", "voix.wav")], 2);
    expect(r).toContain("  • a1 (entree-audio) · C:/sons/six-1h.wav");
    expect(r).toContain("1 fichier(s) dont le projet ne garde que le nom, sans chemin");
    expect(r).toContain("  • b1 (entree-audio) · voix.wav");
    const suite = r.indexOf("La prochaine ouverture les relira.");
    expect(suite, "« les » désigne les fichiers sautés, que le nom seul suit").toBeGreaterThan(r.indexOf("a1 (entree-audio)"));
    expect(suite).toBeLessThan(r.indexOf("b1 (entree-audio)"));
    expect(r, "les fichiers ne sont pas dits introuvables : ils n'ont pas été cherchés").not.toContain("introuvable");
  });

  it("UNE SÉANCE QUI NE NOMME SES FICHIERS QUE PAR LEUR NOM n'avait rien à relire : la cause est ailleurs, et ils se disent", () => {
    const r = rapportDeSecours([nomSeul("b1", "voix.wav")], 2);
    expect(r).toContain("Elle ne garde aucun fichier par son chemin");
    expect(r).toContain("  • b1 (entree-audio) · voix.wav");
    expect(r, "elle en nomme un").not.toContain("Elle ne nomme aucun fichier");
    expect(r, "aucune ouverture ne relit un fichier sans chemin").not.toContain("La prochaine ouverture les relira.");
  });

  it("en anglais aussi", () => {
    vi.stubGlobal("localStorage", { getItem: () => "en", setItem: () => {}, removeItem: () => {} });
    const r = rapportDeSecours([audio("a1", "C:/sons/six-1h.wav")], 2);
    expect(r).toContain("Attic stopped 2 times in a row while reopening this session");
    expect(r).toContain("The next opening will read them again.");
    const seul = rapportDeSecours([nomSeul("b1", "voix.wav")], 2);
    expect(seul).toContain("It keeps no file by its path");
    expect(seul).toContain("1 file(s) the project only knows by name, without a path");
  });
});

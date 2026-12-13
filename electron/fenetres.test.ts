// electron/fenetres.test.ts — À quelle fenêtre le processus principal parle, et ce qu'une neuve reçoit.
//
// Relevé le 2026-10-29, deux fenêtres ouvertes : les dialogues s'ouvraient sur la dernière fenêtre
// créée, et le mode développement vidait le stockage de la première à chaque ouverture. Ces cas
// tiennent les pièces dont `main.cjs` se sert pour l'éviter.
import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, format as formaterUrl } from "node:url";

import { PARAMETRE_FENETRE as PARAMETRE_RENDU, VALEUR_NOUVELLE as VALEUR_RENDU } from "../src/ui/fenetre";

const require_ = createRequire(import.meta.url);
const {
  PARAMETRE_FENETRE, VALEUR_NOUVELLE, fenetreDe, uneSeuleFois, requeteDeFenetre, adresseDeFichier,
  adresseDeDeveloppement, uneFenetreVivante,
} = require_("./fenetres.cjs");
const { estPageDeLApplication } = require_("./navigation-et-pont.cjs");

describe("les fenêtres du processus principal", () => {
  it("LE PARAMÈTRE QUI MARQUE UNE FENÊTRE NEUVE EST LE MÊME DES DEUX CÔTÉS", () => {
    // Le principal le pose, le rendu le lit : un nom qui diverge ferait naître chaque fenêtre neuve
    // sur le document de la première, sans que rien ne casse.
    expect(PARAMETRE_FENETRE).toBe(PARAMETRE_RENDU);
    expect(VALEUR_NOUVELLE).toBe(VALEUR_RENDU);
  });

  it("UN CALCUL NE RALENTIT PAS QUAND LA FENÊTRE PRINCIPALE EST CACHÉE (D17-A)", () => {
    // Avec le bridage de Chromium, une fenêtre seulement recouverte calculait un glissando de Risset
    // de 60 s en 88 s au lieu de 4,3 s : `core/respirer.ts` cède par des minuteurs, qu'il bride.
    const code = readFileSync(new URL("./main.cjs", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    const preferences = code.match(/webPreferences:\s*\{[^}]*preload\.cjs[^}]*\}/)?.[0] ?? "";
    expect(preferences, "préférences de la fenêtre principale introuvables").not.toBe("");
    expect(preferences).toMatch(/backgroundThrottling:\s*false/);
  });

  it("une fenêtre neuve est marquée, la première ne l'est pas", () => {
    expect(requeteDeFenetre(true)).toEqual({ [PARAMETRE_FENETRE]: VALEUR_NOUVELLE });
    expect(requeteDeFenetre(false)).toEqual({});
    expect(adresseDeDeveloppement("http://localhost:5175", true)).toBe(`http://localhost:5175/?${PARAMETRE_FENETRE}=${VALEUR_NOUVELLE}`);
    expect(adresseDeDeveloppement("http://localhost:5175", false)).toBe("http://localhost:5175/");
  });

  it("UN DIALOGUE SE RATTACHE À LA FENÊTRE QUI LE DEMANDE", () => {
    const f1 = { id: 1 }; const f2 = { id: 2 };
    const BrowserWindow = { fromWebContents: (wc: { f: unknown }) => wc.f };
    expect(fenetreDe(BrowserWindow, { sender: { f: f1 } })).toBe(f1);
    expect(fenetreDe(BrowserWindow, { sender: { f: f2 } })).toBe(f2);
    expect(fenetreDe(BrowserWindow, {}), "sans émetteur, pas de parent plutôt qu'un faux").toBeNull();
    expect(fenetreDe(BrowserWindow, { sender: { f: undefined } })).toBeNull();
  });

  it("LE VIDAGE DU MODE DÉVELOPPEMENT N'A LIEU QU'UNE FOIS, et la seconde fenêtre l'attend", async () => {
    let fin: () => void = () => {};
    const vider = vi.fn(() => new Promise<void>((ok) => { fin = ok; }));
    const unique = uneSeuleFois(vider);
    const premiere = unique("session");
    const seconde = unique("session");
    let secondeFinie = false;
    void seconde.then(() => { secondeFinie = true; });
    await Promise.resolve(); await Promise.resolve();
    expect(vider).toHaveBeenCalledTimes(1);
    expect(secondeFinie, "la seconde ne charge pas sa page avant la fin du vidage").toBe(false);
    fin();
    await premiere; await seconde;
    expect(secondeFinie).toBe(true);
    await unique("session");
    expect(vider, "ni à la troisième").toHaveBeenCalledTimes(1);
  });

  it("ce qui ne doit se faire qu'une fois va à une fenêtre vivante", () => {
    const b = { isDestroyed: () => false };
    const morte = { isDestroyed: () => true };
    expect(uneFenetreVivante([morte, b])).toBe(b);
    expect(uneFenetreVivante([morte])).toBeNull();
  });
});

describe("une page se charge par son adresse échappée", () => {
  // Un dossier d'installation que la personne a pu choisir : `%20` écrit tel quel, `#`, espaces,
  // apostrophe, accents, crochets. Le `%` seul faisait échouer `loadFile` (mesuré le 2026-12-13).
  const installation = join(tmpdir(), "Programmes d'essai #1 %20 [é]", "Attic éprouvé", "resources", "app");
  const dist = join(installation, "dist");
  const index = join(dist, "index.html");

  it("L'ADRESSE DÉSIGNE LE FICHIER MÊME, `%` compris", () => {
    for (const chemin of [index, join(dist, "journal.html"), join(tmpdir(), "100%41 ?x", "page.html")]) {
      const adresse = adresseDeFichier(chemin);
      expect(adresse.startsWith("file:")).toBe(true);
      expect(fileURLToPath(adresse)).toBe(resolve(chemin));
    }
    expect(adresseDeFichier(index)).toContain("%2520");
  });

  it("LE TÉMOIN : l'adresse que bâtit `loadFile` désigne un autre fichier", () => {
    // `loadFile` d'Electron : `url.format({ protocol: "file", slashes: true, pathname })`.
    const commeLoadFile = formaterUrl({ protocol: "file", slashes: true, pathname: resolve(index) });
    expect(fileURLToPath(new URL(commeLoadFile))).not.toBe(resolve(index));
  });

  it("UNE FENÊTRE NEUVE GARDE SA MARQUE, la première n'a pas de requête", () => {
    expect(new URL(adresseDeFichier(index, requeteDeFenetre(true))).searchParams.get(PARAMETRE_FENETRE)).toBe(VALEUR_NOUVELLE);
    expect(adresseDeFichier(index, requeteDeFenetre(false))).not.toContain("?");
    expect(fileURLToPath(adresseDeFichier(index, requeteDeFenetre(true)))).toBe(resolve(index));
  });

  it("LA RÈGLE DES PAGES DE L'APPLICATION RECONNAÎT CETTE ADRESSE", () => {
    const regle = { dev: false, dossierDist: dist, adresseDev: "http://localhost:5175" };
    expect(estPageDeLApplication(adresseDeFichier(index, requeteDeFenetre(true)), regle)).toBe(true);
    expect(estPageDeLApplication(adresseDeFichier(join(dist, "journal.html")), regle)).toBe(true);
  });

  it("AUCUN FICHIER DU PRINCIPAL NE CHARGE UNE PAGE PAR `loadFile`", () => {
    const dossier = fileURLToPath(new URL(".", import.meta.url));
    const fautifs = readdirSync(dossier).filter((f) => f.endsWith(".cjs"))
      .filter((f) => /\.loadFile\s*\(/.test(readFileSync(join(dossier, f), "utf8").replace(/\/\/.*$/gm, "")));
    expect(fautifs, "employer loadURL(adresseDeFichier(chemin)) : loadFile n'échappe pas le `%`").toEqual([]);
  });
});

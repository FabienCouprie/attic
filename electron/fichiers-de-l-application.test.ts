// electron/fichiers-de-l-application.test.ts — Un fichier du disque est-il un fichier de l'application ?
//
// CE QUE CES CAS TIENNENT (décision D9-A, 2026-12-13) : seul un fichier DANS le dossier des pages de
// l'application passe ; tout autre fichier du disque est refusé, y compris par un chemin que le
// système résoudrait en remontant (barre oblique inverse échappée, `..` échappé), un octet nul ou un
// échappement invalide. Une adresse qui n'est pas `file:` n'est pas l'affaire de ce filtre.
import { describe, expect, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { fichierHorsDeLApplication, estLeFichierDeLApplication } = require("./fichiers-de-l-application.cjs");

const WINDOWS = { dossierDist: "C:\\Program Files\\Attic\\resources\\app\\dist", plateforme: "win32" };
const POSIX = { dossierDist: "/opt/attic/resources/app/dist", plateforme: "linux" };
const BASE_W = "file:///C:/Program%20Files/Attic/resources/app/dist";

describe("les fichiers de l'application, sous Windows", () => {
  it("CE QUI EST DANS LE DOSSIER PASSE, sans casse", () => {
    for (const a of [`${BASE_W}/index.html`, `${BASE_W}/assets/index-abc.js`, `${BASE_W}/cadre-noeud.html?v=1`,
      "file:///c:/program%20files/attic/RESOURCES/app/dist/journal.html", `${BASE_W}/sous/../index.html`]) {
      expect(fichierHorsDeLApplication(a, WINDOWS), a).toBe(false);
    }
  });

  it("TOUT AUTRE FICHIER DU DISQUE EST HORS DE L'APPLICATION", () => {
    for (const a of [
      "file:///C:/Users/x/Downloads/page.html",
      "file:///C:/Program%20Files/Attic/resources/app/index.html",
      "file:///C:/Program%20Files/Attic/resources/app/dist-x/a.js",
      "file:///D:/Program%20Files/Attic/resources/app/dist/index.html",
      "file://serveur/partage/dist/index.html",
      // REMONTER PAR UN ÉCHAPPEMENT : l'adresse commence bien par le dossier, le chemin n'y est plus.
      `${BASE_W}/%5C..%5C..%5Cautre/page.html`,
      `${BASE_W}/..%5C..%5Cautre/page.html`,
      `${BASE_W}/%2e%2e/%2e%2e/autre/page.html`,
      `${BASE_W}/index.html%00.png`,
      `${BASE_W}/%E0%A4%A`,
    ]) {
      expect(fichierHorsDeLApplication(a, WINDOWS), a).toBe(true);
    }
  });

  it("CE QUI N'EST PAS UN FICHIER N'EST PAS L'AFFAIRE DE CE FILTRE", () => {
    for (const a of ["https://exemple.net/x.js", "http://localhost:5175/", "attic-res://modele/x", "attic-fichier://x",
      "data:text/html,x", "blob:file:///abc", "about:blank", "devtools://devtools/x", "pas une adresse"]) {
      expect(fichierHorsDeLApplication(a, WINDOWS), a).toBe(false);
    }
  });

  it("SANS DOSSIER CONNU, AUCUN FICHIER N'EST DE L'APPLICATION", () => {
    expect(fichierHorsDeLApplication(`${BASE_W}/index.html`, { dossierDist: null, plateforme: "win32" })).toBe(true);
  });
});

describe("les fichiers de l'application, sous POSIX", () => {
  it("LE DOSSIER PASSE, LE RESTE NON, ET LA CASSE COMPTE", () => {
    expect(fichierHorsDeLApplication("file:///opt/attic/resources/app/dist/index.html", POSIX)).toBe(false);
    for (const a of ["file:///home/x/page.html", "file:///opt/Attic/resources/app/dist/index.html",
      "file:///opt/attic/resources/app/dist/..%2F..%2Fautre/page.html"]) {
      expect(fichierHorsDeLApplication(a, POSIX), a).toBe(true);
    }
  });
});

describe("un fichier précis de l'application", () => {
  it("L'ADRESSE EXACTE, ET ELLE SEULE", () => {
    expect(estLeFichierDeLApplication(`${BASE_W}/cadre-noeud.html`, "cadre-noeud.html", WINDOWS)).toBe(true);
    expect(estLeFichierDeLApplication(`${BASE_W}/cadre-noeud.html?v=2`, "cadre-noeud.html", WINDOWS)).toBe(true);
    for (const a of [`${BASE_W}/sous/cadre-noeud.html`, "file:///C:/Users/x/cadre-noeud.html", "http://localhost:5175/cadre-noeud.html",
      `${BASE_W}/x-cadre-noeud.html`]) {
      expect(estLeFichierDeLApplication(a, "cadre-noeud.html", WINDOWS), a).toBe(false);
    }
    expect(estLeFichierDeLApplication(`${BASE_W}/cadre-noeud.html`, "cadre-noeud.html", { dossierDist: null, plateforme: "win32" })).toBe(false);
  });
});

// electron/requetes-de-la-session.test.ts — L'unique filtre `onBeforeRequest` de la session.
//
// CE QUE CES CAS TIENNENT, sur une session témoin qui prend la place de `webRequest` : un fichier hors
// du dossier de l'application est TOUJOURS refusé (décision D9-A, 2026-12-13), et nommé une fois ;
// le mode hors ligne coupe en plus ce qui quitte la machine ; le reste passe. La liste des sorties
// (D13-A), qui passe avant le hors-ligne, a ses cas dans `sorties-de-la-page.test.ts`. Et un garde : aucun
// autre module ne pose d'`onBeforeRequest` sur la session de l'application, où il remplacerait
// celui-ci sans bruit.
import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require_ = createRequire(import.meta.url);
const hl = require_("./hors-ligne.cjs");
const { armerRequetesDeLaSession } = require_("./requetes-de-la-session.cjs");

afterEach(() => hl.poserHorsLigne(false));

/** Une session témoin : l'écouteur qu'on lui pose, et ce qu'il répond. */
function session() {
  let ecouteur: ((d: { url: string; resourceType?: string }, r: (x: { cancel?: boolean }) => void) => void) | null = null;
  return {
    webRequest: { onBeforeRequest: (f: typeof ecouteur) => { ecouteur = f; } },
    arme: () => ecouteur !== null,
    repondre: (url: string, resourceType = "subFrame") => {
      let rendu: { cancel?: boolean } | null = null;
      ecouteur!({ url, resourceType }, (x) => { rendu = x; });
      return rendu;
    },
  };
}

const DIST = { dossierDist: "C:\\attic\\dist", plateforme: "win32" };

describe("le filtre de la session", () => {
  it("TOUJOURS ARMÉ : un fichier hors de l'application est refusé et nommé une fois ; le dossier passe", () => {
    const s = session();
    const journal: string[] = [];
    armerRequetesDeLaSession(s, { ...DIST, journal: (l: string) => journal.push(l) });
    expect(s.arme()).toBe(true);
    expect(s.repondre("file:///C:/attic/dist/index.html", "mainFrame")).toEqual({});
    expect(s.repondre("file:///C:/attic/dist/assets/a.js", "script")).toEqual({});
    expect(s.repondre("file:///C:/Users/x/Downloads/page.html")).toEqual({ cancel: true });
    expect(s.repondre("file:///C:/Users/x/Downloads/page.html")).toEqual({ cancel: true });
    expect(s.repondre("file:///C:/attic/dist/%5C..%5Cautre.js", "script")).toEqual({ cancel: true });
    // Éteint, le mode hors ligne laisse sortir le reste.
    expect(s.repondre("https://huggingface.co/x", "xhr")).toEqual({});
    expect(s.repondre("attic-res://modele/x", "xhr")).toEqual({});
    expect(journal).toEqual([
      "[attic] fichier hors de l'application refusé (subFrame) : file:///C:/Users/x/Downloads/page.html",
      "[attic] fichier hors de l'application refusé (script) : file:///C:/attic/dist/%5C..%5Cautre.js",
    ]);
  });

  it("HORS LIGNE, CE QUI QUITTE LA MACHINE EST COUPÉ AUSSI, ET LE LOCAL PASSE", () => {
    hl.poserHorsLigne(true);
    const s = session();
    const journal: string[] = [];
    armerRequetesDeLaSession(s, { ...DIST, journal: (l: string) => journal.push(l) });
    expect(s.repondre("https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz", "xhr")).toEqual({ cancel: true });
    expect(s.repondre("http://localhost:5175/src/main.tsx", "script")).toEqual({});
    expect(s.repondre("file:///C:/attic/dist/index.html", "mainFrame")).toEqual({});
    expect(s.repondre("file:///D:/ailleurs/x.html")).toEqual({ cancel: true });
    expect(journal).toEqual([
      "[attic] hors ligne strict : requête vers https://cdn.jsdelivr.net coupée",
      "[attic] fichier hors de l'application refusé (subFrame) : file:///D:/ailleurs/x.html",
    ]);
  });
});

describe("un seul filtre pour la session de l'application", () => {
  it("AUCUN AUTRE MODULE NE POSE `onBeforeRequest`, sauf la vue PDF sur sa propre session", () => {
    // Un second `onBeforeRequest` sur la même session REMPLACE le premier, sans erreur : le refus des
    // fichiers hors de l'application disparaîtrait.
    const poseurs = readdirSync(__dirname)
      .filter((f) => f.endsWith(".cjs"))
      .filter((f) => /webRequest\.onBeforeRequest\s*\(/.test(readFileSync(join(__dirname, f), "utf8")))
      .sort();
    expect(poseurs).toEqual(["ipc-pdf.cjs", "requetes-de-la-session.cjs"]);
    const main = readFileSync(join(__dirname, "main.cjs"), "utf8");
    expect(main).toMatch(/armerRequetesDeLaSession\(session\.defaultSession, \{ dossierDist: DOSSIER_DIST \}\)/);
  });
});

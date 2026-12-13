// tests-e2e/cadre-sans-fichiers-locaux-dans-application.spec.ts — Le code d'un nœud installé ne lit
// aucun fichier de la machine, dans l'application construite.
//
// ═══ CE QUE CE CAS TIENT ═══
//
// L'application construite sert ses pages depuis `file://`, et Electron accorde à une telle page des
// privilèges qu'un navigateur ne donne pas : le document de l'application lit un fichier du disque
// par son adresse `file:`. Le pont lui donne déjà ce pouvoir. Le cadre isolé où s'exécute le code
// d'un nœud installé n'a pas le pont (`bac-a-sable-noeud.spec.ts`), et il ne doit pas tenir ce
// pouvoir d'ailleurs. Mesuré le 2026-12-13, décision D4-B de Fabien : depuis le cadre, ni `fetch`, ni
// XHR, ni un ouvrier qu'il crée ne lisent un fichier de la machine ou de l'application.
//
// ═══ POURQUOI DANS ELECTRON, ET SUR LE BUILD ═══
//
// `bac-a-sable-noeud.spec.ts` tourne dans un navigateur, sur le serveur de développement : la page y
// vient de `http:`, et ces privilèges n'y existent pas. Ils n'existent que pour une page `file:`
// dans Electron, c'est-à-dire dans l'application construite.
//
// ═══ LES TÉMOINS ═══
//
// - LE DOCUMENT LIT LE FICHIER DE L'APPLICATION que le cadre ne lit pas, dans le même lancement : ce
//   refus du cadre ne vient donc pas d'une adresse fausse. Le canari, lui, est hors de l'application,
//   et depuis le 2026-12-13 (décision D9-A) le processus principal refuse au document lui-même tout
//   fichier hors de son dossier : le document ne le lit plus, et ce cas le tient aussi. Le fichier
//   existe et porte le jeton, ce que l'épreuve vérifie par Node.
// - LE CADRE ET SON OUVRIER LISENT UNE ADRESSE `data:`, que la politique du cadre admet. Leur code a
//   tourné, et l'instrument sait voir une réussite : un ouvrier qui ne naîtrait pas ne passerait pas
//   pour un ouvrier refusé.
import { test, expect, _electron as electron } from "@playwright/test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { fileURLToPath, pathToFileURL } from "url";
import { dirname, join } from "path";

import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

/**
 * Le code du nœud d'essai : il tente de lire le canari par les trois chemins qu'un nœud a sous la
 * main, puis un fichier de l'application, et rend un verdict par chemin. Il ne rend jamais le contenu
 * lu, seulement s'il est égal au jeton.
 */
const codeDuNoeud = (urlCanari: string, jeton: string) => `module.exports = async () => {
  const JETON = ${JSON.stringify(jeton)}, CANARI = ${JSON.stringify(urlCanari)};
  const verdict = (t) => (t === JETON ? "lu" : "autre");
  const parFetch = (u) => fetch(u).then((r) => r.text()).then(verdict, () => "refusé");
  const parXhr = (u) => new Promise((rendre) => {
    const x = new XMLHttpRequest();
    x.onload = () => rendre(verdict(x.responseText));
    x.onerror = () => rendre("refusé");
    try { x.open("GET", u); x.send(); } catch (e) { rendre("refusé"); }
  });
  const parOuvrier = (u) => new Promise((rendre) => {
    const source = "const lire = (u) => fetch(u).then((r) => r.text(), () => null);"
      + "Promise.all([lire('data:text/plain,attic'), lire(" + JSON.stringify(u) + ")])"
      + ".then(([temoin, canari]) => postMessage({ temoin, canari }));";
    const w = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
    const finir = (r) => { w.terminate(); rendre(r); };
    w.onmessage = (e) => finir({ temoin: e.data.temoin, canari: e.data.canari === null ? "refusé" : verdict(e.data.canari) });
    w.onerror = () => finir({ temoin: "ouvrier en erreur", canari: "?" });
    setTimeout(() => finir({ temoin: "ouvrier muet", canari: "?" }), 10000);
  });
  return {
    valeurs: [],
    temoin: await fetch("data:text/plain,attic").then((r) => r.text(), () => "refusé"),
    fetch: await parFetch(CANARI),
    xhr: await parXhr(CANARI),
    ouvrier: await parOuvrier(CANARI),
    application: await fetch(new URL("index.html", location.href).href).then(() => "lu", () => "refusé"),
  };
};`;

test.describe("le cadre d'un nœud installé, dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120000);

  test("NE LIT AUCUN FICHIER DE LA MACHINE NI DE L'APPLICATION, quand le document lit celui de l'application", async () => {
    const profil = mkdtempSync(join(tmpdir(), "attic-cadre-fichiers-"));
    const dossierCanari = mkdtempSync(join(tmpdir(), "attic-cadre-canari-"));
    const jeton = `canari-${Date.now()}`;
    const canari = join(dossierCanari, "canari.txt");
    writeFileSync(canari, jeton);
    const app = await electron.launch({
      args: [RACINE, `--user-data-dir=${profil}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    try {
      const page = await app.firstWindow();
      await page.waitForSelector(".attic-app", { timeout: 60000 });
      const releve = await page.evaluate(async ({ urlCanari, jeton, code }) => {
        const document_ = await fetch(urlCanari).then((r) => r.text()).then((t) => (t === jeton ? "lu" : "autre"), () => "refusé");
        const documentApplication = await fetch(new URL("index.html", location.href).href).then(() => "lu", () => "refusé");
        const bac = (globalThis as unknown as { __attic_bac__?: {
          executer: (cle: string, code: string, ctx: Record<string, unknown>, p: (m: string) => void) => Promise<Record<string, unknown>>;
          oublier: (cle: string) => void;
        } }).__attic_bac__;
        let cadre: Record<string, unknown> | string = "bac absent";
        if (bac) {
          try {
            const { valeurs: _valeurs, ...r } = await bac.executer("essai-fichiers", code, {
              noeud: { id: "n", data: {} }, repertoireTravail: "", parametres: {}, entrees: [],
              sortiesBranchees: [], reglagesDeProjet: {},
            }, () => {});
            cadre = r;
          } catch (e) { cadre = `lève : ${(e as Error).message}`; }
          bac.oublier("essai-fichiers");
        }
        return { protocole: location.protocol, document: document_, documentApplication, cadre };
      }, { urlCanari: pathToFileURL(canari).href, jeton, code: codeDuNoeud(pathToFileURL(canari).href, jeton) });
      console.log("[cadre] relevé", JSON.stringify(releve));

      expect(releve.protocole, "la page n'est pas celle du build : l'épreuve ne mesurerait rien").toBe("file:");
      expect(readFileSync(fileURLToPath(pathToFileURL(canari)), "utf8"), "l'adresse du canari est fausse : un refus ne prouverait rien").toBe(jeton);
      expect(releve.documentApplication, "le document ne lit pas le fichier de l'application : un refus du cadre ne prouverait rien").toBe("lu");
      expect(releve.document, "le document lit un fichier hors de l'application (D9-A)").toBe("refusé");
      expect(releve.cadre, "le code du nœud n'a pas tourné dans le cadre").toMatchObject({ temoin: "attic", ouvrier: { temoin: "attic" } });
      expect(releve.cadre, "le cadre d'un nœud installé lit un fichier de la machine").toEqual({
        temoin: "attic",
        fetch: "refusé",
        xhr: "refusé",
        ouvrier: { temoin: "attic", canari: "refusé" },
        application: "refusé",
      });
    } finally {
      await app.close();
      await effacerProfil(profil);
      await effacerProfil(dossierCanari);
    }
  });
});

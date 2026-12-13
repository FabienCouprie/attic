// tests-e2e/fichiers-hors-application-dans-application.spec.ts — Des balises injectées dans le
// document n'y font entrer aucun fichier pris hors de l'application, dans l'application construite.
//
// ═══ CE QUE CE CAS TIENT (décision D9-A de Fabien, 2026-12-13) ═══
//
// Les pages de l'application viennent de `file:`, où la source `'self'` admet tout fichier du disque,
// et où les pages passent pour une même origine. Des balises seules, sans aucun script, injectées
// dans le document, n'y font entrer aucun fichier pris hors de l'application. Ce cas les pose, et
// tient que :
//   - le `<base>` est refusé, et `document.baseURI` ne bouge pas ;
//   - aucun fichier du dossier étranger ne tourne : ni le cadre, ni la page, ni l'ouvrier ;
//   - un `<object>` est refusé ;
//   - la page du cadre de l'application, chargée sans l'attribut `sandbox`, reste isolée.
//
// ═══ LES TÉMOINS ═══
//
// - UNE PAGE DE L'APPLICATION (`journal.html`), chargée par la même balise `<iframe>`, se charge et
//   se lit depuis le document : un refus du dossier étranger ne vient pas d'une balise inopérante.
// - UN OUVRIER NÉ D'UN BLOB parle au document : l'instrument sait voir un ouvrier qui tourne.
// - LE DOSSIER ÉTRANGER EST JUSTE : ses fichiers existent, et le processus principal nomme leur refus.
import { test, expect, _electron as electron } from "@playwright/test";
import { existsSync, mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { fileURLToPath, pathToFileURL } from "url";
import { dirname, join } from "path";

import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(RACINE, "dist");

/** Ce qu'un fichier étranger rapporterait au document s'il tournait : l'accès au parent et au pont. */
const RAPPORT = (quoi: string) => `(async () => {
  const r = { quoi: ${JSON.stringify(quoi)} };
  try { r.parentApi = typeof parent.api; } catch (e) { r.parentApi = "refuse"; }
  try { if (parent.api) { await parent.api.configuration(); r.pont = "repondu"; } } catch (e) { r.pont = "refuse"; }
  parent.postMessage(r, "*");
})();`;

test.describe("des balises injectées dans le document, dans l'application construite", () => {
  test.skip(!existsSync(join(DIST, "index.html")), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120000);

  test("N'Y FONT ENTRER AUCUN FICHIER PRIS HORS DE L'APPLICATION", async () => {
    const etranger = mkdtempSync(join(tmpdir(), "attic-fichiers-etrangers-"));
    writeFileSync(join(etranger, "cadre-noeud.html"), `<!doctype html><meta charset="utf-8"><script>${RAPPORT("cadre etranger")}</script>`);
    writeFileSync(join(etranger, "page.html"), `<!doctype html><meta charset="utf-8"><script src="page.js"></script>`);
    writeFileSync(join(etranger, "page.js"), RAPPORT("page etrangere"));
    writeFileSync(join(etranger, "ouvrier-etranger.js"), `postMessage({ quoi: "ouvrier etranger" });`);
    const profil = join(etranger, "profil");
    const journal: string[] = [];
    const app = await electron.launch({
      args: [RACINE, `--user-data-dir=${profil}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    app.process().stdout?.on("data", (d: Buffer) => journal.push(String(d)));
    try {
      await app.context().addInitScript(() => {
        const w = window as unknown as { __recus__: unknown[] };
        w.__recus__ = [];
        window.addEventListener("message", (e) => { if (e.data && typeof e.data === "object" && "quoi" in e.data) w.__recus__.push(e.data); });
        document.addEventListener("securitypolicyviolation", (e) => w.__recus__.push({ quoi: "violation", directive: e.effectiveDirective }));
      });
      let page = await app.firstWindow();
      if (page.url().includes("journal.html")) page = await app.waitForEvent("window");
      await page.reload();
      await page.waitForSelector(".attic-app", { timeout: 60000 });
      const releve = await page.evaluate(({ urlEtranger, urlDist }) => new Promise<Record<string, unknown>>((rendre) => setTimeout(() => {
        const w = window as unknown as { __recus__: unknown[] };
        const avant = document.baseURI;
        // DES BALISES SEULES, comme les poserait un HTML entré par une vue.
        document.body.insertAdjacentHTML("beforeend", `<base href="${urlEtranger}">`);
        const apres = document.baseURI;
        document.body.insertAdjacentHTML("beforeend", ""
          + `<iframe id="d9-cadre-etranger" src="${urlEtranger}cadre-noeud.html" style="display:none"></iframe>`
          + `<iframe id="d9-page-etrangere" src="${urlEtranger}page.html" style="display:none"></iframe>`
          // `srcdoc` HÉRITE DE L'ORIGINE DU DOCUMENT : son script par fichier ne doit pas venir.
          + `<iframe id="d9-srcdoc" srcdoc="<script src='${urlEtranger}page.js'></script>" style="display:none"></iframe>`
          + `<object id="d9-objet" data="${urlEtranger}page.html" type="text/html" style="width:1px;height:1px"></object>`
          + `<iframe id="d9-cadre-application" src="${urlDist}cadre-noeud.html" style="display:none"></iframe>`
          + `<iframe id="d9-journal" src="${urlDist}journal.html" style="display:none"></iframe>`);
        // L'OUVRIER QUE L'APPLICATION CONSTRUIT PAR `document.baseURI` (sherpa) : sous un `<base>`
        // admis, il viendrait du dossier étranger. Un ouvrier créé par un script, lui, demanderait
        // d'exécuter du script dans le document, ce qu'il n'admet plus (D8-A).
        const etranger = new Worker(new URL("ouvrier-etranger.js", document.baseURI));
        etranger.onmessage = (e) => w.__recus__.push(e.data);
        etranger.onerror = () => w.__recus__.push({ quoi: "ouvrier introuvable" });
        const temoin = new Worker(URL.createObjectURL(new Blob(["postMessage({ quoi: 'ouvrier temoin' })"], { type: "text/javascript" })));
        temoin.onmessage = (e) => w.__recus__.push(e.data);
        setTimeout(() => {
          const cadre = (id: string) => document.getElementById(id) as HTMLIFrameElement | null;
          const lisible = (id: string) => { try { return cadre(id)?.contentDocument?.location.href.slice(-40) ?? "illisible"; } catch { return "illisible"; } };
          const r = { avant, apres, journal: lisible("d9-journal"), cadreApplication: lisible("d9-cadre-application"), recus: w.__recus__ };
          for (const id of ["d9-cadre-etranger", "d9-page-etrangere", "d9-srcdoc", "d9-objet", "d9-cadre-application", "d9-journal"]) document.getElementById(id)?.remove();
          etranger.terminate();
          temoin.terminate();
          rendre(r);
        }, 3000);
      }, 0)), { urlEtranger: pathToFileURL(etranger).href + "/", urlDist: pathToFileURL(DIST).href + "/" });
      console.log("[fichiers] relevé", JSON.stringify(releve));

      const recus = releve.recus as { quoi: string; directive?: string; pont?: string }[];
      const quois = recus.map((r) => r.quoi);
      // LES TÉMOINS : la balise `<iframe>` charge une page de l'application, et un ouvrier sait parler.
      expect(releve.journal, "la balise <iframe> ne charge pas même une page de l'application : le refus ne prouverait rien").toMatch(/journal\.html$/);
      expect(quois, "l'ouvrier témoin n'a pas parlé : l'instrument ne verrait pas un ouvrier qui tourne").toContain("ouvrier temoin");
      // LE `<base>` EST REFUSÉ.
      expect(releve.apres, "un <base> injecté déplace la base du document").toBe(releve.avant);
      expect(recus.filter((r) => r.quoi === "violation").map((r) => r.directive)).toContain("base-uri");
      // AUCUN FICHIER ÉTRANGER NE TOURNE, et le pont ne répond à aucun.
      expect(quois.filter((q) => /etrang/.test(q)), "un fichier pris hors de l'application a tourné").toEqual([]);
      expect(recus.filter((r) => r.pont === "repondu"), "le pont a répondu à un fichier pris hors de l'application").toEqual([]);
      expect(recus.filter((r) => r.quoi === "violation").map((r) => r.directive)).toContain("object-src");
      // LA PAGE DU CADRE DE L'APPLICATION, CHARGÉE SANS `sandbox`, RESTE ISOLÉE : le document ne la lit pas.
      expect(releve.cadreApplication, "la page du cadre, chargée sans l'attribut sandbox, est de même origine que le document").toBe("illisible");
      // LE DOSSIER ÉTRANGER ÉTAIT JUSTE : le processus principal a nommé le refus de ses fichiers.
      await expect.poll(() => journal.join(""), { timeout: 5000 }).toMatch(/fichier hors de l'application refusé \(subFrame\)/);
    } finally {
      await app.close().catch(() => {});
      await effacerProfil(etranger);
    }
  });
});

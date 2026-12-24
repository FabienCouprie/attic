// tests-e2e/navigation-et-pont-dans-application.spec.ts — La fenêtre reste sur l'application, et le
// pont ne répond qu'à elle.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Les recommandations 13 et 17 de la liste de sécurité d'Electron : limiter la navigation d'une
// fenêtre, et vérifier l'expéditeur de chaque message. `electron/navigation-et-pont.cjs` les tient,
// et ses cas les exercent sur des contenus simulés. Ce qu'ils ne savent pas dire, c'est qu'Electron
// émet bien les événements que le module écoute, sur un vrai clic, dans l'application lancée comme on
// la livre : cela se mesure ici.
//
// ═══ CE QU'ELLE MONTRE ═══
//
// 1. Un lien sans cible, cliqué : la fenêtre reste sur l'application, et une adresse web part au
//    navigateur du système. Un fichier local hors de l'application est refusé sans rien ouvrir, et une
//    navigation demandée par script aussi.
// 2. Une page qui n'est pas celle de l'application, chargée dans la fenêtre par le principal (ce qui
//    contourne la garde de navigation, et isole donc la seconde garde) : son appel au pont est refusé,
//    et un appel synchrone rend `null` au lieu de la laisser attendre.
// 3. Ce qui doit marcher comme avant : la page de l'application appelle le pont, se recharge, ouvre
//    une seconde fenêtre qui a le sien ; un fichier déposé sur le canevas y pose un nœud, et hors de lui
//    ne fait pas naviguer ; la vue PDF imprime.
// 4. F12 ouvre et ferme les outils de développement dans la première fenêtre. L'écouteur se posait après
//    elle, et n'agissait que dans les suivantes : relevé par la revue du 2026-12-24.
//
// RIEN NE SORT DE LA MACHINE : la page étrangère est servie sur 127.0.0.1, l'application tourne hors
// ligne strict sur un profil jetable, et `shell.openExternal` est remplacé par un relevé, pour que
// l'épreuve n'ouvre pas le navigateur de la personne qui la lance.
//
// Lancer `npm run build` d'abord : l'épreuve se saute sans `dist/`.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { prochaineBoite, remplacerLaBoiteDuSysteme, repondre } from "./boite-du-principal";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const SON = join(RACINE, "tests-e2e", "son-de-reference.wav");

/**
 * Le script de la page étrangère : il relève ce que le pont lui répond, sans rien demander de dangereux.
 *
 * SERVI PAR SON FICHIER, ET NON EN LIGNE : toute réponse reçoit la politique du document, qui
 * n'admet plus de script en ligne depuis le 2026-12-13 (décision D8-A). En ligne, il ne tournerait
 * pas, et le cas attendrait un rapport qui ne vient jamais.
 */
const SCRIPT_ETRANGER = `(async () => {
  const api = window.api;
  const r = { api: typeof api };
  if (api) {
    try { await api.configuration(); r.configuration = "repondu"; } catch (e) { r.configuration = "refuse"; }
    try { r.synchrone = api.majRestaurerBackupSync(); } catch (e) { r.synchrone = "leve"; }
  }
  window.__rapport = r;
})();
`;
const PAGE_ETRANGERE = `<!doctype html><meta charset="utf-8"><title>page etrangere</title><script src="etrangere.js"></script>`;

type Ouvertes = { __ouvertes?: string[] };

let serveur: Server;
let origineEtrangere = "";
let dossier = "";
let application: ElectronApplication;
let page: Page;

/** L'adresse de la page de l'application, telle que la fenêtre la porte. */
const adresseApplication = () => pathToFileURL(BUILD).href;
const surLApplication = (url: string) => url.split(/[?#]/)[0] === adresseApplication();

async function ouvertes(): Promise<string[]> {
  return application.evaluate(() => [...((globalThis as unknown as Ouvertes).__ouvertes ?? [])]);
}

/** Pose un lien sans cible par-dessus l'application et le clique, comme une personne le ferait. */
async function cliquerUnLien(url: string) {
  const centre = await page.evaluate((href) => {
    document.getElementById("lien-epreuve")?.remove();
    const a = document.createElement("a");
    a.id = "lien-epreuve"; a.href = href; a.textContent = "lien de l'épreuve";
    a.style.cssText = "position:fixed;left:40%;top:45%;width:260px;height:48px;z-index:2147483647;display:block;background:#ff0";
    document.body.appendChild(a);
    const r = a.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, url);
  // PAR LA SOURIS, ET NON PAR UN LOCATOR : `page.click` et `locator.boundingBox` attendent la fin d'une
  // navigation qu'ils ont vue commencer, et une navigation refusée ne finit jamais. Ils dépassaient
  // tous deux leur délai de 30 s.
  await page.mouse.click(centre.x, centre.y);
  await page.waitForTimeout(1500);
}

/** Le pont répond-il à la page qui est dans la fenêtre ? */
const pontRepond = (p: Page) => p.evaluate(async () => {
  const api = (globalThis as unknown as { api?: { configuration: () => Promise<unknown> } }).api;
  if (!api) return "absent";
  try { return typeof (await api.configuration()) === "object" ? "repondu" : "vide"; } catch { return "refuse"; }
});

/** Dépose un fichier du système au point donné, par le protocole de débogage de la page. */
async function deposer(x: number, y: number, fichier: string) {
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [fichier], dragOperationsMask: 19 };
  for (const type of ["dragEnter", "dragOver", "drop"] as const) {
    await cdp.send("Input.dispatchDragEvent", { type, x, y, data, modifiers: 0 });
  }
  await cdp.detach();
  await page.waitForTimeout(1500);
}

test.describe.serial("la fenêtre reste sur l'application, et le pont ne répond qu'à elle", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120000);

  test.beforeAll(async () => {
    serveur = createServer((req, res) => {
      if (req.url?.startsWith("/redirige")) { res.writeHead(302, { Location: "/etrangere.html" }); res.end(); return; }
      if (req.url?.startsWith("/etrangere.js")) {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
        res.end(SCRIPT_ETRANGER);
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(PAGE_ETRANGERE);
    });
    await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
    origineEtrangere = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
    dossier = mkdtempSync(join(tmpdir(), "attic-navigation-"));
    writeFileSync(join(dossier, "locale.html"), PAGE_ETRANGERE);
    writeFileSync(join(dossier, "etrangere.js"), SCRIPT_ETRANGER);
    const profil = join(dossier, "profil");
    application = await electron.launch({
      args: [RACINE, `--user-data-dir=${profil}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    page = await application.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
    // RIEN N'OUVRE LE NAVIGATEUR DE LA PERSONNE : le principal lit `shell.openExternal` à chaque appel.
    const remplace = await application.evaluate(({ shell }) => {
      const g = globalThis as unknown as Ouvertes;
      g.__ouvertes = [];
      shell.openExternal = async (url: string) => { g.__ouvertes!.push(url); };
      return shell.openExternal.toString().includes("__ouvertes");
    });
    expect(remplace, "shell.openExternal n'a pas pu être remplacé : l'épreuve ouvrirait le navigateur").toBe(true);
    await remplacerLaBoiteDuSysteme(application);
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    await new Promise<void>((ok) => (serveur ? serveur.close(() => ok()) : ok()));
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  test("LE PONT RÉPOND À LA PAGE DE L'APPLICATION, témoin des refus qui suivent", async () => {
    expect(surLApplication(page.url())).toBe(true);
    expect(await pontRepond(page)).toBe("repondu");
  });

  // L'HÔTE DE L'ÉPREUVE N'EST PAS CITÉ PAR ATTIC : le lien passe par la boîte des liens externes (D12-A,
  // voir `liens-externes-dans-application.spec.ts`), et « Ouvrir » l'envoie au navigateur du système.
  test("UN LIEN WEB SANS CIBLE NE FAIT PAS QUITTER L'APPLICATION, ET PART AU NAVIGATEUR DU SYSTÈME", async () => {
    const url = `${origineEtrangere}/etrangere.html`;
    const boite = prochaineBoite(application);
    await cliquerUnLien(url);
    await repondre(await boite, "Ouvrir");
    expect(page.url(), "la fenêtre a suivi le lien").toBe(adresseApplication());
    await expect.poll(ouvertes).toContain(url);
    expect(await pontRepond(page)).toBe("repondu");
  });

  test("UN FICHIER LOCAL HORS DE L'APPLICATION EST REFUSÉ, ET RIEN NE S'OUVRE", async () => {
    const avant = (await ouvertes()).length;
    await cliquerUnLien(pathToFileURL(join(dossier, "locale.html")).href);
    expect(page.url(), "la fenêtre a suivi le lien").toBe(adresseApplication());
    expect((await ouvertes()).length).toBe(avant);
  });

  test("UNE NAVIGATION DEMANDÉE PAR SCRIPT EST REFUSÉE", async () => {
    const avant = (await ouvertes()).length;
    const boite = prochaineBoite(application);
    await page.evaluate((url) => { setTimeout(() => { location.href = url; }, 0); }, `${origineEtrangere}/redirige`);
    await repondre(await boite, "Annuler");
    await page.waitForTimeout(1500);
    expect(page.url(), "la fenêtre a suivi le script").toBe(adresseApplication());
    expect((await ouvertes()).length, "l'adresse s'est ouverte sans le oui de la personne").toBe(avant);
  });

  test("LE PONT REFUSE UNE PAGE QUI N'EST PAS CELLE DE L'APPLICATION, sans la laisser attendre", async () => {
    await application.evaluate(({ BrowserWindow }, url) => {
      void BrowserWindow.getAllWindows()[0].webContents.loadURL(url);
    }, `${origineEtrangere}/etrangere.html`);
    await page.waitForURL(`${origineEtrangere}/etrangere.html`);
    const rapport = await page.waitForFunction(() => (globalThis as unknown as { __rapport?: unknown }).__rapport, null, { timeout: 15000 })
      .then((h) => h.jsonValue());
    expect(rapport).toEqual({ api: "object", configuration: "refuse", synchrone: null });
    // La page de l'application revient, et son pont avec elle. Par son adresse échappée et non par
    // `loadFile`, qui n'échappe pas un `%` du chemin : voir `electron/fenetres.cjs`.
    await application.evaluate(({ BrowserWindow }, url) => {
      void BrowserWindow.getAllWindows()[0].webContents.loadURL(url);
    }, adresseApplication());
    await page.waitForSelector(".attic-app", { timeout: 60000 });
    expect(await pontRepond(page)).toBe("repondu");
  });

  test("LA PAGE SE RECHARGE, ET GARDE SON PONT", async () => {
    await page.evaluate(() => { setTimeout(() => location.reload(), 0); });
    await page.waitForLoadState("domcontentloaded");
    await page.waitForSelector(".attic-app", { timeout: 60000 });
    expect(surLApplication(page.url())).toBe(true);
    expect(await pontRepond(page)).toBe("repondu");
  });

  test("UN FICHIER DÉPOSÉ SUR LE CANEVAS Y POSE UN NŒUD, ET HORS DE LUI NE FAIT PAS NAVIGUER", async () => {
    const zones = await page.evaluate(() => {
      const c = document.querySelector(".attic-canevas")!.getBoundingClientRect();
      const b = document.querySelector(".attic-barre-outils")!.getBoundingClientRect();
      return { canevas: { x: c.left + c.width / 2, y: c.top + c.height / 2 }, barre: { x: b.left + b.width / 2, y: b.top + b.height / 2 } };
    });
    const noeuds = () => page.locator(".react-flow__node").count();
    const avant = await noeuds();
    await deposer(Math.round(zones.barre.x), Math.round(zones.barre.y), SON);
    expect(page.url()).toBe(adresseApplication());
    expect(await noeuds()).toBe(avant);
    await deposer(Math.round(zones.canevas.x), Math.round(zones.canevas.y), SON);
    expect(await noeuds()).toBe(avant + 1);
  });

  test("LA VUE PDF IMPRIME ENCORE", async () => {
    const debut = await page.evaluate(async () => {
      const api = (globalThis as unknown as { api: { svgVersPdf: (d: unknown) => Promise<{ pdf?: Uint8Array; refus?: string; echec?: string }> } }).api;
      const r = await api.svgVersPdf({
        pages: ['<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50"/></svg>'],
        titre: "épreuve", format: "a4", orientation: "portrait",
      });
      return r.pdf ? String.fromCharCode(...r.pdf.slice(0, 5)) : JSON.stringify(r);
    });
    expect(debut).toBe("%PDF-");
  });

  test("F12 OUVRE PUIS FERME LES OUTILS DE DÉVELOPPEMENT DE LA PREMIÈRE FENÊTRE", async () => {
    const ouverts = () => application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((f) => f.webContents.isDevToolsOpened()));
    // PAR LE PRINCIPAL, ET NON PAR `page.keyboard` : une touche envoyée par le protocole de débogage ne passe pas
    // par l'événement que l'écouteur attend, mesuré le même jour. Celle-ci y passe, comme une vraie touche.
    const f12 = () => application.evaluate(({ BrowserWindow }) => {
      for (const type of ["keyDown", "keyUp"] as const) BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type, keyCode: "F12" });
    });
    expect(await ouverts(), "l'épreuve ne porte que sur une fenêtre, outils fermés").toEqual([false]);
    await f12();
    await expect.poll(ouverts, { message: "F12 est sans effet" }).toEqual([true]);
    await f12();
    await expect.poll(ouverts).toEqual([false]);
  });

  test("UNE SECONDE FENÊTRE A SON PONT", async () => {
    const seconde = application.waitForEvent("window");
    await page.evaluate(() => (globalThis as unknown as { api: { nouvelleFenetre: () => Promise<unknown> } }).api.nouvelleFenetre());
    const autre = await seconde;
    await autre.waitForSelector(".attic-app", { timeout: 60000 });
    expect(autre.url()).toContain("fenetre=nouvelle");
    expect(surLApplication(autre.url())).toBe(true);
    expect(await pontRepond(autre)).toBe("repondu");
    await autre.close();
  });
});

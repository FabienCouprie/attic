// tests-e2e/temporaires-dans-application.spec.ts — `config.json` dit où vont les fichiers temporaires d'Attic,
// et ce que deviennent ceux qu'une séance morte a laissés (D80-C).
//
// POURQUOI DANS L'APPLICATION : `electron/temporaires.test.ts` éprouve chaque règle seule. Reste ce que seul
// Electron dit : que le principal lit les deux clés avant le premier moteur, que le registre est dans le
// profil, et que l'effacement n'attend ni ne retient la fenêtre.
//
// SANS MOTEUR D'INFÉRENCE : l'impression PDF passe par le même module, et Attic la porte toujours. Une séance
// morte se fabrique par son registre. MESURÉ À PART LE 2026-12-20, avec un faux moteur et Attic tuée net par le
// pid de son principal : celui que rend Playwright est celui d'un lanceur, et Attic lui survit.
//
// Lancer `npm run build` d'abord : l'épreuve se saute sans `dist/`. Profil jetable, rien d'autre n'est écrit.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

let dossier: string, profil: string, choisi: string, reste: string, voisin: string;
let app: ElectronApplication | null = null;
test.beforeEach(() => {
  test.skip(!existsSync(BUILD), "pas de build : lancer `npm run build` d'abord");
  dossier = mkdtempSync(join(realpathSync.native(tmpdir()), "attic-temporaires-"));
  profil = join(dossier, "profil");
  choisi = join(dossier, "choisi é %41 #1"); // ce qu'une adresse `file:` échappe : l'impression y charge sa page
  // CE QU'UNE SÉANCE MORTE LAISSE : un dossier que son registre nomme, à côté d'un autre qu'il ne nomme pas.
  reste = join(choisi, "attic-acestep-abcdef");
  voisin = join(choisi, "attic-acestep-ghijkl");
  for (const d of [reste, voisin, join(profil, "temporaires-en-cours")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(reste, "chanson.wav"), "son");
  writeFileSync(join(profil, "temporaires-en-cours", "1-a-1.json"), JSON.stringify({ chemin: reste }));
});
test.afterEach(async () => { await app?.close().catch(() => {}); app = null; if (dossier) await effacerProfil(dossier); });

async function lancer(config: Record<string, unknown>): Promise<Page> {
  writeFileSync(join(profil, "config.json"), JSON.stringify(config));
  app = await electron.launch({ args: [RACINE, `--user-data-dir=${profil}`, "--lang=fr"], cwd: RACINE, env: { ...process.env, NODE_ENV: "test" } });
  const page = await app.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 30000 });
  return page;
}

const registre = () => readdirSync(join(profil, "temporaires-en-cours"));

test("« EFFACER » EFFACE AU LANCEMENT CE QUE LE REGISTRE NOMME, et le dossier choisi sert", async () => {
  test.setTimeout(90_000);
  const page = await lancer({ temporairesLaisses: "effacer", dossierTemporaire: choisi.replaceAll("\\", "/") });
  await expect.poll(() => existsSync(reste), { timeout: 10_000 }).toBe(false);
  expect([existsSync(voisin), registre()]).toEqual([true, []]);
  // LE DOSSIER CHOISI SERT : regardé pendant l'impression, qui y pose sa page et l'efface.
  const vus = new Set<string>();
  const veille = setInterval(() => readdirSync(choisi).forEach((n) => vus.add(n)), 2);
  const pdf = await page.evaluate(async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>`;
    const r = await (window as unknown as { api: { svgVersPdf(d: object): Promise<{ pdf?: Uint8Array }> } }).api
      .svgVersPdf({ pages: [svg], titre: "", nom: "essai", format: "a4", orientation: "portrait" });
    return r.pdf?.length ?? 0;
  });
  clearInterval(veille);
  expect(pdf).toBeGreaterThan(500);
  expect([...vus].filter((n) => n.startsWith("attic-pdf-"))).toHaveLength(1);
  expect([readdirSync(choisi), registre()]).toEqual([["attic-acestep-ghijkl"], []]);
});

test("SANS LA CLÉ, RIEN NE S'EFFACE, et le fichier proposé montre les deux réglages", async () => {
  test.setTimeout(90_000);
  const page = await lancer({});
  await page.waitForTimeout(2000);
  expect([existsSync(reste), existsSync(voisin), registre()]).toEqual([true, true, ["1-a-1.json"]]);
  const valeurs = await page.evaluate(async () => (await (window as unknown as { api: { configuration(): Promise<{ valeurs: Record<string, unknown> }> } }).api.configuration()).valeurs);
  expect(valeurs.temporairesLaisses).toBe("garder");
  expect(valeurs.dossierTemporaire).toBe(tmpdir());
});

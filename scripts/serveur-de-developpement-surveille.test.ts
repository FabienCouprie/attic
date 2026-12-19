// scripts/serveur-de-developpement-surveille.test.ts — Le serveur de développement ne surveille que
// l'application, et une mise à jour du dépôt ne fait plus tomber l'atelier ouvert.
//
// MESURÉ LE 2026-12-19, AVANT. Les arbres des sessions de Claude vivent sous `.claude/worktrees`, donc
// sous la racine que le serveur de Fabien surveille : en créer un ou l'effacer rechargeait son atelier, et
// un dossier d'épreuve effacé puis refait occupait son serveur à plus d'un cœur, sans fin. Le premier cas
// lance un vrai serveur Vite, sur une racine jetable qui est elle-même sous un `.claude/worktrees`, comme
// l'est celle d'une session : le motif doit taire les arbres voisins sans taire les sources.
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { describe, expect, it } from "vitest";
import config from "../vite.config";

const RACINE = `${resolve(import.meta.dirname, "..").replaceAll("\\", "/")}/`;
const ignores = (config as { server: { watch: { ignored: string[] } } }).server.watch.ignored;

describe("ce que le serveur de développement surveille", () => {
  it("ignore les arbres de session et les sorties, par des motifs ancrés sur la racine", () => {
    expect(ignores).toEqual([`${RACINE}.claude/**`, `${RACINE}work/**`]);
  });

  it("UN ARBRE DE SESSION CRÉÉ OU EFFACÉ NE RECHARGE PAS LA PAGE, une source changée si, même depuis un arbre de session", async () => {
    const base = realpathSync.native(mkdtempSync(join(tmpdir(), "attic-surveille-")));
    const racine = join(base, ".claude", "worktrees", "session");
    const ecrire = (chemin: string, texte: string) => { mkdirSync(join(racine, chemin, ".."), { recursive: true }); writeFileSync(join(racine, chemin), texte); };
    ecrire("index.html", "");
    ecrire("src/a.ts", "export const a = 1;\n");
    ecrire("tsconfig.json", "{}\n");
    const ici = `${racine.replaceAll("\\", "/")}/`;
    const serveur = await createServer({
      root: racine, configFile: false, logLevel: "silent", appType: "custom",
      server: { middlewareMode: true, ws: false, watch: { ignored: ignores.map((m) => m.replace(RACINE, () => ici)) } },
    });
    const vus: string[] = [];
    serveur.watcher.on("all", (_evenement, chemin) => vus.push(String(chemin).replaceAll("\\", "/").replace(ici, "")));
    const envois: string[] = [];
    serveur.environments.client.hot.send = ((m: { type?: string }) => { envois.push(String(m.type)); }) as typeof serveur.environments.client.hot.send;
    const jusquA = async (cond: () => boolean, tours = 400) => { for (let i = 0; i < tours && !cond(); i++) await new Promise((r) => setTimeout(r, 50)); };
    try {
      // LE GUETTEUR EST ARMÉ QUAND IL VOIT UN TÉMOIN : écrit pendant son premier relevé, un fichier ne se
      // signale pas, et « ready » n'attend pas ce relevé.
      let n = 0;
      await jusquA(() => { ecrire(`src/temoin-${n++}.ts`, ""); return vus.some((c) => c.startsWith("src/temoin-")); });
      expect(vus.some((c) => c.startsWith("src/temoin-")), "le guetteur voit les sources").toBe(true);
      const interdits = () => vus.filter((c) => /^(\.claude|work)(\/|$)/.test(c));
      ecrire(".claude/worktrees/autre/tsconfig.json", "{}\n");
      ecrire("work/sonde/tsconfig.json", "{}\n");
      await jusquA(() => interdits().length > 0, 20);
      rmSync(join(racine, ".claude"), { recursive: true, force: true });
      await jusquA(() => interdits().length > 0, 20);
      expect(interdits()).toEqual([]);
      expect(envois, "aucun rechargement").not.toContain("full-reload");
      ecrire("tsconfig.json", "{ }\n");
      await jusquA(() => envois.includes("full-reload"));
      expect(envois, "son propre tsconfig.json recharge toujours").toContain("full-reload");
    } finally {
      await serveur.close();
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe("l'atelier ouvert pendant une mise à jour du dépôt", () => {
  it("son démarrage survit au remplacement à chaud de son module, jusqu'au rechargement de la page", () => {
    const source = readFileSync(resolve(import.meta.dirname, "../src/ui/demarrage-atelier.ts"), "utf8");
    expect(source, "relu à la naissance du module").toContain("let demarrage: Demarrage | null = import.meta.hot?.data.demarrage ?? null;");
    expect(source, "gardé une fois fait").toMatch(/demarrage = \{ metasNonRestaures, nbPlugins \};\s*if \(import\.meta\.hot\) import\.meta\.hot\.data\.demarrage = demarrage;/);
  });
});

// tests-e2e/exemple-protege-dans-electron.spec.ts — Un exemple livré ne s'écrase pas, dans l'application.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Des exemples de `exemples/` se retrouvaient modifiés dans le dépôt sans que personne les ait
// retouchés, avec la trace de l'enregistrement d'Attic. Ouvert par « Importer un projet », un exemple
// devenait le fichier courant, et la sauvegarde automatique l'écrivait trente secondes plus tard ; le
// dialogue d'ouverture avait accordé son dossier, si bien que la barrière des racines laissait
// passer. Décidé par Fabien le 2026-12-01 : l'édition reste libre, l'écriture sur le fichier est
// refusée, avec un message clair qui renvoie à « Enregistrer sous ».
//
// CE QUI EST TENU ICI, dans l'application construite, sur le vrai dossier des exemples :
//
//   · ouvert par « Importer un projet », l'exemple est le fichier courant, son dossier est accordé,
//     et la sauvegarde automatique passe sans l'écrire ni rien dire ;
//   · « Sauvegarder l'en-cours » montre le message, puis ouvre « Enregistrer sous » dans le dossier
//     de travail, sous le même nom ; la copie s'écrit, et devient le fichier courant ;
//   · désigner l'exemple dans le dialogue d'« Exporter le projet » montre le message du dialogue, et
//     le rouvre ;
//   · ouvert par « Ouvrir un exemple », il garde son chemin, et « Sauvegarder l'en-cours » le dit ;
//   · le pont refuse d'écrire sous le dossier des exemples, même accordé ;
//   · la fermeture ne l'écrit pas.
//
// ET L'EXEMPLE EST COMPARÉ OCTET PAR OCTET à ce qu'il était avant le lancement, à chaque étape.
//
// LES DIALOGUES SONT DES TÉMOINS : l'ouverture rend l'exemple, l'enregistrement rend ce que le cas
// lui donne, et le message est noté. RIEN N'EST ÉCRIT HORS D'UN PROFIL ET D'UN DOSSIER JETABLES, et
// une sonde posée sous `exemples/` par un garde tombé est effacée.
import { test, expect, _electron as electron } from "@playwright/test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { traduireDans } from "../src/i18n";
import { effacerProfil } from "./demarrage-electron";
import { suivreLaBoite } from "./boite-attic";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const NOM = "un-tango-a-deux-sons-compose.json";
const EXEMPLE = join(RACINE, "exemples", NOM);
const TRAVAIL = join(RACINE, "work");

type Etat = { __ouvert__: string; __propose__: string[]; __reponses__: string[]; __messages__: string[] };

test.describe("un exemple livré, dans l'application", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.skip(!existsSync(EXEMPLE), `L'exemple ${NOM} n'est pas livré dans ce dépôt.`);
  test.setTimeout(180_000);

  test("IL S'OUVRE ET SE MODIFIE, MAIS SON FICHIER NE S'ÉCRIT PAS : le message, puis « Enregistrer sous »", async () => {
    const avant = readFileSync(EXEMPLE);
    const inchange = () => Buffer.compare(readFileSync(EXEMPLE), avant) === 0;
    const profil = mkdtempSync(join(tmpdir(), "attic-exemple-profil-"));
    const ailleurs = mkdtempSync(join(tmpdir(), "attic-exemple-ailleurs-"));
    const sonde = join(RACINE, "exemples", `__sonde-epreuve-${process.pid}.json`);
    // LES ASSERTIONS DE LA FERMETURE NE PARLENT QUE SI LE PARCOURS EST ALLÉ AU BOUT : sans quoi elles
    // couvriraient la première chute d'une seconde, et accuseraient la fermeture d'une écriture faite
    // avant elle. Relevé en plantant la faute : la sauvegarde automatique avait écrit, et le rapport
    // disait « la fermeture a écrit l'exemple ».
    let parcouru = false;
    const app = await electron.launch({
      args: [RACINE, `--user-data-dir=${profil}`],
      // LE JOURNAL DES CHEMINS est armé : il dit quels canaux ont été appelés, et ce qu'on a écrit.
      env: { ...process.env, NODE_ENV: "test", ATTIC_JOURNAL_CHEMINS: "1" },
    });
    try {
      await app.evaluate(({ dialog }, exemple) => {
        const etat = globalThis as unknown as Etat;
        etat.__ouvert__ = exemple;
        etat.__propose__ = [];
        etat.__reponses__ = [];
        etat.__messages__ = [];
        const d = dialog as unknown as Record<string, unknown>;
        // L'OUVERTURE REND L'EXEMPLE, et le dialogue suivi accorde son dossier, comme pour de vrai.
        d.showOpenDialog = async () => ({ canceled: false, filePaths: [etat.__ouvert__] });
        d.showSaveDialog = async (x: unknown, y?: unknown) => {
          const o = (y ?? x) as { defaultPath?: string };
          etat.__propose__.push(String(o.defaultPath));
          const r = etat.__reponses__.shift();
          return r ? { canceled: false, filePath: r } : { canceled: true, filePath: undefined };
        };
        d.showMessageBox = async (x: unknown, y?: unknown) => {
          etat.__messages__.push(String(((y ?? x) as { message?: string }).message));
          return { response: 0 };
        };
      }, EXEMPLE);
      const etat = () => app.evaluate(() => {
        const e = globalThis as unknown as Etat;
        return { propose: [...e.__propose__], messages: [...e.__messages__] };
      });
      const repondre = (chemins: string[]) => app.evaluate((_e, c) => { (globalThis as unknown as Etat).__reponses__ = c; }, chemins);

      const page = await app.firstWindow();
      await page.waitForLoadState("domcontentloaded");
      await page.evaluate(() => localStorage.setItem("attic-lang", "fr"));
      await page.reload();
      await page.waitForSelector(".attic-app", { timeout: 60_000 });
      // LES ALERTES DE LA PAGE SONT DANS LA BOÎTE D'ATTIC (D41-A) : notées, puis « OK ».
      const alertes = await suivreLaBoite(page, { repondre: (m, genre) => { console.log(`[boîte] ${genre} : ${m}`); return true; } });
      const messageExemple = traduireDans("fr", "persistance.exempleProtege").replace("{nom}", NOM);

      // ── 1. « IMPORTER UN PROJET » : le chemin qui réécrivait les exemples ──
      await page.locator('button[aria-label^="Importer un projet"]').click();
      await expect(page, "l'exemple n'est pas le fichier courant : le cas ne prouverait rien").toHaveTitle(`[Attic] ${NOM}`);
      await page.waitForSelector(".react-flow__node", { timeout: 30_000 });
      const accordees = JSON.parse(readFileSync(join(profil, "racines-accordees.json"), "utf8")) as string[];
      const dossierExemples = join(RACINE, "exemples").replace(/\\/g, "/");
      expect(accordees.some((r) => r.toLowerCase() === dossierExemples.toLowerCase()),
        "le dossier des exemples n'est pas accordé : la barrière des racines suffirait, le cas ne prouverait rien").toBe(true);

      // L'EXEMPLE EST MODIFIÉ : un nœud déplacé. Sans quoi la sauvegarde automatique, qui n'écrit plus un
      // projet que personne n'a touché depuis f6689117, l'épargnerait d'elle-même, et le cas ne prouverait
      // rien du refus. La copie écrite à l'étape 2 dit que le déplacement a bien eu lieu.
      const boite = (await page.locator(".react-flow__node").first().boundingBox())!;
      await page.mouse.move(boite.x + 20, boite.y + 10);
      await page.mouse.down();
      await page.mouse.move(boite.x + 140, boite.y + 90, { steps: 8 });
      await page.mouse.up();

      // LA SAUVEGARDE AUTOMATIQUE BAT À TRENTE SECONDES ; on l'attend, puis on lit ce qu'elle a fait.
      // Le journal prouve qu'elle a battu : rien d'autre ne pose cette question avant l'étape 2.
      await page.waitForTimeout(33_000);
      expect(lireJournal(profil).filter(estQuestion).length, "la sauvegarde automatique n'a pas battu : le cas ne prouverait rien")
        .toBeGreaterThanOrEqual(1);
      expect(alertes, "la sauvegarde automatique a parlé").toEqual([]);
      expect(inchange(), "la sauvegarde automatique a écrit l'exemple").toBe(true);

      // LE PONT REFUSE D'ÉCRIRE SOUS LE DOSSIER DES EXEMPLES, accordé ou non. Une sonde, jamais un exemple.
      const directe = await page.evaluate(async (c) =>
        (globalThis as unknown as { api: { ecrireFichier: (c: string, d: string) => Promise<unknown> } }).api.ecrireFichier(c, "{}"), sonde);
      expect(directe, "le pont a écrit sous le dossier des exemples").toBeNull();
      expect(existsSync(sonde)).toBe(false);

      // ── 2. « SAUVEGARDER L'EN-COURS » : le message, puis « Enregistrer sous » vers le travail ──
      const copie = join(ailleurs, "ma-copie.json");
      await repondre([copie]);
      await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
      await page.keyboard.press("Control+s");
      await expect.poll(() => existsSync(copie), { timeout: 15_000, message: "la copie ne s'est pas écrite" }).toBe(true);
      expect(alertes, "le message n'a pas été montré, ou pas celui-là").toEqual([messageExemple]);
      expect((await etat()).propose, "le dialogue ne s'est pas ouvert dans le dossier de travail, sous le même nom")
        .toEqual([join(TRAVAIL, NOM)]);
      type Noeud = { id: string; position?: { x: number; y: number } };
      const ecrits = (JSON.parse(readFileSync(copie, "utf8")) as { nodes: Noeud[] }).nodes;
      const livres = new Map((JSON.parse(avant.toString("utf8")) as { nodes: Noeud[] }).nodes.map((n) => [n.id, n.position]));
      expect(ecrits.length).toBeGreaterThan(0);
      expect(ecrits.some((n) => { const p = livres.get(n.id); return !!p && !!n.position && (p.x !== n.position.x || p.y !== n.position.y); }),
        "aucun nœud n'a bougé : l'exemple n'a pas été modifié, le cas ne prouverait rien").toBe(true);
      expect(inchange(), "l'exemple a été écrit").toBe(true);
      await expect(page, "la copie n'est pas devenue le fichier courant").toHaveTitle("[Attic] ma-copie.json");

      // ── 3. « EXPORTER LE PROJET » VERS L'EXEMPLE : le message du dialogue, qui se rouvre ──
      // LE TÉMOIN NE NOTE QUE LES BOÎTES DU PRINCIPAL : celles de la page sont dans la boîte d'Attic
      // depuis D41-A. On ne lit pourtant que ce qui vient après, pour ne pas dépendre de ce qui précède.
      const dejaNotes = (await etat()).messages.length;
      const autre = join(ailleurs, "autre.json");
      await repondre([EXEMPLE, autre]);
      await page.keyboard.press("Control+Shift+S");
      await expect.poll(() => existsSync(autre), { timeout: 15_000, message: "le dialogue ne s'est pas rouvert" }).toBe(true);
      const apres = await etat();
      expect(apres.messages.slice(dejaNotes)).toEqual([traduireDans("fr", "persistance.exemplesDossierProtege")]);
      expect(apres.propose.slice(1), "le dialogue rouvert ne propose pas le dossier de travail").toEqual([copie, join(TRAVAIL, NOM)]);
      expect(inchange(), "l'exemple a été écrit par le dialogue").toBe(true);

      // ── 4. « OUVRIR UN EXEMPLE » : il garde son chemin, et l'enregistrer le dit aussi ──
      await page.locator('button[aria-label^="Ouvrir un exemple"]').click();
      await expect(page, "l'exemple ouvert par son bouton n'a pas gardé son chemin").toHaveTitle(`[Attic] ${NOM}`);
      await repondre([]);
      await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
      await page.keyboard.press("Control+s");
      await expect.poll(() => alertes.length, { timeout: 15_000 }).toBe(2);
      expect(alertes[1]).toBe(messageExemple);
      await expect.poll(async () => (await etat()).propose.length, { timeout: 15_000 }).toBe(4);
      expect(inchange(), "l'exemple a été écrit").toBe(true);
      parcouru = true;
    } finally {
      // LA FERMETURE DEMANDE UNE DERNIÈRE SAUVEGARDE, sur l'exemple ouvert : elle ne doit pas l'écrire.
      await app.close();
      const journal = lireJournal(profil);
      if (existsSync(sonde)) rmSync(sonde, { force: true });
      rmSync(ailleurs, { recursive: true, force: true });
      await effacerProfil(profil);
      if (parcouru) {
        expect(inchange(), "la fermeture a écrit l'exemple").toBe(true);
        // PERSONNE N'A MÊME TENTÉ D'ÉCRIRE L'EXEMPLE : l'interface a posé la question avant.
        expect(journal.filter((l) => l.quoi === "ecrire" && String(l.chemin).toLowerCase() === EXEMPLE.toLowerCase()),
          "une écriture de l'exemple a été tentée").toEqual([]);
      }
    }
  });
});

/** Le journal des chemins du profil, une ligne par appel de canal et par destination. */
function lireJournal(profil: string): Record<string, unknown>[] {
  const fichier = join(profil, "journal-chemins.jsonl");
  if (!existsSync(fichier)) return [];
  return readFileSync(fichier, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
}

const estQuestion = (l: Record<string, unknown>) => l.quoi === "canal" && l.canal === "exemples:protege";

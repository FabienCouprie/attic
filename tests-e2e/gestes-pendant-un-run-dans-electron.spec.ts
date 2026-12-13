// tests-e2e/gestes-pendant-un-run-dans-electron.spec.ts — Ce qu'un geste fait au run en cours, dans l'application construite.
//
// ═══ QUATRE CORRECTIONS, CHACUNE RELEVÉE ICI AVANT D'ÊTRE RÉPARÉE ═══
//
// Le 2026-12-12, dans Electron sur `dist/`, autour d'un nœud lent :
//   · RÉGLER UN NŒUD QUE LE RUN N'EXÉCUTE PAS L'ABATTAIT (PR #614). Un Oscillateur posé pendant le
//     run, puis réglé : le nœud qui calculait revenait « En attente », sans résultat ni message.
//   · « ARRÊTER » N'ATTEIGNAIT PAS UN CALCUL CONFIÉ À UN WORKER (PR #628). Le nœud restait en cours
//     jusqu'à la fin de son calcul, plus de trente secondes, puis son résultat était jeté.
//   · LE NŒUD COUPÉ NE DISAIT RIEN (PR #634). Il revenait « En attente », comme un nœud jamais
//     lancé ; il dit maintenant « Arrêté avant la fin ».
//   · CTRL+Z PENDANT UN RUN JETAIT TOUT (PR #636). Rendre un commentaire supprimé laissait le calcul
//     aller au bout, 34,9 s, puis le nœud revenir « En attente » sans résultat. Défaire le réglage
//     d'un nœud que la passe exécute ne la coupait pas : elle allait au bout, 88,7 s, et tout
//     revenait « En attente ».
//
// LES CAS UNITAIRES TIENNENT LES MORCEAUX, chacun de son côté : ce qu'une remise à zéro touche
// (`src/ui/moteur/moteur.test.ts`), ce qu'un Ctrl+Z change (`src/ui/hooks/useHistorique-pendant-
// un-run.test.ts`), ce que le récepteur écrit sur un nœud coupé (`src/ui/recepteur-moteur.test.ts`).
// Entre eux il y a le clavier, l'historique, le moteur, le worker et la pastille, et un maillon
// débranché laisserait chaque morceau vert. Ces cas mesurent donc le trajet entier, dans
// l'application lancée comme un utilisateur la lance.
//
// ═══ LE NŒUD LENT, ET POURQUOI AUCUN CAS NE CONCLUT D'UNE HORLOGE SEULE ═══
//
// PGHI (Affinage 60) sur un Oscillateur : son calcul part dans un worker, la page reste libre, et
// un geste y arrive pendant le calcul. Sur un nœud calculé dans la page, il n'arriverait qu'à la
// fin (voir `arreter-execution.spec.ts`). Mesuré le 2026-12-12 sur 20 s de son : 31,7 s de calcul.
//
// Un cas qui exige que le run aille au bout vérifie d'abord que le nœud calculait encore au moment
// du geste : un calcul fini avant l'aurait laissé vert sans rien prouver. Un cas qui exige une
// coupure la demande en dix secondes, quand il reste plus de vingt-cinq secondes de calcul :
// l'arrêt mesuré prend 0,3 s, et un arrêt qui n'atteint pas le worker attend la fin du calcul.
// Les cas qui vont au bout ne prennent que 8 s de son, et le paient donc moins : ils tournent dans
// la CI.
//
// ═══ L'APPLICATION ÉPROUVÉE ═══
//
// Celle de `dist/`, sur un profil jetable, hors ligne. Jamais un serveur de développement : celui
// d'une autre session servirait un autre code (PR #581). Le premier geste de chaque cas vérifie
// donc l'adresse chargée, et que `dist/` n'est pas plus vieux que `src/`. La CI lance ces cas après
// `npm run build`, par `npm run test:electron`, avec `pont-electron-vivant.spec.ts`.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdtempSync, readdirSync, statSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

/** Le délai où une coupure doit s'être vue : 0,3 s mesurées, plus de 25 s de calcul sans elle. */
const COUPURE_MS = 10_000;
/** Le délai où un calcul qu'on laisse aller doit avoir fini, sous charge comprise. */
const FIN_MS = 150_000;
/** Le libellé du nœud coupé (`statut.arrete`), l'interface étant semée en français. */
const ARRETE = "Arrêté avant la fin";
/**
 * LES DEUX CAUSES SONT DITES. Défaite la PR #614, le × du commentaire abat déjà le run, avant le
 * Ctrl+Z que le cas mesure : relevé le 2026-12-13 en prouvant ces cas rouges.
 */
const PAS_PENDANT = "PGHI ne calculait plus au moment du geste, fini trop tôt ou arrêté par un geste précédent : "
  + "le cas ne prouverait rien.";

// ── Le graphe ──

const noeud = (id: string, ficheId: string, x: number, y: number, parametres: Record<string, unknown>, plus = {}) => ({
  id, type: "atelier", position: { x, y }, width: 260, height: 220, data: { ficheId, parametres, ...plus },
});
const arete = (id: string, source: string, target: string) => ({
  id, source, target, sourceHandle: "out:0", targetHandle: "in:0", type: "arete-personnalisee",
});

/**
 * Un Oscillateur de `duree` secondes → PGHI, et un commentaire « note » hors de la passe. Avec
 * `aval`, PGHI → Ampleur : un nœud que la passe exécute APRÈS celui qui calcule.
 */
function graphe(duree: number, aval: boolean): string {
  const nodes = [
    noeud("src", "oscillateur", 40, 80, { "Fréquence": 220, "Durée": duree, Volume: 80 }),
    noeud("lent", "phase-pghi", 380, 80, { Affinage: 60 }),
    noeud("note", "comment", 40, 420, {}, { texte: "note" }),
  ];
  const edges = [arete("e1", "src", "lent")];
  if (aval) {
    nodes.push(noeud("apres", "ampleur", 760, 80, {}));
    edges.push(arete("e2", "lent", "apres"));
  }
  return JSON.stringify({ nodes, edges, metas: [], viewport: { x: 0, y: 0, zoom: 0.7 } });
}

// ── L'application ──

interface Seance { app: ElectronApplication; page: Page; profil: string }

/** La date de la source la plus récente de `src/`, que `dist/` est bâti depuis. */
function sourceLaPlusRecente(): number {
  const dossier = join(RACINE, "src");
  return readdirSync(dossier, { recursive: true })
    .filter((f): f is string => typeof f === "string" && /\.(ts|tsx|css)$/.test(f))
    .reduce((t, f) => Math.max(t, statSync(join(dossier, f)).mtimeMs), 0);
}

/** L'application de `dist/` sur un profil jetable, ce graphe semé, l'interface en français. */
async function ouvrir(grapheJson: string): Promise<Seance> {
  const retard = Math.round((sourceLaPlusRecente() - statSync(BUILD).mtimeMs) / 60_000);
  expect(retard <= 0, `« dist/index.html » a ${retard} minute(s) de retard sur « src/ » : `
    + "ces cas éprouveraient un autre code. Lancer « npm run build », puis reprendre.").toBe(true);
  const profil = mkdtempSync(join(tmpdir(), "attic-profil-gestes-run-"));
  const app = await electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`],
    env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
  });
  const seance = { app, page: await app.firstWindow(), profil };
  try {
    const { page } = seance;
    await page.waitForSelector(".attic-app", { timeout: 30_000 });
    expect(page.url(), "l'application doit charger son build, et non un serveur").toMatch(/^file:.*\/dist\/index\.html$/);
    await page.evaluate((g) => {
      localStorage.setItem("attic-encours", g);
      localStorage.setItem("attic-lang", "fr");
    }, grapheJson);
    await page.reload();
    await page.waitForSelector('.react-flow__node[data-id="lent"]', { timeout: 30_000 });
    await expect(page.locator(".attic-btn-lancer")).toBeEnabled();
    return seance;
  } catch (e) {
    await fermer(seance);
    throw e;
  }
}

async function fermer(s: Seance): Promise<void> {
  await s.app.close().catch(() => {});
  await effacerProfil(s.profil);
}

// ── Lire et agir ──

/** La pastille d'un nœud : sa classe de statut, et le libellé qu'elle porte. */
function etat(page: Page, id: string): Promise<{ statut: string; libelle: string }> {
  return page.evaluate((i) => {
    const n = document.querySelector(`.react-flow__node[data-id="${i}"]`);
    const puce = n?.querySelector(".attic-node-statut-puce");
    const statut = ["termine", "erreur", "en-cours", "attente"].find((c) => puce?.classList.contains(c)) ?? "absent";
    return { statut, libelle: n?.querySelector(".attic-node-statut-label")?.textContent?.trim() ?? "" };
  }, id);
}

/** Vrai si PGHI a quitté « en cours » dans ce délai, faux sinon. */
function sortDuCalcul(page: Page, delaiMs: number): Promise<boolean> {
  return page.waitForFunction(
    () => !document.querySelector('.react-flow__node[data-id="lent"] .attic-node-statut-puce.en-cours'),
    undefined, { timeout: delaiMs, polling: 20 },
  ).then(() => true, () => false);
}

/**
 * Presse « Lancer » et attend que PGHI calcule, puis lui laisse 1,5 s : sans elles, un geste
 * tomberait peut-être avant le départ du worker, et ne mesurerait pas qu'on l'atteint.
 */
async function lancerEtLaisserPartir(page: Page): Promise<void> {
  await page.locator(".attic-btn-lancer").click();
  await page.waitForFunction(
    () => document.querySelector('.react-flow__node[data-id="lent"] .attic-node-statut-puce.en-cours'),
    undefined, { timeout: 60_000, polling: 50 },
  );
  await page.waitForTimeout(1_500);
}

/** Le × d'un nœud, et sa disparition. */
async function supprimer(page: Page, id: string): Promise<void> {
  await page.locator(`.react-flow__node[data-id="${id}"] .attic-node-btn-del`).dispatchEvent("click");
  await expect(page.locator(`.react-flow__node[data-id="${id}"]`)).toHaveCount(0);
}

/** Ctrl+Z hors de tout champ : dans une glissière, il serait celui du champ. */
async function ctrlZ(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("Control+z");
}

/** La première glissière de l'inspecteur de ce nœud, qu'un clic sur lui ouvre. */
async function premiereGlissiere(page: Page, id: string) {
  await page.locator(`.react-flow__node[data-id="${id}"]`).dispatchEvent("click");
  const g = page.locator(`.inspecteur[data-noeud="${id}"] .inspecteur-param .inspecteur-range input[type="range"]`).first();
  await g.waitFor({ timeout: 15_000 });
  return g;
}

/** Une fiche déposée sur le canevas depuis la palette ; rend l'identifiant du nœud posé. */
async function poser(page: Page, fiche: string): Promise<string> {
  const ids = () => page.evaluate(() => [...document.querySelectorAll(".react-flow__node[data-id]")]
    .map((n) => n.getAttribute("data-id") ?? ""));
  const avant = await ids();
  await page.evaluate((f) => {
    const dt = new DataTransfer();
    dt.setData("application/attic-fiche-id", f);
    const canevas = document.querySelector(".attic-canevas") as HTMLElement;
    const r = canevas.getBoundingClientRect();
    for (const type of ["dragover", "drop"]) {
      canevas.dispatchEvent(new DragEvent(type, {
        bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 750, clientY: r.top + 420,
      }));
    }
  }, fiche);
  await expect.poll(async () => (await ids()).filter((i) => !avant.includes(i)).length, { timeout: 10_000 }).toBe(1);
  return (await ids()).find((i) => !avant.includes(i)) as string;
}

// ── Les cas ──

test.describe("un geste pendant un run, dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant ces épreuves.");
  test.setTimeout(240_000);

  test("« ARRÊTER » COUPE LE CALCUL D'UN WORKER, ET LE NŒUD DIT QU'IL A ÉTÉ ARRÊTÉ (PR #628, #634)", async () => {
    const s = await ouvrir(graphe(20, false));
    try {
      const { page } = s;
      await lancerEtLaisserPartir(page);
      expect((await etat(page, "lent")).statut, PAS_PENDANT).toBe("en-cours");
      await page.locator(".attic-btn-lancer").click();
      expect(await sortDuCalcul(page, COUPURE_MS),
        `PGHI calcule encore ${COUPURE_MS / 1000} s après « Arrêter » : l'arrêt n'atteint pas son worker.`).toBe(true);
      await expect.poll(() => etat(page, "lent"), { message: "le nœud coupé doit dire qu'il a été arrêté" })
        .toEqual({ statut: "attente", libelle: ARRETE });
      await expect(page.locator(".attic-btn-arreter")).toHaveCount(0);
    } finally {
      await fermer(s);
    }
  });

  test("RÉGLER UN NŒUD QUE LE RUN N'EXÉCUTE PAS LE LAISSE ALLER AU BOUT (PR #614)", async () => {
    const s = await ouvrir(graphe(8, false));
    try {
      const { page } = s;
      await lancerEtLaisserPartir(page);
      // POSÉ APRÈS LE DÉPART : la passe ne l'exécute pas. C'est le geste relevé le 2026-12-12.
      const glissiere = await premiereGlissiere(page, await poser(page, "oscillateur"));
      const avant = await glissiere.inputValue();
      expect((await etat(page, "lent")).statut, PAS_PENDANT).toBe("en-cours");
      await glissiere.press("ArrowLeft");
      expect(await glissiere.inputValue(), "la glissière n'a pas bougé : le cas ne prouverait rien").not.toBe(avant);
      expect(await sortDuCalcul(page, FIN_MS), `PGHI calcule encore après ${FIN_MS / 1000} s`).toBe(true);
      expect((await etat(page, "lent")).statut,
        "le run a été abattu par le réglage d'un nœud qu'il n'exécute pas").toBe("termine");
    } finally {
      await fermer(s);
    }
  });

  test("CTRL+Z QUI NE CHANGE AUCUN NŒUD DE LA PASSE LA LAISSE ALLER AU BOUT (PR #636)", async () => {
    const s = await ouvrir(graphe(8, false));
    try {
      const { page } = s;
      await lancerEtLaisserPartir(page);
      await supprimer(page, "note");
      expect((await etat(page, "lent")).statut, PAS_PENDANT).toBe("en-cours");
      await ctrlZ(page);
      await expect(page.locator('.react-flow__node[data-id="note"]'), "Ctrl+Z doit rendre le commentaire").toHaveCount(1);
      expect(await sortDuCalcul(page, FIN_MS), `PGHI calcule encore après ${FIN_MS / 1000} s`).toBe(true);
      expect((await etat(page, "lent")).statut,
        "Ctrl+Z a jeté un run dont il ne changeait aucun nœud").toBe("termine");
    } finally {
      await fermer(s);
    }
  });

  test("CTRL+Z QUI CHANGE UN NŒUD DE LA PASSE LA COUPE, ET LE NŒUD LE DIT (PR #636, #634)", async () => {
    const s = await ouvrir(graphe(20, true));
    try {
      const { page } = s;
      // L'INSTANTANÉ QUE CTRL+Z RENDRA : le × du commentaire le pose, avec les réglages d'alors. Le
      // réglage d'Ampleur, qui suit, n'en pose pas ; Ctrl+Z le défait donc avec le commentaire.
      await supprimer(page, "note");
      const glissiere = await premiereGlissiere(page, "apres");
      const avant = await glissiere.inputValue();
      await glissiere.press("ArrowRight");
      expect(await glissiere.inputValue(), "la glissière n'a pas bougé : le cas ne prouverait rien").not.toBe(avant);
      await lancerEtLaisserPartir(page);
      expect((await etat(page, "lent")).statut, PAS_PENDANT).toBe("en-cours");
      await ctrlZ(page);
      expect(await sortDuCalcul(page, COUPURE_MS),
        `PGHI calcule encore ${COUPURE_MS / 1000} s après un Ctrl+Z qui change Ampleur, que la passe exécute après lui.`).toBe(true);
      await expect.poll(() => etat(page, "lent"), { message: "le nœud coupé doit dire qu'il a été arrêté" })
        .toEqual({ statut: "attente", libelle: ARRETE });
      await expect(page.locator(".attic-btn-arreter")).toHaveCount(0);
      await expect(page.locator('.react-flow__node[data-id="note"]'), "Ctrl+Z doit rendre le commentaire").toHaveCount(1);
      expect(await (await premiereGlissiere(page, "apres")).inputValue(), "Ctrl+Z doit rendre le réglage d'Ampleur").toBe(avant);
    } finally {
      await fermer(s);
    }
  });
});

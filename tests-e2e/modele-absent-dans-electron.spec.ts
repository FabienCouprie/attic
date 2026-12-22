// tests-e2e/modele-absent-dans-electron.spec.ts — Sans son modèle, un nœud échoue vite et dit par où le prendre.
//
// ═══ POURQUOI DANS L'APPLICATION CONSTRUITE ═══
//
// `src/plugins/message-modele-echec.test.ts` lance les mêmes nœuds au banc, sur un faux pont et de faux
// workers : il prouve ce que le nœud fait d'un échec, et suppose que cet échec arrive. Ici tout est vrai,
// les canaux du processus principal, les workers et les bibliothèques. C'est ce qui a montré, le
// 2026-12-21, que les quatre nœuds de Vosk n'échouaient pas du tout sans leur archive : ils restaient
// « en cours » pour toujours, et la file avec eux.
//
// HORS LIGNE, dans un dossier de modèles vide : rien ne se prend, donc chaque nœud doit échouer. Un nœud
// dont `public/oonx` porte le paquet, sur la machine d'un développeur, est écarté d'après l'inventaire de
// l'application elle-même. Les dix nœuds dont le moteur prend son paquet ont leur propre message.
import { test, expect, _electron as electron, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const ICONE = "« Récupérer les modèles IA »";
const ARCHIVE_VOSK = join(RACINE, "public", "oonx", "vosk-model-small-fr-0.22.tar.gz");

/** Chaque nœud, et la source de chacune de ses entrées. */
const NOEUDS: Record<string, ("son" | "texte" | "sequence")[]> = {
  "vosk-asr": ["son"], "sous-titres-srt": ["son"], "parole-vers-sequence": ["son"], "couper-aux-mots": ["son"],
  "whisper-en": ["son"], "sherpa-asr": ["son"], "qwen3-asr": ["son"], "transcrire": ["son"], "dater-les-mots": ["son"],
  "aligner-texte": ["son", "texte"], "qui-parle-quand": ["son"], "decrire-audio": ["son"], "transcription-midi": ["son"],
  "isoler-voix": ["son"], "restaurer-compresse": ["son"], "debruitage-ia": ["son"], "separateur-ia": ["son"],
  "ddsp-tone-transfer": ["son"], "score-esthetique": ["son"], "comparaison-esthetique": ["son", "son"],
  "cloner-voix": ["son", "texte"], "convertir-voix": ["son", "son"],
  "tts-kokoro": ["texte"], "tts-francais": ["texte"], "tts-mms": ["texte"], "tts-speecht5": ["texte"],
  "dire-melodie": ["sequence", "texte"],
  "ecrire-chanson": ["texte"], "planifier-chanson": ["texte"], "rendre-chanson": ["texte"], "texte-image": ["texte"],
  "magenta-improvisation": [], "magenta-drums": [],
};

const noeud = (ficheId: string, rang: number, parametres: Record<string, unknown> = {}) =>
  ({ id: ficheId, type: "atelier", position: { x: 400 * (1 + (rang % 8)), y: 320 * Math.floor(rang / 8) }, data: { ficheId, parametres } });

function graphe(ids: string[]) {
  const source = { son: "generateur-frequence", texte: "source-texte", sequence: "midi-vers-sequence" };
  return {
    nodes: [
      { ...noeud(source.son, 0), position: { x: 0, y: 0 } },
      { ...noeud(source.texte, 0, { Texte: "Bonjour." }), position: { x: 0, y: 320 } },
      { ...noeud("abc-vers-midi", 0, { ABC: "X:1\nM:4/4\nL:1/4\nQ:1/4=100\nK:C\nC D |" }), position: { x: 0, y: 640 } },
      { ...noeud(source.sequence, 0), position: { x: 0, y: 960 } },
      ...ids.map((id, i) => noeud(id, i)),
    ],
    edges: [
      { id: "melodie", source: "abc-vers-midi", target: source.sequence, sourceHandle: "out:1", targetHandle: "in:0" },
      ...ids.flatMap((id) => NOEUDS[id].map((sorte, i) =>
        ({ id: `${id}-${i}`, source: source[sorte], target: id, sourceHandle: "out:0", targetHandle: `in:${i}` }))),
    ],
  };
}

/** Lance l'application hors ligne, sur un profil et un dossier de modèles jetables, et la ferme après `faire`. */
async function dansLApplication(faire: (page: Page) => Promise<void>): Promise<void> {
  const dossier = mkdtempSync(join(tmpdir(), "attic-modele-absent-"));
  mkdirSync(join(dossier, "profil"), { recursive: true });
  mkdirSync(join(dossier, "modeles", "oonx"), { recursive: true });
  writeFileSync(join(dossier, "profil", "config.json"), JSON.stringify({ dossierModeles: join(dossier, "modeles") }));
  const application = await electron.launch({
    args: [RACINE, "--lang=fr", `--user-data-dir=${join(dossier, "profil")}`],
    env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
  });
  try {
    const page = await application.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60_000 });
    await faire(page);
  } finally {
    await application.close().catch(() => {});
    await effacerProfil(dossier);
  }
}

/** Pose ces nœuds, lance, attend que tous portent ce statut, et rend ce que chacun montre. */
async function lancer(page: Page, ids: string[], statut: string): Promise<{ id: string; texte: string }[]> {
  await page.evaluate((g) => { localStorage.setItem("attic-encours", g); localStorage.setItem("attic-lang", "fr"); }, JSON.stringify(graphe(ids)));
  await page.reload();
  await page.locator(`.react-flow__node[data-id="${ids[0]}"]`).waitFor({ state: "attached", timeout: 60_000 });
  await page.locator(".attic-btn-lancer").click();
  const lire = () => page.evaluate((liste) => liste.map((id) => {
    const carte = document.querySelector(`.react-flow__node[data-id="${id}"]`);
    const libelle = carte?.querySelector(".attic-node-statut-label");
    // Un échec RENDU s'écrit dans la carte ; un échec LEVÉ se lit à l'infobulle du statut.
    return { id, statut: libelle?.textContent ?? "", texte: `${carte?.textContent ?? ""} ${libelle?.getAttribute("title") ?? ""}`.replace(/\s+/g, " ") };
  }), ids);
  await expect.poll(async () => (await lire()).filter((n) => n.statut !== statut).map((n) => `${n.id} : ${n.statut}`),
    { timeout: 120_000, message: `les nœuds qui ne sont pas en « ${statut} »` }).toEqual([]);
  return lire();
}

test.describe("un nœud sans son modèle, dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "pas de build : `npx vite build` d'abord");
  test.setTimeout(300_000);

  test("CHACUN ÉCHOUE, ET SON MESSAGE RENVOIE À L'ICÔNE DES MODÈLES", async () => {
    await dansLApplication(async (page) => {
      const presents = await page.evaluate(async () => {
        const pont = (window as unknown as { api: { modelesEtat(): Promise<{ modeles: { complet: boolean; noeuds: string[] }[] }> } }).api;
        return (await pont.modelesEtat()).modeles.filter((m) => m.complet).flatMap((m) => m.noeuds);
      });
      const ids = Object.keys(NOEUDS).filter((id) => !presents.includes(id));
      expect(ids.length, "l'épreuve doit porter sur des nœuds").toBeGreaterThan(0);
      const muets = (await lancer(page, ids, "Erreur")).filter((n) => !n.texte.includes(ICONE));
      expect(muets.map((n) => `${n.id} : ${n.texte.slice(-240)}`), "les échecs qui ne disent pas par où prendre le modèle").toEqual([]);
    });
  });

  test("ET AVEC SON ARCHIVE, VOSK S'OUVRE COMME AVANT", async () => {
    test.skip(!existsSync(ARCHIVE_VOSK), "archive absente : « npm run download:vosk-models » la pose");
    await dansLApplication(async (page) => {
      const [vosk] = await lancer(page, ["vosk-asr"], "Terminé");
      expect(vosk.texte).toContain("mots datés");
    });
  });

  test("LA TABLE CI-DESSUS SUIT LE MANIFESTE", () => {
    const { modeles } = JSON.parse(readFileSync(join(RACINE, "scripts", "modeles-manifest.json"), "utf8")) as { modeles: { noeuds: string[] }[] };
    const connus = new Set(modeles.flatMap((m) => m.noeuds));
    expect(Object.keys(NOEUDS).filter((id) => !connus.has(id))).toEqual([]);
  });
});

// tests-e2e/dossiers-mal-lus-dans-application.spec.ts — Trois lectures de dossier qui manquaient des fichiers,
// et l'AIFF que l'application annonçait sans le lire, dans Electron.
//
// DEMANDÉ PAR FABIEN LE 2026-12-19. Les trois défauts sont tenus par vitest, le vrai listage du processus
// principal compris ; ce fichier-ci tient ce que vitest ne dit pas : le pont transmet les extensions
// demandées, un outil du canevas mène son lot depuis le bouton Lancer, et le navigateur, qui refuse
// l'AIFF, le fait entendre quand même.
//
// LES AIFF VIENNENT D'UN AUTRE PROGRAMME, libsndfile 1.2.2 : huit trames stéréo à 44,1 kHz, les mêmes que
// dans `src/audio/aiff.test.ts`. CE QUI EST JUGÉ EST SUR LE DISQUE, ou dans le lecteur du nœud.
//
// Elle se saute sans build.
import { test, expect, _electron as electron, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { writeMidi } from "midi-file";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

import { effacerProfil } from "./demarrage-electron";
import { etatDesNoeuds, semerEtLancer, type EtatNoeud } from "./pilote-graphe";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

const AIFF_16 = Buffer.from("Rk9STQAAAE5BSUZGQ09NTQAAABIAAgAAAAgAEEAOrEQAAAAAAABTU05EAAAAKAAAAAAAAAAAAAAAZAAB/zj//wEsQAD+cMAAAfR///2ogAACvDA5/OA=", "base64");
const AIFF_SOWT = Buffer.from("Rk9STQAAAGBBSUZDRlZFUgAAAASigFFAQ09NTQAAABgAAgAAAAgAEEAOrEQAAAAAAABzb3d0AABTU05EAAAAKAAAAAAAAAAAAABkAAEAOP///ywBAEBw/gDA9AH/f6j9AIC8Ajkw4Pw=", "base64");

/** Un WAV mono de 16 bits à 44,1 kHz, de ce nombre d'échantillons. */
function wav(echantillons: number): Buffer {
  const b = Buffer.alloc(44 + echantillons * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + echantillons * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(echantillons * 2, 40);
  for (let i = 0; i < echantillons; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 16)), 44 + i * 2);
  return b;
}

/** La durée d'un WAV en trames, et sa fréquence, lues sur ses blocs. */
function trames(chemin: string): [number, number] {
  const b = readFileSync(chemin);
  let p = 12;
  while (b.toString("latin1", p, p + 4) !== "data") p += 8 + b.readUInt32LE(p + 4);
  return [b.readUInt32LE(p + 4) / b.readUInt16LE(32), b.readUInt32LE(24)];
}

const midi = (note: number) => Buffer.from(writeMidi({
  header: { format: 1, numTracks: 1, ticksPerBeat: 480 },
  tracks: [[
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: note, velocity: 100 },
    { deltaTime: 480, type: "noteOff", channel: 0, noteNumber: note, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ]],
} as never));

const noeud = (id: string, ficheId: string, x: number, parametres: Record<string, string | number> = {}) =>
  ({ id, position: { x, y: 0 }, data: { ficheId, parametres } });
const arete = (source: string, s: number, target: string, t: number) =>
  ({ id: `${source}${s}-${target}${t}`, source, target, sourceHandle: `out:${s}`, targetHandle: `in:${t}`, type: "arete-personnalisee" });

interface Menee { dossier: string; nodes: unknown[]; edges: unknown[]; metas?: unknown[]; avantDeLancer?: (page: Page) => Promise<void> }

/** Mène un graphe dans l'application, sur un profil jetable et un dossier déclaré comme racine. */
async function mener({ dossier, nodes, edges, metas = [], avantDeLancer }: Menee, suite: (etats: Record<string, EtatNoeud>, page: Page) => void | Promise<void>) {
  // UN PROFIL JETABLE : voir `src/docs/contrat-profil-jetable.test.ts`. Et `ATTIC_RACINES` déclare le
  // dossier de l'épreuve, qu'aucun dialogue n'a accordé.
  const profil = mkdtempSync(join(tmpdir(), "attic-profil-mal-lus-"));
  const app = await electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`, "--lang=fr"], cwd: RACINE, env: { ...process.env, NODE_ENV: "test", ATTIC_RACINES: dossier },
  });
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.evaluate((m) => { localStorage.setItem("attic-lang", "fr"); localStorage.setItem("attic-metas", m); }, JSON.stringify(metas));
    await semerEtLancer(page, page.url(), JSON.stringify({ nodes, edges }), { avantDeLancer });
    const etats = Object.fromEntries((await etatDesNoeuds(page)).map((e) => [e.id, e]));
    console.log(Object.values(etats).map((e) => `${e.id} : ${e.statut} ${e.cause ?? ""} ${(e.message ?? "").replace(/\s+/g, " ")}`).join("\n"));
    await suite(etats, page);
  } finally {
    await app.close();
    await effacerProfil(profil);
  }
}

test.describe("les dossiers mal lus et l'AIFF, dans l'application", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(300_000);

  let base = "", entree = "", sortie = "";
  test.beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "attic-epreuve-mal-lus-"));
    entree = join(base, "entree"); sortie = join(base, "sortie");
    mkdirSync(entree); mkdirSync(sortie);
  });
  test.afterEach(() => { rmSync(base, { recursive: true, force: true }); });

  test("UN DÉBUT RANGÉ DANS UN OUTIL MÈNE SON LOT, sur un dossier de `.wave`, de `.aif` et de `.aiff`", async () => {
    writeFileSync(join(entree, "a.wav"), wav(4410));
    writeFileSync(join(entree, "b.wave"), wav(2205));
    writeFileSync(join(entree, "c.aif"), AIFF_16);
    writeFileSync(join(entree, "d.aiff"), AIFF_SOWT);
    const outil = {
      id: "meta-lecture", nom: "Lecture", entrees: [], sorties: [{ nom: "Audio", type: "audio" }],
      mapEntrees: [], mapSorties: [{ noeudInterne: "d", portIndex: 0 }],
      sousNoeuds: [noeud("d", "boucle-collection-debut", 0, { Dossier: entree })], sousAretes: [],
    };
    await mener({
      dossier: base, metas: [outil],
      nodes: [noeud("o", outil.id, 0), noeud("f", "boucle-collection-fin", 400, { "Dossier sortie": sortie })],
      edges: [arete("o", 0, "f", 0)],
    }, (etats) => {
      expect(readdirSync(sortie).sort()).toEqual(["a.wav", "b.wav", "c.wav", "d.wav"]);
      expect(["a", "b", "c", "d"].map((n) => trames(join(sortie, `${n}.wav`)))).toEqual([[4410, 44100], [2205, 44100], [8, 44100], [8, 44100]]);
      expect([etats.o.statut, etats.f.statut]).toEqual(["termine", "termine"]);
    });
  });

  test("« FABRIQUER UN CORPUS » EN MUSICXML laisse intact un fichier déjà là", async () => {
    writeFileSync(join(entree, "un.mid"), midi(60));
    writeFileSync(join(entree, "deux.mid"), midi(64));
    writeFileSync(join(sortie, "un.musicxml"), "déjà là");
    await mener({
      dossier: base,
      nodes: [noeud("d", "corpus-fabriquer-debut", 0, { Source: "dossier", Dossier: entree }),
        noeud("f", "corpus-fabriquer-fin", 400, { Format: "musicxml", Dossier: sortie, "Préfixe": "" })],
      edges: [arete("d", 0, "f", 1), arete("d", 1, "f", 0)],
    }, () => {
      expect(readdirSync(sortie).sort()).toEqual(["deux.musicxml", "un.musicxml"]);
      expect(readFileSync(join(sortie, "un.musicxml"), "utf8")).toBe("déjà là");
      expect(readFileSync(join(sortie, "deux.musicxml"), "utf8")).toContain("<score-partwise");
    });
  });

  test("« ENTRÉE AUDIO » CALCULE UN AIFF ET LE FAIT ENTENDRE", async () => {
    await mener({
      dossier: base, nodes: [noeud("e", "entree-audio", 0)], edges: [],
      avantDeLancer: async (page) => {
        await page.locator('[data-id="e"] input[type=file]').setInputFiles({ name: "prise.aif", mimeType: "audio/aiff", buffer: AIFF_16 });
        await expect(page.locator('[data-id="e"]')).toContainText("prise.aif");
      },
    }, async (etats, page) => {
      expect([etats.e.statut, etats.e.cause]).toEqual(["termine", null]);
      // Le lecteur reçoit le WAV d'écoute après le refus du navigateur : une durée lue le prouve.
      await expect.poll(() => page.locator('[data-id="e"] audio').evaluate((a: HTMLAudioElement) => [a.error?.code ?? null, Math.round(a.duration * 44100)]), { timeout: 15_000 })
        .toEqual([null, 8]);
    });
  });
});

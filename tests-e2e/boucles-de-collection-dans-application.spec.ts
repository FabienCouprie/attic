// tests-e2e/boucles-de-collection-dans-application.spec.ts — Les lots de MIDI, de séquences et par nombre,
// sur un vrai dossier, dans Electron.
//
// DEMANDÉ PAR FABIEN LE 2026-12-19 : les trois types ont les mêmes boucles, « y compris pour les boucles
// de collection ». `plugins/boucles-de-collection.test.ts` mène les lots par le vrai moteur sur un disque
// simulé ; ce fichier-ci tient ce que ce disque ne dit pas : le pont liste bien les partitions quand on les
// lui demande, le principal accepte d'écrire et de renommer un fichier de travail `.mid`, et l'interface
// mène le tout depuis son bouton.
//
// CE QUI EST JUGÉ EST SUR LE DISQUE, relu par les lecteurs d'Attic, et non le message des nœuds.
//
// Elle se saute sans build.
import { test, expect, _electron as electron, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { writeMidi } from "midi-file";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

import { sequenceDepuisMidiParPiste } from "../src/audio/corpus-midi";
import { sequenceVersMusicXMLParVoix } from "../src/audio/musicxml-parties";
import { effacerProfil } from "./demarrage-electron";
import { etatDesNoeuds, semerEtLancer, type EtatNoeud } from "./pilote-graphe";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

interface Noeud { id: string; ficheId: string; parametres?: Record<string, string | number> }
/** Un câble : « source.port > cible.port ». */
type Cable = `${string}.${number} > ${string}.${number}`;

function graphe(noeuds: Noeud[], cables: Cable[]): string {
  return JSON.stringify({
    nodes: noeuds.map((n, i) => ({
      id: n.id, position: { x: (i % 5) * 300, y: Math.floor(i / 5) * 300 }, data: { ficheId: n.ficheId, parametres: n.parametres ?? {} },
    })),
    edges: cables.map((c, i) => {
      const [, source, s, target, t] = /^(.+)\.(\d) > (.+)\.(\d)$/.exec(c)!;
      return { id: `e${i}`, source, target, sourceHandle: `out:${s}`, targetHandle: `in:${t}`, type: "arete-personnalisee" };
    }),
  });
}

/** Un fichier MIDI : une piste par voix, des noires à 120. */
const midi = (...voix: number[][]) => Buffer.from(writeMidi({
  header: { format: 1, numTracks: voix.length, ticksPerBeat: 480 },
  tracks: voix.map((notes, channel) => [
    ...notes.flatMap((noteNumber) => [
      { deltaTime: 0, type: "noteOn", channel, noteNumber, velocity: 100 },
      { deltaTime: 480, type: "noteOff", channel, noteNumber, velocity: 0 },
    ]),
    { deltaTime: 0, type: "endOfTrack" },
  ]),
} as never));
const partition = (note: number) => sequenceVersMusicXMLParVoix({ notes: [{ note, debut: 0, fin: 0.5, velocite: 80 } as never], tempo: 120, duree: 0.5 });

/** Les hauteurs de chaque voix d'un fichier MIDI écrit, dans l'ordre des voix. */
function parVoix(chemin: string): number[][] {
  const { notes } = sequenceDepuisMidiParPiste(new Uint8Array(readFileSync(chemin))).sequence;
  return [...new Set(notes.map((n) => n.voix ?? 0))].sort((a, b) => a - b)
    .map((v) => notes.filter((n) => (n.voix ?? 0) === v).map((n) => n.note));
}

/** Mène un graphe dans l'application, sur un profil jetable et un dossier déclaré comme racine. */
async function mener(dossier: string, g: string, suite: (etats: Record<string, EtatNoeud>, page: Page) => void | Promise<void>) {
  // UN PROFIL JETABLE : voir `src/docs/contrat-profil-jetable.test.ts`. Et `ATTIC_RACINES` déclare le
  // dossier de l'épreuve, qu'aucun dialogue n'a accordé.
  const profil = mkdtempSync(join(tmpdir(), "attic-profil-collections-"));
  const app = await electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`, "--lang=fr"], cwd: RACINE, env: { ...process.env, NODE_ENV: "test", ATTIC_RACINES: dossier },
  });
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.evaluate(() => localStorage.setItem("attic-lang", "fr"));
    // « dm », le début d'une boucle de graphe, reste en attente : le dépliage le retire.
    await semerEtLancer(page, page.url(), g, { attentesAdmises: ["dm"] });
    const etats = Object.fromEntries((await etatDesNoeuds(page)).map((e) => [e.id, e]));
    console.log(Object.values(etats).map((e) => `${e.id} : ${e.statut} ${e.cause ?? ""} ${(e.message ?? "").replace(/\s+/g, " ")}`).join("\n"));
    await suite(etats, page);
  } finally {
    await app.close();
    await effacerProfil(profil);
  }
}

test.describe("les boucles de collection, dans l'application", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(300_000);

  let base = "", entree = "", sortie = "";
  test.beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "attic-epreuve-collections-"));
    entree = join(base, "entree"); sortie = join(base, "sortie");
    mkdirSync(entree); mkdirSync(sortie);
  });
  test.afterEach(() => { rmSync(base, { recursive: true, force: true }); });

  test("UN DOSSIER DE MIDI ET DE PARTITIONS, une boucle par voix dedans : un fichier par pièce, et un recueil", async () => {
    writeFileSync(join(entree, "a.mid"), midi([60, 62], [48]));
    writeFileSync(join(entree, "b.musicxml"), partition(72));
    writeFileSync(join(entree, "c.mid"), "pas un MIDI");
    writeFileSync(join(entree, "notes.txt"), "rien");
    const sorties = { "Dossier sortie": sortie };
    await mener(base, graphe([
      { id: "d", ficheId: "boucle-collection-sequence-debut", parametres: { Dossier: entree } },
      { id: "vd", ficheId: "boucle-voix-debut" }, { id: "t", ficheId: "transposition-sequence", parametres: { Transposition: 1 } }, { id: "vf", ficheId: "boucle-voix-fin" },
      { id: "f", ficheId: "boucle-collection-sequence-fin", parametres: { ...sorties, Suffixe: "-haut" } },
      { id: "x", ficheId: "boucle-collection-sequence-fin", parametres: { ...sorties, Format: "musicxml" } },
      { id: "u", ficheId: "boucle-collection-sequence-fin-un-fichier", parametres: { ...sorties, Nom: "recueil" } },
    ], ["d.0 > vd.0", "vd.0 > t.0", "t.0 > vf.0", "vf.0 > f.0", "vf.0 > x.0", "vf.0 > u.0"]), () => {
      expect(readdirSync(sortie).sort()).toEqual(["a-haut.mid", "a.musicxml", "b-haut.mid", "b.musicxml", "recueil.mid"]);
      expect(parVoix(join(sortie, "a-haut.mid"))).toEqual([[61, 63], [49]]);
      expect(parVoix(join(sortie, "b-haut.mid"))).toEqual([[73]]);
      expect(parVoix(join(sortie, "recueil.mid"))).toEqual([[61, 63, 73], [49]]);
      expect(readFileSync(join(sortie, "b.musicxml"), "utf8")).toContain("<score-partwise");
      expect(readdirSync(entree).sort(), "le dossier d'entrée n'a rien reçu").toEqual(["a.mid", "b.musicxml", "c.mid", "notes.txt"]);
    });
  });

  test("UN DOSSIER DE MIDI SORT EN SONS ET EN UN SEUL MIDI, une boucle de graphe MIDI dedans", async () => {
    writeFileSync(join(entree, "a.mid"), midi([60]));
    writeFileSync(join(entree, "b.mid"), midi([64, 67]));
    await mener(base, graphe([
      { id: "d", ficheId: "boucle-collection-midi-debut", parametres: { Dossier: entree } },
      { id: "dm", ficheId: "boucle-graphe-midi-debut", parametres: { Tours: 2 } }, { id: "t", ficheId: "transposeur-quantiseur-midi", parametres: { Transposition: 2 } },
      { id: "fm", ficheId: "boucle-graphe-midi-fin-a" }, { id: "s", ficheId: "poly-synth" },
      { id: "f", ficheId: "boucle-collection-fin", parametres: { "Dossier sortie": sortie } },
      { id: "u", ficheId: "boucle-collection-midi-fin-un-fichier", parametres: { "Dossier sortie": sortie } },
    ], ["d.0 > dm.0", "dm.0 > t.0", "t.0 > fm.0", "fm.0 > s.0", "s.0 > f.0", "fm.0 > u.0"]), (etats) => {
      expect(readdirSync(sortie).sort()).toEqual(["a.wav", "b.wav", "compilation.mid"]);
      expect(parVoix(join(sortie, "compilation.mid")).flat()).toEqual([62, 64, 66, 69, 68, 71]);
      for (const nom of ["a.wav", "b.wav"]) expect(readFileSync(join(sortie, nom)).length).toBeGreaterThan(44_100);
      for (const id of ["d", "fm", "f", "u"]) expect(etats[id].statut, id).toBe("termine");
    });
  });

  test("UN LOT PAR NOMBRE FABRIQUE DES PIÈCES DIFFÉRENTES, sans aucun fichier au départ", async () => {
    await mener(base, graphe([
      { id: "d", ficheId: "boucle-collection-nombre-debut", parametres: { Pièces: 3, Préfixe: "etude" } },
      { id: "g", ficheId: "rythme-cantor", parametres: { "Partie retirée": "random", Graine: 7 } },
      { id: "f", ficheId: "boucle-collection-midi-fin", parametres: { "Dossier sortie": sortie } },
    ], ["g.1 > f.0"]), (etats) => {
      const noms = readdirSync(sortie).sort();
      expect(noms).toEqual(["etude-001.mid", "etude-002.mid", "etude-003.mid"]);
      expect(new Set(noms.map((n) => readFileSync(join(sortie, n)).toString("base64"))).size).toBe(3);
      expect(etats.d.message).toContain("3/3 · etude-003");
    });
  });
});

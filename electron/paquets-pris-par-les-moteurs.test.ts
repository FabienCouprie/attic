// electron/paquets-pris-par-les-moteurs.test.ts — Les nœuds qui annoncent un téléchargement l'obtiennent.
//
// LE DÉFAUT (2026-12-21) : cinquante-quatre nœuds à modèle affichaient « le modèle est récupéré d'abord :
// la première fois seulement ». Dix seulement le voyaient arriver ; les autres échouaient ensuite.
// `src/plugins/message-modele.ts` tient depuis la liste de ces dix, et choisit la note d'après elle.
//
// LA LISTE EST CONFRONTÉE À CE QUE LES CANAUX FONT, et non à une relecture : chaque canal est appelé sur
// un disque vide, et le téléchargeur, remplacé, note les paquets qu'on lui demande. Un moteur qui se
// mettrait à prendre son paquet, ou qui cesserait de le faire, fait tomber le cas.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PRENNENT_LEUR_PAQUET, SE_RABATTENT_SUR_HUGGING_FACE } from "../src/plugins/message-modele";

const requerir = createRequire(import.meta.url);
// POSÉ AVANT DE REQUÉRIR LES CANAUX, dont les modules retiennent `lancerTravail` au chargement.
requerir("./travaux.cjs").lancerTravail = async () => ({ code: 1, journal: "faux moteur" });
const { installerIpcMoteurs } = requerir("./ipc-moteurs.cjs");

type Gestionnaire = (evenement: object, options: object) => Promise<unknown>;
type Modele = { id: string; noeuds: string[] };
const MANIFESTE = requerir("../scripts/modeles-manifest.json") as { modeles: Modele[] };

/** Ollama joindrait un serveur, et SongSee n'a pas de modèle : ni l'un ni l'autre n'a de paquet. */
const SANS_PAQUET = /^(ollama|songsee):/;

/** De quoi satisfaire chaque canal jusqu'à la recherche de son modèle. */
const OPTIONS = { prompt: "x", seconds: 1, paquet: "sfx", partition: { notes: [[60, 480]], paroles: ["la"] } };

let racine = "";
const pris = new Set<string>();
const canaux = new Map<string, Gestionnaire>();

beforeAll(async () => {
  racine = fs.mkdtempSync(path.join(os.tmpdir(), "attic-paquets-pris-"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  installerIpcMoteurs({
    ipcMain: { handle: (n: string, f: Gestionnaire) => canaux.set(n, f) },
    contexteRessources: () => ({ empaquete: true, racineRessources: path.join(racine, "resources"), dossierUtilisateur: racine }),
    lireManifesteModeles: () => MANIFESTE,
    sondesModeles: () => ({ existe: () => false, taille: () => -1 }),
    telechargerModeles: async (file: Modele[]) => { for (const m of file) pris.add(m.id); return { ok: false, erreur: "essai" }; },
    telechargementEnCours: () => false,
    calculs: { demander: async () => ({ ok: false, erreur: "faux moteur" }) },
  });
  const page = { sender: { isDestroyed: () => false, send: () => {} } };
  for (const [nom, canal] of canaux) if (!SANS_PAQUET.test(nom)) await canal(page, OPTIONS).catch(() => {});
});
afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(racine, { recursive: true, force: true });
});

describe("la note « récupéré d'abord » ne se dit que d'un nœud dont le moteur prend le paquet", () => {
  it("LES NŒUDS DÉCLARÉS SONT CEUX DONT UN CANAL PREND LE PAQUET, et aucun autre", () => {
    expect(canaux.size, "les canaux doivent être installés").toBeGreaterThan(20);
    const servis = MANIFESTE.modeles.filter((m) => pris.has(m.id)).flatMap((m) => m.noeuds);
    expect([...PRENNENT_LEUR_PAQUET].sort()).toEqual([...new Set(servis)].sort());
  });

  it("UN NŒUD N'EST PAS DÉCLARÉ DEUX FOIS, et chacun est dans le manifeste", () => {
    const connus = new Set(MANIFESTE.modeles.flatMap((m) => m.noeuds));
    for (const id of [...PRENNENT_LEUR_PAQUET, ...SE_RABATTENT_SUR_HUGGING_FACE]) expect(connus, id).toContain(id);
    expect([...SE_RABATTENT_SUR_HUGGING_FACE].filter((id) => PRENNENT_LEUR_PAQUET.has(id))).toEqual([]);
  });
});

// plugins/lot-types.test.ts — Ce que le lot décide pour chaque type, sans moteur ni disque.
//
// `boucles-de-collection.test.ts` mène des lots entiers par le vrai moteur ; ici se tiennent les
// décisions prises avant la première passe, et celles que le moteur ne montre pas : à quel moment le
// fichier rassemblé se réécrit, et quand une fin doit attendre.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";
import type { PontDesFichiers } from "../../types/canaux-des-fichiers";
import { boucleInacheveePour, PASSES_MAX_BOUCLE, publierBoucles } from "./boucleSequencesGlobal";
import { rassembleurEnReecriture } from "./lot-reecriture";
import {
  EXTENSIONS_AUDIO, EXTENSIONS_MIDI, EXTENSIONS_SEQUENCE, FICHE_LOT_DEBUT, FICHE_LOT_MIDI_DEBUT, FICHE_LOT_NOMBRE_DEBUT, FICHE_LOT_SEQUENCE_DEBUT, FICHES_LOT_DEBUT, FICHES_LOT_FIN,
  nomDuResultat, piecesAFabriquer, PIECES_MAX, planifierLot,
} from "./lotGlobal";
import { ORCHESTRATION_AUDIO } from "./orchestration-domaine";
import { toutesLesFiches } from "./catalogue-pret";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}) => ({ id, data: { ficheId, parametres } });
const DOSSIER = ["b.mid", "a.wav", "c.musicxml", "a.midi", "z.txt", "d.mxl"].map((nom) => ({ nom, chemin: `D:\\x\\${nom}` }));

describe("le plan d'un lot selon son début", () => {
  it("CHAQUE DÉBUT NE GARDE QUE LES FICHIERS DE SON TYPE", () => {
    const noms = (fiche: string) => planifierLot([n("d", fiche, { Dossier: "D:\\x" })], () => DOSSIER)!.fichiers.map((f) => f.nom);
    expect(noms(FICHE_LOT_DEBUT)).toEqual(["a.wav"]);
    expect(noms(FICHE_LOT_MIDI_DEBUT)).toEqual(["a.midi", "b.mid"]);
    expect(noms(FICHE_LOT_SEQUENCE_DEBUT)).toEqual(["a.midi", "b.mid", "c.musicxml", "d.mxl"]);
  });

  it.each([
    [FICHE_LOT_DEBUT, EXTENSIONS_AUDIO], [FICHE_LOT_MIDI_DEBUT, EXTENSIONS_MIDI], [FICHE_LOT_SEQUENCE_DEBUT, EXTENSIONS_SEQUENCE],
  ])("%s TROUVE CHAQUE FICHIER QU'IL ANNONCE, dans un vrai dossier lu par le vrai pont", async (fiche, annoncees) => {
    // LA VRAIE LECTURE, parce que c'est elle qui mentait : sans extensions demandées, elle rend une
    // liste à elle, où ni `.wave`, ni `.aif`, ni `.aiff` ne figurent. Un pont imité rendait tout.
    const { listerDossier } = createRequire(import.meta.url)("../../electron/lister-dossier.cjs") as { listerDossier: PontDesFichiers["lireDossier"] };
    const dossier = mkdtempSync(join(tmpdir(), "attic-lot-types-"));
    try {
      const tous = [...new Set([...EXTENSIONS_AUDIO, ...EXTENSIONS_SEQUENCE, ".txt"])];
      for (const e of tous) writeFileSync(join(dossier, `un${e}`), "");
      const noeuds = [n("d", fiche, { Dossier: dossier })];
      const lus = await listerDossier(dossier, { extensions: [...ORCHESTRATION_AUDIO.extensionsALire(noeuds, dossier) ?? []] });
      const plan = planifierLot(noeuds, () => ORCHESTRATION_AUDIO.fichiersUtiles(lus) as never)!;
      expect(plan.fichiers.map((f) => f.nom).sort()).toEqual(annoncees.map((e) => `un${e}`).sort());
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });

  it("LES EXTENSIONS DEMANDÉES AU PONT SONT CELLES DE TOUS LES DÉBUTS DU DOSSIER", () => {
    const lire = (...fiches: string[]) => ORCHESTRATION_AUDIO.extensionsALire(fiches.map((f, i) => n(String(i), f, { Dossier: "D" })), "D");
    expect(lire(FICHE_LOT_DEBUT)).toEqual(EXTENSIONS_AUDIO);
    // Deux débuts sur un même dossier, lu une fois : il faut les extensions des deux.
    const deux = lire(FICHE_LOT_DEBUT, FICHE_LOT_SEQUENCE_DEBUT)!;
    expect(deux).toEqual(expect.arrayContaining([".wav", ".mid", ".mxl"]));
    expect(ORCHESTRATION_AUDIO.dossiersALire([n("d", FICHE_LOT_NOMBRE_DEBUT, { Dossier: "D" })])).toEqual([]);
  });

  it("LES SEPT COMPOSANTS DÉCLARÉS AU PILOTE EXISTENT AU CATALOGUE, et toute fin reçoit les échecs", () => {
    for (const id of FICHES_LOT_DEBUT) expect(toutesLesFiches.find((f) => f.id === id)?.entrees, id).toEqual([]);
    for (const id of FICHES_LOT_FIN) expect(toutesLesFiches.find((f) => f.id === id)?.recoitLesEchecs, id).toBe(true);
    expect([FICHES_LOT_DEBUT.length, FICHES_LOT_FIN.length]).toEqual([4, 6]);
  });
});

describe("les pièces fabriquées", () => {
  it("LEUR RANG GARDE L'ORDRE DES NOMS, sur trois chiffres au moins et autant qu'il en faut", () => {
    const noms = (r: Record<string, unknown>) => piecesAFabriquer(r).map((f) => f.nom);
    expect(noms({ Pièces: 2 })).toEqual(["piece-001", "piece-002"]);
    expect(noms({ Pièces: 1200 })[7]).toBe("piece-0008");
    expect(noms({ Pièces: 1, Préfixe: "" })).toEqual(["001"]);
    expect(noms({ Pièces: 1, Préfixe: "a/b:c" })).toEqual(["abc-001"]);
  });

  it("UN COMPTE QUI N'EN EST PAS UN NE FAIT PAS TOMBER LE LOT, et la borne tient", () => {
    expect(piecesAFabriquer({ Pièces: 0 })).toHaveLength(1);
    expect(piecesAFabriquer({ Pièces: "beaucoup" })).toHaveLength(8);
    expect(piecesAFabriquer(undefined)).toHaveLength(8);
    expect(piecesAFabriquer({ Pièces: 1e9 })).toHaveLength(PIECES_MAX);
  });

  it("LE NOM D'UNE PIÈCE N'A PAS D'EXTENSION À PERDRE, celui d'un fichier si", () => {
    expect(nomDuResultat({ nom: "v1.2-001", chemin: "" }, "mid", "-x")).toBe("v1.2-001-x.mid");
    expect(nomDuResultat({ nom: "air.v2.mid", chemin: "D:\\air.v2.mid" }, "wav")).toBe("air.v2.wav");
  });
});

describe("une fin placée après une boucle par passes", () => {
  afterEach(() => publierBoucles([]));
  const boucle = (index: number, combien: number, r = {}) => ({ debutId: "d", finsIds: ["f"], index, morceaux: Array(combien).fill(0), recoltes: new Map(), aval: new Set(["f", "ecrit"]), ...r });

  it("ELLE ATTEND LA DERNIÈRE PASSE, et seulement si elle en dépend", () => {
    publierBoucles([boucle(0, 3)]);
    expect(boucleInacheveePour("ecrit")?.index).toBe(0);
    expect(boucleInacheveePour("ailleurs")).toBeNull();
    publierBoucles([boucle(2, 3)]);
    expect(boucleInacheveePour("ecrit")).toBeNull();
  });

  it("LES DEUX BOUCLES EMBOÎTÉES COMPTENT, la borne des passes aussi, et une boucle sans morceau ne retient rien", () => {
    publierBoucles([boucle(0, 2), boucle(2, 3)]);
    expect(boucleInacheveePour("ecrit")).not.toBeNull();
    publierBoucles([boucle(1, 2), boucle(2, 3)]);
    expect(boucleInacheveePour("ecrit")).toBeNull();
    publierBoucles([boucle(PASSES_MAX_BOUCLE - 1, 10_000)]);
    expect(boucleInacheveePour("ecrit")).toBeNull();
    publierBoucles([boucle(3, 10, { derniere: true })]);
    expect(boucleInacheveePour("ecrit")).toBeNull();
    publierBoucles([boucle(0, 0)]);
    expect(boucleInacheveePour("ecrit")).toBeNull();
  });
});

describe("le fichier qui se réécrit entier", () => {
  /** Une horloge que l'essai avance, et une écriture qui coûte ce qu'on lui dit. */
  function monter(cout: number) {
    let heure = 0;
    const ecrits: number[][] = [];
    const refus = { actif: false };
    const r = rassembleurEnReecriture<number>({
      chemin: "c", silence: 1, horloge: () => heure,
      api: { ecrireFichier: async (_c, o) => { if (refus.actif) return null; ecrits.push([...o]); return "c"; } },
      mesurer: async (v) => { if (v < 0) throw new Error("négatif"); return { notes: v, duree: 2 }; },
      reunir: async (v) => { heure += cout; return { octets: new Uint8Array(v), remarque: v.length > 2 ? "long" : null }; },
    });
    return { r, ecrits, refus, passer: (ms: number) => { heure += ms; } };
  }

  it("LE PREMIER S'ÉCRIT, LES SUIVANTS ATTENDENT dix fois le coût de l'écriture, et la fin écrit le reste", async () => {
    const { r, ecrits, passer } = monter(10);
    await r.joindre(1);
    expect(ecrits).toEqual([[1]]);
    passer(50);
    await r.joindre(2);
    expect(ecrits).toHaveLength(1);
    expect(r.aJour!(), "un résultat joint et non écrit : le principal n'a pas à compter cette passe").toBe(false);
    passer(50);
    await r.joindre(3);
    expect(ecrits.at(-1)).toEqual([1, 2, 3]);
    expect(r.aJour!()).toBe(true);
    await r.joindre(4);
    await r.vider!();
    expect(ecrits.at(-1)).toEqual([1, 2, 3, 4]);
    await r.vider!();
    expect(ecrits, "rien de neuf : rien ne s'écrit").toHaveLength(3);
    expect(r.remarque!()).toBe("long");
  });

  it("UN RÉSULTAT REFUSÉ NE PREND NI PLACE NI TEMPS, une écriture refusée arrête le fichier", async () => {
    const { r, ecrits, refus, passer } = monter(1);
    expect(await r.joindre(5)).toEqual({ detail: "    0:02.0  5 notes", resume: "0:02.0" });
    expect(await r.joindre(-1)).toEqual({ refus: "négatif" });
    passer(1000);
    // Le silence entre deux compte dans la durée, et le refusé n'y est pas.
    expect(await r.joindre(6)).toMatchObject({ resume: "0:05.0" });
    expect(ecrits.at(-1)).toEqual([5, 6]);
    refus.actif = true;
    passer(1000);
    expect(await r.joindre(7)).toMatchObject({ arret: true });
  });
});

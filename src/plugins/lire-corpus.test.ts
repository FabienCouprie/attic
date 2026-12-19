// plugins/lire-corpus.test.ts — « Lire un corpus », par son exécuteur, sur un faux pont de bureau.
//
// Le dossier mêle ce que la notice promet de lire et ce qu'elle promet d'écarter : deux MIDI à quatre
// voix, une table du DCML, un MIDI à trois voix, un Humdrum illisible et un texte sans extension lue.

import { writeMidi } from "midi-file";
import { afterEach, describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { sequenceDepuisMidiParPiste, sequenceVersMidiParVoix } from "../audio/corpus-midi";
import { sequenceVersMusicXMLParVoix } from "../audio/musicxml-parties";
import { corpusVersJson } from "../audio/corpus-fichier";
import { corpusDEssai } from "../audio/valeurs-essai";
import { TABLE_175 } from "../audio/choral-175-dcml";
import type { Corpus } from "../audio/corpus";
import { ecrireZip } from "../ui/paquet/zip";
import { FICHIER_CHORALS } from "./lire-corpus";

const fiche = registre.trouverDef("lire-corpus") as unknown as FicheLancable;
const lire = (reglages: Record<string, string | number>) => lancerFiche(fiche, reglages, { entrees: [] });

/** Une archive `.mxl` : la partition, et le conteneur qui la désigne. */
const archiveMxl = (partition: string) => {
  const conteneur = '<?xml version="1.0"?><container><rootfiles><rootfile full-path="partition.xml"/></rootfiles></container>';
  return ecrireZip([["META-INF/container.xml", conteneur], ["partition.xml", partition]]
    .map(([nom, texte]) => ({ nom, octets: new TextEncoder().encode(texte), compresser: true })));
};

/** Pose un faux pont : des fichiers par chemin, des binaires rendus comme le fait le processus principal. */
function poserPont(fichiers: Record<string, string | Uint8Array>) {
  (globalThis as any).window = {
    api: {
      lireDossier: async () => Object.keys(fichiers).map((nom) => ({ nom, chemin: `D:/corpus/${nom}` })),
      lireTexte: async (chemin: string) => {
        const v = fichiers[chemin.replace("D:/corpus/", "")];
        return typeof v === "string" ? v : null;
      },
      lireBinaire: async (chemin: string) => {
        const v = fichiers[chemin.replace("D:/corpus/", "")];
        return v instanceof Uint8Array ? { donnees: v, nom: chemin } : null;
      },
    },
  };
}
afterEach(() => { delete (globalThis as any).window; });

describe("Lire un corpus", () => {
  it("lit un dossier par extension, dans l'ordre des noms, et nomme chaque pièce écartée", async () => {
    const [majeur, mineur] = corpusDEssai().pieces;
    const troisVoix = { ...majeur.sequence, notes: majeur.sequence.notes.filter((n) => n.voix !== 3) };
    poserPont({
      "b-mineur.mid": await sequenceVersMidiParVoix(mineur.sequence),
      "a-majeur.mid": await sequenceVersMidiParVoix(majeur.sequence),
      "c-choral-175.notes.tsv": TABLE_175,
      "d-trois.mid": await sequenceVersMidiParVoix(troisVoix),
      "e-casse.krn": "ceci n'est pas du Humdrum",
      "lisez-moi.txt": "rien",
    });
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus" });
    expect(r.levee).toBe(null);
    const c = r.valeurs[0] as Corpus;
    expect(c.pieces.map((p) => p.source)).toEqual(["a-majeur.mid", "b-mineur.mid", "c-choral-175.notes.tsv"]);
    expect(c.pieces.map((p) => p.tonalite && [p.tonalite.tonique, p.tonalite.mode])).toEqual([[0, "majeur"], [9, "mineur"], [0, "majeur"]]);
    expect(r.message).toBe("3 pièces · 2 écartées");
    const rapport = String(r.valeurs[1]);
    expect(rapport).toContain("écartée : d-trois.mid · 3 voix");
    expect(rapport).toMatch(/écartée : e-casse\.krn · /);
    expect(rapport).not.toContain("lisez-moi");
  });

  // LE CAS QUI EST TOMBÉ LE 2026-12-19 : l'analyseur MIDI lève, rien ne l'attrapait, et un seul fichier
  // abîmé faisait échouer le dossier entier. Chaque pièce abîmée est suivie d'une pièce saine de son
  // format : c'est la suite de la lecture qui est éprouvée, pas seulement le refus.
  it("UNE PIÈCE ABÎMÉE N'EMPORTE PAS LES AUTRES : elle est écartée, et nommée avec sa raison", async () => {
    const [majeur, mineur] = corpusDEssai().pieces;
    const partition = sequenceVersMusicXMLParVoix(mineur.sequence);
    const abime = new Uint8Array([1, 2, 3]);
    const midi = await sequenceVersMidiParVoix(majeur.sequence);
    poserPont({
      "a-abime.mid": abime,
      "b-sain.mid": midi,
      "c-abime.musicxml": partition.replace("<score-partwise", "<"),
      "d-coupe.musicxml": partition.slice(0, partition.indexOf("<note")),
      "e-sain.musicxml": partition,
      "f-abime.mxl": abime,
      "g-sain.mxl": await archiveMxl(partition),
      "h-abime.midi": abime,
    });
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus" });
    expect(r.levee).toBe(null);
    expect((r.valeurs[0] as Corpus).pieces.map((p) => p.source)).toEqual(["b-sain.mid", "e-sain.musicxml", "g-sain.mxl"]);
    expect(r.message).toBe("3 pièces · 5 écartées");
    expect(String(r.valeurs[1]).split("\n").filter((l) => l.startsWith("écartée : "))).toEqual([
      "écartée : a-abime.mid · MIDI illisible",
      "écartée : c-abime.musicxml · Notation non reconnue : attendu MusicXML, MEI, Humdrum, ABC ou une table du DCML.",
      "écartée : d-coupe.musicxml · Aucune note dans la partition.",
      "écartée : f-abime.mxl · MusicXML refusé par Verovio : vérifiez la notation.",
      "écartée : h-abime.midi · MIDI illisible",
    ]);
  });

  // L'ANALYSEUR NE LÈVE PAS SUR CE FICHIER-LÀ : coupé après le premier octet du tempo de sa quatrième piste,
  // il rend trois voix entières dont aucune note n'a d'instant de fin, et le corpus les gardait.
  it("UN MIDI COUPÉ AU MILIEU D'UN TEMPO est écarté, au lieu d'entrer au corpus sans instants", async () => {
    const [majeur] = corpusDEssai().pieces;
    const midi = await sequenceVersMidiParVoix(majeur.sequence);
    const troisVoix = { ...majeur.sequence, notes: majeur.sequence.notes.filter((n) => n.voix !== 3) };
    const tempos = [...midi.keys()].filter((i) => midi[i] === 0xff && midi[i + 1] === 0x51 && midi[i + 2] === 3);
    const coupe = midi.slice(0, tempos.at(-1)! + 4);
    expect(sequenceDepuisMidiParPiste(coupe).sequence.notes.filter((n) => Number.isNaN(n.fin))).not.toHaveLength(0);
    poserPont({ "a-coupe.mid": coupe, "b-sain.mid": await sequenceVersMidiParVoix(troisVoix) });
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus", Voix: 3 });
    expect((r.valeurs[0] as Corpus).pieces.map((p) => p.source)).toEqual(["b-sain.mid"]);
    expect(String(r.valeurs[1])).toContain("écartée : a-coupe.mid · MIDI illisible");
  });

  it("UNE LECTURE QUI LÈVE, quelle qu'en soit la cause, n'écarte que sa pièce, sous ce qu'elle a dit", async () => {
    const midi = await sequenceVersMidiParVoix(corpusDEssai().pieces[0].sequence);
    poserPont({ "a.mid": midi, "b.mid": midi });
    const lireBinaire = window.api!.lireBinaire;
    window.api!.lireBinaire = async (chemin: string) => {
      if (chemin.endsWith("a.mid")) throw new Error("lecteur débranché");
      return lireBinaire(chemin);
    };
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus" });
    expect((r.valeurs[0] as Corpus).pieces.map((p) => p.source)).toEqual(["b.mid"]);
    expect(String(r.valeurs[1])).toContain("écartée : a.mid · lecteur débranché");
  });

  it("UN MIDI SAIN MAIS ÉNORME n'emporte pas les autres, et n'est pas dit illisible", async () => {
    const piste = Array.from({ length: 130_000 }, (_, i) => ["noteOn", "noteOff"].map((type, k) =>
      ({ deltaTime: k * 60, type, channel: 0, noteNumber: 60 + (i % 12), velocity: 80 * (1 - k) }))).flat();
    const enorme = writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [[...piste, { deltaTime: 0, type: "endOfTrack" }]] } as never);
    poserPont({ "a-enorme.mid": new Uint8Array(enorme), "b.mid": await sequenceVersMidiParVoix(corpusDEssai().pieces[0].sequence) });
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus" });
    expect((r.valeurs[0] as Corpus).pieces.map((p) => p.source)).toEqual(["b.mid"]);
    expect(String(r.valeurs[1])).toContain("écartée : a-enorme.mid · ");
    expect(String(r.valeurs[1])).not.toContain("MIDI illisible");
  });

  it("un dossier où tout est abîmé ne rend aucun corpus, et son rapport nomme quand même chaque pièce", async () => {
    poserPont({ "a.mid": new Uint8Array([1, 2, 3]), "b.mxl": new Uint8Array([1, 2, 3]) });
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus" });
    expect([r.levee, r.valeurs[0], r.message]).toEqual([null, null, "Aucune pièce gardée."]);
    expect(String(r.valeurs[1])).toContain("écartée : a.mid · MIDI illisible");
    expect(String(r.valeurs[1])).toMatch(/écartée : b\.mxl · ./);
  });

  it("garde le mode qu'une partition écrit, et estime sur ses notes ce qui n'en écrit pas", async () => {
    const [majeur] = corpusDEssai().pieces;
    const deuxVoix = { ...majeur.sequence, notes: majeur.sequence.notes.filter((n) => n.voix === 0 || n.voix === 3).map((n) => ({ ...n, voix: n.voix === 3 ? 1 : 0 })) };
    poserPont({
      "a-dorien.krn": [["**kern", "**kern"], ["*M4/4", "*M4/4"], ["*k[]", "*k[]"], ["*d:dor", "*d:dor"], ["=1", "=1"],
        ["4D", "4d"], ["4A", "4c"], ["4D", "4d"], ["4C", "4e"], ["==", "=="], ["*-", "*-"]].map((l) => l.join("\t")).join("\n"),
      "b-majeur.mid": await sequenceVersMidiParVoix(deuxVoix),
    });
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus", Voix: 2 });
    const c = r.valeurs[0] as Corpus;
    expect(c.pieces.map((p) => [p.source, p.tonalite])).toEqual([
      ["a-dorien.krn", { tonique: 2, mode: "dorien", origine: "armure" }],
      ["b-majeur.mid", { tonique: 0, mode: "majeur", origine: "notes" }],
    ]);
  });

  it("s'arrête à « Limite » pièces gardées", async () => {
    const [majeur, mineur] = corpusDEssai().pieces;
    poserPont({ "a.mid": await sequenceVersMidiParVoix(majeur.sequence), "b.mid": await sequenceVersMidiParVoix(mineur.sequence) });
    const r = await lire({ Source: "dossier", Dossier: "D:/corpus", Limite: 1 });
    expect((r.valeurs[0] as Corpus).pieces.map((p) => p.source)).toEqual(["a.mid"]);
  });

  it("lit le corpus livré, et rend ses corrections et ses pièces non vérifiées au rapport", async () => {
    const texte = corpusVersJson(corpusDEssai(), {
      nom: "Chorals de Bach (DCML corrigé)", source: "DCMLab/bach_chorales v2.0", licence: "CC0-1.0",
      corrections: [["essai-do-majeur", 3, 0, 47, 48]], nonVerifiees: [{ source: "essai-la-mineur", raison: "aucun jumeau" }],
    });
    poserPont({ [FICHIER_CHORALS]: new TextEncoder().encode(texte) });
    (globalThis as any).window.api.lireBinaire = async (chemin: string) =>
      chemin === FICHIER_CHORALS ? { donnees: new TextEncoder().encode(texte), nom: chemin } : null;
    const r = await lire({});
    expect((r.valeurs[0] as Corpus).pieces).toHaveLength(2);
    const rapport = String(r.valeurs[1]);
    expect(rapport).toContain("hauteurs corrigées : 1");
    expect(rapport).toContain("non vérifié : essai-la-mineur · aucun jumeau");
  });

  it("refuse en le disant : corpus livré absent, dossier non choisi, hors de l'application de bureau", async () => {
    poserPont({});
    expect((await lire({})).message).toBe(`corpus livré absent : ${FICHIER_CHORALS}`);
    expect((await lire({ Source: "dossier" })).message).toBe("Aucun dossier choisi.");
    delete (globalThis as any).window;
    expect((await lire({ Source: "dossier", Dossier: "D:/x" })).message).toBe("Lire un dossier demande l'application de bureau.");
  });
});

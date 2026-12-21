// La forme d'un corpus sur le disque : ce qui est écrit se relit, et ce qu'un tableur en fait aussi.
import { describe, expect, it } from "vitest";
import { corpusDExercice } from "./corpus-exercice";
import { etiqueter } from "./etiquettes";
import { poserSurGrille } from "./grille";
import { sequenceDepuisMidiDInstruments, sequenceVersMidiDInstruments } from "./midi-corpus";
import { ecrireTable, lireTable, lireTonalite, nommerTonalite, TableIllisible, texteDeTable, type LigneDeTable } from "./table-corpus";

describe("une pièce en MIDI", () => {
  it("se relit sur la même grille : instruments, batterie, mesure, tempo", () => {
    for (const p of corpusDExercice(120, 4, "fr").pieces) {
      const { sequence, mesure, mesures } = sequenceDepuisMidiDInstruments(sequenceVersMidiDInstruments(p.sequence, p.metrique!, p.tonalite));
      expect([mesure, mesures]).toEqual([p.metrique, 1]);
      expect(poserSurGrille({ ...p, sequence, metrique: mesure })).toEqual(poserSurGrille(p));
      expect(sequence.voix!.map((v) => v.nom)).toEqual(p.sequence.voix!.map((v) => v.nom));
    }
  });

  it("au-delà de quinze instruments, aucun ne prend le canal de la batterie", () => {
    const notes = Array.from({ length: 20 }, (_, i) => ({ note: 60, velocite: 90, debut: i, fin: i + 0.5, voix: i }));
    const s = { notes, tempo: 60, voix: notes.map((n) => ({ numero: n.voix, programme: n.voix + 1 })) };
    const lue = sequenceDepuisMidiDInstruments(sequenceVersMidiDInstruments(s, "4/4", null)).sequence;
    expect(lue.voix!.map((v) => v.programme)).toEqual(notes.map((n) => n.voix + 1));
    expect(lue.notes.some((n) => n.canal !== undefined)).toBe(false);
  });
});

describe("la table d'un corpus", () => {
  const lignes: LigneDeTable[] = corpusDExercice(12, 4, "fr").pieces.map((p, i) => ({
    fichier: `midi/${p.source}.mid`, tonalite: p.tonalite, etiquettes: etiqueter(p, "fr").etiquettes!, phrases: p.phrases!, ...(i < 2 ? { groupe: "œuvre 1" } : {}),
  }));

  it("se relit à l'identique, dans les deux langues", () => {
    for (const l of ["fr", "en"] as const) expect(lireTable(ecrireTable(lignes, l))).toEqual({ lignes, langue: l, tonalitesPerdues: [] });
    expect(ecrireTable(lignes, "en").split("\r\n")[0].slice(1).split("\t").slice(0, 7)).toEqual(["file", "tempo", "meter", "mode", "instrument", "drums", "genre"]);
  });

  it("se relit telle qu'un tableur l'enregistre", () => {
    const texte = 'Fichier\tGenre\tphrase\r\n"a\\b.mid"\tvalse\t"une valse ""lente"", à l\'orgue"\r\n\t\t\r\nc.mid\tété\t\r\n';
    const voulues = [
      { fichier: "a/b.mid", tonalite: null, etiquettes: { Genre: "valse" }, phrases: ['une valse "lente", à l\'orgue'] },
      { fichier: "c.mid", tonalite: null, etiquettes: { Genre: "été" }, phrases: [] },
    ];
    const utf16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...texte].map((c) => c.charCodeAt(0))).buffer)]);
    const ansi = Uint8Array.from([...texte].map((c) => c.charCodeAt(0)));
    for (const octets of [new TextEncoder().encode(texte), new TextEncoder().encode(`\ufeff${texte}`), utf16, ansi]) {
      expect(lireTable(texteDeTable(octets)).lignes).toEqual(voulues);
    }
  });

  it("refuse une table sans la colonne des fichiers, ou sans ligne", () => {
    expect(() => lireTable("genre\tphrase\nvalse\tx")).toThrow(TableIllisible);
    expect(() => lireTable("fichier\tgenre\n")).toThrow(TableIllisible);
  });

  it("lit une tonalité dans les deux langues, et avoue celle qu'elle ne lit pas", () => {
    for (let tonique = 0; tonique < 12; tonique++) for (const mode of ["majeur", "mineur", "dorien"] as const) for (const l of ["fr", "en"] as const) {
      expect(lireTonalite(nommerTonalite({ tonique, mode }, l)), nommerTonalite({ tonique, mode }, l)).toEqual({ tonique, mode, origine: "armure" });
    }
    expect(["la bémol majeur", "Sol dièse mineur", "Bb", "F sharp minor", "fa"].map((t) => lireTonalite(t)?.tonique)).toEqual([8, 8, 10, 6, 5]);
    expect(lireTable("fichier\ttonalité\na.mid\tH moll").tonalitesPerdues).toEqual(["H moll"]);
  });
});

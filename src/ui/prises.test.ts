// ui/prises.test.ts — Où une prise s'écrit, sous quel nom, et ce qu'on dit d'elle quand elle manque.
//
// Le chemin entier, de l'enregistrement à la réouverture, s'éprouve par les crochets de l'application
// dans `ui/hooks/prise-au-micro.test.ts`. Ces cas-ci fixent les pièces : le nom, qui ne doit jamais
// écraser une prise précédente, l'écriture, dont le refus se lit, et le chemin posé sur le nœud.
import { describe, expect, it, vi } from "vitest";

import {
  avecLeCheminDeLaPrise, cheminDeLaPrise, extensionDeLaPrise, garderLaPrise, nomDeLaPrise, typeDeLaPrise,
} from "./prises";

const QUAND = new Date(Date.UTC(2026, 11, 12, 9, 5, 7, 42));
const prise = (motif = 7) => new Blob([new Uint8Array(16).fill(motif)], { type: "audio/webm;codecs=opus" });

describe("le nom et le chemin d'une prise", () => {
  it("L'INSTANT AU MILLIÈME PUIS LE NŒUD, pour que deux prises ne s'écrasent jamais", () => {
    expect(nomDeLaPrise("r", QUAND, "audio/webm;codecs=opus")).toBe("prise-2026-12-12T09-05-07-042Z-r.webm");
    const ensuite = new Date(QUAND.getTime() + 1);
    expect(nomDeLaPrise("r", ensuite, "audio/webm")).not.toBe(nomDeLaPrise("r", QUAND, "audio/webm"));
  });

  it("UN IDENTIFIANT NE PORTE DANS LE NOM QUE CE QU'UN SYSTÈME DE FICHIERS ADMET", () => {
    expect(nomDeLaPrise("meta/a:b*c", QUAND, "audio/webm")).toBe("prise-2026-12-12T09-05-07-042Z-meta_a_b_c.webm");
    expect(nomDeLaPrise("", QUAND, "audio/webm")).toMatch(/-noeud\.webm$/);
  });

  it("L'EXTENSION SUIT LE TYPE, et le type relu suit l'extension", () => {
    for (const [type, ext] of [["audio/webm;codecs=opus", "webm"], ["audio/ogg; codecs=opus", "ogg"], ["audio/mp4", "m4a"], ["", "bin"]]) {
      expect(extensionDeLaPrise(type), type).toBe(ext);
    }
    expect(typeDeLaPrise("D:\\travail\\prises\\prise-x-r.webm")).toBe("audio/webm");
    expect(typeDeLaPrise("/home/a/prises/prise-x-r.OGG")).toBe("audio/ogg");
    expect(typeDeLaPrise("/home/a/prises/prise-x-r.bin")).toBe("");
  });

  it("LE CHEMIN PREND LE SÉPARATEUR DU DOSSIER DE TRAVAIL", () => {
    expect(cheminDeLaPrise("D:\\travail\\", "p.webm")).toBe("D:\\travail\\prises\\p.webm");
    expect(cheminDeLaPrise("/home/a/Attic", "p.webm")).toBe("/home/a/Attic/prises/p.webm");
  });
});

describe("l'écriture d'une prise", () => {
  it("ÉCRIT LES OCTETS TELS QUELS et rend le chemin que le pont a écrit", async () => {
    const ecrireFichier = vi.fn(async (...a: [chemin: string, donnees: Uint8Array]) => a[0]);
    const issue = await garderLaPrise({ ecrireFichier }, prise(), "D:\\travail", "r", QUAND);
    expect(issue).toEqual({ chemin: "D:\\travail\\prises\\prise-2026-12-12T09-05-07-042Z-r.webm" });
    expect(ecrireFichier.mock.calls[0][1]).toEqual(new Uint8Array(16).fill(7));
  });

  it("UN REFUS DU PONT EST UN REFUS, et non un chemin", async () => {
    expect(await garderLaPrise({ ecrireFichier: async () => null }, prise(), "D:\\travail", "r", QUAND))
      .toEqual({ refus: "D:\\travail\\prises\\prise-2026-12-12T09-05-07-042Z-r.webm" });
    expect(await garderLaPrise({ ecrireFichier: async () => { throw new Error("disque plein"); } }, prise(), "D:\\t", "r", QUAND))
      .toHaveProperty("refus");
  });

  it("SANS DOSSIER RÉGLÉ, celui du pont ; sans aucun, un refus", async () => {
    const ecrireFichier = vi.fn(async (...a: [chemin: string, donnees: Uint8Array]) => a[0]);
    await garderLaPrise({ ecrireFichier, obtenirRepertoireTravail: async () => "C:\\Docs\\Attic" }, prise(), "", "r", QUAND);
    expect(ecrireFichier.mock.calls[0][0]).toBe("C:\\Docs\\Attic\\prises\\prise-2026-12-12T09-05-07-042Z-r.webm");
    expect(await garderLaPrise({ ecrireFichier, obtenirRepertoireTravail: async () => null }, prise(), "", "r", QUAND))
      .toEqual({ refus: "prises" });
  });

  it("SANS PONT, PAS DE DISQUE : ce n'est pas un refus, et rien ne s'écrit", async () => {
    expect(await garderLaPrise(undefined, prise(), "D:\\travail", "r", QUAND)).toEqual({ sansDisque: true });
  });
});

describe("le chemin posé sur le nœud", () => {
  it("SEUL LE NŒUD QUI PORTE ENCORE CETTE PRISE LE REÇOIT", () => {
    const a = prise(1);
    const b = prise(2);
    const noeuds = [{ id: "r", data: { enregistrementBlob: a } }, { id: "s", data: { enregistrementBlob: a } }];
    expect(avecLeCheminDeLaPrise(noeuds, "r", a, "C:/p.webm").map((n) => n.data))
      .toEqual([{ enregistrementBlob: a, enregistrementChemin: "C:/p.webm" }, { enregistrementBlob: a }]);
    const refaite = [{ id: "r", data: { enregistrementBlob: b } }];
    expect(avecLeCheminDeLaPrise(refaite, "r", a, "C:/p.webm")[0], "la prise a été refaite entre-temps").toBe(refaite[0]);
  });

  // LA PERFORMANCE D'UNE CAPTURE MIDI, depuis le 2026-12-13 (V2) : elle passe par le même chemin, sous
  // ses champs à elle. Sur l'ancien code, elle aurait reçu `enregistrementChemin`.
  it("UNE PERFORMANCE MIDI REÇOIT SON CHEMIN SOUS SES CHAMPS, et s'écrit en .mid", () => {
    const midi = new File([new Uint8Array([0x4d, 0x54, 0x68, 0x64])], "transcription.mid", { type: "audio/midi" });
    const noeuds = [{ id: "c", data: { midiFichier: midi } }];
    expect(avecLeCheminDeLaPrise(noeuds, "c", midi, "C:/p.mid", { porte: "midiFichier", chemin: "midiChemin" })[0].data)
      .toEqual({ midiFichier: midi, midiChemin: "C:/p.mid" });
    expect(nomDeLaPrise("c", QUAND, midi.type)).toBe("prise-2026-12-12T09-05-07-042Z-c.mid");
    expect(typeDeLaPrise("D:\\travail\\prises\\prise-x-c.mid")).toBe("audio/midi");
  });
});

// LES PRISES QU'UNE OUVERTURE N'A PAS RETROUVÉES se disent avec tous les fichiers d'un nœud depuis le
// 2026-12-13 : leurs cas sont dans `ui/fichiers-relus.test.ts`.

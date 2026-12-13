// plugins/fichier-attendu.test.ts — Un nœud qui nomme un fichier qu'il ne porte plus échoue, et le nomme.
//
// CE QUE CES CAS GARDENT, décidé par Fabien le 2026-12-12 (V4). Huit fiches lisent un fichier posé
// sur le nœud. Sur un projet rouvert qui avait perdu ce fichier, elles se taisaient : mesuré le
// 2026-12-12 dans l'application, la réverbération rendait une IR générée, le Sampler MIDI finissait
// « Terminé » sans un son, l'Entrée PDF échouait sans message ; et le code fait retomber le
// classificateur sur son modèle intégré, le séparateur sur son MDX embarqué. Sur l'ancien code, le
// premier bloc est rouge pour chacune.
//
// ET UN NŒUD QUI N'A JAMAIS EU DE FICHIER GARDE SON COMPORTEMENT : le second bloc le tient, la
// réverbération générant toujours son IR.
//
// LE 2026-12-13, Fabien a ajouté l'Entrée audio (R3), qui répondait « Aucun fichier chargé. » à un son
// qu'elle nommait, et un message à part pour le fichier que le projet ne connaît que par son nom (R2),
// à qui l'on demandait de le replacer « à ce chemin ».
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { toutesLesFiches } from "./catalogue-pret";
import { fichierManquant } from "./fichier-attendu";

const SR = 16000;

function son(): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 1, length: SR / 10, sampleRate: SR });
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.sin((2 * Math.PI * 440 * i) / SR) * 0.5;
  return b;
}

const midi = () => new File([new Uint8Array([0x4d, 0x54, 0x68, 0x64])], "theme.mid", { type: "audio/midi" });

const fiche = (id: string) => {
  const f = toutesLesFiches.find((x) => x.id === id);
  if (!f) throw new Error(`fiche introuvable : ${id}`);
  return f;
};

/** Chaque fiche, ce qu'elle reçoit en entrée, ce que son nœud nomme sans le porter, et ce que l'erreur doit citer. */
const CAS: { id: string; entrees: unknown[]; reglages?: Record<string, string>; data: Record<string, unknown>; cite: string }[] = [
  { id: "reverbe-convolution", entrees: [son()], data: { irNom: "salle.wav", irChemin: "D:/ir/salle.wav" }, cite: "D:/ir/salle.wav" },
  { id: "classificateur-genre", entrees: [son()], data: { modeleNom: "genre.onnx", modeleChemin: "D:/m/genre.onnx" }, cite: "D:/m/genre.onnx" },
  { id: "separateur-ia", entrees: [son()], reglages: { "Modèle": "MDX-Net" }, data: { modeleNom: "sep.onnx", modeleChemin: "D:/m/sep.onnx" }, cite: "D:/m/sep.onnx" },
  { id: "sampler-midi", entrees: [midi()], data: { audioNom: "piano.wav", audioChemin: "D:/s/piano.wav" }, cite: "D:/s/piano.wav" },
  { id: "sampler-personnalise", entrees: [], data: { audioNom: "goutte.wav", audioChemin: "D:/s/goutte.wav" }, cite: "D:/s/goutte.wav" },
  { id: "pure-data", entrees: [], data: { pureDataNom: "synth.pd", pureDataChemin: "D:/pd/synth.pd" }, cite: "D:/pd/synth.pd" },
  { id: "entree-pdf", entrees: [], reglages: { Chemin: "D:/doc/partition.pdf" }, data: { pdfNom: "partition.pdf" }, cite: "D:/doc/partition.pdf" },
  { id: "capture-midi", entrees: [], data: { midiNom: "transcription.mid", midiChemin: "D:/t/prises/p.mid" }, cite: "D:/t/prises/p.mid" },
  { id: "entree-audio", entrees: [], reglages: { Chemin: "D:/s/voix.wav" }, data: { audioNom: "voix.wav" }, cite: "D:/s/voix.wav" },
];

describe("un fichier nommé que le nœud ne porte plus", () => {
  for (const c of CAS) {
    it(`${c.id.toUpperCase()} ÉCHOUE ET NOMME LE FICHIER, avec autant de valeurs que de sorties`, async () => {
      const f = fiche(c.id);
      const r = await f.executer(ctxDEssai(c.entrees, c.reglages ?? {}, { data: { ficheId: c.id, ...c.data } }) as never);
      expect(r.erreur, "le nœud échoue au lieu de se replier en silence").toBe(true);
      expect(r.message).toContain(c.cite);
      expect(r.valeurs).toHaveLength(f.sorties.length);
    });
  }

  it("LE NOM SEUL SUFFIT À LE DIRE, quand le projet n'a pas gardé de chemin (mode web)", () => {
    const r = fichierManquant({ noeud: { data: { irNom: "salle.wav" } } }, "reponseImpulsionnelle");
    expect(r?.message).toContain("salle.wav");
  });

  // R2, décidé par Fabien le 2026-12-13 : mesuré dans l'application, « Replacez-la à ce chemin » sans chemin.
  const SANS_CHEMIN: { id: string; entrees: unknown[]; data: Record<string, unknown>; cite: string; recours?: RegExp }[] = [
    { id: "reverbe-convolution", entrees: [son()], data: { irNom: "salle.wav" }, cite: "salle.wav", recours: /Retirer|Remove/ },
    { id: "classificateur-genre", entrees: [son()], data: { modeleNom: "genre.onnx" }, cite: "genre.onnx", recours: /Retirer|Remove/ },
    { id: "entree-audio", entrees: [], data: { audioNom: "voix.wav" }, cite: "voix.wav" },
  ];
  for (const c of SANS_CHEMIN) {
    it(`${c.id.toUpperCase()} SANS CHEMIN NE DEMANDE PAS DE REPLACER LE FICHIER, mais de le charger de nouveau`, async () => {
      const r = await fiche(c.id).executer(ctxDEssai(c.entrees, {}, { data: { ficheId: c.id, ...c.data } }) as never);
      expect(r.erreur).toBe(true);
      expect(r.message).toContain(c.cite);
      expect(r.message, "aucun chemin où le replacer").not.toMatch(/à ce chemin|Replacez|at that path|Put it back/);
      expect(r.message).toMatch(/chargez-l[ae] de nouveau|load it again/);
      if (c.recours) expect(r.message, "le recours propre à la fiche reste dit").toMatch(c.recours);
    });
  }

  it("ET UN CHEMIN CONNU GARDE SON MESSAGE : on peut y replacer le fichier", () => {
    const r = fichierManquant({ noeud: { data: { irNom: "salle.wav", irChemin: "D:/ir/salle.wav" } } }, "reponseImpulsionnelle",
      { cle: "msg.ir_introuvable", cleSansChemin: "msg.ir_introuvable_sans_chemin" });
    expect(r?.message).toMatch(/à ce chemin|at that path/);
  });

  // H3, décidé par Fabien le 2026-12-13. Un projet Pure Data d'avant ce jour ne garde de son patch que le
  // réglage « Patch » ; mesuré dans l'application, le lancer répondait « Aucun patch Pure Data chargé. ».
  it("UN PROJET PURE DATA D'AVANT : le réglage « Patch » nomme le patch, sans la date qui sert au cache", async () => {
    const r = await fiche("pure-data").executer(ctxDEssai([], { Patch: "synth.pd@1797120000000" }, { data: { ficheId: "pure-data" } }) as never);
    expect(r.erreur).toBe(true);
    expect(r.message).toContain("synth.pd");
    expect(r.message).not.toContain("@1797120000000");
  });

  it("ET CE RÉGLAGE NE COMPTE QUE DONNÉ PAR SA FICHE : le cœur ne lit aucun « Patch » de lui-même", () => {
    expect(fichierManquant({ noeud: { data: { ficheId: "synthe-imaginaire", parametres: { Patch: "Cuivres" } } } }, "pureData")).toBeNull();
    expect(fichierManquant({ noeud: { data: {} } }, "pureData", { nomRegle: "synth.pd@1" })?.message).toContain("synth.pd");
  });

  it("UN FICHIER PORTÉ N'EST PAS MANQUANT, ni un nœud qui n'en nomme aucun", () => {
    const ir = new File([new Uint8Array(4)], "salle.wav");
    expect(fichierManquant({ noeud: { data: { irFichier: ir, irNom: "salle.wav", irChemin: "D:/ir/salle.wav" } } }, "reponseImpulsionnelle")).toBeNull();
    expect(fichierManquant({ noeud: { data: {} } }, "reponseImpulsionnelle")).toBeNull();
    expect(fichierManquant({ noeud: { data: { irNom: "" } } }, "reponseImpulsionnelle")).toBeNull();
  });
});

describe("un nœud qui n'a jamais eu de fichier", () => {
  it("LA RÉVERBÉRATION GÉNÈRE TOUJOURS SON IR, sans erreur", async () => {
    const r = await fiche("reverbe-convolution").executer(ctxDEssai([son()], {}, { data: { ficheId: "reverbe-convolution" } }) as never);
    expect(r.erreur).toBeFalsy();
    expect(r.valeurs[0]).toBeInstanceOf(AudioBuffer);
  });

  it("L'ENTRÉE AUDIO SANS SON DIT TOUJOURS QU'AUCUN FICHIER N'EST CHARGÉ", async () => {
    const r = await fiche("entree-audio").executer(ctxDEssai([], {}, { data: { ficheId: "entree-audio" } }) as never);
    expect(r.erreur).toBe(true);
    expect(r.message).toMatch(/Aucun fichier chargé|No file loaded/);
  });

  it("LE PATCH PURE DATA ABSENT DIT TOUJOURS QU'AUCUN N'EST CHARGÉ", async () => {
    const r = await fiche("pure-data").executer(ctxDEssai([], {}, { data: { ficheId: "pure-data" } }) as never);
    expect(r.erreur).toBe(true);
    expect(r.message).toMatch(/Aucun patch|No Pure Data patch/);
  });
});

// plugins/fm-operateurs.test.ts — « FM à six opérateurs », lancé comme le moteur le lance.
//
// LE SON SANS MIDI EST FIGÉ AU BIT PRÈS. L'entrée MIDI est arrivée le 2026-12-03 (notes partagées,
// `fm-six-operateurs-midi-2026-12-03.md`), sous une contrainte de Fabien : sans MIDI branché, le nœud rend
// exactement le son d'avant. Les empreintes ci-dessous ont été relevées sur la fiche et le module d'avant,
// le 2026-12-03, avant toute retouche : des graphes enregistrés dépendent de ce son. Ne jamais les réécrire.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fiches } from "./fm-operateurs";
import { lancerFiche, type FicheLancable, type Reglages } from "../audio/lancer-fiche";
import { ALGORITHMES } from "../audio/fm-operateurs";
import { notesVersFichierMidi } from "../audio/midi-ecriture";

const fiche = fiches.find((f) => f.id === "fm-six-operateurs") as unknown as FicheLancable;

async function lancer(reglages: Reglages, entrees: unknown[] = [null]) {
  const r = await lancerFiche(fiche, reglages, { entrees });
  expect(r.levee, "le nœud a levé").toBeNull();
  return r;
}

/** Les deux côtés, octet par octet : une empreinte de valeur efficace et de crête ne verrait pas deux échantillons échangés. */
const empreinte = (b: AudioBuffer) => {
  const h = createHash("sha256");
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    h.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
  }
  return `${b.numberOfChannels}·${b.length}·${b.sampleRate}·${h.digest("hex")}`;
};

/** Un jeu de réglages loin des défauts : chaque famille de réglage y bouge. */
const REMUES: Reglages = {
  Fréquence: 330, Durée: 1.3, Rétroaction: 60, Volume: 35,
  "Rapport 1": 1, "Rapport 2": 3.5, "Rapport 3": 0.5, "Rapport 4": 2, "Rapport 5": 7.1, "Rapport 6": 1.41,
  "Niveau 1": 90, "Niveau 2": 70, "Niveau 3": 55, "Niveau 4": 40, "Niveau 5": 85, "Niveau 6": 65,
  "Déclin 1": 2.5, "Déclin 2": 0.3, "Déclin 3": 1.1, "Déclin 4": 0.8, "Déclin 5": 0.15, "Déclin 6": 4,
};

/** Relevées sur le code d'avant l'entrée MIDI (master adc4540f), à 44 100 Hz. */
const AVANT: Record<string, string> = {
  "pile·défaut": "2·88200·44100·ddf4d90c5dd678bf36ff0226071b05984ba50de5b20a787a190ee11202e9119c",
  "pile·remué": "2·57330·44100·4840ecc8855a2552ef3dec32b4daec760f4687b452c84ab5e7fbffc751b508b8",
  "deux-piles·défaut": "2·88200·44100·c1dd0fe0a7c0efa35947a360318f988ed825b7033c1de6e11c294ee1ab38a91e",
  "deux-piles·remué": "2·57330·44100·9f624681b676be4edbba7759831cf4fea8f81095847f89a8cc5fbb05547fcf0d",
  "trois-paires·défaut": "2·88200·44100·52a0e0842065d22532e90d92cc7a83d3542043fdfac4d124c99dde436ac8d1ff",
  "trois-paires·remué": "2·57330·44100·b2e891e1ba837e21a5c7a1897024c258f0eb2c56f2001b3c6524c2862372e00f",
  "un-sur-cinq·défaut": "2·88200·44100·c095f857edd0c402385a4a6ef0beeacb294938edcc07be897ddb895462b998a0",
  "un-sur-cinq·remué": "2·57330·44100·a306ec4836564576e78af7a71e8a28bdede0aa834648a13a9cfd128b06995309",
  "deux-par-porteuse·défaut": "2·88200·44100·aa02c2adc1da190fd7cb49962dfe89da6cade07ee7d85005eff73f3fdb3ef790",
  "deux-par-porteuse·remué": "2·57330·44100·7d53fc6b26b4bacb072b0b23113f725317dc739c635218ff2a9be40196b59a6a",
  "fourche·défaut": "2·88200·44100·8196f5085ab7cd447256cb18200b07570888f794a000ccf066a0f785235e3745",
  "fourche·remué": "2·57330·44100·b6518aca674f93286952b0d34ce0e3862ba4ab1a4a5bdeee4ac59b91e400d1bb",
  "cinq-sur-une·défaut": "2·88200·44100·7878b8e7a7923e3764a49a461a49754def9d59262ad8f0175ff919e616899d63",
  "cinq-sur-une·remué": "2·57330·44100·75232d071c23848c1446830d4007f11ec6e204bc21379f416e370a24006eda7b",
  "additif·défaut": "2·88200·44100·4e9d6cc18ef1ccf4ee3cf19818cf067ba357d2ac21916f0315cd0c004166a25c",
  "additif·remué": "2·57330·44100·b32be6256ea589268f3dd2b773dc749e7c8d42042150ea383afd74f038e62ded",
};

const ecart = (a: AudioBuffer, b: AudioBuffer) => {
  let e = Math.abs(a.length - b.length);
  for (let c = 0; c < 2; c++) {
    const x = a.getChannelData(c), y = b.getChannelData(c);
    for (let i = 0; i < Math.min(x.length, y.length); i++) e = Math.max(e, Math.abs(x[i] - y[i]));
  }
  return e;
};
const crete = (b: AudioBuffer) => Math.max(...[0, 1].map((c) => b.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
const PHRASE = notesVersFichierMidi([
  { note: 60, velocite: 100, debut: 0, fin: 0.4 }, { note: 64, velocite: 60, debut: 0.3, fin: 0.7 }, { note: 67, velocite: 127, debut: 0.6, fin: 1.2 },
], 120);

describe("avec un MIDI branché", () => {
  it("CHAQUE NOTE EST JOUÉE, en deux côtés, et le message dit le branchement, les notes et la durée", async () => {
    const r = await lancer({}, [PHRASE]);
    const b = r.valeurs[0] as AudioBuffer;
    expect(b.numberOfChannels).toBe(2);
    expect(r.message).toMatch(/^Deux piles de trois · 3 note\(s\) du MIDI · 1\.\d s$/);
    expect(crete(b)).toBeGreaterThan(0.05);
  });

  it("« FRÉQUENCE » ET « DURÉE » SONT SANS EFFET, chaque note portant sa hauteur et sa durée", async () => {
    const base = (await lancer({}, [PHRASE])).valeurs[0] as AudioBuffer;
    expect(ecart(base, (await lancer({ Fréquence: 880, Durée: 7 }, [PHRASE])).valeurs[0] as AudioBuffer)).toBe(0);
  });

  it("LES TROIS RÉGLAGES DU MIDI AGISSENT quand il est branché", async () => {
    const base = (await lancer({}, [PHRASE])).valeurs[0] as AudioBuffer;
    const reglages: Record<string, number>[] = [{ Relâchement: 2 }, { "Vélocité vers le volume": 0 }, { "Vélocité vers l'indice": 100 }];
    for (const reglage of reglages) {
      expect(ecart(base, (await lancer(reglage, [PHRASE])).valeurs[0] as AudioBuffer), JSON.stringify(reglage)).toBeGreaterThan(1e-3);
    }
  });

  it("UN ACCORD DE SIX NOTES PLEINES, À VOLUME PLEIN, reste sous 0,99", async () => {
    const accord = [48, 55, 60, 64, 67, 72].map((note) => ({ note, velocite: 127, debut: 0, fin: 1 }));
    const r = await lancer({ Volume: 100, Branchement: "fourche", "Niveau 2": 100, "Niveau 3": 100 }, [notesVersFichierMidi(accord, 120)]);
    // LE PLAFOND EST ATTEINT, et il se lit en flottant de 32 bits : 0,99 y vaut 0,990000010.
    expect(crete(r.valeurs[0] as AudioBuffer)).toBeLessThanOrEqual(Math.fround(0.99));
  });

  it("UN FICHIER QUI N'A QUE LE CANAL 10 est refusé, en le disant", async () => {
    const batterie = notesVersFichierMidi([{ note: 36, velocite: 100, debut: 0, fin: 0.2 }], 120, 9);
    const r = await lancerFiche(fiche, {}, { entrees: [batterie] });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toMatch(/canal 10/);
  });
});

describe("sans MIDI, le son d'avant", () => {
  for (const a of ALGORITHMES) {
    it(`« ${a.fr} », aux réglages par défaut puis remués, ne change pas d'un bit`, async () => {
      const parDefaut = (await lancer({ Branchement: a.id })).valeurs[0] as AudioBuffer;
      const remue = (await lancer({ ...REMUES, Branchement: a.id })).valeurs[0] as AudioBuffer;
      expect([empreinte(parDefaut), empreinte(remue)]).toEqual([AVANT[`${a.id}·défaut`], AVANT[`${a.id}·remué`]]);
    });
  }
});

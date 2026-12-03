// plugins/batterie-synthetisee.test.ts — La « Batterie synthétisée », lancée comme le moteur la lance.
//
// LE GARDE EXERCE LA FICHE, et non les modules seuls : la lecture du fichier, les trente réglages lus par
// leur nom, le plafond de la crête, les refus. Ce que les frappes et le morceau promettent est tenu par
// `audio/batterie-frappes.test.ts` et `audio/batterie-synthetisee.test.ts`.

import { describe, expect, it } from "vitest";
import { fiches } from "./batterie-synthetisee";
import { lancerFiche, type FicheLancable, type Reglages } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import type { ParametreDef } from "../core/types";

const ficheBrute = fiches.find((f) => f.id === "batterie-synthetisee")!;
const fiche = ficheBrute as unknown as FicheLancable;
const PARAMETRES = ficheBrute.parametres as readonly ParametreDef[];

async function lancer(reglages: Reglages, entrees: unknown[] = [null]) {
  const r = await lancerFiche(fiche, reglages, { entrees });
  expect(r.levee, "le nœud a levé").toBeNull();
  return r;
}
const crete = (b: AudioBuffer) => Math.max(...[0, 1].map((c) => b.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
/** Le plus grand écart entre deux rendus : UN NOMBRE ET NON DEUX TABLEAUX, qu'un écart ferait comparer longuement. */
const ecart = (a: AudioBuffer, b: AudioBuffer) => {
  let e = Math.abs(a.length - b.length);
  for (const c of [0, 1]) {
    const x = a.getChannelData(c), y = b.getChannelData(c);
    for (let i = 0; i < Math.min(x.length, y.length); i++) e = Math.max(e, Math.abs(x[i] - y[i]));
  }
  return e;
};

describe("la batterie synthétisée, lancée comme le moteur", () => {
  it("VINGT-SEPT RÉGLAGES DU KIT : sept groupes à niveau, accord et déclin, le glissement, le clic, le timbre, la largeur, la vélocité, le volume ; puis les trois de la salle", () => {
    expect(PARAMETRES.map((p) => p.nom)).toEqual([
      "Niveau de la grosse caisse", "Accord de la grosse caisse", "Déclin de la grosse caisse", "Glissement de la grosse caisse", "Clic de la grosse caisse",
      "Niveau de la caisse claire", "Accord de la caisse claire", "Déclin de la caisse claire", "Timbre de la caisse claire",
      "Niveau du clap", "Accord du clap", "Déclin du clap", "Niveau des toms", "Accord des toms", "Déclin des toms",
      "Niveau des charleys", "Accord des charleys", "Déclin des charleys", "Niveau des cymbales", "Accord des cymbales", "Déclin des cymbales",
      "Niveau des percussions", "Accord des percussions", "Déclin des percussions", "Largeur du kit", "Vélocité vers le volume", "Volume",
      "Réverbe", "Taille de la salle", "Durée de la réverbe",
    ]);
  });

  it("SANS MIDI, ELLE JOUE SES DEUX MESURES en stéréo, à un niveau sûr", async () => {
    const r = await lancer({});
    const b = r.valeurs[0] as AudioBuffer;
    expect(b.numberOfChannels).toBe(2);
    expect(b.length / b.sampleRate).toBeGreaterThan(4);
    expect(crete(b)).toBeGreaterThan(0.1);
    expect(crete(b)).toBeLessThanOrEqual(0.99);
    expect(r.message).toMatch(/^23 coups · \d+\.\d s$/);
  });

  it("CHAQUE RÉGLAGE AGIT sur les deux mesures jouées sans MIDI ; la taille et la durée de la salle, sous un envoi", async () => {
    // SANS ENVOI, LA SALLE NE TOURNE PAS : sa taille et sa durée s'éprouvent sous une « Réverbe » de 30 %.
    const envoi = (nom: string): Reglages => (nom === "Taille de la salle" || nom === "Durée de la réverbe" ? { Réverbe: 30 } : {});
    const sec = (await lancer({})).valeurs[0] as AudioBuffer;
    const envoye = (await lancer({ Réverbe: 30 })).valeurs[0] as AudioBuffer;
    for (const p of PARAMETRES) {
      const base = "Réverbe" in envoi(p.nom) ? envoye : sec;
      const [min, max] = p.plage!;
      const autre = Number(p.defaut) === max ? min : max;
      const b = (await lancer({ ...envoi(p.nom), [p.nom]: autre })).valeurs[0] as AudioBuffer;
      expect(ecart(b, base), `« ${p.nom} » à ${autre}`).toBeGreaterThan(1e-4);
    }
  }, 120_000);

  it("TOUT AU PLUS FORT, sur un kit entier frappé ensemble, la crête est ramenée à 0,99", async () => {
    const tout = Array.from({ length: 47 }, (_, k) => ({ note: 35 + k, velocite: 127, debut: 0, fin: 0.5 }));
    const forts = Object.fromEntries(PARAMETRES.filter((p) => p.nom.startsWith("Niveau") || p.nom === "Volume").map((p) => [p.nom, 100]));
    const r = await lancer(forts, [notesVersFichierMidi(tout, 120, 9)]);
    // 0,99 EN FLOTTANT SUR 32 BITS vaut 0,990000009 : la borne le laisse passer, et rien au-dessus.
    expect(crete(r.valeurs[0] as AudioBuffer)).toBeLessThanOrEqual(Math.fround(0.99));
  });

  it("UN FICHIER SANS CANAL 10, ou dont aucune note n'est une frappe, est refusé en le disant ; les autres notes se comptent", async () => {
    const melodie = await lancerFiche(fiche, {}, { entrees: [notesVersFichierMidi([{ note: 60, velocite: 100, debut: 0, fin: 0.5 }], 120)] });
    expect([melodie.erreurRendue, melodie.message]).toEqual([true, "le fichier MIDI n'a aucune note sur le canal 10"]);
    const hors = await lancerFiche(fiche, {}, { entrees: [notesVersFichierMidi([{ note: 90, velocite: 100, debut: 0, fin: 0.5 }], 120, 9)] });
    expect([hors.erreurRendue, hors.message]).toEqual([true, "aucune note du canal 10 n'est une frappe de 35 à 81"]);
    const mele = await lancer({}, [notesVersFichierMidi([{ note: 36, velocite: 100, debut: 0, fin: 0.1 }, { note: 90, velocite: 100, debut: 0.5, fin: 0.6 }], 120, 9)]);
    expect(mele.message).toMatch(/^1 coups · \d+\.\d s · 1 notes hors de 35 à 81$/);
  });
});

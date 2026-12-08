// plugins/export-sf2.test.ts — Les presets d'un câble « SoundFont », écrits en fichier .sf2 et relus.
//
// CE QUE CE FICHIER TIENT (lot 5 des sons d'Attic dans le SoundFont, 2026-12-04).
//  · Le fichier écrit se relit par `analyserSF2` : chaque preset, sa banque, son programme, son nom,
//    chaque zone, et les échantillons à l'identique de ceux que le point d'écoute joue.
//  · Chargé comme SoundFont global, il fait rendre au point d'écoute, sans câble, exactement ce que
//    le câble lui faisait rendre : c'est le même son, dans l'application et hors d'elle.
//  · Le nom du fichier reçoit son extension, et nomme la banque ; les refus disent leur cause.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import { analyserSF2, type StructureSF2 } from "../audio/soundfont";
import { structureDe } from "../audio/soundfont-attic-ecrit";
import type { SoundFontAttic } from "../audio/soundfont-attic";
import type { Banque, Zone } from "../audio/clavier-banque";
import { chargerSF2Globale } from "./soundfontGlobal";

const exportSf2 = registre.trouverDef("export-sf2")!;
const ecoute = registre.trouverDef("point-ecoute-midi") as unknown as FicheLancable;
const SR = 48000;
const g = globalThis as { window?: unknown; __attic_sf2__?: StructureSF2 | null; __attic_sf2_nom__?: string };
afterEach(() => { g.__attic_sf2__ = null; delete g.window; });

function sinus(hz: number, secondes = 1, voies = 1): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: voies, length: Math.round(secondes * SR), sampleRate: SR });
  for (let c = 0; c < voies; c++) {
    const d = a.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = 0.4 * Math.sin((2 * Math.PI * hz * i) / SR);
  }
  return a;
}
const kit: Banque = {
  zones: [[36, 110], [38, 330]].map(([racine, hz]): Zone => ({ racine, basse: racine, haute: racine, suitLaTouche: false, unCoup: true, audio: sinus(hz) })),
  racineSource: 36, largeur: 0, noteBasse: 0, noteHaute: 127, kit: true,
};
const recus: SoundFontAttic = { presets: [
  { nom: "Nappe", banque: 64, programme: 64, relachement: 0.2,
    source: { zones: [{ racine: 57, basse: 0, haute: 127, audio: sinus(220, 1, 2), boucle: { debut: 12000, fin: 36000 } }], racineSource: 57, largeur: 2, noteBasse: 0, noteHaute: 127 } },
  { nom: "Kit Attic", banque: 128, programme: 64, relachement: 0, source: kit },
] };

/** Le disque en écriture : chaque fichier écrit, par son chemin. */
function disque() {
  const ecrits = new Map<string, Uint8Array>();
  g.window = { api: { ecrireFichier: vi.fn(async (c: string, o: Uint8Array) => { ecrits.set(c, o); return c; }) } };
  return ecrits;
}
async function exporter(entree: unknown, reglages: Record<string, string> = {}, repertoireTravail = "D:/t") {
  const ecrits = disque();
  const r = await exportSf2.executer(ctxDEssai([entree as never], reglages, { ficheId: "export-sf2", repertoireTravail }) as never) as
    { valeurs: unknown[]; message?: string; erreur?: boolean };
  const chemin = r.valeurs[0] as string | null;
  return { r, chemin, octets: chemin ? ecrits.get(chemin) ?? null : null, ecrits };
}
const buffer = (o: Uint8Array) => o.buffer.slice(o.byteOffset, o.byteOffset + o.byteLength) as ArrayBuffer;

describe("« Export SF2 »", () => {
  it("ÉCRIT UN FICHIER QUI SE RELIT : presets, zones et échantillons à l'identique de ce que le point d'écoute joue", async () => {
    const { r, chemin, octets } = await exporter(recus, { Nom: "mes-sons" });
    expect(chemin).toBe("D:/t/mes-sons.sf2");
    // 0,58 Mo : les points sur vingt-quatre bits, un octet de plus par point qu'en seize (0,39 Mo).
    expect(r.message).toBe("mes-sons.sf2 écrit · 2 presets (64.64, 128.64) · 4 échantillons · 0,58 Mo");
    const relu = analyserSF2(buffer(octets!));
    expect(relu.nom).toBe("mes-sons");
    expect(relu.presets.map((p) => [p.banque, p.programme, p.nom])).toEqual([[64, 64, "Nappe"], [128, 64, "Kit Attic"]]);
    const joue = structureDe(recus);
    expect(relu.instruments.map((i) => i.zones.length)).toEqual(joue.instruments.map((i) => i.zones.length));
    expect(relu.echantillons.map(({ nom, debut, fin, debutBoucle, finBoucle, taux, noteOriginale, type }) => ({ nom, debut, fin, debutBoucle, finBoucle, taux, noteOriginale, type })))
      .toEqual(joue.echantillons.map(({ nom, debut, fin, debutBoucle, finBoucle, taux, noteOriginale, type }) => ({ nom, debut, fin, debutBoucle, finBoucle, taux, noteOriginale, type })));
    expect(relu.smpl).toEqual(joue.smpl);
    expect(relu.sm24).toEqual(joue.sm24);
  });

  it("CHARGÉ COMME SOUNDFONT, FAIT RENDRE AU POINT D'ÉCOUTE CE QUE LE CÂBLE LUI FAISAIT RENDRE", async () => {
    const { octets } = await exporter(recus);
    const melodie = notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 0.5 }, { note: 72, velocite: 90, debut: 0.5, fin: 1 }], 120, 0, 64, 64);
    const frappes = notesVersFichierMidi([{ note: 36, velocite: 100, debut: 0, fin: 0.1 }, { note: 38, velocite: 100, debut: 0.5, fin: 0.6 }], 120, 9);
    const parCable = [
      (await lancerFiche(ecoute, {}, { entrees: [melodie, recus] })).valeurs[0] as AudioBuffer,
      (await lancerFiche(ecoute, { Instrument: 128 * 128 + 64 }, { entrees: [frappes, recus] })).valeurs[0] as AudioBuffer,
    ];
    await chargerSF2Globale(buffer(octets!), "presets.sf2");
    const parFichier = [
      (await lancerFiche(ecoute, {}, { entrees: [melodie, null] })).valeurs[0] as AudioBuffer,
      (await lancerFiche(ecoute, { Instrument: 128 * 128 + 64 }, { entrees: [frappes, null] })).valeurs[0] as AudioBuffer,
    ];
    for (let k = 0; k < 2; k++) {
      expect(parFichier[k].length).toBe(parCable[k].length);
      for (let c = 0; c < 2; c++) expect(parFichier[k].getChannelData(c)).toEqual(parCable[k].getChannelData(c));
    }
  });

  it("AJOUTE L'EXTENSION seulement si elle manque", async () => {
    expect((await exporter(recus, { Nom: "a.SF2" })).chemin).toBe("D:/t/a.SF2");
    expect((await exporter(recus)).chemin).toBe("D:/t/presets.sf2");
  });

  it("REFUSE sans preset, sans répertoire de travail, et hors de l'application de bureau", async () => {
    const vide = await exporter({ presets: [] });
    expect([vide.r.erreur, vide.ecrits.size]).toEqual([true, 0]);
    const sansTravail = await exporter(recus, {}, "");
    expect([sansTravail.chemin, sansTravail.ecrits.size]).toEqual([null, 0]);
    delete g.window;
    const r = await exportSf2.executer(ctxDEssai([recus as never], {}, { ficheId: "export-sf2", repertoireTravail: "D:/t" }) as never) as { message?: string };
    expect(r.message).toBe("Nécessite Electron.");
  });
});

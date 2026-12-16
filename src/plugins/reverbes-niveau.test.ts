// plugins/reverbes-niveau.test.ts — Le niveau des huit réverbérations, comparé à celui de leur entrée.
//
// CE QUE CE FICHIER GARDE. Sur le même bruit stéréo déterministe, chaque réverbération, à ses
// réglages par défaut, doit garder la sonie de son entrée pendant la durée du son : la queue qui
// vient après est un son de plus, et non une baisse de niveau. À 100 % de mouillé, le mouillé seul
// doit porter l'énergie de l'entrée ; à 0 %, la sortie est l'entrée, au bit près.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { FAMILLES_EFFETS } from "./familles-palette";
import { fiches as effets } from "./effets";
import { fiches as effetsSpectraux } from "./effets-spectral";
import { fiches as velours } from "./velours";
import { fiches as fdn } from "./fdn";
import { fiches as finitions } from "./finitions";
import { fiches as montage } from "./montage";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { mesurerNiveau } from "../audio/vumetre";
import { creerAleatoire } from "../core/hasard";

const PAR_ID = new Map(
  [...effets, ...effetsSpectraux, ...velours, ...fdn, ...finitions, ...montage]
    .map((f) => [f.id, f as unknown as FicheLancable]),
);
const REVERBERATIONS = FAMILLES_EFFETS["Réverbération"];

function bruitDEssai(secondes = 2): AudioBuffer {
  const sr = 48000;
  const n = Math.round(secondes * sr);
  const b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
  for (let c = 0; c < 2; c++) {
    const alea = creerAleatoire(24680 + c);
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = 0.25 * (alea() * 2 - 1);
  }
  return b;
}

function prefixe(b: AudioBuffer, longueur: number): AudioBuffer {
  const n = Math.min(longueur, b.length);
  const out = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: n, sampleRate: b.sampleRate });
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = out.getChannelData(c), s = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = s[i];
  }
  return out;
}

function energieTotale(b: AudioBuffer): number {
  let e = 0;
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < d.length; i++) e += d[i] * d[i];
  }
  return e;
}

/** Le nom du réglage de mélange d'une fiche, ou null si elle n'en porte pas. */
function nomDuMelange(f: FicheLancable): string | null {
  return f.parametres.find((p) => p.nom === "Mix" || p.nom === "Mélange")?.nom ?? null;
}

describe("les huit réverbérations", () => {
  it("sont toutes dans la famille et lançables", () => {
    expect(REVERBERATIONS).toHaveLength(8);
    for (const id of REVERBERATIONS) expect(PAR_ID.has(id), id).toBe(true);
  });

  it("à leurs réglages par défaut, gardent la sonie de leur entrée pendant le son", async () => {
    const entree = bruitDEssai();
    const niveauEntree = mesurerNiveau(entree);
    for (const id of REVERBERATIONS) {
      const r = await lancerFiche(PAR_ID.get(id)!, {}, { entrees: [entree] });
      expect(r.levee ?? (r.erreurRendue ? r.message : null), id).toBeNull();
      const sortie = r.valeurs[0] as AudioBuffer;
      const niveau = mesurerNiveau(prefixe(sortie, entree.length));
      const ecart = niveau.lufs - niveauEntree.lufs;
      expect(Math.abs(ecart), `${id} : ${ecart.toFixed(2)} LU`).toBeLessThan(2);
      const energie = 10 * Math.log10(energieTotale(sortie) / energieTotale(entree));
      expect(Math.abs(energie), `${id} : ${energie.toFixed(3)} dB d'énergie`).toBeLessThan(0.1);
    }
  }, 120000);

  it("à 100 % de mouillé, le mouillé seul porte l'énergie de l'entrée", async () => {
    const entree = bruitDEssai();
    const eEntree = energieTotale(entree);
    for (const id of REVERBERATIONS) {
      const f = PAR_ID.get(id)!;
      const nom = nomDuMelange(f);
      const reglages = nom ? { [nom]: 100 } : { "Début": 100, "Fin": 100 };
      const r = await lancerFiche(f, reglages, { entrees: [entree] });
      expect(r.levee ?? (r.erreurRendue ? r.message : null), id).toBeNull();
      const ecartDb = 10 * Math.log10(energieTotale(r.valeurs[0] as AudioBuffer) / eEntree);
      expect(Math.abs(ecartDb), `${id} : ${ecartDb.toFixed(3)} dB`).toBeLessThan(0.1);
    }
  }, 120000);

  it("à 0 %, la sortie est l'entrée, au bit près, et rien ne reste après elle", async () => {
    const entree = bruitDEssai(1);
    for (const id of REVERBERATIONS) {
      const f = PAR_ID.get(id)!;
      const nom = nomDuMelange(f);
      const reglages = nom ? { [nom]: 0 } : { "Début": 0, "Fin": 0 };
      const r = await lancerFiche(f, reglages, { entrees: [entree] });
      expect(r.levee ?? (r.erreurRendue ? r.message : null), id).toBeNull();
      const sortie = r.valeurs[0] as AudioBuffer;
      for (let c = 0; c < entree.numberOfChannels; c++) {
        const a = entree.getChannelData(c), b = sortie.getChannelData(c);
        for (let i = 0; i < entree.length; i++) {
          if (a[i] !== b[i]) throw new Error(`${id}, canal ${c}, échantillon ${i} : ${b[i]} au lieu de ${a[i]}`);
        }
        for (let i = entree.length; i < b.length; i++) {
          if (b[i] !== 0) throw new Error(`${id}, canal ${c}, échantillon ${i} hors entrée : ${b[i]}`);
        }
      }
    }
  }, 120000);
});

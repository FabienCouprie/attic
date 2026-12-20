// audio/reverbe-de-bus.test.ts — La salle d'un rendu MIDI : l'envoi de chaque canal (CC 91), la
// réverbe commune, son étalonnage, et ce que le point d'écoute MIDI en fait.
//
// CE QUE CE FICHIER GARDE, d'après les décisions de Fabien du 2026-12-03 :
// - rien ne change tant que rien n'est envoyé, au bit près, au SoundFont comme en FM ;
// - seul le canal qui envoie entre dans la salle, et à partir de l'instant de son CC 91 ;
// - la « Réverbe » du nœud est l'envoi de départ, et un CC 91 du fichier la remplace ;
// - à 100 %, un son stationnaire ressort de la salle avec son énergie, quelle que soit la salle ;
// - la « Durée de la réverbe » se mesure sur la queue rendue.
import "node-web-audio-api/polyfill.js";
import { beforeAll, describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";
import { filtrerBande, reverbererFdn, rt60Mesure } from "./fdn";
import { BusDeReverbe, EnvoiDeCanal, optionsDeLaSalle, SALLE_PAR_DEFAUT, type Salle } from "./reverbe-de-bus";
import type { RenduCoopératif } from "./souffle-de-rendu";
import { lancerFiche, type FicheLancable } from "./lancer-fiche";
import { fiches as fichesDesSorties } from "../plugins/sorties";
import { decoderInstrumentSF2 } from "../plugins/soundfontGlobal";

const SR = 44100;
const sinus = (secondes: number) => Int16Array.from({ length: Math.round(secondes * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));
const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: sinus(1.2), taux: SR, noteOriginale: 69 }],
  [{ nom: "Sinus", zones: [[[53, 0]]] }],
  [{ nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] }],
));
beforeAll(() => {
  (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = SF2;
});

/** Un événement du fichier, en secondes : 960 ticks par seconde, à 120 à la noire et 480 par noire. */
type Ev = { s: number; canal: number; quoi: "on" | "off" | "cc"; a: number; b: number };
const note = (canal: number, debut: number, fin: number, hauteur = 69): Ev[] => [
  { s: debut, canal, quoi: "on", a: hauteur, b: 100 }, { s: fin, canal, quoi: "off", a: hauteur, b: 0 },
];
const cc = (canal: number, s: number, numero: number, valeur: number): Ev => ({ s, canal, quoi: "cc", a: numero, b: valeur });

function fichier(evts: Ev[]): Uint8Array {
  // Les contrôleurs d'abord à tick égal, puis les fins, puis les débuts.
  const rang = { cc: 0, off: 1, on: 2 } as const;
  const tries = [...evts].sort((x, y) => x.s - y.s || rang[x.quoi] - rang[y.quoi]);
  let avant = 0;
  const piste: unknown[] = tries.map((e) => {
    const tick = Math.round(e.s * 960);
    const deltaTime = tick - avant;
    avant = tick;
    if (e.quoi === "cc") return { deltaTime, type: "controller", channel: e.canal, controllerType: e.a, value: e.b };
    return { deltaTime, type: e.quoi === "on" ? "noteOn" : "noteOff", channel: e.canal, noteNumber: e.a, velocity: e.b };
  });
  piste.push({ deltaTime: 0, type: "endOfTrack", meta: true });
  return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
}

type Mode = "FM/Oscillateurs" | "SoundFont";
const MODES: Mode[] = ["FM/Oscillateurs", "SoundFont"];
const rendre = (octets: Uint8Array, mode: Mode, salle?: Salle) => rendreMidiDepuisBytes(octets, mode, 100, undefined, undefined, salle);
const salle = (s: Partial<Salle>): Salle => ({ ...SALLE_PAR_DEFAUT, ...s });

/** Ce que la salle a ajouté : le rendu avec elle moins le rendu sans elle, voie gauche. */
function retour(avec: AudioBuffer, sans: AudioBuffer): Float32Array {
  const a = avec.getChannelData(0), s = sans.getChannelData(0);
  return Float32Array.from(a, (x, i) => x - (i < s.length ? s[i] : 0));
}
const energie = (x: Float32Array, debut = 0, fin = x.length) => {
  let e = 0;
  for (let i = debut; i < Math.min(fin, x.length); i++) e += x[i] * x[i];
  return e;
};
const identiques = (a: AudioBuffer, b: AudioBuffer) =>
  a.length === b.length && [0, 1].every((c) => {
    const x = a.getChannelData(c), y = b.getChannelData(c);
    return x.every((v, i) => v === y[i]);
  });

describe("l'envoi d'un canal", () => {
  it("PART DE LA « RÉVERBE » DU NŒUD, puis suit les CC 91 du canal à leur instant", () => {
    const e = new EnvoiDeCanal(0.5, [{ instant: 1, controleur: 91, valeur: 127 }, { instant: 2, controleur: 91, valeur: 0 }]);
    expect([e.a(0), e.a(1.5), e.a(2.5)]).toEqual([0.5, 1, 0]);
    expect(e.muet).toBe(false);
  });

  it("IGNORE LES AUTRES CONTRÔLEURS, et la remise à zéro (CC 121) garde l'envoi", () => {
    const e = new EnvoiDeCanal(0, [
      { instant: 0.5, controleur: 91, valeur: 64 }, { instant: 1, controleur: 121, valeur: 0 }, { instant: 1, controleur: 7, valeur: 30 },
    ]);
    expect(e.a(2)).toBe(64 / 127);
  });

  it("EST MUET quand il n'envoie rien à aucun instant, un CC 91 nul à l'instant zéro remplaçant le départ", () => {
    expect(new EnvoiDeCanal(0).muet).toBe(true);
    expect(new EnvoiDeCanal(1, [{ instant: 0, controleur: 91, valeur: 0 }]).muet).toBe(true);
    expect(new EnvoiDeCanal(0, [{ instant: 1, controleur: 91, valeur: 0 }]).muet).toBe(true);
    expect(new EnvoiDeCanal(0, [{ instant: 1, controleur: 91, valeur: 10 }]).muet).toBe(false);
    expect(new EnvoiDeCanal(1, [{ instant: 1, controleur: 91, valeur: 0 }]).muet).toBe(false);
  });
});

describe("la salle", () => {
  it("LA TAILLE RÈGLE LES RETARDS, 23 à 79 ms à 50 %, et la durée les deux temps du réseau", () => {
    const o = (s: Partial<Salle>) => optionsDeLaSalle(salle(s), SR);
    expect([o({}).retardMin, o({}).retardMax]).toEqual([23, 79]);
    expect([o({ taille: 100 }).retardMin, o({ taille: 100 }).retardMax]).toEqual([46, 158]);
    expect([o({ taille: 0 }).retardMin, o({ taille: 0 }).retardMax]).toEqual([11.5, 39.5]);
    expect([o({ duree: 3 }).rt60Bas, o({ duree: 3 }).rt60Haut]).toEqual([3, 3 * 0.35]);
    expect([o({ duree: 50 }).rt60Bas, o({ taille: -10 }).retardMin]).toEqual([10, 11.5]);
  });

  it("À 100 %, UN BRUIT STATIONNAIRE EN RESSORT AVEC SON ÉNERGIE, quelles que soient la taille et la durée", async () => {
    const sr = 22050;
    for (const s of [{ taille: 0, duree: 0.5 }, { taille: 50, duree: 2 }, { taille: 100, duree: 4 }]) {
      const n = Math.round((4 * s.duree + 1) * sr);
      let graine = 12345;
      const bruit = Float32Array.from({ length: n }, () => {
        graine = (graine * 1103515245 + 12345) >>> 0;
        return graine / 2 ** 31 - 1;
      });
      const bus = new BusDeReverbe(salle({ reverbe: 100, ...s }), sr);
      bus.ajouter(0, bruit, bruit);
      const sortie = await bus.retourner(new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr }));
      const debut = Math.round(2 * s.duree * sr);
      for (const c of [0, 1]) {
        const db = 10 * Math.log10(energie(sortie.getChannelData(c), debut, n) / energie(bruit, debut, n));
        expect(Math.abs(db), `taille ${s.taille} %, durée ${s.duree} s, voie ${c} : ${db.toFixed(2)} dB`).toBeLessThan(0.75);
      }
    }
  });

  it("SANS RIEN D'ENVOYÉ, LE MÉLANGE REVIENT LUI-MÊME", async () => {
    const bus = new BusDeReverbe(SALLE_PAR_DEFAUT, SR);
    const x = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 10));
    bus.ajouter(0, x, x);
    const melange = new AudioBuffer({ numberOfChannels: 2, length: 1000, sampleRate: SR });
    expect(await bus.retourner(melange)).toBe(melange);
    // Et aucun ouvrier ne s'ouvre pour une salle où rien n'entre.
    const reseau = () => Promise.reject(new Error("le réseau n'avait rien à calculer"));
    expect(await bus.retourner(melange, { respirer: async () => {}, reseau })).toBe(melange);
  });

  it("LE RÉSEAU CALCULÉ HORS DU FIL REND LE MÊME SON, au bit près, queue comprise", async () => {
    // Plus de deux tranches : l'ajout du retour est coupé lui aussi. La référence est donc `retournerDans`,
    // qui calcule et ajoute d'un seul tenant, et non `retourner` sans options, coupé aux mêmes bords.
    const n = 150_000, x = Float32Array.from({ length: n }, (_, i) => Math.sin(i / 10) * Math.sin(i / 7000));
    const bus = () => {
      const b = new BusDeReverbe(salle({ reverbe: 60, duree: 1 }), SR);
      b.ajouter(0, x, x);
      return b;
    };
    let pauses = 0;
    // Ce que fait l'ouvrier : il reçoit une copie, et rend ses deux voies par `reverbererFdn`.
    const reseau: RenduCoopératif["reseau"] = async (son, options) => {
      const r = reverbererFdn(structuredClone({ gauche: son.slice(), droite: null, options }));
      return { gauche: r.aGauche, droite: r.aDroite };
    };
    const silence = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: SR });
    const horsDuFil = await bus().retourner(silence, { respirer: async () => { pauses++; }, delaiMs: 0, reseau });
    const { gauche, droite } = await bus().retournerDans({ gauche: new Float32Array(n), droite: new Float32Array(n) });
    expect(horsDuFil.length).toBe(gauche.length);
    expect(gauche.length).toBeGreaterThan(n);
    for (const [c, attendu] of [gauche, droite].entries()) {
      const obtenu = horsDuFil.getChannelData(c).slice();
      expect(Buffer.from(obtenu.buffer).equals(Buffer.from(attendu.slice().buffer))).toBe(true);
    }
    expect(pauses).toBeGreaterThanOrEqual(6);
  });
});

describe.each(MODES)("le rendu d'un MIDI, mode %s", (mode) => {
  const deux = [...note(0, 0, 0.5), ...note(1, 0.25, 0.75, 76)];

  it("SANS SALLE, OU SANS RIEN D'ENVOYÉ, LE RENDU EST CELUI D'AVANT au bit près", async () => {
    const avant = await rendre(fichier(deux), mode);
    expect(identiques(await rendre(fichier(deux), mode, SALLE_PAR_DEFAUT), avant)).toBe(true);
    // La « Réverbe » du nœud à 100 %, remplacée dès l'instant zéro par un CC 91 nul sur chaque canal.
    const coupe = fichier([...deux, cc(0, 0, 91, 0), cc(1, 0, 91, 0)]);
    expect(identiques(await rendre(coupe, mode, salle({ reverbe: 100 })), await rendre(coupe, mode))).toBe(true);
  });

  it("SEUL LE CANAL QUI ENVOIE ENTRE DANS LA SALLE : le retour de deux canaux est celui du premier seul", async () => {
    const s = salle({ duree: 1 });
    const tous = fichier([...deux, cc(0, 0, 91, 127)]);
    const premier = fichier([...note(0, 0, 0.5), cc(0, 0, 91, 127)]);
    const deTous = retour(await rendre(tous, mode, s), await rendre(tous, mode));
    const duPremier = retour(await rendre(premier, mode, s), await rendre(premier, mode));
    expect(energie(duPremier)).toBeGreaterThan(1);
    const n = Math.min(deTous.length, duPremier.length);
    let ecart = 0;
    for (let i = 0; i < n; i++) ecart = Math.max(ecart, Math.abs(deTous[i] - duPremier[i]));
    expect(ecart, `écart ${ecart.toExponential(2)}`).toBeLessThan(1e-5);
  });

  it("UN CC 91 EN COURS DE PIÈCE N'AGIT QU'À SON INSTANT", async () => {
    const f = fichier([...note(0, 0, 1), cc(0, 0.5, 91, 127)]);
    const r = retour(await rendre(f, mode, salle({ duree: 1 })), await rendre(f, mode));
    expect(energie(r, 0, Math.floor(0.5 * SR) - 2 * 64)).toBe(0);
    expect(energie(r, Math.round(0.55 * SR), Math.round(1 * SR))).toBeGreaterThan(1);
  });

  it("LA « RÉVERBE » DU NŒUD ENVOIE SEULE, et le rendu s'allonge de la queue de la salle", async () => {
    const f = fichier(note(0, 0, 0.5));
    const sans = await rendre(f, mode);
    const avec = await rendre(f, mode, salle({ reverbe: 50, duree: 1.5 }));
    expect(energie(retour(avec, sans))).toBeGreaterThan(0.1);
    expect(avec.length - sans.length).toBeGreaterThanOrEqual(Math.round(1.5 * SR * 0.9));
  });
});

describe("la durée de la réverbe, mesurée sur la queue rendue au SoundFont", () => {
  it("LE TEMPS DE LA QUEUE SUIT LA DURÉE DEMANDÉE", async () => {
    const f = fichier([...note(0, 0, 0.1), cc(0, 0, 91, 127)]);
    const sans = await rendre(f, "SoundFont");
    const mesurer = async (duree: number) => {
      const r = retour(await rendre(f, "SoundFont", salle({ duree })), sans);
      return rt60Mesure(filtrerBande(r.subarray(Math.round(0.15 * SR)), SR, 441, 8), SR);
    };
    const court = await mesurer(1), long = await mesurer(3);
    const dit = `1 s → ${court.toFixed(2)} s · 3 s → ${long.toFixed(2)} s`;
    expect(court, dit).toBeGreaterThan(0.5);
    expect(court, dit).toBeLessThan(1.3);
    expect(long / court, dit).toBeGreaterThan(2.2);
  });
});

describe("le point d'écoute MIDI", () => {
  const point = fichesDesSorties.find((f) => f.id === "point-ecoute-midi") as unknown as FicheLancable;
  const lancer = async (reglages: Record<string, number>) => {
    const midi = new File([fichier(note(0, 0, 0.5)) as BlobPart], "essai.mid", { type: "audio/midi" });
    const r = await lancerFiche(point, reglages, { entrees: [midi] });
    return r.valeurs[0] as AudioBuffer;
  };

  it("SES TROIS RÉGLAGES ARRIVENT AU RENDU, et à leurs défauts le son est celui d'avant", async () => {
    const defaut = await lancer({});
    // Le rendu d'avant : le volume du nœud, 80 %, et l'instrument que son défaut désigne.
    const { programme, banque } = decoderInstrumentSF2(-1);
    expect(identiques(defaut, await rendreMidiDepuisBytes(fichier(note(0, 0, 0.5)), "SoundFont", 80, programme, banque))).toBe(true);
    const envoi = await lancer({ Réverbe: 60 });
    expect(identiques(envoi, defaut)).toBe(false);
    expect(identiques(await lancer({ Réverbe: 60, "Taille de la salle": 90 }), envoi)).toBe(false);
    expect(identiques(await lancer({ Réverbe: 60, "Durée de la réverbe": 4 }), envoi)).toBe(false);
    expect(identiques(await lancer({ "Taille de la salle": 90, "Durée de la réverbe": 4 }), defaut)).toBe(true);
  });
});

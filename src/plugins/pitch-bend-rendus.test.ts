// plugins/pitch-bend-rendus.test.ts — Le pitch bend d'un fichier arrive-t-il au son, dans chaque
// composant qui reçoit un MIDI et rend un son ?
//
// LE MANQUE, RELEVÉ LE 2026-12-05. La lecture ignorait le pitch bend, et chaque rendu calculait sa
// hauteur sur la touche. Décision de Fabien : une transposition de 2,38 demi-tons doit arriver au son
// par le câble MIDI comme par les deux autres. La lecture prend maintenant l'écart de chaque note
// (`audio/midi-pitch-bend.ts`) ; ce garde vérifie que chaque rendu l'entend.
//
// LA MESURE EST RELATIVE. Le même fichier, une note la de deux secondes, est rendu sans bend puis avec
// un bend de 0,38 demi-ton ; le pic le plus fort du premier rendu est cherché, puis retrouvé dans le
// second. Un timbre, une octave ou un accord propre au composant tombent dans la différence : seule
// compte la montée, 37,99 cents, qu'un rendu qui joue la touche ne fait pas. Quatre composants se
// mesurent autrement, et `Cas.mesure` dit comment : leur son n'a pas de pic qui suive la hauteur, ou
// leur rendu ne tourne pas ici.
//
// LE PÉRIMÈTRE SE LIT AUX PORTS, et non dans une liste de noms : tout composant à entrée MIDI et
// sortie audio est soit éprouvé ici, soit exempté avec sa raison. Un composant neuf de cette forme
// fait échouer le dernier cas jusqu'à ce qu'on l'ait rangé.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it, vi } from "vitest";

import { picEnCents, picLePlusFort } from "../audio/pic-en-cents-essai";
import type { Banque } from "../audio/clavier-banque";
import { ctxDEssai } from "../core/contexte-essai";
import { toutesLesFiches } from "./catalogue-pret";

// CSOUND NE REND PAS SOUS NODE : son WebAssembly demande `self`. Comme `csound.test.ts`, on saisit le
// CSD au passage, et l'on lit la partition qui porte la hauteur. `vi.mock` est hissé avant les imports,
// d'où `vi.hoisted` pour la liste qu'il remplit.
const csdSaisis = vi.hoisted(() => [] as string[]);
vi.mock("../audio/csound", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("../audio/csound")>();
  return {
    ...vrai,
    rendreCsd: async (csd: string) => {
      csdSaisis.push(csd);
      return {
        audio: new AudioBuffer({ numberOfChannels: 1, length: 1000, sampleRate: 16000 }),
        erreur: null, messages: ["rendu simule"], blocs: 100, ms: 12, crete: 0.5,
      };
    },
  };
});

/** 0,38 demi-ton sous l'étendue de deux : `round(0,38 / 2 × 8192)`, soit 37,988 cents. */
const BEND = 1556;
const CENTS = (BEND / 8192) * 200;

/** Une note de deux secondes sur le canal 0, le la par défaut, précédée d'un bend de `valeur`. */
function fichier(valeur: number, touche = 69): File {
  const evts = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
    { deltaTime: 0, type: "pitchBend", channel: 0, value: valeur },
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: touche, velocity: 100 },
    { deltaTime: 1920, type: "noteOff", channel: 0, noteNumber: touche, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  const octets = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [evts] } as never));
  return new File([octets as BlobPart], "la.mid", { type: "audio/midi" });
}

/** Une banque d'une zone : un sinus de 440 Hz, racine la, sur tout le clavier. */
function banqueLa(): Banque {
  const sr = 44100, n = 2 * sr;
  const audio = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: sr });
  const d = audio.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
  return { zones: [{ racine: 69, basse: 0, haute: 127, audio }], racineSource: 69, largeur: 127, noteBasse: 0, noteHaute: 127 };
}

interface Cas {
  /** Les entrées autres que le MIDI, par rang de port. */
  autres?: Record<number, () => unknown>;
  reglages?: Record<string, string | number>;
  /** Le sens de la montée : moins un pour un composant qui réfléchit les hauteurs. */
  sens?: 1 | -1;
  /**
   * Ce qu'on mesure. `pic` : le pic le plus fort, retrouvé plus haut. `bandes` : le milieu de deux
   * bandes latérales, pour un son dont la porteuse ne s'entend pas. `demi-ton` : l'identité avec la
   * touche voisine, pour un son sans pic qui suive la hauteur. `partition` : la partition donnée à
   * Csound, dont le rendu ne tourne pas sous Node.
   */
  mesure?: "pic" | "bandes" | "demi-ton" | "partition";
  /** Où commence la seconde mesurée, en secondes ; 0,05 par défaut. */
  debut?: number;
}

/** Les composants éprouvés. Les réglages laissés à leur défaut sont ceux d'un graphe neuf. */
const EPROUVES: Record<string, Cas> = {
  "point-ecoute-midi": {}, "sortie-midi": {},
  "fm-six-operateurs": {}, "synthe-soustractif": {},
  "karplus-strong": {}, "barre-modale": {}, "vent-guide-onde": {},
  // Deux bandes d'égale amplitude, vers 423 et 457 Hz : la porteuse à 440 Hz ne s'entend pas.
  "synthese-scanning": { mesure: "bandes" }, "terrain-onde": {},
  // Une période qui varie de 15 % d'une bouffée à l'autre n'a pas de pic au centième : voix stable.
  "voyelle-fof": { reglages: { "Instabilité": 0, "Vibrato": 0 } },
  // Un indice de modulation de 32 replie les bandes au-delà de Nyquist : aucun pic ne suit la hauteur.
  "membrane-synth": {}, "metal-synth": { mesure: "demi-ton" }, "poly-synth": {}, "fm-synth": {}, "pluck-synth": {},
  "csound": { mesure: "partition" }, "csound-instrument": { mesure: "partition" },
  "csound-instruments-physiques": { mesure: "partition" },
  "clavier-apprentissage": {}, "temperament": {}, "vitesse-midi": {}, "voicings-accords": {},
  "harmonie-negative": { sens: -1 },
  // LA COPIE EST MESURÉE SEULE. Des copies du même la qui se recouvrent s'ajoutent avec une phase qui
  // dépend de la fréquence, et la somme tourne d'un segment à l'autre : le pic glissait de 31 cents au
  // lieu de 38. Une seule copie, trois secondes après l'original, se mesure après lui.
  "motif-echo-notes": { reglages: { "Répétitions": 1, "Décalage": 3 }, debut: 3.05 },
  "motif-eclaircir": {}, "motif-imposer-rythme": {}, "motif-repeter-tourner": {}, "motif-retrograde": {},
  "midi-envers": {},
  "sampler-multizones": { autres: { 1: banqueLa } },
  "sequence-sur-banque": {},
  // Sans zone, le sélecteur rend le fichier reçu tel quel : son son est celui qu'écoute sa vue.
  "selecteur-multi-zones-midi": {},
};

/** Les composants qui ne jouent pas une hauteur prise au fichier, et pourquoi. */
const EXEMPTES: Record<string, string> = {
  "batterie-synthetisee": "une batterie : le numéro de note y choisit un tambour, et aucune hauteur n'est jouée",
  "drum-synth": "une batterie, comme la précédente",
  "secoueurs": "des secousses : seuls l'instant, la nuance et la fin d'une note servent",
  "filtre-tb303": "le MIDI n'y pilote que l'enveloppe du filtre",
  "python-processor": "le fichier passe tel quel au script, bends compris, et le script décide du son",
  "julia-processor": "le fichier passe tel quel au script, comme au précédent",
  "markov-midi": "il engendre des notes neuves, dont la hauteur ne vient pas d'une note reçue",
  "serie-dodecaphonique": "il engendre une série neuve des classes de hauteurs reçues",
  "tonnetz": "le MIDI n'y sert qu'à reconnaître l'accord de départ ; les notes jouées sont neuves",
  "midi-vers-sequence": "sa sortie est une séquence, éprouvée par `audio/midi-pitch-bend.test.ts`",
  "extraire-zones-midi": "sa sortie « Audio » fait entendre la séquence extraite, et non le fichier ; l'écart de chaque note y est gardé (`audio/zones-sequence.test.ts`)",
  "sampler-midi": "il lit son échantillon dans un fichier chargé à l'inspecteur ; son rendu est `rendreAvecEchantillon`",
  "melange-soundfont": "il rend ses trois couches au SoundFont global, sans repli FM ; le pitch bend leur arrive par `rendreMidiDepuisBytes`, que `audio/midi-pitch-bend.test.ts` éprouve au SoundFont",
};

const fichesMidiAudio = () => toutesLesFiches.filter((f) =>
  f.entrees.some((p) => p.type === "midi") && f.sorties.some((p) => p.type === "audio"));

/** Le son rendu par un composant pour le fichier donné. */
async function rendre(id: string, cas: Cas, midi: File): Promise<AudioBuffer> {
  const fiche = toutesLesFiches.find((f) => f.id === id)!;
  const entrees: unknown[] = fiche.entrees.map((p, i) => (p.type === "midi" ? midi : cas.autres?.[i]?.() ?? null));
  if (id === "sequence-sur-banque") entrees[fiche.entrees.findIndex((p) => p.type !== "midi" && p.type !== "sequence")] = banqueLa();
  // UNE GRAINE FIXE, pour que les deux rendus tirent le même hasard : à zéro, un composant tire la
  // sienne à chaque exécution, et la mesure d'une voix instable passait ou non selon le tirage.
  const graines = Object.fromEntries((fiche.parametres ?? []).filter((p) => p.graine).map((p) => [p.nom, 1]));
  const r = await fiche.executer(ctxDEssai(entrees, { ...graines, ...cas.reglages }, { ficheId: id }) as never);
  const son = r.valeurs.find((v): v is AudioBuffer => v instanceof AudioBuffer);
  if (!son) throw new Error(`${id} n'a pas rendu de son : ${r.message}`);
  return son;
}

/** Une seconde d'un rendu, à partir de `debut` : par défaut la première, passé l'attaque. */
function segment(son: AudioBuffer, debut = 0.05): Float32Array {
  const sr = son.sampleRate;
  return son.getChannelData(0).slice(Math.floor(debut * sr), Math.min(son.length, Math.floor((debut + 1) * sr)));
}

/**
 * Le milieu de deux bandes latérales autour de `centre` Hz, en cents au-dessus du la. Les dix hertz
 * du centre sont écartés : c'est l'emplacement de la porteuse, qu'un tel son ne fait pas entendre.
 */
function milieuDesBandes(x: Float32Array, sr: number, centre: number): number {
  const hz = (c: number) => 440 * 2 ** (c / 1200);
  const bas = hz(picLePlusFort(x, sr, 440, centre - 40, centre - 5));
  const haut = hz(picLePlusFort(x, sr, 440, centre + 5, centre + 40));
  return 1200 * Math.log2((bas + haut) / 2 / 440);
}

/** L'écart de deux rendus, en valeur efficace rapportée à celle du second. */
function ecartRelatif(a: AudioBuffer, b: AudioBuffer): number {
  const x = a.getChannelData(0), y = b.getChannelData(0);
  let diff = 0, ref = 0;
  for (let i = 0; i < Math.min(x.length, y.length); i++) { diff += (x[i] - y[i]) ** 2; ref += y[i] ** 2; }
  return Math.sqrt(diff / ref);
}

/** Les champs d'une ligne de note de la partition saisie : `i1 début durée p4 p5 p6`. */
function ligneDeNote(csd: string): number[] {
  const ligne = csd.split("\n").find((l) => /^i\d+\s/.test(l.trim()));
  if (!ligne) throw new Error(`aucune ligne de note dans la partition :\n${csd}`);
  return ligne.trim().split(/\s+/).slice(1).map(Number);
}

const titre: Record<NonNullable<Cas["mesure"]>, string> = {
  pic: "le bend de 0,38 demi-ton fait monter le son de 37,99 cents, à moins d'un cent",
  bandes: "le bend de 0,38 demi-ton fait monter le milieu des deux bandes de 37,99 cents, à moins d'un cent",
  "demi-ton": "un bend d'un demi-ton rend le son de la touche voisine",
  partition: "la partition porte la hauteur jouée en p4, bend compris, et la touche en p6",
};

describe("le pitch bend d'un fichier arrive au son de chaque composant MIDI → audio", () => {
  it("chaque composant MIDI → audio est éprouvé ou exempté avec sa raison", () => {
    const ids = fichesMidiAudio().map((f) => f.id).sort();
    const ranges = [...Object.keys(EPROUVES), ...Object.keys(EXEMPTES)].sort();
    expect(ids).toEqual(ranges);
  });

  for (const [id, cas] of Object.entries(EPROUVES)) {
    const mesure = cas.mesure ?? "pic";
    it(`${id} : ${titre[mesure]}`, async () => {
      if (mesure === "partition") {
        await rendre(id, cas, fichier(0));
        const [, , p4Sans, , p6Sans] = ligneDeNote(csdSaisis[csdSaisis.length - 1]);
        await rendre(id, cas, fichier(BEND));
        const [, , p4, , p6] = ligneDeNote(csdSaisis[csdSaisis.length - 1]);
        expect(p4Sans).toBe(440);
        expect([p6Sans, p6]).toEqual([69, 69]);
        // p4 est écrit au millième de hertz, soit deux millièmes de cent vers 450 Hz.
        expect(Math.abs(1200 * Math.log2(p4 / 440) - CENTS), `p4 = ${p4}`).toBeLessThan(0.01);
        return;
      }
      if (mesure === "demi-ton") {
        // 4096 sous l'étendue de deux vaut exactement un demi-ton : le rendu doit être celui de la touche 70.
        const demiTon = await rendre(id, cas, fichier(4096));
        const voisine = await rendre(id, cas, fichier(0, 70));
        const sansBend = await rendre(id, cas, fichier(0));
        expect(ecartRelatif(sansBend, voisine), "la touche 69 et la touche 70 doivent différer").toBeGreaterThan(0.1);
        expect(ecartRelatif(demiTon, voisine)).toBeLessThan(1e-3);
        return;
      }
      const t0 = performance.now();
      const sonSans = await rendre(id, cas, fichier(0));
      const sonAvec = await rendre(id, cas, fichier(BEND));
      const t1 = performance.now();
      const sans = segment(sonSans, cas.debut), avec = segment(sonAvec, cas.debut), sr = sonSans.sampleRate;
      const attendu = (cas.sens ?? 1) * CENTS;
      let pic: number, monte: number;
      if (mesure === "bandes") {
        pic = milieuDesBandes(sans, sr, 440);
        monte = milieuDesBandes(avec, sr, 440 * 2 ** (attendu / 1200));
      } else {
        // Le pic le plus fort du rendu sans bend, de trois octaves sous le la à deux au-dessus.
        pic = picLePlusFort(sans, sr, 440, 55, 1760);
        monte = picEnCents(avec, sr, 440, Math.round(pic + attendu) - 10, Math.round(pic + attendu) + 10);
      }
      console.log(`[pitch bend] ${id} : ${(monte - pic).toFixed(3)} cents, rendus en ${((t1 - t0) / 1000).toFixed(2)} s, mesure en ${((performance.now() - t1) / 1000).toFixed(2)} s`);
      expect(Math.abs(monte - pic - attendu), `${id} : ${pic.toFixed(3)} cents, ${monte.toFixed(3)} avec le bend`).toBeLessThan(1);
    }, 60_000);
  }
});

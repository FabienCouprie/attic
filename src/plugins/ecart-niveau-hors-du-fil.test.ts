// plugins/ecart-niveau-hors-du-fil.test.ts — La pastille d'écart de niveau tient-elle encore le fil sur un long son ?
//
// LE GEL, relevé le 2026-12-20 dans Electron par le profileur de Chromium : le moteur demande l'écart après chaque
// nœud, et la mesure d'un son de 3 min 56 en stéréo, entrée et sortie, tenait le fil 750 ms. Un « Point d'écoute »,
// qui rend son entrée telle quelle, la payait pour un écart nul.
//
// LA RÉFÉRENCE EST `ecartNiveau`, la mesure d'un seul tenant sur le fil : l'écart rendu par l'ouvrier doit être le
// même nombre, au bit près. Le faux ouvrier reçoit une COPIE de ce qu'on lui poste, comme un vrai, et ce qu'on lui
// cède est détaché chez l'envoyeur, comme avec un vrai.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  copierCanaux, ecartAffiche, ecartNiveau, niveauDb, niveauDeCanaux, TRANCHE_DE_COPIE, type CanauxAMesurer,
} from "../audio/ecart-niveau";
import { APERCU_AUDIO, SEUIL_NIVEAU_HORS_DU_FIL } from "./apercu-domaine";

const SR = 44100;
const estTampon = (v: unknown): v is AudioBuffer => v instanceof AudioBuffer;

/** Un son stéréo dont les deux voies diffèrent, pour que chacune compte. */
function son(secondes: number, gain: number): AudioBuffer {
  const n = Math.round(secondes * SR);
  const b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: SR });
  b.copyToChannel(Float32Array.from({ length: n }, (_, i) => gain * Math.sin(i / 9) * (0.6 + 0.4 * Math.sin(i / 20000))), 0);
  b.copyToChannel(Float32Array.from({ length: n }, (_, i) => gain * 0.7 * Math.sin(i / 13)), 1);
  return b;
}

/** Les mêmes octets. */
const memes = (a: Float32Array, b: Float32Array) =>
  Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;

type Poste = { taches: number[]; tampons: CanauxAMesurer[] };
class FauxWorker extends EventTarget {
  static crees: FauxWorker[] = [];
  static cedes: ArrayBuffer[] = [];
  static echoue = false;
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor() { super(); FauxWorker.crees.push(this); }
  postMessage(m: Poste, cede: ArrayBuffer[] = []) {
    FauxWorker.cedes = cede;
    const recu = structuredClone(m, { transfer: cede });
    setTimeout(() => this.onmessage?.({
      data: FauxWorker.echoue
        ? { type: "error", msg: "ouvrier mort" }
        : { type: "done", taches: recu.taches, resultats: [recu.tampons.map(niveauDeCanaux)] },
    } as MessageEvent), 1);
  }
  terminate() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  FauxWorker.crees = [];
  FauxWorker.cedes = [];
  FauxWorker.echoue = false;
});

describe("le court-circuit d'un tampon rendu tel quel", () => {
  it("N'EST PAS MESURÉ, et l'écart vaut zéro, même pour un silence", () => {
    const x = son(1, 0.5), silence = son(1, 0);
    const mesurer = vi.fn(() => [0, 0]);
    expect(ecartAffiche([x], [x], estTampon, mesurer)).toBe(0);
    expect(ecartAffiche([x, null], [x, x], estTampon, mesurer)).toBe(0);
    expect(ecartAffiche([silence], [silence], estTampon, mesurer)).toBe(0);
    expect(mesurer).not.toHaveBeenCalled();
  });

  it("UNE SORTIE QUI EST L'UNE DE PLUSIEURS ENTRÉES se mesure, et rend l'écart d'avant", () => {
    const fort = son(1, 0.8), faible = son(1, 0.1);
    const e = ecartAffiche([fort], [fort, faible], estTampon, (t) => t.map(niveauDb));
    expect(e).toBe(ecartNiveau([fort], [fort, faible], estTampon)!.ecart);
    expect(e).toBeGreaterThan(10);
  });
});

describe("le niveau mesuré sur des canaux reçus", () => {
  it("UN SON PLUS COURT QUE LA FENÊTRE DE LA NORME compte ses deux voies dans son niveau efficace", () => {
    const court = son(0.2, 0.5);
    let somme = 0;
    for (const c of [0, 1]) for (const v of court.getChannelData(c)) somme += v * v;
    expect(niveauDb(court)).toBe(20 * Math.log10(Math.sqrt(somme / (2 * court.length))));
  });
});

describe("la copie des canaux qu'on cède à l'ouvrier", () => {
  it("EST FIDÈLE AU BIT PRÈS, et rend la main après chaque tranche", async () => {
    const t = son(7, 0.5);
    let tours = 0;
    const [copie] = await copierCanaux([t], { tour: async () => { tours++; } });
    expect(tours).toBe(2 * Math.ceil(t.length / TRANCHE_DE_COPIE));
    expect(tours).toBeGreaterThan(2);
    expect(copie.sampleRate).toBe(SR);
    expect(copie.canaux).toHaveLength(2);
    for (const c of [0, 1]) expect(memes(copie.canaux[c], t.getChannelData(c)), `voie ${c}`).toBe(true);
  });
});

describe("la mesure d'un long son", () => {
  // Entrée et sortie, deux voies chacune : sept secondes passent le seuil, une seconde reste dessous.
  const LONG = 7, COURT = 1;

  it("LE SEUIL EST PASSÉ PAR LE LONG SON, et non par le court", () => {
    expect(4 * LONG * SR).toBeGreaterThanOrEqual(SEUIL_NIVEAU_HORS_DU_FIL);
    expect(4 * COURT * SR).toBeLessThan(SEUIL_NIVEAU_HORS_DU_FIL);
  });

  it("PART DANS UN OUVRIER, et rend l'écart de la mesure sur le fil, au bit près", async () => {
    vi.stubGlobal("Worker", FauxWorker);
    const entree = son(LONG, 0.8), sortie = son(LONG, 0.2);
    const r = APERCU_AUDIO.ecartNiveau([sortie], [entree]);
    expect(r).toBeInstanceOf(Promise);
    const recu = await r;
    expect(FauxWorker.crees).toHaveLength(1);
    const attendu = ecartNiveau([sortie], [entree], estTampon)!.ecart;
    expect(attendu).toBeLessThan(-10);
    expect(recu).toBe(attendu);
  });

  it("CE SONT DES COPIES QUI SONT CÉDÉES : l'entrée et la sortie du nœud gardent leurs échantillons", async () => {
    vi.stubGlobal("Worker", FauxWorker);
    const entree = son(LONG, 0.8), sortie = son(LONG, 0.2);
    const avant = [entree, sortie].map((t) => [0, 1].map((c) => t.getChannelData(c).slice()));
    await APERCU_AUDIO.ecartNiveau([sortie], [entree]);
    // Quatre voies cédées, donc détachées chez l'envoyeur : rien n'a été copié par l'envoi.
    expect(FauxWorker.cedes).toHaveLength(4);
    expect(FauxWorker.cedes.map((b) => b.byteLength)).toEqual([0, 0, 0, 0]);
    [entree, sortie].forEach((t, k) => {
      for (const c of [0, 1]) expect(memes(t.getChannelData(c), avant[k][c]), `tampon ${k}, voie ${c}`).toBe(true);
    });
  });

  it("SOUS LE SEUIL, SE FAIT SUR LE FIL et répond sur-le-champ, sans ouvrier à lancer", () => {
    vi.stubGlobal("Worker", FauxWorker);
    const entree = son(COURT, 0.8), sortie = son(COURT, 0.2);
    expect(APERCU_AUDIO.ecartNiveau([sortie], [entree])).toBe(ecartNiveau([sortie], [entree], estTampon)!.ecart);
    expect(FauxWorker.crees).toHaveLength(0);
  });

  it("UN LONG SON RENDU TEL QUEL ne lance aucun ouvrier", () => {
    vi.stubGlobal("Worker", FauxWorker);
    const x = son(LONG, 0.5);
    expect(APERCU_AUDIO.ecartNiveau([x], [x])).toBe(0);
    expect(FauxWorker.crees).toHaveLength(0);
  });

  it("UN OUVRIER QUI ÉCHOUE ne fait pas échouer la passe : la pastille ne dit rien", async () => {
    vi.stubGlobal("Worker", FauxWorker);
    FauxWorker.echoue = true;
    const entree = son(LONG, 0.8), sortie = son(LONG, 0.2);
    expect(await APERCU_AUDIO.ecartNiveau([sortie], [entree])).toBeUndefined();
  });
});

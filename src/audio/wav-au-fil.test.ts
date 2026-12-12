// audio/wav-au-fil.test.ts — Un WAV écrit morceau par morceau rend le même fichier qu'un seul bloc.
//
// LES OPÉRATIONS SONT REJOUÉES DANS UN TABLEAU, comme le pont les exécuterait sur le disque : créer
// remplace tout, ajouter allonge, réécrire remplace des octets déjà là sans jamais allonger.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { bufferVersWavBlob, type ProfondeurExport } from "./io";
import { fusionnerPistes } from "./effets-montage";
import { creerCompilationWav, enteteWav, OCTETS_MAX_WAV, tailleEntete, type OperationAuFil } from "./wav-au-fil";

const SR = 44100;

/** Un morceau dont chaque canal porte un sinus à lui, pour qu'un canal mal rangé se voie. */
function morceau(trames: number, canaux: number, graine: number): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: canaux, length: trames, sampleRate: SR });
  for (let c = 0; c < canaux; c++) {
    const v = b.getChannelData(c);
    const f = 110 * (graine + 1) * (c + 1);
    for (let i = 0; i < trames; i++) v[i] = 0.6 * Math.sin((2 * Math.PI * f * i) / SR + graine);
  }
  return b;
}

const voies = (b: AudioBuffer) => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));

/** Les morceaux bout à bout, en un seul tampon : la référence d'un seul bloc. */
function boutABout(morceaux: AudioBuffer[]): AudioBuffer {
  const n = morceaux.reduce((s, m) => s + m.length, 0);
  const out = new AudioBuffer({ numberOfChannels: morceaux[0].numberOfChannels, length: n, sampleRate: SR });
  let pos = 0;
  for (const m of morceaux) {
    for (let c = 0; c < m.numberOfChannels; c++) out.copyToChannel(m.getChannelData(c), c, pos);
    pos += m.length;
  }
  return out;
}

/** Rejoue les opérations sur un fichier en mémoire. Réécrire hors du fichier est une faute. */
function appliquer(fichier: Uint8Array, ops: readonly OperationAuFil[]): Uint8Array {
  let f = fichier;
  for (const op of ops) {
    if (op.genre === "creer") f = op.octets.slice();
    else if (op.genre === "ajouter") {
      const g = new Uint8Array(f.length + op.octets.length);
      g.set(f); g.set(op.octets, f.length); f = g;
    } else {
      expect(op.position + op.octets.length, "une réécriture ne dépasse pas la fin du fichier").toBeLessThanOrEqual(f.length);
      f.set(op.octets, op.position);
    }
  }
  return f;
}

/** Les morceaux joints un à un, et le fichier qu'ils laissent. */
function compiler(morceaux: AudioBuffer[], bits: ProfondeurExport, chevauchement = 0, tranche?: number): Uint8Array {
  const comp = creerCompilationWav({ canaux: morceaux[0].numberOfChannels, frequence: SR, bits }, { tranche });
  let f: Uint8Array = new Uint8Array(0);
  for (const m of morceaux) {
    const ops = comp.joindre(voies(m), chevauchement);
    if (!Array.isArray(ops)) throw new Error("refus inattendu");
    f = appliquer(f, ops);
  }
  return f;
}

/** Les échantillons d'un WAV en virgule flottante écrit par ce module, canal par canal. */
function lireFlottants(f: Uint8Array, canaux: number): Float32Array[] {
  const vue = new DataView(f.buffer, f.byteOffset, f.byteLength);
  const debut = tailleEntete({ canaux, frequence: SR, bits: 32 });
  const n = (f.length - debut) / (4 * canaux);
  const out = Array.from({ length: canaux }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < canaux; c++) out[c][i] = vue.getFloat32(debut + (i * canaux + c) * 4, true);
  return out;
}

describe("le WAV écrit au fil", () => {
  it("SANS CHEVAUCHEMENT, LES OCTETS SONT CEUX D'UN SEUL BLOC, à 16, 24 et 32 bits, découpe comprise", async () => {
    const morceaux = [morceau(1000, 2, 0), morceau(337, 2, 1), morceau(2048, 2, 2), morceau(1, 2, 3)];
    for (const bits of [16, 24, 32] as ProfondeurExport[]) {
      const attendu = new Uint8Array(await bufferVersWavBlob(boutABout(morceaux), undefined, false, { bits }).arrayBuffer());
      // Une tranche de 100 trames : chaque morceau est converti en plusieurs ajouts, et rien n'y paraît.
      const obtenu = compiler(morceaux, bits, 0, 100);
      expect(obtenu.length, `${bits} bits`).toBe(attendu.length);
      expect(Buffer.compare(Buffer.from(obtenu), Buffer.from(attendu)), `${bits} bits : octets différents`).toBe(0);
    }
  });

  it("au-delà de deux canaux, l'en-tête étendu et le masque sont ceux d'un seul bloc", async () => {
    const morceaux = [morceau(500, 6, 0), morceau(700, 6, 1)];
    const attendu = new Uint8Array(await bufferVersWavBlob(boutABout(morceaux), undefined, false, { bits: 24 }).arrayBuffer());
    expect(Buffer.compare(Buffer.from(compiler(morceaux, 24)), Buffer.from(attendu))).toBe(0);
    // Le masque se donne au format, et l'en-tête le porte à l'octet 40.
    const e = enteteWav({ canaux: 6, frequence: SR, bits: 24, masque: 0x3f }, 10);
    expect(new DataView(e.buffer).getUint32(40, true)).toBe(0x3f);
  });

  it("APRÈS CHAQUE MORCEAU, LE FICHIER EST UN WAV COMPLET : les deux tailles de l'en-tête disent ce qu'il contient", () => {
    const comp = creerCompilationWav({ canaux: 1, frequence: SR, bits: 24 });
    let f: Uint8Array = new Uint8Array(0);
    // Un mono 24 bits de longueur impaire : des données de taille impaire, sans octet de bourrage
    // puisque rien ne les suit.
    for (const n of [101, 7, 250]) {
      f = appliquer(f, comp.joindre(voies(morceau(n, 1, n)), 0) as OperationAuFil[]);
      const vue = new DataView(f.buffer, f.byteOffset, f.byteLength);
      expect(vue.getUint32(4, true), "taille RIFF").toBe(f.length - 8);
      expect(vue.getUint32(40, true), "taille des données").toBe(f.length - 44);
      expect(vue.getUint32(40, true)).toBe(comp.trames * 3);
    }
    expect(comp.trames).toBe(358);
  });

  it("AVEC UN CHEVAUCHEMENT, LE RACCORD EST CELUI DE « fusionnerPistes », replié sur trois morceaux", async () => {
    // Le dernier morceau est plus court que le chevauchement : il est ramené à lui, comme dans la jointure.
    const morceaux = [morceau(3000, 2, 0), morceau(2500, 2, 1), morceau(400, 2, 2), morceau(1800, 2, 3)];
    const chev = 600;
    let reference = morceaux[0];
    for (const m of morceaux.slice(1)) reference = await fusionnerPistes(reference, m, chev / SR);
    const obtenu = lireFlottants(compiler(morceaux, 32, chev, 128), 2);
    expect(obtenu[0].length).toBe(reference.length);
    let ecart = 0;
    for (let c = 0; c < 2; c++) {
      const r = reference.getChannelData(c);
      for (let i = 0; i < r.length; i++) ecart = Math.max(ecart, Math.abs(r[i] - obtenu[c][i]));
    }
    expect(ecart, `écart maximal ${ecart}`).toBeLessThan(1e-4);
  });

  it("le chevauchement est ramené à ce qui est déjà écrit au premier raccord", () => {
    const comp = creerCompilationWav({ canaux: 1, frequence: SR, bits: 32 });
    comp.joindre(voies(morceau(100, 1, 0)), 0);
    // Rien n'a été gardé pour un raccord : le premier morceau a été joint sans chevauchement demandé.
    const ops = comp.joindre(voies(morceau(300, 1, 1)), 50) as OperationAuFil[];
    expect(ops.some((o) => o.genre === "reecrire" && o.position > 0)).toBe(false);
    expect(comp.trames).toBe(400);
  });

  it("LE FICHIER QUI DÉPASSERAIT LA TAILLE D'UN WAV EST REFUSÉ, et rien n'est écrit de ce morceau", () => {
    const f = { canaux: 2, frequence: SR, bits: 24 as const };
    const plafond = tailleEntete(f) + 6 * 1000;
    const comp = creerCompilationWav(f, { plafond });
    expect(Array.isArray(comp.joindre(voies(morceau(600, 2, 0)), 0))).toBe(true);
    expect(comp.joindre(voies(morceau(401, 2, 1)), 0)).toEqual({ refus: "taille" });
    expect(comp.trames, "le refus ne compte rien").toBe(600);
    expect(Array.isArray(comp.joindre(voies(morceau(400, 2, 2)), 0))).toBe(true);
    expect(comp.trames).toBe(1000);
    expect(OCTETS_MAX_WAV).toBe(2 ** 32 - 1);
  });

  it("un morceau dont le nombre de voies n'est pas celui du fichier est une faute de l'appelant", () => {
    const comp = creerCompilationWav({ canaux: 2, frequence: SR, bits: 16 });
    expect(() => comp.joindre(voies(morceau(10, 1, 0)), 0)).toThrow(/1 voies pour un fichier à 2 canaux/);
  });
});

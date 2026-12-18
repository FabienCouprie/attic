// plugins/lot-un-fichier.test.ts — La fin qui rassemble un lot en un fichier, passe après passe.
//
// LE PONT EST SIMULÉ EN MÉMOIRE, avec les règles des deux canaux réels : créer remplace, ajouter
// exige un fichier qui existe, réécrire n'allonge pas. Le lot aussi : chaque cas publie les passes
// une à une, comme le pilote, avec la même table d'états d'un bout à l'autre.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { bufferVersWavBlob } from "../audio/io";
import { dureeLisible, joindreAuFichierUnique, type DemandeUnFichier, type PontAuFil } from "./lot-un-fichier";
import type { LotCourant } from "./lotGlobal";

function sinus(trames: number, canaux: number, frequence: number, hauteur: number): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: canaux, length: trames, sampleRate: frequence });
  for (let c = 0; c < canaux; c++) {
    const v = b.getChannelData(c);
    for (let i = 0; i < trames; i++) v[i] = 0.5 * Math.sin((2 * Math.PI * hauteur * (c + 1) * i) / frequence);
  }
  return b;
}

/** Le fichier de travail d'une cible, comme le principal le nomme (`electron/lots-en-cours.cjs`). */
const travailDe = (c: string) => c.replace(/\.wav$/i, ".attic-lot.wav");

/** Un disque en mémoire, et le pont qui l'écrit avec les règles des canaux réels. */
function disque(deja: string[] = []) {
  const fichiers = new Map<string, Uint8Array>(deja.map((c) => [c, new Uint8Array([1])]));
  const refuser = new Set<string>();
  // LES LOTS DU PRINCIPAL : il choisit le nom de travail, compte les passes, et renomme à la clôture.
  const lots = new Map<string, { cible: string; travail: string; total: number; passes: number }>();
  const clotures: string[] = [];
  const api: PontAuFil = {
    ouvrirLot: async (cible, total) => {
      if (refuser.has("ouvrir")) return null;
      const id = `lot${lots.size + clotures.length + 1}`;
      lots.set(id, { cible, travail: travailDe(cible), total, passes: 0 });
      return { id, travail: travailDe(cible) };
    },
    avancerLot: async (id, passes) => { const l = lots.get(id); if (l) l.passes = passes; return !!l; },
    cloreLot: async (id, achever) => {
      const l = lots.get(id);
      if (!l) return null;
      lots.delete(id);
      const etat = !fichiers.has(l.travail) ? "vide" : !achever ? "arrete" : refuser.has("renommer") ? "tenu" : "acheve";
      if (etat === "acheve") { fichiers.set(l.cible, fichiers.get(l.travail)!); fichiers.delete(l.travail); }
      clotures.push(`${id} ${etat}`);
      return { etat };
    },
    ecrireFichier: async (c, o) => { if (refuser.has("creer")) return null; fichiers.set(c, o.slice()); return c; },
    ajouterAuFichier: async (c, o) => {
      const f = fichiers.get(c);
      if (!f || refuser.has("ajouter")) return null;
      const g = new Uint8Array(f.length + o.length); g.set(f); g.set(o, f.length); fichiers.set(c, g);
      return c;
    },
    reecrireDansFichier: async (c, p, o) => {
      const f = fichiers.get(c);
      if (!f || p + o.length > f.length) return null;
      f.set(o, p);
      return c;
    },
    lireDossier: async (d) => [...fichiers.keys()].filter((c) => c.startsWith(d)).map((c) => ({ nom: c.slice(d.length + 1) })),
  };
  return { fichiers, refuser, api, lots, clotures };
}

const SOURCES = ["un.wav", "deux.wav", "trois.wav", "quatre.wav"].map((nom) => ({ nom, chemin: `C:\\entree\\${nom}` }));

/** Un lot de quatre fichiers, et de quoi y jouer une passe. */
function lot() {
  const etat: LotCourant = { debutId: "d", index: 0, fichiers: SOURCES, journal: [], nomsEcrits: [], etatsDesFins: new Map(), aLaFin: new Map() };
  /** La sortie du lot, comme le pilote la fait : chaque fin clôt ce qu'elle a ouvert. */
  const sortir = async (auBout: boolean) => { for (const clore of etat.aLaFin.values()) await clore(auBout); };
  const passe = (index: number, audio: unknown, api: Partial<PontAuFil> | undefined, autre: Partial<DemandeUnFichier> = {}) => {
    etat.index = index;
    return joindreAuFichierUnique({
      lot: etat, noeudId: "f", audio, echecEnAmont: false, dossier: "C:\\sortie", nom: "compilation", ecraser: false,
      chevauchement: 0, bits: 24, en: false, api, ...autre,
    });
  };
  return { etat, passe, sortir };
}

function boutABout(morceaux: AudioBuffer[]): AudioBuffer {
  const n = morceaux.reduce((s, m) => s + m.length, 0);
  const out = new AudioBuffer({ numberOfChannels: morceaux[0].numberOfChannels, length: n, sampleRate: morceaux[0].sampleRate });
  let pos = 0;
  for (const m of morceaux) {
    for (let c = 0; c < m.numberOfChannels; c++) out.copyToChannel(m.getChannelData(c), c, pos);
    pos += m.length;
  }
  return out;
}

const CHEMIN = "C:\\sortie\\compilation.wav";
const TRAVAIL = "C:\\sortie\\compilation.attic-lot.wav";

describe("la fin de boucle collection qui écrit un seul fichier", () => {
  it("TROIS PASSES DONNENT LE FICHIER D'UN SEUL BLOC, à l'octet près, et le journal les nomme", async () => {
    const { api, fichiers } = disque();
    const { passe } = lot();
    const morceaux = [sinus(4410, 2, 44100, 220), sinus(3001, 2, 44100, 330), sinus(5000, 2, 44100, 440)];
    let r = await passe(0, morceaux[0], api);
    r = await passe(1, morceaux[1], api);
    r = await passe(2, morceaux[2], api);
    const attendu = new Uint8Array(await bufferVersWavBlob(boutABout(morceaux), undefined, false, { bits: 24 }).arrayBuffer());
    // EN COURS DE LOT, tout est dans le fichier de travail, et la cible n'existe pas encore.
    expect(Buffer.compare(Buffer.from(fichiers.get(TRAVAIL)!), Buffer.from(attendu))).toBe(0);
    expect(fichiers.has(CHEMIN)).toBe(false);
    const journal = r.valeurs[0]!.split("\n");
    expect(journal[0]).toBe(`  → ${CHEMIN}`);
    expect(journal[1]).toBe("    écrit sous compilation.attic-lot.wav jusqu'à la fin du lot");
    expect(journal.slice(2).map((l) => l.trim().split(/\s+/)[1])).toEqual(["un.wav", "deux.wav", "trois.wav"]);
    expect(r.message).toBe(`3/4 · compilation.attic-lot.wav\n${dureeLisible(12411 / 44100)}`);
  });

  it("LA DERNIÈRE PASSE DONNE SON NOM AU FICHIER, et le principal a compté chaque passe", async () => {
    const { api, fichiers, lots, clotures } = disque();
    const { passe } = lot();
    for (let i = 0; i < 3; i++) await passe(i, sinus(100, 1, 44100, 220), api);
    expect([...lots.values()][0]).toMatchObject({ cible: CHEMIN, travail: TRAVAIL, total: 4, passes: 3 });
    const r = await passe(3, sinus(100, 1, 44100, 330), api);
    expect(clotures).toEqual(["lot1 acheve"]);
    expect([...fichiers.keys()]).toEqual([CHEMIN]);
    expect(new DataView(fichiers.get(CHEMIN)!.buffer).getUint32(40, true)).toBe(400 * 3);
    expect(r.message).toBe(`4/4 · compilation.wav\n${dureeLisible(400 / 44100)}`);
  });

  it("UN LOT ARRÊTÉ GARDE LE NOM DE TRAVAIL, et la cible d'avant reste intacte", async () => {
    const { api, fichiers, clotures } = disque([CHEMIN]);
    const { passe, sortir } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api, { ecraser: true });
    await passe(1, sinus(100, 1, 44100, 220), api, { ecraser: true });
    await sortir(false);
    expect(clotures).toEqual(["lot1 arrete"]);
    expect([...fichiers.get(CHEMIN)!]).toEqual([1]);
    expect(fichiers.get(TRAVAIL)!.length).toBe(44 + 600);
  });

  it("UNE DERNIÈRE PASSE QUI N'ATTEINT PAS LA FIN : la sortie du lot, allé au bout, donne le nom", async () => {
    const { api, fichiers, clotures } = disque();
    const { passe, sortir } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    await passe(1, sinus(100, 1, 44100, 220), api);
    await sortir(true);
    expect(clotures).toEqual(["lot1 acheve"]);
    expect([...fichiers.keys()]).toEqual([CHEMIN]);
  });

  it("UN RENOMMAGE REFUSÉ LAISSE LE NOM DE TRAVAIL, et le journal du nœud dit où est le résultat", async () => {
    const { api, fichiers, refuser } = disque([CHEMIN]);
    const { passe } = lot();
    refuser.add("renommer");
    for (let i = 0; i < 3; i++) await passe(i, sinus(100, 1, 44100, 220), api, { ecraser: true });
    const r = await passe(3, sinus(100, 1, 44100, 220), api, { ecraser: true });
    expect([...fichiers.get(CHEMIN)!]).toEqual([1]);
    expect(fichiers.has(TRAVAIL)).toBe(true);
    const dit = "le résultat n'a pas pu prendre le nom compilation.wav (ouvert dans un autre programme ?) : il reste dans compilation.attic-lot.wav";
    expect(r.message).toBe(`4/4 · compilation.attic-lot.wav\n${dureeLisible(400 / 44100)}\n${dit}`);
    expect(r.valeurs[0]!.split("\n").at(-1)).toBe(`  ${dit}`);
  });

  it("UN FICHIER ARRÊTÉ EN ROUTE NE PREND PAS SON NOM, même à la dernière passe", async () => {
    const { api, fichiers, refuser, clotures } = disque();
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    refuser.add("ajouter");
    await passe(1, sinus(100, 1, 44100, 220), api);
    refuser.delete("ajouter");
    await passe(2, sinus(100, 1, 44100, 220), api);
    const r = await passe(3, sinus(100, 1, 44100, 220), api, { en: true });
    expect(clotures).toEqual(["lot1 arrete"]);
    expect(fichiers.has(CHEMIN)).toBe(false);
    expect(r.message).toContain("the file is not finished: what was written stays in compilation.attic-lot.wav; compilation.wav was not touched");
  });

  it("UN LOT QUE LE PRINCIPAL REFUSE D'OUVRIR n'écrit rien, et le dit", async () => {
    const { api, fichiers, refuser } = disque();
    const { passe } = lot();
    refuser.add("ouvrir");
    const r = await passe(0, sinus(100, 1, 44100, 220), api);
    expect(fichiers.size).toBe(0);
    expect(r.message).toContain(CHEMIN);
  });

  it("LE PREMIER FIXE LE FORMAT : un mono à 48 kHz est porté à la stéréo à 44,1 kHz, et le journal le dit", async () => {
    const { api, fichiers } = disque();
    const { passe } = lot();
    await passe(0, sinus(4410, 2, 44100, 220), api);
    const r = await passe(1, sinus(4800, 1, 48000, 330), api);
    const f = fichiers.get(TRAVAIL)!;
    const vue = new DataView(f.buffer);
    expect(vue.getUint16(22, true), "canaux").toBe(2);
    expect(vue.getUint32(24, true), "fréquence").toBe(44100);
    expect(vue.getUint32(40, true), "données").toBe((4410 + 4410) * 6);
    expect(r.valeurs[0]).toContain("converti depuis 48000 Hz, 1 canal");
  });

  it("UNE PASSE QUI N'EST PAS ARRIVÉE ICI EST NOMMÉE À LA SUIVANTE, et rien d'elle n'est écrit", async () => {
    const { api, fichiers } = disque();
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    const r = await passe(2, sinus(100, 1, 44100, 330), api);
    expect(r.valeurs[0]).toMatch(/2\/4 {2}deux\.wav {2}— non joint : la passe a échoué en amont/);
    expect(new DataView(fichiers.get(TRAVAIL)!.buffer).getUint32(40, true)).toBe(200 * 3);
  });

  it("UNE PASSE EN ÉCHEC EN AMONT SE NOMME À SON RANG, la dernière comprise, et le journal reste entier", async () => {
    const { api, fichiers } = disque();
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    let r = await passe(1, null, api, { echecEnAmont: true });
    expect(r.message).toBe("2/4\nnon joint : la passe a échoué en amont");
    await passe(2, sinus(100, 1, 44100, 330), api);
    // LA DERNIÈRE PASSE ÉCHOUE : la fin tourne quand même, et rend le journal de tout le lot.
    r = await passe(3, null, api, { echecEnAmont: true, en: true });
    const lignes = r.valeurs[0]!.split("\n").slice(2).map((l) => l.trim());
    expect(lignes).toHaveLength(4);
    expect(lignes[1]).toMatch(/^2\/4 {2}deux\.wav {2}— non joint : la passe a échoué en amont$/);
    expect(lignes[3]).toMatch(/^4\/4 {2}quatre\.wav {2}— not joined: the pass failed upstream$/);
    // Rien de ces deux passes n'est écrit : deux morceaux de cent trames, en mono 24 bits. Le lot est
    // allé au bout : le fichier a pris son nom.
    expect(new DataView(fichiers.get(CHEMIN)!.buffer).getUint32(40, true)).toBe(200 * 3);
  });

  it("UNE PASSE REJOUÉE NE SE JOINT PAS DEUX FOIS", async () => {
    const { api, fichiers } = disque();
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    const r = await passe(0, sinus(100, 1, 44100, 220), api);
    expect(r.message).toContain("passe déjà jointe");
    expect(fichiers.get(TRAVAIL)!.length).toBe(44 + 300);
  });

  it("UN FICHIER DÉJÀ LÀ : « Signaler une erreur » le laisse intact et ne joint rien, à aucune passe", async () => {
    const { api, fichiers } = disque([CHEMIN]);
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    const r = await passe(1, sinus(100, 1, 44100, 330), api);
    expect([...fichiers.get(CHEMIN)!]).toEqual([1]);
    expect(r.valeurs[0]!.match(/déjà dans le dossier de sortie : compilation\.wav/g)).toHaveLength(2);
  });

  it("ET « Écraser » LE GARDE INTACT JUSQU'À LA FIN DU LOT, puis le remplace", async () => {
    const { api, fichiers } = disque([CHEMIN]);
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api, { ecraser: true });
    expect([...fichiers.get(CHEMIN)!]).toEqual([1]);
    for (let i = 1; i < 4; i++) await passe(i, sinus(100, 1, 44100, 220), api, { ecraser: true });
    expect(fichiers.get(CHEMIN)!.length).toBe(44 + 1200);
  });

  it("UNE ÉCRITURE REFUSÉE ARRÊTE LE FICHIER, qui garde l'en-tête de ce qui était joint", async () => {
    const { api, fichiers, refuser } = disque();
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    refuser.add("ajouter");
    let r = await passe(1, sinus(100, 1, 44100, 330), api);
    refuser.delete("ajouter");
    r = await passe(2, sinus(100, 1, 44100, 440), api);
    const f = fichiers.get(TRAVAIL)!;
    expect(f.length).toBe(44 + 300);
    expect(new DataView(f.buffer).getUint32(40, true)).toBe(300);
    // La passe refusée et la suivante disent la même raison : plus rien ne se joint.
    expect(r.valeurs[0]!.match(/compilation\.attic-lot\.wav/g)!.length).toBeGreaterThanOrEqual(3);
    expect(r.message).toContain(TRAVAIL);
  });

  it("LE DOSSIER D'ENTRÉE EST REFUSÉ, le nom est assaini, et l'extension ne se double pas", async () => {
    const { api, fichiers } = disque();
    const { passe } = lot();
    const r = await passe(0, sinus(100, 1, 44100, 220), api, { dossier: "C:\\entree\\" });
    expect(r.message).toContain("le dossier de sortie est celui d'entrée");
    expect(fichiers.size).toBe(0);
    const autre = lot();
    await autre.passe(0, sinus(100, 1, 44100, 220), api, { nom: "..\\Concert: 12.03.WAV" });
    expect([...fichiers.keys()]).toEqual(["C:\\sortie\\..Concert 12.03.attic-lot.wav"]);
  });

  it("sans lot, sans Electron, ou sans rien sur l'entrée, il le dit", async () => {
    const { api } = disque();
    const hors = await joindreAuFichierUnique({
      lot: null, noeudId: "f", audio: null, echecEnAmont: false, dossier: "C:\\sortie", nom: "x", ecraser: false, chevauchement: 0, bits: 24, en: false, api,
    });
    expect(hors.message).toBe("Aucun lot en cours.");
    expect((await lot().passe(0, sinus(10, 1, 44100, 220), undefined)).message).toContain("Electron requis");
    expect((await lot().passe(0, null, api)).message).toContain("rien sur l'entrée");
    expect((await lot().passe(0, null, api, { en: true })).message).toContain("nothing on the input");
  });

  it("deux fins dans un même lot écrivent deux fichiers distincts", async () => {
    const { api, fichiers } = disque();
    const { passe } = lot();
    await passe(0, sinus(100, 1, 44100, 220), api);
    await passe(0, sinus(100, 1, 44100, 220), api, { noeudId: "g", nom: "autre" });
    expect([...fichiers.keys()].sort()).toEqual(["C:\\sortie\\autre.attic-lot.wav", TRAVAIL]);
  });

  it("la durée se lit en minutes, et en heures au-delà", () => {
    expect(dureeLisible(5.04)).toBe("0:05.0");
    expect(dureeLisible(185.26)).toBe("3:05.3");
    expect(dureeLisible(5400)).toBe("1:30:00.0");
  });
});

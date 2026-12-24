// ui/captures-en-cours.test.ts — Une prise vit hors du panneau, une par nœud, et se rend quoi qu'il arrive (D21-C).
import { afterEach, describe, expect, it } from "vitest";
import {
  abandonnerLesCapturesParties, arreterLesCaptures, captureDuNoeud, commencerCaptureMidi, commencerCaptureSon,
  TRANCHE_MS, versionDesCaptures, type NoteCapturee,
} from "./captures-en-cours";
import type { EcrivainDePrise } from "./prise-au-fil";

/** Un enregistreur du navigateur : il rend un morceau à la demande, et le dernier à l'arrêt. */
class FauxEnregistreur {
  static tous: FauxEnregistreur[] = [];
  state: "inactive" | "recording" = "inactive";
  tranche: number | undefined;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() { FauxEnregistreur.tous.push(this); }
  start(tranche?: number) { this.state = "recording"; this.tranche = tranche; }
  rendre(...v: number[]) { this.ondataavailable?.({ data: new Blob([new Uint8Array(v)]) }); }
  /** S'arrête de lui-même, comme quand le micro est débranché. */
  lacher() { this.state = "inactive"; this.onstop?.(); }
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    setTimeout(() => { this.rendre(9); this.onstop?.(); }, 0);
  }
}

function flux() {
  const piste = { readyState: "live", stop() { piste.readyState = "ended"; } };
  return { piste, flux: { getTracks: () => [piste] } as unknown as MediaStream };
}

function ecrivain(chemin: string | null = "D:/t/prises/p.webm") {
  const e = {
    morceaux: [] as number[][], remplaces: [] as string[], abandonne: false, termine: 0,
    tenir: null as Promise<void> | null,
    ajouter(m: Blob) { void m.arrayBuffer().then((b) => e.morceaux.push([...new Uint8Array(b)])); },
    remplacer(c: Blob) { e.remplaces.push((c as File).name ?? "?"); },
    async terminer() { e.termine++; if (e.tenir) await e.tenir; return chemin; },
    async abandonner() { e.abandonne = true; },
  };
  return e as typeof e & EcrivainDePrise;
}

const octetsDe = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];
const attendre = (ms = 5) => new Promise((r) => setTimeout(r, ms));

function prise(id = "r", e = ecrivain()) {
  const f = flux();
  const livrees: { blob: Blob; ecrite: string | null }[] = [];
  const c = commencerCaptureSon({
    id, sorte: "micro", flux: f.flux, ecrivain: e, Enregistreur: FauxEnregistreur as unknown as typeof MediaRecorder,
    livrer: (blob, ecrite) => livrees.push({ blob, ecrite }),
  });
  return { c, f, e, livrees, mr: FauxEnregistreur.tous.at(-1)! };
}

afterEach(async () => {
  await arreterLesCaptures(50);
  FauxEnregistreur.tous = [];
});

describe("une prise de son", () => {
  it("VIT DANS LE REGISTRE, SOUS SON NŒUD, et un autre nœud n'en a aucune", () => {
    const v = versionDesCaptures();
    const { c } = prise("r");
    expect(captureDuNoeud("r")).toBe(c);
    expect(captureDuNoeud("r2")).toBeUndefined();
    expect(versionDesCaptures()).toBeGreaterThan(v);
  });

  it("DEMANDE UN MORCEAU PAR SECONDE, et chaque morceau part à l'écriture dans l'ordre", async () => {
    const { mr, e } = prise();
    expect(mr.tranche).toBe(TRANCHE_MS);
    mr.rendre(1, 2);
    mr.rendre(3);
    await attendre();
    expect(e.morceaux).toEqual([[1, 2], [3]]);
  });

  it("ARRÊTÉE, ELLE REND TOUS SES MORCEAUX ET LE CHEMIN OÙ ELLE EST ÉCRITE, une seule fois, et ferme le micro", async () => {
    const { c, f, mr, livrees } = prise();
    mr.rendre(1);
    const a = c.arreter();
    expect(c.arreter()).toBe(a);
    await a;
    expect(livrees).toHaveLength(1);
    expect(await octetsDe(livrees[0].blob)).toEqual([1, 9]);
    expect(livrees[0].blob.type).toBe("audio/webm");
    expect(livrees[0].ecrite).toBe("D:/t/prises/p.webm");
    expect(f.piste.readyState).toBe("ended");
    expect(captureDuNoeud("r")).toBeUndefined();
  });

  it("UN ENREGISTREUR QUI S'ARRÊTE DE LUI-MÊME REND SA PRISE comme un arrêt cliqué", async () => {
    const { mr, livrees } = prise();
    mr.rendre(4);
    mr.lacher();
    await attendre();
    expect(livrees).toHaveLength(1);
    expect(await octetsDe(livrees[0].blob)).toEqual([4]);
    expect(captureDuNoeud("r")).toBeUndefined();
  });

  it("UN NŒUD QUI ENREGISTRE DÉJÀ GARDE SA PRISE, et le flux de trop est fermé", () => {
    const premiere = prise("r");
    const seconde = prise("r");
    expect(seconde.c).toBe(premiere.c);
    expect(seconde.f.piste.readyState).toBe("ended");
    expect(premiere.f.piste.readyState).toBe("live");
  });

  it("D47-A : L'ÉCRITURE INTERROMPUE SE LIT SUR LA PRISE, LE REGISTRE PRÉVIENT, ET L'ARRÊT CESSE DE SUIVRE", async () => {
    let coupee = false;
    const vus = new Set<() => void>();
    const e = ecrivain();
    Object.defineProperty(e, "interrompue", { get: () => coupee });
    e.observer = (f) => { vus.add(f); return () => { vus.delete(f); }; };
    const { c, mr } = prise("r", e);
    expect(c.ecritureInterrompue).toBe(false);
    const v = versionDesCaptures();
    coupee = true;
    for (const f of [...vus]) f();
    expect(c.ecritureInterrompue).toBe(true);
    expect(versionDesCaptures(), "le panneau se redessine").toBeGreaterThan(v);
    mr.stop();
    await c.arreter();
    expect(vus.size).toBe(0);
  });
});

describe("hors du panneau", () => {
  const graphe = (niveau: string, ...ids: string[]) => ({ ids: new Set(ids), niveau });

  it("UNE PRISE DONT LE NŒUD A QUITTÉ LE GRAPHE EST ABANDONNÉE : micro fermé, rien de rendu ; les autres continuent", async () => {
    const r = prise("r");
    const r2 = prise("r2");
    abandonnerLesCapturesParties(graphe("", "r", "r2", "n"), graphe("", "r2", "n"));
    await attendre();
    expect(r.livrees).toEqual([]);
    expect(r.e.abandonne).toBe(true);
    expect(r.f.piste.readyState).toBe("ended");
    expect(captureDuNoeud("r")).toBeUndefined();
    expect(captureDuNoeud("r2")).toBe(r2.c);
  });

  it("ENTRER DANS UN MÉTA OU EN SORTIR N'EN ABANDONNE AUCUNE : le nœud n'a pas quitté le projet", async () => {
    const r = prise("r");
    abandonnerLesCapturesParties(graphe("", "r", "m"), graphe("m", "m-x", "m-y"));
    abandonnerLesCapturesParties(graphe("m", "m-x"), graphe("", "r", "m"));
    await attendre();
    expect(r.e.abandonne).toBe(false);
    expect(captureDuNoeud("r")).toBe(r.c);
  });

  it("UNE PRISE QUE LE GRAPHE D'AVANT NE MONTRAIT PAS N'EST PAS LA SIENNE À ABANDONNER", async () => {
    // Une prise sur un nœud de la racine, alors qu'on est dans un méta : le méta change, la prise reste.
    const r = prise("r");
    abandonnerLesCapturesParties(graphe("m", "m-x", "m-y"), graphe("m", "m-x"));
    abandonnerLesCapturesParties(null, graphe("", "n"));
    await attendre();
    expect(r.e.abandonne).toBe(false);
  });

  it("LA FERMETURE ARRÊTE TOUTES LES PRISES ET ATTEND LEUR ÉCRITURE", async () => {
    const r = prise("r");
    const r2 = prise("r2");
    await arreterLesCaptures(1000);
    expect(r.livrees).toHaveLength(1);
    expect(r2.livrees).toHaveLength(1);
  });

  it("MAIS PAS PLUS QUE SA BORNE : une écriture qui traîne n'empêche pas de fermer", async () => {
    const e = ecrivain();
    e.tenir = new Promise(() => {});
    prise("r", e);
    const t0 = Date.now();
    await arreterLesCaptures(30);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});

describe("une capture MIDI", () => {
  const entree = () => ({ onmidimessage: null as ((e: { data: Uint8Array }) => void) | null });
  const jouer = (en: ReturnType<typeof entree>, ...m: number[]) => en.onmidimessage?.({ data: new Uint8Array(m) });

  function capture(o: { delai?: number } = {}) {
    let t = 0;
    const en = entree();
    const e = ecrivain("D:/t/prises/p.mid");
    const livrees: { fichier: File; ecrite: string | null }[] = [];
    const ecrites: NoteCapturee[][] = [];
    const c = commencerCaptureMidi({
      id: "m", entree: en, ecrivain: e, horloge: () => t, delaiEcritureMs: o.delai ?? 10,
      versFichier: async (notes) => { ecrites.push(notes); return new File([], `${notes.length}.mid`); },
      livrer: (fichier, ecrite) => livrees.push({ fichier, ecrite }),
    });
    return { c, en, e, livrees, ecrites, avancer: (ms: number) => { t += ms; } };
  }

  it("COMPTE SES NOTES CLOSES, et se réécrit entière peu après chacune, notes tenues comprises", async () => {
    const { c, en, e, ecrites, avancer } = capture();
    jouer(en, 0x90, 60, 100);
    avancer(500);
    jouer(en, 0x80, 60, 0);
    jouer(en, 0x90, 64, 90);
    avancer(250);
    expect(c.notes).toBe(1);
    await attendre(30);
    expect(e.remplaces).toEqual(["2.mid"]);
    expect(ecrites[0]).toEqual([
      { note: 60, velocite: 100, debut: 0, fin: 0.5 },
      { note: 64, velocite: 90, debut: 0.5, fin: 0.75 },
    ]);
  });

  it("UNE NOTE REPRISE AVANT SON RELÂCHEMENT RESTE DANS LA PRISE, close là où la suivante commence", async () => {
    const { c, en, ecrites, avancer } = capture();
    jouer(en, 0x90, 60, 100);
    avancer(500);
    jouer(en, 0x91, 60, 80);
    avancer(250);
    jouer(en, 0x80, 60, 0);
    jouer(en, 0x81, 60, 0);
    expect(c.notes).toBe(2);
    await c.arreter();
    expect(ecrites.at(-1)).toEqual([
      { note: 60, velocite: 100, debut: 0, fin: 0.5 },
      { note: 60, velocite: 80, debut: 0.5, fin: 0.75 },
    ]);
  });

  it("ARRÊTÉE, ELLE REND LE FICHIER DE TOUTES SES NOTES ET SON CHEMIN, et l'entrée se tait", async () => {
    const { c, en, livrees } = capture({ delai: 10_000 });
    jouer(en, 0x90, 60, 100);
    jouer(en, 0x90, 60, 0);
    jouer(en, 0x90, 62, 80);
    await c.arreter();
    expect(en.onmidimessage).toBeNull();
    expect(livrees).toHaveLength(1);
    expect(livrees[0].fichier.name).toBe("2.mid");
    expect(livrees[0].ecrite).toBe("D:/t/prises/p.mid");
    expect(captureDuNoeud("m")).toBeUndefined();
  });

  it("SANS UNE NOTE, ELLE NE REND RIEN, comme avant", async () => {
    const { c, e, livrees } = capture();
    await c.arreter();
    expect(livrees).toEqual([]);
    expect(e.abandonne).toBe(true);
  });
});

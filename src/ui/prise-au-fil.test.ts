// @vitest-environment jsdom
// ui/prise-au-fil.test.ts — Une prise s'écrit pendant qu'elle se fait, dans l'ordre, et sa note la suit (D21-C).
import { beforeEach, describe, expect, it } from "vitest";
import { ouvrirPriseAuFil, rapportDesPrisesCoupees, REPRISE_MS, type PontAuFil } from "./prise-au-fil";
import { prisesNotees } from "./prises-notees";

let disque: Map<string, Uint8Array>;
let journal: string[];
/** Les écritures que le pont refuse : par rang d'appel, à partir de 1. */
let refuses: Set<number>;
let appels: number;
/** Un délai par appel, pour qu'une écriture lente ne soit pas doublée par la suivante. */
let lenteur: (rang: number) => number;

const octets = (...v: number[]) => new Blob([new Uint8Array(v)]);
const contenu = (c: string) => [...(disque.get(c) ?? [])];

function pont(): PontAuFil {
  const attendre = (rang: number) => new Promise((r) => setTimeout(r, lenteur(rang)));
  return {
    obtenirRepertoireTravail: async () => "C:\\Docs\\Attic",
    ecrireFichier: async (chemin, d) => {
      const rang = ++appels;
      await attendre(rang);
      if (refuses.has(rang)) return null;
      disque.set(chemin, new Uint8Array(d));
      journal.push(`ecrire ${d.length}`);
      return chemin;
    },
    ajouterAuFichier: async (chemin, d) => {
      const rang = ++appels;
      await attendre(rang);
      if (refuses.has(rang) || !disque.has(chemin)) return null;
      disque.set(chemin, new Uint8Array([...disque.get(chemin)!, ...d]));
      journal.push(`ajouter ${d.length}`);
      return chemin;
    },
  };
}

const ouvrir = (api: PontAuFil | undefined = pont(), dossier = "D:\\travail", horloge?: () => number) => ouvrirPriseAuFil({
  api, dossier, type: "audio/webm", quand: new Date("2026-12-13T01:02:03.004Z"), horloge,
  note: { id: "r", fenetre: "A", porte: "enregistrementBlob", cle: "enregistrementChemin", avant: null },
});
/** Laisse passer la file d'écriture. */
const vider = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0)); };
const CHEMIN = "D:\\travail\\prises\\prise-2026-12-13T01-02-03-004Z-r.webm";

beforeEach(() => {
  disque = new Map();
  journal = [];
  refuses = new Set();
  appels = 0;
  lenteur = () => 0;
  localStorage.clear();
});

describe("une prise écrite au fil", () => {
  it("LE PREMIER MORCEAU FAIT NAÎTRE LE FICHIER SOUS `prises/`, LES SUIVANTS S'Y AJOUTENT", async () => {
    const e = ouvrir();
    e.ajouter(octets(1, 2));
    e.ajouter(octets(3));
    e.ajouter(octets(4, 5));
    expect(await e.terminer()).toBe(CHEMIN);
    expect(contenu(CHEMIN)).toEqual([1, 2, 3, 4, 5]);
    expect(journal).toEqual(["ecrire 2", "ajouter 1", "ajouter 2"]);
  });

  it("DANS L'ORDRE DES MORCEAUX, MÊME QUAND LE PREMIER S'ÉCRIT LENTEMENT", async () => {
    lenteur = (rang) => (rang === 1 ? 30 : 0);
    const e = ouvrir();
    e.ajouter(octets(1));
    e.ajouter(octets(2));
    e.ajouter(octets(3));
    await e.terminer();
    expect(contenu(CHEMIN)).toEqual([1, 2, 3]);
  });

  it("SANS DOSSIER RÉGLÉ, sous celui que le pont donne", async () => {
    const e = ouvrir(pont(), "");
    e.ajouter(octets(1));
    expect(await e.terminer()).toMatch(/^C:\\Docs\\Attic\\prises\\prise-.+-r\.webm$/);
  });

  it("LA NOTE SE POSE AU PREMIER MORCEAU ÉCRIT, ET SE DIT COMPLÈTE QUAND TOUT EST ÉCRIT", async () => {
    const e = ouvrir();
    expect(prisesNotees(), "rien d'écrit, rien de noté").toEqual([]);
    e.ajouter(octets(1));
    await new Promise((r) => setTimeout(r, 5));
    expect(prisesNotees()).toEqual([expect.objectContaining({ id: "r", fenetre: "A", chemin: CHEMIN, avant: null })]);
    expect(prisesNotees()[0].complete).toBeUndefined();
    await e.terminer();
    expect(prisesNotees()[0].complete).toBe(true);
  });

  it("UN AJOUT REFUSÉ INTERROMPT L'ÉCRITURE AU FIL : rien ne s'ajoute après le trou, et l'arrêt réécrit tout au même chemin (D48-A)", async () => {
    refuses.add(2);
    const e = ouvrir(pont(), "D:\\travail", () => 0);
    e.ajouter(octets(1));
    e.ajouter(octets(2));
    e.ajouter(octets(3));
    await vider();
    expect(contenu(CHEMIN), "un morceau sans le précédent ne se décode pas : rien après le trou").toEqual([1]);
    expect(e.interrompue).toBe(true);
    expect(await e.terminer()).toBe(CHEMIN);
    expect(contenu(CHEMIN), "le fichier coupé est remplacé, et non laissé orphelin").toEqual([1, 2, 3]);
    expect(prisesNotees().map((n) => [n.chemin, n.complete])).toEqual([[CHEMIN, true]]);
  });

  it("UN PREMIER MORCEAU REFUSÉ : ni fichier ni note pendant le refus ; l'arrêt retente, et le fait naître", async () => {
    refuses.add(1);
    const e = ouvrir(pont(), "D:\\travail", () => 0);
    e.ajouter(octets(1));
    await vider();
    expect(disque.size).toBe(0);
    expect(prisesNotees()).toEqual([]);
    expect(await e.terminer()).toBe(CHEMIN);
    expect(contenu(CHEMIN)).toEqual([1]);
  });

  it("REFUSÉE JUSQU'À L'ARRÊT : aucun chemin, aucun fichier, aucune note", async () => {
    refuses.add(1);
    refuses.add(2);
    const e = ouvrir(pont(), "D:\\travail", () => 0);
    e.ajouter(octets(1));
    expect(await e.terminer()).toBeNull();
    expect(disque.size).toBe(0);
    expect(prisesNotees()).toEqual([]);
  });

  it("SANS PONT, rien ne s'écrit au fil, et l'arrêt écrira comme avant", async () => {
    const e = ouvrir({});
    e.ajouter(octets(1));
    expect(await e.terminer()).toBeNull();
    expect(await ouvrir(undefined).terminer()).toBeNull();
  });

  it("UNE PERFORMANCE MIDI SE RÉÉCRIT ENTIÈRE, la dernière version gagne", async () => {
    const e = ouvrir();
    e.remplacer(octets(1));
    e.remplacer(octets(1, 2));
    e.remplacer(octets(1, 2, 3));
    expect(await e.terminer()).toBe(CHEMIN);
    expect(contenu(CHEMIN)).toEqual([1, 2, 3]);
  });

  it("ABANDONNÉE : plus rien ne s'écrit, la note s'efface, le fichier reste", async () => {
    const e = ouvrir();
    e.ajouter(octets(1));
    await new Promise((r) => setTimeout(r, 5));
    await e.abandonner();
    e.ajouter(octets(2));
    await new Promise((r) => setTimeout(r, 5));
    expect(contenu(CHEMIN)).toEqual([1]);
    expect(prisesNotees()).toEqual([]);
  });
});

// LE DOSSIER DE TRAVAIL PERDU PENDANT LA PRISE, puis revenu : la clé retirée puis remise, mesuré dans
// l'application le 2026-12-13. Les refus du pont sont donnés par rang d'appel ; l'horloge, à la main.
describe("une prise que le disque refuse en route (D47-A, D48-A)", () => {
  it("D47-A : LE REFUS SE DIT, `interrompue` et l'observateur ; la reprise le défait", async () => {
    refuses.add(2);
    let t = 0;
    const e = ouvrir(pont(), "D:\\travail", () => t);
    const vus: boolean[] = [];
    e.observer!(() => vus.push(e.interrompue!));
    e.ajouter(octets(1));
    e.ajouter(octets(2));
    await vider();
    expect(vus).toEqual([true]);
    t = REPRISE_MS;
    e.ajouter(octets(3));
    await vider();
    expect(vus).toEqual([true, false]);
    expect(e.interrompue).toBe(false);
  });

  it("D48-A : LE DOSSIER REVENU, TOUT SE RÉÉCRIT AU MÊME CHEMIN, PUIS LA PRISE S'AJOUTE AU FIL, SANS DOUBLON", async () => {
    refuses.add(2);
    refuses.add(3);
    let t = 0;
    const e = ouvrir(pont(), "D:\\travail", () => t);
    e.ajouter(octets(1));
    e.ajouter(octets(2));
    await vider();
    t = REPRISE_MS;
    e.ajouter(octets(3));
    await vider();
    expect(contenu(CHEMIN), "le dossier encore absent : la reprise échoue, rien ne bouge").toEqual([1]);
    t = REPRISE_MS + 1;
    e.ajouter(octets(4));
    await vider();
    expect(appels, "une reprise par intervalle, pas une par morceau").toBe(3);
    t = 2 * REPRISE_MS;
    e.ajouter(octets(5));
    await vider();
    expect(contenu(CHEMIN)).toEqual([1, 2, 3, 4, 5]);
    expect(e.interrompue).toBe(false);
    e.ajouter(octets(6));
    expect(await e.terminer()).toBe(CHEMIN);
    expect(contenu(CHEMIN)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(journal).toEqual(["ecrire 1", "ecrire 5", "ajouter 1"]);
  });

  it("LA NOTE RESTE POSÉE TANT QUE LA PRISE EST INTERROMPUE : une mort rend encore la partie écrite", async () => {
    refuses.add(2);
    const e = ouvrir(pont(), "D:\\travail", () => 0);
    e.ajouter(octets(1));
    e.ajouter(octets(2));
    await vider();
    expect(e.interrompue).toBe(true);
    expect(prisesNotees().map((n) => [n.chemin, n.complete === true])).toEqual([[CHEMIN, false]]);
  });

  it("UNE PERFORMANCE MIDI INTERROMPUE REPREND À SA PROCHAINE RÉÉCRITURE", async () => {
    refuses.add(2);
    let t = 0;
    const e = ouvrir(pont(), "D:\\travail", () => t);
    e.remplacer(octets(1));
    e.remplacer(octets(1, 2));
    await vider();
    expect(e.interrompue).toBe(true);
    t = REPRISE_MS;
    e.remplacer(octets(1, 2, 3));
    await vider();
    expect(e.interrompue).toBe(false);
    expect(contenu(CHEMIN)).toEqual([1, 2, 3]);
  });

  it("SANS PONT, RIEN N'EST INTERROMPU : le mode web n'écrit pas au fil, par construction", async () => {
    const e = ouvrir({});
    e.ajouter(octets(1));
    await vider();
    expect(e.interrompue).toBe(false);
  });
});

describe("ce que la séance reprise dit des prises coupées", () => {
  const reprise = { id: "r", porte: "enregistrementBlob", chemin: "D:/p/prise.webm", coupee: true };
  it("SEULEMENT CELLES QUE LE DISQUE A RENDUES, ET COUPÉES", () => {
    const rendu = [{ id: "r", data: { enregistrementBlob: new Blob([]) } }];
    expect(rapportDesPrisesCoupees(rendu, [reprise])).toContain("• D:/p/prise.webm");
    expect(rapportDesPrisesCoupees([{ id: "r", data: {} }], [reprise]), "introuvable : dit ailleurs").toBe("");
    expect(rapportDesPrisesCoupees(rendu, [{ ...reprise, coupee: false }]), "complète : rien à dire").toBe("");
  });
});

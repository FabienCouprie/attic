// plugins/modele-apprentissage.test.ts — « Apprentissage » mené de bout en bout, sans carte graphique : le
// vrai ouvrier, la vraie boucle, le vrai rangement sur le disque, et un moteur de papier à la place de la
// carte. Ce que la carte calcule s'éprouve dans `tests-e2e/apprentissage-moteur.spec.ts`.

import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import type { AffichageDeLApprentissage } from "./formes-des-canaux";
import type { OptionsDuMoteur } from "../audio/apprentissage/moteur-carte";
import type { ModeleMidi, ModeleQuiSait } from "../audio/apprentissage/modele";
import type { Corpus } from "../audio/corpus";
import { empreinteEntiere } from "../audio/empreinte-de-corpus";
import { depotDeModeles, ModeleIllisible, type DepotDeModeles } from "./modeles-sur-disque";

const papier = vi.hoisted(() => ({ pas: 0, absente: false, idee: 0, validation: (pas: number): number => 5 / (1 + pas) }));

// LE MOTEUR DE PAPIER : ses poids disent combien de pas il a faits, et sa perte se lit sur eux. Sur les 60
// pièces de ces essais, une mesure fait deux lots d'apprentissage, puis un de validation.
vi.mock("../audio/apprentissage/moteur-carte", () => {
  class CarteAbsente extends Error {}
  return {
    CarteAbsente,
    MoteurCarte: { creer: async (o: OptionsDuMoteur) => {
      if (papier.absente) throw new CarteAbsente("aucune");
      const poids = o.poids.slice();
      let faits = o.reprise?.pas ?? 0, mesures = 0;
      return {
        carte: "papier",
        evaluer: async () => ({ perte: mesures++ % 3 === 2 ? papier.validation(faits) : 4 / (1 + faits), ...(o.forme.jeu ? { jeu: [Math.log(4) + 0.5, Math.log(2) + 0.5] } : {}), ...(o.forme.idee ? { idee: papier.idee } : {}) }),
        apprendre: () => { faits++; papier.pas++; poids[0] = faits; },
        souffler: () => new Promise((r) => setTimeout(r)),
        lirePoids: async () => poids.slice(),
        lireReprise: async () => ({ pas: faits, m: new Float32Array(poids.length).fill(faits), v: new Float32Array(poids.length).fill(2 * faits) }),
        fermer: () => {},
      };
    } },
  };
});

/** L'ouvrier de l'application, dans le fil de l'essai : le module est le vrai, son `self` est ce qui suit. */
class Ouvrier extends EventTarget {
  onmessage: ((e: MessageEvent) => void) | null = null;
  private readonly sien: { postMessage: (d: unknown) => void; onmessage?: (e: { data: unknown }) => void };
  private readonly pret: Promise<unknown>;
  constructor() {
    super();
    this.sien = { postMessage: (data) => {
      const e = new MessageEvent("message", { data: structuredClone(data) });
      this.dispatchEvent(e);
      this.onmessage?.(e);
    } };
    vi.resetModules();
    vi.stubGlobal("self", this.sien);
    this.pret = import("../workers/apprentissage-worker");
  }
  postMessage(data: unknown): void { const d = structuredClone(data); void this.pret.then(() => this.sien.onmessage?.({ data: d })); }
  terminate(): void {}
}

const TRAVAIL = "D:/travail", DOSSIER = `${TRAVAIL}/modeles-midi`;
let disque: Map<string, Uint8Array>;
beforeEach(() => {
  disque = new Map();
  Object.assign(papier, { pas: 0, absente: false, idee: 0, validation: (pas: number) => 5 / (1 + pas) });
  vi.stubGlobal("Worker", Ouvrier);
  vi.stubGlobal("window", { api: {
    ecrireFichier: async (chemin: string, d: unknown) => { disque.set(chemin.replace(/\\/g, "/"), typeof d === "string" ? new TextEncoder().encode(d) : new Uint8Array(d as Uint8Array)); return chemin; },
    lireBinaire: async (chemin: string) => disque.get(chemin.replace(/\\/g, "/")) ?? null,
    lireDossier: async (dossier: string, o: { extensions: string[] }) => [...disque.keys()]
      .filter((c) => c.startsWith(`${dossier.replace(/\\/g, "/")}/`) && o.extensions.some((e) => c.endsWith(e))).map((chemin) => ({ chemin, nom: chemin.split("/").at(-1)! })),
  } });
});
afterEach(() => { vi.unstubAllGlobals(); });

const def = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const lancer = (id: string, reglages: Record<string, string | number> = {}, entrees: unknown[] = [], o: { signal?: AbortSignal; montrer?: (d: AffichageDeLApprentissage) => void } = {}) =>
  lancerFiche(def(id), reglages, { entrees, repertoireTravail: TRAVAIL, signal: o.signal, montrer: o.montrer as never });
const parts = async (graine = 3, n = 60, reglages: Record<string, string> = {}) => {
  const corpus = (await lancer("corpus-exercice", { "Pièces": n, "Graine": graine, ...reglages })).valeurs[0];
  return (await lancer("partager-corpus", {}, [corpus])).valeurs.slice(0, 3) as Corpus[];
};
const aBlanc = async (reglages: Record<string, string> = {}) => (await lancer("modele-a-blanc", { Taille: "Petite", Contexte: "256", ...reglages })).valeurs[0] as ModeleMidi;
const depot = () => depotDeModeles({ repertoireTravail: TRAVAIL }) as DepotDeModeles;
const fichiers = () => [...disque.keys()].map((k) => k.slice(DOSSIER.length + 1)).sort();
// PAR EMPREINTE : comparer treize mégaoctets nombre par nombre prenait trente-cinq secondes.
const etat = () => [...disque].map(([k, v]) => `${k} ${createHash("sha1").update(v).digest("hex")}`);

describe("un modèle à blanc qui apprend", () => {
  it("reste à blanc : l'apprentissage en rend une copie, l'enregistre sous son nom, et montre ses courbes en route", async () => {
    const m = await aBlanc(), avant = structuredClone(m), [a, v] = await parts(), vus: AffichageDeLApprentissage[] = [];
    const r = await lancer("apprentissage", { Nom: "valses", Passes: 3 }, [m, a, v], { montrer: (d) => vus.push(d) });
    expect(r.erreurRendue, r.message).toBe(false);
    const appris = r.valeurs[0] as ModeleQuiSait;
    expect(m).toEqual(avant);
    expect(appris.nom).toBe("valses");
    expect(appris.appris.carte).toMatchObject({ corpus: "exercice", pieces: a.pieces.length, validation: v.pieces.length, passes: 3, fin: "passes", depart: "" });
    expect(fichiers()).toEqual(["dernier.json", "valses/modele.json", "valses/poids.bin", "valses/reprise.bin"]);
    expect(vus.map((d) => d.etat).filter((e, i, l) => e !== l[i - 1])).toEqual(["corpus", "juges", "carte", "boucle"]);
    const fin = r.affichage as unknown as AffichageDeLApprentissage;
    expect(fin.etat).toBe("passes");
    expect(fin.courbe).toEqual(vus.at(-1)!.courbe);
    expect(fin.courbe[fin.meilleur]).toBe(fin.courbe.at(-1));
    expect(String(r.valeurs[1])).toContain(`enregistré dans ${DOSSIER}/valses`);
  });

  it("se relit du disque tel qu'il a été rendu, sous le nom de son dossier, et une écriture abîmée se dit", async () => {
    const [a, v] = await parts(), r = await lancer("apprentissage", { Nom: "un", Passes: 2 }, [await aBlanc(), a, v]);
    expect(empreinteEntiere((await depot().lire("un"))!)).toBe(empreinteEntiere(r.valeurs[0] as ModeleMidi));
    for (const f of ["modele.json", "poids.bin", "reprise.bin"]) disque.set(`${DOSSIER}/copie/${f}`, disque.get(`${DOSSIER}/un/${f}`)!);
    expect((await depot().lire("copie"))?.nom).toBe("copie");
    expect([await depot().lister(), await depot().dernier(), await depot().lire("absent")]).toEqual([["copie", "un"], "un", null]);
    disque.get(`${DOSSIER}/un/poids.bin`)![7] ^= 1;
    await expect(depot().lire("un")).rejects.toThrow(ModeleIllisible);
    const refuse = await lancer("apprentissage", { Nom: "un", Passes: 9 }, [await aBlanc(), a, v]);
    expect([refuse.erreurRendue, refuse.message]).toEqual([true, expect.stringContaining("Modèle illisible")]);
  });

  it("ne refait pas ce qui est fait, et ajoute les passes qui manquent", async () => {
    const [a, v] = await parts(), m = await aBlanc();
    await lancer("apprentissage", { Nom: "un", Passes: 2 }, [m, a, v]);
    const deux = papier.pas;
    const encore = await lancer("apprentissage", { Nom: "un", Passes: 2 }, [m, a, v]);
    expect([papier.pas, encore.message]).toEqual([deux, expect.stringContaining("déjà appris")]);
    const plus = (await lancer("apprentissage", { Nom: "un", Passes: 5 }, [m, a, v])).valeurs[0] as ModeleQuiSait;
    expect(papier.pas).toBe(deux * 2.5);
    expect(plus.appris.poids[0], "les pas s'ajoutent à ceux du premier lancement").toBe(papier.pas);
  });

  it("refuse un autre corpus sous le même nom, et en fait un autre modèle sous un autre nom", async () => {
    const [a, v] = await parts(), [b, w] = await parts(4), m = await aBlanc();
    await lancer("apprentissage", { Nom: "un", Passes: 1 }, [m, a, v]);
    const avant = etat(), refuse = await lancer("apprentissage", { Nom: "un", Passes: 1 }, [m, b, w]);
    expect([refuse.erreurRendue, refuse.message]).toEqual([true, expect.stringContaining("Donnez un autre nom")]);
    expect(etat()).toEqual(avant);
    await lancer("apprentissage", { Nom: "deux", Passes: 1 }, [m, b, w]);
    expect(await depot().lister()).toEqual(["deux", "un"]);
  });

  it("continue un modèle appris sur un autre corpus sans toucher au premier", async () => {
    const [a, v] = await parts(), [b, w] = await parts(4);
    const un = (await lancer("apprentissage", { Nom: "un", Passes: 1 }, [await aBlanc(), a, v])).valeurs[0] as ModeleQuiSait, avant = empreinteEntiere(structuredClone(un));
    const r = await lancer("apprentissage", { Nom: "un-bis", Passes: 1 }, [un, b, w]), bis = r.valeurs[0] as ModeleQuiSait;
    expect(empreinteEntiere(structuredClone(un))).toBe(avant);
    expect(bis.appris.carte.depart).toBe("un");
    expect(bis.appris.carte.empreintes).toHaveLength(a.pieces.length + v.pieces.length + b.pieces.length + w.pieces.length);
    expect(String(r.valeurs[1])).toContain("parti d'une copie de un");
  });
});

describe("un transformeur probabiliste", () => {
  it("se choisit dans « Modèle à blanc », et le simple reste celui d'avant", async () => {
    const simple = await lancer("modele-a-blanc", { Taille: "Petite", Contexte: "256" }), prob = await lancer("modele-a-blanc", { Taille: "Petite", Contexte: "256", Transformeur: "Probabiliste" });
    expect((simple.valeurs[0] as ModeleMidi).forme).toEqual({ largeur: 128, couches: 4, tetes: 4, contexte: 256 });
    expect((prob.valeurs[0] as ModeleMidi).forme).toEqual({ largeur: 128, couches: 4, tetes: 4, contexte: 256, jeu: true });
    expect([simple.message, prob.message]).toEqual([expect.stringContaining("transformeur simple"), expect.stringContaining("transformeur probabiliste")]);
  });

  it("apprend le jeu d'un corpus joué à la main, dit à combien près il le prévoit, et se relit du disque", async () => {
    const [a, v] = await parts(3, 60, { Jeu: "À la main" }), m = await aBlanc({ Transformeur: "Probabiliste" });
    const r = await lancer("apprentissage", { Nom: "main", Passes: 2 }, [m, a, v]), appris = r.valeurs[0] as ModeleQuiSait, texte = String(r.valeurs[1]);
    expect(r.erreurRendue, r.message).toBe(false);
    expect(appris.appris.vocabulaire.signes.some((s) => s.startsWith("NUANCE"))).toBe(false);
    // Quatre fois le plancher de la force, deux fois celui du placement : 8 points sur 127, et 0,05 pas.
    expect((r.affichage as unknown as AffichageDeLApprentissage).courbe.at(-1)!.jeu).toEqual({ force: expect.closeTo(8, 6), retard: expect.closeTo(0.05, 6) });
    expect(texte).toContain("transformeur probabiliste");
    expect(texte).toMatch(/jeu prévu à la validation : force à ± 8 sur 127, quand le corpus varie de ± \d+ ; placement à ± 0,4 % de noire, quand il varie de ± \d,\d$/m);
    expect(r.message).not.toContain("sur la grille");
    const relu = (await depot().lire("main"))!;
    expect(empreinteEntiere(relu)).toBe(empreinteEntiere(appris as ModeleMidi));
    expect(relu.forme.jeu).toBe(true);
  });

  it("prévient quand le corpus est joué sur la grille, et un modèle simple ne parle pas de jeu", async () => {
    const [a, v] = await parts(), prob = await lancer("apprentissage", { Nom: "un", Passes: 1 }, [await aBlanc({ Transformeur: "Probabiliste" }), a, v]);
    expect(prob.message).toContain("⚠ corpus joué sur la grille");
    expect(String(prob.valeurs[1])).toContain("les notes du corpus tombent toutes sur la grille");
    const simple = await lancer("apprentissage", { Nom: "deux", Passes: 1 }, [await aBlanc(), a, v]);
    expect(simple.message + String(simple.valeurs[1])).not.toMatch(/grille|jeu prévu/);
    expect((simple.affichage as unknown as AffichageDeLApprentissage).courbe[0].jeu).toBeUndefined();
  });
});

describe("un transformeur variationnel", () => {
  it("se choisit dans « Modèle à blanc », apprend, dit ce que l'idée porte, et se relit du disque", async () => {
    const [a, v] = await parts(), m = await aBlanc({ Transformeur: "Variationnel" });
    expect(m.forme).toEqual({ largeur: 128, couches: 4, tetes: 4, contexte: 256, idee: 16 });
    papier.idee = 10 * Math.LN2;
    const r = await lancer("apprentissage", { Nom: "varie", Passes: 2 }, [m, a, v]), appris = r.valeurs[0] as ModeleQuiSait;
    expect(r.erreurRendue, r.message).toBe(false);
    expect((r.affichage as unknown as AffichageDeLApprentissage).courbe.at(-1)!.idee).toBeCloseTo(10, 6);
    expect(String(r.valeurs[1])).toMatch(/^idée : 10,0 bits par pièce à la validation$/m);
    const relu = (await depot().lire("varie"))!;
    expect(empreinteEntiere(relu)).toBe(empreinteEntiere(appris as ModeleMidi));
    expect(relu.forme.idee).toBe(16);
  });

  it("prévient quand le modèle a appris à se passer de l'idée", async () => {
    const [a, v] = await parts();
    papier.idee = 0.3;
    const r = await lancer("apprentissage", { Nom: "muette", Passes: 1 }, [await aBlanc({ Transformeur: "Variationnel" }), a, v]);
    expect(String(r.valeurs[1])).toContain("le modèle s'en passe : deux idées donneront des pièces voisines");
  });
});

describe("« Arrêter »", () => {
  it("garde ce qui est appris, et le lancement suivant finit les passes sans rien refaire", async () => {
    const [a, v] = await parts(), m = await aBlanc(), controleur = new AbortController();
    const r = await lancer("apprentissage", { Nom: "un", Passes: 20 }, [m, a, v], {
      signal: controleur.signal, montrer: (d) => { if ((d.courbe.at(-1)?.passe ?? 0) >= 3) controleur.abort(); },
    });
    expect(r.levee, "le nœud est annulé, et non en échec").toContain("annul");
    const enCours = (await depot().reprendre("un"))!;
    expect(enCours.modele.appris.carte.fin).toBe("arret");
    expect(enCours.capture.pas).toBe(papier.pas);
    expect(enCours.capture.reprise.v[5]).toBe(2 * papier.pas);
    const fini = (await lancer("apprentissage", { Nom: "un", Passes: 20 }, [m, a, v])).valeurs[0] as ModeleQuiSait;
    expect(fini.appris.carte.fin).toBe("passes");
    expect(fini.appris.courbe.at(-1)!.passe).toBe(20);
    expect(fini.appris.courbe.at(-1)!.pas, "chaque pas n'est fait qu'une fois").toBe(papier.pas);
  });
});

describe("ce que l'apprentissage refuse, et ce qu'il dit", () => {
  it("la part « Test », deux câbles croisés, un corpus sans mots, une carte absente", async () => {
    const [a, v, t] = await parts(), m = await aBlanc();
    const dit = async (...entrees: unknown[]) => { const r = await lancer("apprentissage", { Nom: "un", Passes: 1 }, entrees); return r.erreurRendue ? r.message : `aucun refus : ${r.message}`; };
    expect(await dit(m, a, t)).toContain("La part « Test » ne s'apprend pas");
    expect(await dit(m, t, v)).toContain("La part « Test » ne s'apprend pas");
    expect(await dit(m, v, a)).toContain("croisés");
    expect(await dit(m, { ...a, pieces: a.pieces.map(({ etiquettes: _e, phrases: _p, ...reste }) => reste) }, v)).toContain("aucun mot à apprendre");
    papier.absente = true;
    expect(await dit(m, a, v)).toContain("Aucune carte graphique utilisable ici");
    expect(fichiers()).toEqual([]);
  });

  it("une validation qui remonte arrête avant les passes, et le modèle gardé est celui d'avant", async () => {
    papier.validation = (pas) => 1 + Math.abs(pas - 12) / 40;
    const [a, v] = await parts(), r = await lancer("apprentissage", { Nom: "un", Passes: 60 }, [await aBlanc(), a, v]), m = r.valeurs[0] as ModeleQuiSait;
    expect(m.appris.carte.fin).toBe("remonte");
    expect(m.appris.courbe.at(-1)!.passe).toBeLessThan(60);
    expect(m.appris.poids[0]).toBe(m.appris.meilleur.pas);
    expect(m.appris.meilleur.pas).toBeLessThan(m.appris.courbe.at(-1)!.pas);
    expect(String(r.valeurs[1])).toContain("la validation remontait");
  });

  it("compte les pièces de validation que l'apprentissage contient aussi", async () => {
    const [a] = await parts(), r = await lancer("apprentissage", { Nom: "un", Passes: 1 }, [await aBlanc(), a, { ...a, part: undefined, pieces: a.pieces.slice(0, 7) }]);
    expect(r.message).toContain("7 pièces en double");
  });
});

// plugins/modele-usage.test.ts — Composer, éprouver, reprendre : les trois nœuds qui se servent d'un modèle.
//
// LE MODÈLE DE CES ESSAIS N'A RIEN APPRIS, ses poids sont ceux du départ : la grammaire rend ses pièces
// jouables, et tout ce que les nœuds disent d'elles se vérifie. Qu'un modèle appris tienne ses demandes se
// mesure avec une carte graphique, dans `tests-e2e/`.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import type { AffichageDeLApprentissage, AffichageDuBilan, AffichageDuJeu } from "./formes-des-canaux";
import { TAILLES } from "../audio/apprentissage/configuration";
import { corpusDExercice } from "../audio/apprentissage/corpus-exercice";
import { etiqueter } from "../audio/apprentissage/etiquettes";
import { entrainer } from "../audio/apprentissage/entrainement";
import { sequenceDepuisMidiDInstruments } from "../audio/apprentissage/midi-corpus";
import type { ApprentissageEnCours, ModeleMidi, ModeleQuiSait } from "../audio/apprentissage/modele";
import type { Corpus } from "../audio/corpus";
import { depotDeModeles, type DepotDeModeles } from "./modeles-sur-disque";

const TRAVAIL = "D:/travail";
const aBlanc: ModeleMidi = { nom: "", taille: "petite", forme: { ...TAILLES.petite, contexte: 256 }, graine: 1, appris: null };
let corpus: Corpus, appris: ApprentissageEnCours, modele: ModeleQuiSait, probabiliste: ModeleQuiSait, variationnel: ModeleQuiSait;

const def = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const lancer = (id: string, reglages: Record<string, string | number> = {}, entrees: unknown[] = []) =>
  lancerFiche(def(id), reglages, { entrees, repertoireTravail: TRAVAIL });
const composer = (reglages: Record<string, string | number>, demande?: string) =>
  lancer("composer-modele", { Graine: 7, Mesures: 3, ...reglages }, [modele, ...(demande === undefined ? [] : [demande])]);

const apprendre = (nom: string, blanc: ModeleMidi, { pieces }: Corpus) =>
  entrainer({
    nom, modele: blanc, apprentissage: pieces.slice(0, 48), validation: pieces.slice(48, 54), corpus: "exercice", langue: "fr",
    reglages: { passes: 1, taux: 1e-3, poidsDeLaFiche: 30, arreterSiRemonte: true, graine: 1 }, enCours: null,
  }, async (o) => ({
    carte: "papier", evaluer: async () => ({ perte: 1 }), apprendre: () => {}, souffler: async () => {}, fermer: () => {},
    lirePoids: async () => o.poids.slice(), lireReprise: async () => ({ pas: 1, m: new Float32Array(o.poids.length), v: new Float32Array(o.poids.length) }),
  }));
const etiquete = (aLaMain: boolean): Corpus => { const c = corpusDExercice(60, 3, "fr", aLaMain); return { ...c, pieces: c.pieces.map((p) => etiqueter(p, "fr")) }; };

beforeAll(async () => {
  corpus = etiquete(false);
  appris = await apprendre("exercices", aBlanc, corpus);
  modele = appris.modele;
  probabiliste = (await apprendre("à la main", { ...aBlanc, forme: { ...aBlanc.forme, jeu: true } }, etiquete(true))).modele;
  variationnel = (await apprendre("à idées", { ...aBlanc, forme: { ...aBlanc.forme, idee: 16 } }, corpus)).modele;
  // Les poids du départ sont presque nuls, et l'idée n'y pèse rien : agrandis, elle se voit dans les notes.
  variationnel.appris.poids = variationnel.appris.poids.map((x) => (Math.abs(x) < 0.5 ? x * 6 : x));
  const disque = new Map<string, Uint8Array>();
  vi.stubGlobal("window", { api: {
    ecrireFichier: async (c: string, d: unknown) => { disque.set(c, typeof d === "string" ? new TextEncoder().encode(d) : new Uint8Array(d as Uint8Array)); return c; },
    lireBinaire: async (c: string) => disque.get(c) ?? null,
    lireDossier: async () => [...disque.keys()].filter((c) => c.endsWith(".json")).map((chemin) => ({ chemin, nom: chemin.split("/").at(-1)! })),
  } });
});
afterAll(() => { vi.unstubAllGlobals(); });

describe("« Composer avec un modèle »", () => {
  it("rend un MIDI à plusieurs instruments, de la longueur voulue, et la même graine rend la même pièce", async () => {
    const r = await composer({ Demande: "une valse lente à la flûte" }), midi = r.valeurs[0] as File;
    expect(r.erreurRendue, r.message).toBe(false);
    expect(midi.name).toBe("une valse lente à la flûte.mid");
    const lue = sequenceDepuisMidiDInstruments(new Uint8Array(await midi.arrayBuffer()));
    expect(lue.sequence.notes.length).toBeGreaterThan(3);
    expect(r.message).toContain("3 mesures · graine 7");
    const encore = await composer({ Demande: "une valse lente à la flûte" }), autre = await composer({ Demande: "une valse lente à la flûte", Graine: 8 });
    const octets = async (v: unknown) => [...new Uint8Array(await (v as File).arrayBuffer())];
    expect(await octets(encore.valeurs[0])).toEqual(await octets(midi));
    expect(await octets(autre.valeurs[0])).not.toEqual(await octets(midi));
  });

  it("met côte à côte ce qui est demandé, compris et joué, et nomme ce qui n'est pas tenu", async () => {
    const r = await composer({ Demande: "une valse lente à la flûte" }), fiche = String(r.valeurs[1]).split("\n");
    const genre = fiche.find((x) => x.startsWith("genre : "))!, [, compris, joue] = /demandé valse · compris (.+) · joué (.+)$/.exec(genre)!;
    expect(["valse", "marche", "berceuse", "boogie", "tango"]).toEqual(expect.arrayContaining([compris, joue]));
    expect(r.message.includes("genre : valse"), "un genre joué autrement se dit, et lui seul").toBe(joue !== "valse");
    expect(fiche.find((x) => x.startsWith("instrument : "))).toContain("demandé flûte");
    expect(fiche.find((x) => x.startsWith("mode : ")), "la demande ne parle pas du mode").not.toContain("demandé");
  });

  it("nomme les mots que le modèle ne connaît pas, comme ils sont tapés", async () => {
    const r = await composer({ Demande: "une valse Élégiaque pour lutins" });
    expect(r.message).toContain("mots inconnus : Élégiaque, lutins");
    expect(String(r.valeurs[1])).toContain("mots que le modèle ne connaît pas : Élégiaque, lutins");
  });

  it("prend les étiquettes imposées telles quelles, et refuse une valeur ou une étiquette inconnue en disant ce qu'il connaît", async () => {
    const r = await composer({ Demande: "", "Étiquettes imposées": "genre : Tango ; mesure : 4/4 ; mode : mineur" }), fiche = String(r.valeurs[1]);
    expect(fiche).toMatch(/genre : demandé tango · compris tango/);
    expect(fiche).toMatch(/mesure : demandé 4\/4 · compris 4\/4 · joué 4\/4/);
    expect(fiche).toMatch(/mode : demandé mineur · compris mineur/);
    const valeur = await composer({ "Étiquettes imposées": "genre : polka" }), cle = await composer({ "Étiquettes imposées": "humeur : gaie" });
    expect([valeur.erreurRendue, valeur.message]).toEqual([true, expect.stringMatching(/ne connaît pas « genre : polka »\. Il connaît : .*valse/)]);
    expect([cle.erreurRendue, cle.message]).toEqual([true, expect.stringMatching(/n'a pas d'étiquette « humeur »\. Il a : .*genre, .*mesure\./)]);
    expect((await composer({ Demande: "" })).message).toBe("La demande est vide.");
  });

  it("transpose à la tonique voulue sans toucher aux tambours, et un câble passe avant le réglage", async () => {
    const notes = async (reglages: Record<string, string | number>, demande?: string) => {
      const r = await composer({ Demande: "un boogie avec batterie", "Étiquettes imposées": "batterie : avec batterie", ...reglages }, demande);
      const s = sequenceDepuisMidiDInstruments(new Uint8Array(await (r.valeurs[0] as File).arrayBuffer())).sequence, tambour = new Set((s.voix ?? []).filter((v) => v.batterie).map((v) => v.numero));
      return s.notes.map((n) => ({ note: n.note, tambour: tambour.has(n.voix ?? -1) }));
    };
    const [do_, fa, si] = [await notes({ Graine: 11 }), await notes({ Graine: 11, Tonique: "5" }), await notes({ Graine: 11, Tonique: "11" })];
    const ecarts = (l: typeof do_, t: boolean) => [...new Set(l.flatMap((n, i) => (n.tambour === t ? [n.note - do_[i].note] : [])))];
    expect(do_.some((n) => n.tambour)).toBe(true);
    expect([ecarts(fa, false), ecarts(si, false), ecarts(fa, true)]).toEqual([[5], [-1], [0]]);
    expect(await notes({ Graine: 11 }, "un boogie avec batterie")).toEqual(do_);
    expect(await notes({ Graine: 11 }, "une berceuse")).not.toEqual(do_);
  });

  it("montre le jeu de chaque note, avec sa loi quand le transformeur est probabiliste", async () => {
    const jouer = (m: ModeleQuiSait, fantaisie = 1) => lancer("composer-modele", { Graine: 7, Mesures: 4, Demande: "une valse lente à la flûte", Fantaisie: fantaisie }, [m]);
    const simple = await jouer(modele), prob = await jouer(probabiliste), droit = await jouer(probabiliste, 0.2);
    const notes = (r: typeof simple) => (r.affichage as unknown as AffichageDuJeu).voix.flatMap((v) => v.notes);
    const jouees = sequenceDepuisMidiDInstruments(new Uint8Array(await (prob.valeurs[0] as File).arrayBuffer())).sequence.notes;
    expect(notes(simple).length).toBeGreaterThan(0);
    for (const n of notes(simple)) expect([n.lois, n.retard, (n.force - 8) % 16]).toEqual([undefined, 0, 0]);
    expect(String(simple.valeurs[1])).not.toContain("jeu : ");
    // Ce qui est montré est ce qui est joué : la force exacte, et la place à la milliseconde.
    expect(notes(prob).map((n) => n.force).sort((a, b) => a - b)).toEqual(jouees.map((n) => n.velocite).sort((a, b) => a - b));
    const places = notes(prob).map((n) => Math.max(0, n.t + n.retard / 1000)).sort((a, b) => a - b), entendues = jouees.map((n) => n.debut).sort((a, b) => a - b);
    places.forEach((t, i) => expect(Math.abs(t - entendues[i])).toBeLessThan(0.002));
    expect(notes(prob).some((n) => n.retard !== 0)).toBe(true);
    expect(String(prob.valeurs[1])).toMatch(/^jeu : force de \d+ à \d+, placement de -?\d+ à \+?-?\d+ ms$/m);
    // La fantaisie élargit la loi montrée, et non sa moyenne.
    const large = (r: typeof simple) => notes(r)[0].lois!.force[1];
    expect(large(droit)).toBeLessThan(large(prob) / 4);
  });

  it("tire l'idée d'un numéro : le garder garde le caractère, en changer change la pièce", async () => {
    const jouer = (reglages: Record<string, number>) => lancer("composer-modele", { Graine: 7, Mesures: 3, "Graine de l'idée": 4, Demande: "une valse lente", ...reglages }, [variationnel]);
    const r = await jouer({}), octets = async (x: typeof r) => [...new Uint8Array(await (x.valeurs[0] as File).arrayBuffer())];
    expect(r.erreurRendue, r.message).toBe(false);
    expect(r.message).toContain("graine 7 · idée 4");
    expect(String(r.valeurs[1])).toMatch(/^idée : 4$/m);
    expect((r.affichage as unknown as AffichageDuJeu).idee).toHaveLength(16);
    expect(await octets(await jouer({}))).toEqual(await octets(r));
    const autre = await jouer({ "Graine de l'idée": 5 });
    expect(await octets(autre)).not.toEqual(await octets(r));
    expect((autre.affichage as unknown as AffichageDuJeu).idee).not.toEqual((r.affichage as unknown as AffichageDuJeu).idee);
    // À force nulle, l'idée ne compte plus : deux idées rendent la même pièce. Plus forte, elle en rend une autre.
    const force = async (f: number, idee: number) => octets(await jouer({ "Force de l'idée": f, "Graine de l'idée": idee }));
    expect(await force(0, 4)).toEqual(await force(0, 5));
    expect(await force(3, 4)).toEqual(await octets(r));
    expect(await force(6, 4)).not.toEqual(await octets(r));
    // À zéro, une idée neuve, dont le message donne le numéro.
    expect((await jouer({ "Graine de l'idée": 0 })).message).toMatch(/ · idée [1-9]\d*/);
  });

  it("lit l'idée dans une pièce branchée, et va de l'une à l'autre", async () => {
    const piece = async (demande: string, idee: number) => (await lancer("composer-modele", { Graine: idee, Mesures: 6, "Graine de l'idée": idee, Demande: demande }, [variationnel])).valeurs[0];
    const [a, b] = [await piece("une valse à la flûte", 1), await piece("un tango mineur", 2)];
    const jouer = async (entrees: unknown[], part: number) => {
      const r = await lancer("composer-modele", { Graine: 7, Mesures: 2, "Graine de l'idée": 4, "De A à B": part }, [variationnel, "une valse", ...entrees]);
      expect(r.erreurRendue, r.message).toBe(false);
      return { idee: (r.affichage as unknown as AffichageDuJeu).idee!, message: r.message };
    };
    const [deA, deB, milieu, loin, tiree] = [await jouer([a], 0), await jouer([a, b], 100), await jouer([a, b], 50), await jouer([a], 100), await jouer([], 0)];
    expect([deA.message, milieu.message, loin.message]).toEqual([expect.stringContaining("idée de la pièce A"), expect.stringContaining("idée à 50 % du chemin de A à B"), expect.stringContaining("idée à 100 % du chemin de la pièce A à l'idée 4")]);
    expect(deA.idee).not.toEqual(deB.idee);
    milieu.idee.forEach((x, i) => expect(x).toBeCloseTo((deA.idee[i] + deB.idee[i]) / 2, 5));
    loin.idee.forEach((x, i) => expect(x).toBeCloseTo(tiree.idee[i], 5));
  });

  it("dit qu'une pièce branchée ne sert pas à un modèle sans idée, et refuse ce qui n'est pas un MIDI", async () => {
    const midi = (await composer({ Demande: "une valse" })).valeurs[0], vaine = await lancer("composer-modele", { Graine: 7, Mesures: 2 }, [modele, "une valse", midi]);
    expect([vaine.erreurRendue, vaine.message]).toEqual([false, expect.stringContaining("⚠ ce modèle n'a pas d'idée")]);
    const faux = await lancer("composer-modele", { Graine: 7, Mesures: 2 }, [variationnel, "une valse", new File(["rien"], "x.mid")]);
    expect([faux.erreurRendue, faux.message]).toEqual([true, expect.stringContaining("« Pièce A » n'est pas un MIDI lisible")]);
  });

  it("refuse un modèle à blanc", async () => {
    const r = await lancer("composer-modele", {}, [aBlanc]);
    expect([r.erreurRendue, r.message]).toEqual([true, expect.stringContaining("à blanc")]);
  });
});

describe("« Éprouver un modèle »", () => {
  const eprouver = (pieces: Corpus["pieces"], n = 3) => lancer("eprouver-modele", { Demandes: n }, [modele, { ...corpus, pieces }]);

  it("compte étiquette par étiquette ce qui est compris et joué, à côté du hasard et de la relecture", async () => {
    const r = await eprouver(corpus.pieces.slice(54)), b = r.affichage as unknown as AffichageDuBilan, texte = String(r.valeurs[0]);
    expect(r.erreurRendue, r.message).toBe(false);
    expect([b.demandes, b.fuites, b.perteDeValidation]).toEqual([3, 0, 1]);
    expect(b.lignes[0].cle, "l'étiquette libre d'abord").toBe("genre");
    for (const l of b.lignes) {
      expect(l.dites).toBeGreaterThan(0);
      for (const n of [l.comprises, l.jouees]) expect(n).toBeLessThanOrEqual(l.dites);
      expect(texte).toContain(`${l.cle} : compris ${l.comprises}/${l.dites} · joué ${l.jouees}/${l.dites}`);
    }
    expect(b.perte, "un modèle qui ne sait rien répartit ses chances sur tous ses signes").toBeCloseTo(Math.log(modele.appris.vocabulaire.signes.length), 0);
    expect(r.message).toBe(`${b.entieres}/3 demandes tenues en entier · graine 1`);
    expect((await eprouver(corpus.pieces.slice(54))).valeurs).toEqual(r.valeurs);
  });

  it("dit combien de pièces le modèle avait déjà lues, et refuse un test qui ne parle pas ses mots", async () => {
    const r = await eprouver(corpus.pieces.slice(48, 56), 1);
    expect(r.message).toContain("6 pièces déjà lues");
    expect(String(r.valeurs[0])).toContain("ce bilan ne dit pas ce que le modèle vaut sur des pièces neuves");
    const muet = await eprouver(corpus.pieces.slice(54).map((p) => ({ ...p, etiquettes: {}, phrases: ["lutins"] })));
    expect([muet.erreurRendue, muet.message]).toEqual([true, expect.stringContaining("Aucune demande du test")]);
  });
});

describe("« Modèle appris »", () => {
  it("rend le dernier appris ou celui qu'on nomme, avec ses courbes, et dit celui qui manque", async () => {
    expect((await lancer("modele-appris")).message).toContain("Aucun modèle appris");
    const depot = depotDeModeles({ repertoireTravail: TRAVAIL }) as DepotDeModeles;
    for (const nom of ["un", "deux"]) await depot.enregistrer({ ...appris, modele: { ...modele, nom } });
    const dernier = await lancer("modele-appris"), un = await lancer("modele-appris", { "Modèle": "modele:un" });
    expect([(dernier.valeurs[0] as ModeleMidi).nom, (un.valeurs[0] as ModeleMidi).nom]).toEqual(["deux", "un"]);
    expect((un.affichage as unknown as AffichageDeLApprentissage).courbe).toHaveLength(modele.appris.courbe.length);
    expect(String(un.valeurs[1])).toContain("corpus : exercice · 48 pièces apprises, 6 de validation");
    const absent = await lancer("modele-appris", { "Modèle": "modele:trois" });
    expect([absent.erreurRendue, absent.message]).toEqual([true, "Le modèle « trois » n'est pas dans le répertoire de travail."]);
  });
});

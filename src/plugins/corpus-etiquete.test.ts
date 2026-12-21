// plugins/corpus-etiquete.test.ts — Les six nœuds du corpus, menés l'un après l'autre : fabriquer, écrire,
// lire, réunir, décrire, partager. Le pont de l'application de bureau est un dossier en mémoire.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { poserSurGrille } from "../audio/apprentissage/grille";
import { empreinteDeGrille } from "../audio/apprentissage/modele";
import type { Corpus } from "../audio/corpus";
import type { AffichageDuCorpus, AffichageDuPartage } from "./formes-des-canaux";
import { FICHE_CORPUS_FIN } from "./boucleSequencesGlobal";

const def = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const lancer = (id: string, reglages: Record<string, string | number> = {}, entrees: unknown[] = []) =>
  lancerFiche(def(id), reglages, { entrees: entrees as never[] });
const corpusDe = (v: unknown) => v as Corpus;
const grilles = (c: Corpus) => c.pieces.map((p) => empreinteDeGrille(poserSurGrille(p)));

let disque: Map<string, Uint8Array>, ecritures: number;
beforeEach(() => {
  disque = new Map();
  ecritures = 0;
  (globalThis as unknown as { window: unknown }).window = { api: {
    ecrireFichier: async (chemin: string, d: unknown) => {
      ecritures++;
      disque.set(chemin.replace(/\\/g, "/"), typeof d === "string" ? new TextEncoder().encode(d) : new Uint8Array(d as Uint8Array));
      return chemin;
    },
    lireBinaire: async (chemin: string) => disque.get(chemin.replace(/\\/g, "/")) ?? null,
    lireDossier: async (dossier: string, o: { extensions: string[] }) => {
      const racine = `${dossier.replace(/\\/g, "/")}/`, l = [...disque.keys()].filter((c) => c.startsWith(racine) && o.extensions.some((e) => c.endsWith(e)));
      return l.length || [...disque.keys()].some((c) => c.startsWith(racine)) ? l.map((chemin) => ({ chemin, nom: chemin.split("/").at(-1)!, relatif: chemin.slice(racine.length) })) : null;
    },
  } };
});
afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

const exercice = async (n = 60, graine = 3) => corpusDe((await lancer("corpus-exercice", { "Pièces": n, "Graine": graine })).valeurs[0]);

describe("un corpus écrit puis relu", () => {
  it("rend les mêmes notes, les mêmes étiquettes et les mêmes phrases", async () => {
    const c = await exercice(), ecrit = await lancer("ecrire-corpus-etiquete", { "Dossier": "D:/essai" }, [c]);
    expect(ecrit.message).toBe("60 pièces · D:/essai");
    expect([...disque.keys()].filter((k) => k.endsWith(".mid"))).toHaveLength(60);
    const lu = await lancer("lire-corpus-etiquete", { "Dossier": "D:/essai" }), r = corpusDe(lu.valeurs[0]);
    expect(lu.message).toBe("60 pièces");
    expect(r.nom).toBe("exercice");
    expect(grilles(r)).toEqual(grilles(c));
    expect(r.pieces.map((p) => [p.etiquettes, p.phrases, p.tonalite?.tonique, p.tonalite?.mode])).toEqual(c.pieces.map((p) => [p.etiquettes, p.phrases, p.tonalite?.tonique, p.tonalite?.mode]));
  });

  it("ne se réécrit pas, garde une correction faite à la table, et ne couvre pas un autre corpus", async () => {
    const c = await exercice(12);
    await lancer("ecrire-corpus-etiquete", { "Dossier": "D:/essai" }, [c]);
    const table = new TextDecoder().decode(disque.get("D:/essai/pieces.tsv")!);
    disque.set("D:/essai/pieces.tsv", new TextEncoder().encode(table.replace(/\t(valse|marche|berceuse|boogie|tango)\t/, "\tpolka\t")));
    const avant = ecritures;
    expect((await lancer("ecrire-corpus-etiquete", { "Dossier": "D:/essai" }, [c])).message).toBe("déjà écrit");
    expect(ecritures).toBe(avant);
    const r = corpusDe((await lancer("lire-corpus-etiquete", { "Dossier": "D:/essai" })).valeurs[0]);
    expect(r.pieces.filter((p) => p.etiquettes?.genre === "polka")).toHaveLength(1);
    const autre = await exercice(12, 4), refuse = await lancer("ecrire-corpus-etiquete", { "Dossier": "D:/essai" }, [autre]);
    expect(refuse.erreurRendue).toBe(true);
    expect(refuse.message).toContain("Un autre corpus");
    expect(ecritures).toBe(avant);
    expect((await lancer("ecrire-corpus-etiquete", { "Dossier": "D:/essai", "Si un corpus s'y trouve": "Écraser" }, [autre])).erreurRendue).toBe(false);
  });

  it("nomme ce qui manque, compte ce que la table ignore, et refuse une table sans fichiers", async () => {
    await lancer("ecrire-corpus-etiquete", { "Dossier": "D:/essai" }, [await exercice(12)]);
    disque.delete("D:/essai/midi/exercice-0003.mid");
    disque.set("D:/essai/midi/exercice-0004.mid", new Uint8Array([1, 2, 3]));
    disque.set("D:/essai/midi/intrus.mid", disque.get("D:/essai/midi/exercice-0001.mid")!);
    const lu = await lancer("lire-corpus-etiquete", { "Dossier": "D:/essai" }), rapport = String(lu.valeurs[1]);
    expect(lu.message).toBe("10 pièces · 2 non lues");
    expect(rapport).toContain("absents du dossier (1) : midi/exercice-0003.mid");
    expect(rapport).toContain("illisibles ou sans note (1) : midi/exercice-0004.mid");
    expect(rapport).toContain("1 fichiers MIDI que la table ne nomme pas");
    disque.set("D:/essai/pieces.tsv", new TextEncoder().encode("titre\tgenre\na\tvalse\n"));
    expect((await lancer("lire-corpus-etiquete", { "Dossier": "D:/essai" })).message).toContain("n'a pas de colonne « fichier »");
  });
});

describe("décrire, réunir, partager", () => {
  it("DÉCRIRE lit dans les notes ce que la règle avait choisi, sans toucher au genre", async () => {
    const c = await exercice(), r = await lancer("decrire-corpus", {}, [c]), d = corpusDe(r.valeurs[0]);
    expect(r.message).toBe("60 pièces · 6 étiquettes · 16 valeurs rares · petit corpus");
    expect(d.pieces.map((p) => p.etiquettes?.genre)).toEqual(c.pieces.map((p) => p.etiquettes?.genre));
    expect(d.pieces.map((p) => p.etiquettes?.mode)).toEqual(c.pieces.map((p) => p.tonalite?.mode));
    expect(d.pieces.map((p) => p.etiquettes?.batterie)).toEqual(c.pieces.map((p) => (p.sequence.voix!.some((v) => v.batterie) ? "avec batterie" : "sans batterie")));
    const a = r.affichage as unknown as AffichageDuCorpus;
    for (const e of a.etiquettes) expect(e.valeurs.reduce((s, v) => s + v.n, 0) + e.sans).toBe(60);
    expect(c.pieces[0].etiquettes).toEqual({ genre: c.pieces[0].etiquettes!.genre });
  });

  it("DÉCRIRE écrit ses étiquettes dans la langue demandée", async () => {
    const d = corpusDe((await lancer("decrire-corpus", { "Langue des étiquettes": "Anglais" }, [await exercice(12)])).valeurs[0]);
    expect(new Set(d.pieces.map((p) => p.etiquettes?.batterie))).toEqual(new Set(["with drums", "without drums"]));
    expect(d.langue).toBe("en");
  });

  it("RÉUNIR garde chaque pièce, distingue les noms, et signale une autre langue", async () => {
    const a = await exercice(12), b = corpusDe((await lancer("corpus-exercice", { "Pièces": 10, "Langue des phrases": "Anglais" })).valeurs[0]);
    const r = await lancer("reunir-corpus", {}, [a, null, b]), reuni = corpusDe(r.valeurs[0]);
    expect(r.message).toBe("22 pièces · 2 corpus");
    expect(new Set(reuni.pieces.map((p) => p.source)).size).toBe(22);
    expect(reuni.pieces.map((p) => p.provenance)).toEqual([...a.pieces.map(() => "exercice"), ...b.pieces.map(() => "exercise")]);
    expect(String(r.valeurs[1])).toContain("exercise : 10 pièces · étiquettes dans une autre langue");
  });

  it("PARTAGER rend trois parts sans pièce commune, et montre ce que chacune contient", async () => {
    const d = corpusDe((await lancer("decrire-corpus", {}, [await exercice(200)])).valeurs[0]);
    const r = await lancer("partager-corpus", { "Validation": 15, "Test": 10 }, [d]), parts = r.valeurs.slice(0, 3).map(corpusDe);
    expect(parts.map((p) => p.pieces.length)).toEqual([150, 30, 20]);
    expect(parts.map((p) => p.part)).toEqual(["apprentissage", "validation", "test"]);
    expect(new Set(parts.flatMap(grilles)).size).toBe(new Set(grilles(d)).size);
    const a = r.affichage as unknown as AffichageDuPartage;
    for (const e of a.etiquettes) expect([0, 1, 2].map((i) => e.valeurs.reduce((s, v) => s + v.n[i], 0))).toEqual([150, 30, 20]);
    const encore = await lancer("partager-corpus", { "Validation": 15, "Test": 10 }, [d]);
    expect(encore.valeurs.slice(0, 3).map((v) => corpusDe(v).pieces.map((p) => p.source))).toEqual(parts.map((p) => p.pieces.map((x) => x.source)));
  });

  it("PARTAGER par alliances ne met au test que des réunions d'étiquettes jamais apprises", async () => {
    const d = corpusDe((await lancer("decrire-corpus", {}, [await exercice(1000)])).valeurs[0]);
    const r = await lancer("partager-corpus", { "Façon": "Alliances jamais vues" }, [d]), [app, val, test] = r.valeurs.slice(0, 3).map(corpusDe);
    const cles = ["batterie", "genre", "instrument", "mode", "tempo"], alliance = (p: Corpus["pieces"][number]) => cles.map((k) => p.etiquettes![k]).join(" · ");
    const vues = new Set([...app.pieces, ...val.pieces].map(alliance));
    expect(test.pieces.length).toBeGreaterThan(80);
    expect(test.pieces.filter((p) => vues.has(alliance(p)))).toEqual([]);
    for (const k of cles) expect(new Set(app.pieces.map((p) => p.etiquettes![k]))).toEqual(new Set(d.pieces.map((p) => p.etiquettes![k])));
  });

  it("PARTAGER refuse des alliances sans étiquettes, et une part vide", async () => {
    const nu = { pieces: (await exercice(60)).pieces.map(({ etiquettes: _, ...p }) => p) };
    expect((await lancer("partager-corpus", { "Façon": "Alliances jamais vues" }, [nu])).message).toContain("Aucune étiquette ne varie");
    const petit = { pieces: (await exercice(10)).pieces.slice(0, 2) };
    expect((await lancer("partager-corpus", {}, [petit])).erreurRendue).toBe(true);
  });

  it("un corpus en fabrication s'attend, sans erreur", async () => {
    const c = { ...(await exercice(10)), enCours: { piece: 1, pieces: 3 } };
    for (const id of ["decrire-corpus", "partager-corpus", "ecrire-corpus-etiquete", "reunir-corpus"]) {
      const r = await lancer(id, {}, [c]);
      expect(r.message, id).toContain("corpus en fabrication, pièce 1/3");
    }
  });
});

describe("« Fabriquer un corpus (fin) » reçoit les étiquettes et les phrases", () => {
  it("écrites clé par clé, ou d'un seul mot", async () => {
    const sequence = (await exercice(10)).pieces[0].sequence;
    const r = await lancer(FICHE_CORPUS_FIN, {}, [sequence, "1", "genre : valse ; Meter = 3/4\népoque : baroque", "une valse\nun air de bal"]);
    expect(corpusDe(r.valeurs[0]).pieces[0]).toMatchObject({ etiquettes: { genre: "valse", mesure: "3/4", "époque": "baroque" }, phrases: ["une valse", "un air de bal"] });
    expect(corpusDe((await lancer(FICHE_CORPUS_FIN, {}, [sequence, "1", "tango"])).valeurs[0]).pieces[0].etiquettes).toEqual({ genre: "tango" });
    const sans = corpusDe((await lancer(FICHE_CORPUS_FIN, {}, [sequence, "1"])).valeurs[0]).pieces[0];
    expect("etiquettes" in sans || "phrases" in sans).toBe(false);
  });
});

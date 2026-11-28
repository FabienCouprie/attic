// audio/compositeur-lecture.test.ts — Une phrase se lit par la grille, et par elle seule : la plus
// longue correspondance, les propositions, les replis de {voix}, les remplacements et les mots ignorés.

import { describe, expect, it } from "vitest";
import { lireGrille } from "./compositeur-grille";
import { type Lecture, lirePhrase } from "./compositeur-lecture";

const GRILLE = lireGrille([
  "[voix]",
  "la mélodie | mélodie | melody | the melody => voix=melodie",
  "la basse | basse | bass => voix=basse",
  "la batterie | batterie | drums => voix=batterie",
  "[liaisons]",
  "et | puis | mais | and | then => liaison=efface",
  "avec | with => liaison=ouvre",
  "sans | without => liaison=coupe ; {voix}.present=non",
  "[mots vides]",
  "une | un | le | la | a | the =>",
  "[toujours]",
  "=> voix-principale=melodie ; harmonie.Tempo=120",
  "=> melodie.Instrument=1",
  "[genre]",
  "valse | waltz => harmonie.Temps par mesure=3",
  "valse viennoise => harmonie.Temps par mesure=3 ; groove.Groove=90,90,110,110,100,100",
  "[tempo]",
  "lent | lente | slow => harmonie.Tempo=72",
  "rapide | fast => harmonie.Tempo=150",
  "{n} bpm => harmonie.Tempo={n}",
  "[forme]",
  "entre tard | entrent tard | comes in late => {voix}.entree=6-",
  "entre tôt | entrent tôt => {voix}.entree=1-2",
  "[instruments]",
  "au violon | violon | violin => {voix}.Instrument=40",
  "[tonalité]",
  "en {note} mineur | in {note} minor => tonalite={note} ; mode=mineur",
].join("\n"));

/** La valeur posée pour une cible et un réglage, ou undefined. */
const valeur = (l: Lecture, cible: string | null, reglage: string) =>
  l.affectations.find((a) => a.cible === cible && a.reglage === reglage)?.valeur;

describe("une phrase entière", () => {
  const l = lirePhrase("une valse lente, la mélodie au violon entre tard", GRILLE);
  it("pose ce que chaque mot porte, par-dessus [toujours]", () => {
    expect(valeur(l, "harmonie", "Temps par mesure")).toBe("3");
    expect(valeur(l, "harmonie", "Tempo")).toBe("72");
    expect(valeur(l, "melodie", "Instrument")).toBe("40");
    expect(valeur(l, "melodie", "entree")).toBe("6-");
    expect(valeur(l, null, "voix-principale")).toBe("melodie");
  });
  it("dit les mots lus, dans l'ordre, et tait les mots vides", () => {
    expect(l.reconnus.map((r) => r.mots)).toEqual(["valse", "lente", "la mélodie", "au violon", "entre tard"]);
    expect(l.reconnus[2].affectations).toEqual([{ cible: null, reglage: "voix", valeur: "melodie" }]);
    expect(l.ignores).toEqual([]);
    expect(l.rolesNommes).toEqual(["melodie"]);
  });
  it("ne dit pas qu'un mot remplace [toujours] : c'est ce qu'il est là pour faire", () => {
    expect(l.remplacements).toEqual([]);
  });
});

describe("la correspondance", () => {
  it("prend la plus longue : « valse viennoise » l'emporte sur « valse »", () => {
    expect(valeur(lirePhrase("une valse viennoise", GRILLE), "groove", "Groove")).toBe("90,90,110,110,100,100");
    expect(valeur(lirePhrase("une valse", GRILLE), "groove", "Groove")).toBeUndefined();
  });
  it("lit sans accents ni casse", () => {
    const a = lirePhrase("UNE VALSE LENTE, LA MELODIE ENTRE TARD", GRILLE);
    const b = lirePhrase("une valse lente, la mélodie entre tard", GRILLE);
    expect(a.affectations).toEqual(b.affectations);
    expect(valeur(a, "melodie", "entree")).toBe("6-");
  });
  it("remplit les cases : un tempo en nombre, une tonalité en note", () => {
    expect(valeur(lirePhrase("à 140 bpm", GRILLE), "harmonie", "Tempo")).toBe("140");
    expect(valeur(lirePhrase("en ré mineur", GRILLE), null, "tonalite")).toBe("2");
    expect(valeur(lirePhrase("en sol mineur", GRILLE), null, "tonalite")).toBe("7");
    expect(valeur(lirePhrase("in a minor", GRILLE), null, "tonalite")).toBe("9");
    expect(valeur(lirePhrase("en mi bémol mineur", GRILLE), null, "tonalite")).toBe("3");
    expect(valeur(lirePhrase("en do dièse mineur", GRILLE), null, "tonalite")).toBe("1");
  });
  it("ne lit pas « la » de « la mélodie » comme la note la", () => {
    const l = lirePhrase("la mélodie entre tard", GRILLE);
    expect(valeur(l, null, "tonalite")).toBeUndefined();
    expect(l.rolesNommes).toEqual(["melodie"]);
    expect(valeur(l, "melodie", "entree")).toBe("6-");
  });
  it("ne lit un mot de la grille que si tous ses jetons y sont", () => {
    const l = lirePhrase("la valse en sol", GRILLE);
    expect(valeur(l, null, "tonalite")).toBeUndefined();
    expect(l.rolesNommes).toEqual([]);
    expect(l.ignores).toEqual(["en", "sol"]);
  });
  it("ignore ce qu'aucune entrée ne lit, et le dit", () => {
    expect(lirePhrase("une valse étrange et douce", GRILLE).ignores).toEqual(["étrange", "douce"]);
  });
});

describe("les propositions et {voix}", () => {
  it("fond une proposition qui ne fait que nommer dans la suivante : les deux rôles sont visés", () => {
    const l = lirePhrase("la basse et la batterie entrent tôt", GRILLE);
    expect(valeur(l, "basse", "entree")).toBe("1-2");
    expect(valeur(l, "batterie", "entree")).toBe("1-2");
    expect(l.replis).toEqual([]);
  });
  it("à travers une coupure dure, se tourne vers les rôles de la proposition d'avant, et le dit", () => {
    const l = lirePhrase("la basse, entre tard", GRILLE);
    expect(valeur(l, "basse", "entree")).toBe("6-");
    expect(l.replis).toEqual([{ mots: "entre tard", roles: ["basse"], raison: "precedente" }]);
  });
  it("sans aucun rôle nommé, se tourne vers la voix principale, et le dit", () => {
    const l = lirePhrase("entre tard", GRILLE);
    expect(valeur(l, "melodie", "entree")).toBe("6-");
    expect(l.replis).toEqual([{ mots: "entre tard", roles: ["melodie"], raison: "principale" }]);
  });
  it("sans voix principale, ne vise rien, et le dit", () => {
    const g = lireGrille("[voix]\nla basse => voix=basse\n[forme]\nentre tard => {voix}.entree=6-");
    const l = lirePhrase("entre tard", g);
    expect(l.affectations).toEqual([]);
    expect(l.replis).toEqual([{ mots: "entre tard", roles: [], raison: "aucune" }]);
  });
  it("« sans » coupe et vise le rôle qui le suit : la batterie est retirée", () => {
    const l = lirePhrase("une valse sans batterie", GRILLE);
    expect(valeur(l, "batterie", "present")).toBe("non");
    expect(valeur(l, "harmonie", "Temps par mesure")).toBe("3");
  });
  it("« avec » ouvre une proposition que le rôle d'avant rejoint", () => {
    expect(valeur(lirePhrase("la mélodie avec le violon", GRILLE), "melodie", "Instrument")).toBe("40");
  });
  it("lit l'anglais par les mêmes règles", () => {
    const l = lirePhrase("a slow waltz, the melody comes in late", GRILLE);
    expect(valeur(l, "harmonie", "Tempo")).toBe("72");
    expect(valeur(l, "melodie", "entree")).toBe("6-");
  });
});

describe("les remplacements", () => {
  it("le mot le plus tardif l'emporte, et le remplacement se dit", () => {
    const l = lirePhrase("lent puis rapide", GRILLE);
    expect(valeur(l, "harmonie", "Tempo")).toBe("150");
    expect(l.remplacements).toEqual([{ cle: "harmonie.Tempo", avant: "72", apres: "150", motsAvant: "lent", motsApres: "rapide" }]);
  });
  it("garde le rang du premier dépôt : la lecture suit l'ordre de la grille", () => {
    const l = lirePhrase("rapide", GRILLE);
    expect(l.affectations.map((a) => `${a.cible ?? ""}.${a.reglage}`)).toEqual([".voix-principale", "harmonie.Tempo", "melodie.Instrument"]);
  });
});

it("rend la même lecture pour la même phrase et la même grille", () => {
  const phrase = "une valse viennoise lente en sol mineur, la basse et la batterie entrent tôt, la mélodie au violon entre tard";
  expect(lirePhrase(phrase, GRILLE)).toEqual(lirePhrase(phrase, GRILLE));
});

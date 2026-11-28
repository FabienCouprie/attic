// plugins/voix-de-la-matrice.test.ts — La « Matrice d'activité » et les sept nœuds qui y lisent une
// voix, posés à leurs défauts et reliés : aucun ne lève, dans les deux langues.
//
// LE DÉFAUT QU'IL GARDE, relevé par Fabien le 2026-11-28 sur un graphe de travail : chaque nœud de voix
// partait de « v1 » dans les deux langues, quand la matrice part de sept voix nommées. Deux nœuds posés
// et reliés échouaient donc toujours, sur « la matrice n'a pas de voix « v1 » », et le motif
// conditionnel, qui compte une voix absente comme muette, ne s'écrivait jamais, sans rien dire. Chaque
// nœud part désormais du nom de la ligne qui lui revient, et une voix absente lève une faute qui nomme
// les voix que la matrice porte.
//
// LES RÉGLAGES SONT CEUX QUE L'APPLICATION POSE à la création d'un nœud (`ui/hooks/useDepot.ts`), dans
// la langue de l'interface ; et, pour un graphe écrit à la main qui ne porte aucune clé, ceux que le
// moteur relit alors, le défaut français (`core/contexte-de-passe.ts`).

import { describe, expect, it } from "vitest";
import { entreesDEssai, lancerFiche, type Reglages } from "../audio/lancer-fiche";
import { VOIX_DE_LA_MATRICE_PAR_DEFAUT } from "../audio/valeurs-essai";
import { lireVoix } from "../audio/soundhelix-arrangement";
import { defautCanoniqueChoix, defautParametre, type Langue } from "../i18n";
import type { FicheAudio } from "../audio/types-domaine";
import { fiches as fichesArpegeNappe } from "./arpege-nappe";
import { fiches as fichesBatterie } from "./batterie-soundhelix";
import { fiches as fichesHarmonie } from "./harmonie-motifs";
import { fiches as fichesMasque } from "./masque-activite";
import { VOIX_PAR_DEFAUT, VOIX_PAR_DEFAUT_EN, fiches as fichesMatrice } from "./matrice-activite";
import { fiches as fichesMelodie } from "./melodie-harmonie";
import { fiches as fichesVoix } from "./voix-sur-accord";

const TOUTES: FicheAudio[] = [...fichesArpegeNappe, ...fichesBatterie, ...fichesHarmonie, ...fichesMasque,
  ...fichesMatrice, ...fichesMelodie, ...fichesVoix];
const fiche = (id: string) => TOUTES.find((f) => f.id === id)!;

async function avecLangue<T>(langue: Langue, f: () => Promise<T>): Promise<T> {
  const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (c: string) => (c === "attic-lang" ? langue : null), setItem: () => {} },
    configurable: true, writable: true,
  });
  try { return await f(); } finally {
    if (avant) Object.defineProperty(globalThis, "localStorage", avant);
    else delete (globalThis as unknown as Record<string, unknown>).localStorage;
  }
}

/** Les réglages d'un nœud tel que l'application le pose, dans la langue de l'interface. */
function pose(f: FicheAudio, langue: Langue): Reglages {
  return Object.fromEntries(f.parametres.map((p) => [p.nom, p.type === "choix" ? defautCanoniqueChoix(p) : defautParametre(p, langue)]));
}

/** Seize sections d'une mesure. */
async function harmonie(): Promise<File> {
  return (await lancerFiche(fiche("harmonie-motifs"), { "Motifs d'accords": "Am/4,+F/4,+C/4,+G/4", Mesures: 16, "Tics par temps": "4" },
    { entrees: [] })).valeurs[0] as File;
}

/** Ce que rend un nœud, ou ce qu'il dit quand il échoue, pour que l'échec se lise dans le rapport. */
function sansFaute(r: Awaited<ReturnType<typeof lancerFiche>>): string {
  return r.levee ?? (r.erreurRendue ? r.message : "");
}

const FORMES = [
  { nom: "posés en français", langue: "fr" as Langue, reglages: (f: FicheAudio) => pose(f, "fr") },
  { nom: "posés en anglais", langue: "en" as Langue, reglages: (f: FicheAudio) => pose(f, "en") },
  { nom: "sans clé, l'interface en français", langue: "fr" as Langue, reglages: () => ({}) },
  { nom: "sans clé, l'interface en anglais", langue: "en" as Langue, reglages: () => ({}) },
];

describe("la matrice d'activité et les nœuds qui la lisent, tous à leurs défauts", () => {
  for (const forme of FORMES) {
    it(`se relient sans faute, ${forme.nom}`, () => avecLangue(forme.langue, async () => {
      const h = await harmonie();
      const lancer = (id: string, entrees: unknown[], en: Reglages = {}) =>
        lancerFiche(fiche(id), { ...forme.reglages(fiche(id)), ...en }, { entrees });
      const m = await lancer("matrice-activite", [h], { Graine: 11 });
      expect(sansFaute(m)).toBe("");
      const matrice = m.valeurs[0] as string;

      for (const [id, entrees] of [
        ["arpege-duree-accord", [h, matrice, null]],
        ["nappe-accords", [h, matrice]],
        ["voix-sur-accord", [h, matrice, null]],
        ["melodie-harmonie", [h, matrice, null]],
        ["batterie-motifs", [h, matrice, null, null, null, null]],
      ] as [string, unknown[]][]) {
        const r = await lancer(id, entrees);
        expect(sansFaute(r), id).toBe("");
        expect(Number(/^(\d+) notes/.exec(r.message)?.[1]), `${id} : ${r.message}`).toBeGreaterThan(0);
      }

      const arpege = (await lancer("arpege-duree-accord", [h, null, null])).valeurs[0];
      const masque = await lancer("masque-activite", [arpege, h, matrice]);
      expect(sansFaute(masque), "masque-activite").toBe("");

      // LE MOTIF CONDITIONNEL NE LÈVE PAS SUR UNE VOIX ABSENTE AVANT CE TEST : il la comptait muette, et
      // « Après » à +v1 ne tenait jamais. Le motif doit donc s'écrire au moins une fois, à l'entrée de la
      // voix de batterie, que la matrice par défaut fait entrer à la troisième section au plus tôt.
      const batterie = (await lancer("batterie-motifs", [h, matrice, null, null, null, null])).valeurs[0];
      const conditionnel = await lancer("motif-conditionnel", [batterie, h, matrice, null]);
      expect(sansFaute(conditionnel), "motif-conditionnel").toBe("");
      expect(Number(/(\d+) (frontière|boundar)/.exec(conditionnel.message)?.[1]), conditionnel.message).toBeGreaterThan(0);
    }));
  }
});

describe("le banc nourrit chaque nœud de voix d'une matrice qu'il sait lire", () => {
  it("les voix de la matrice d'essai sont celles de la matrice par défaut, dans les deux langues", () => {
    expect(VOIX_DE_LA_MATRICE_PAR_DEFAUT).toEqual([...lireVoix(VOIX_PAR_DEFAUT), ...lireVoix(VOIX_PAR_DEFAUT_EN)].map((v) => v.nom));
  });

  // AVANT CE CAS, LE BANC NE MESURAIT AUCUN DE CES NŒUDS : la matrice d'essai n'avait qu'une colonne
  // et l'harmonie d'essai quinze sections, et chacun refusait sur « la voix « v1 » a 1 sections ».
  for (const langue of ["fr", "en"] as Langue[]) {
    it(`chaque nœud, posé ${langue === "fr" ? "en français" : "en anglais"}, tourne sur les entrées d'essai`, () => avecLangue(langue, async () => {
      for (const id of ["arpege-duree-accord", "nappe-accords", "voix-sur-accord", "melodie-harmonie", "batterie-motifs",
        "masque-activite", "motif-conditionnel"]) {
        // TOUTES LES ENTRÉES SONT NOURRIES, les quatre « Motif » de la batterie comprises : elles ne
        // déclaraient pas le contenu `motif`, et le banc leur donnait un texte qu'elle refusait.
        const r = await lancerFiche(fiche(id), pose(fiche(id), langue), { entrees: entreesDEssai(fiche(id)) });
        expect(sansFaute(r), id).toBe("");
      }
    }));
  }
});

describe("une voix que la matrice n'a pas se dit avec celles qu'elle a", () => {
  const MATRICE = "nappe  xxxx\nbasse  .xxx";

  for (const [id, reglages, entrees] of [
    ["arpege-duree-accord", { Voix: "v1" }, (h: File) => [h, MATRICE, null]],
    ["nappe-accords", { Voix: "v1" }, (h: File) => [h, MATRICE]],
    ["voix-sur-accord", { Voix: "v1" }, (h: File) => [h, MATRICE, null]],
    ["melodie-harmonie", { Voix: "v1" }, (h: File) => [h, MATRICE, null]],
    ["batterie-motifs", { Lignes: "36  v1  0,-,-,-" }, (h: File) => [h, MATRICE, null, null, null, null]],
    ["masque-activite", { Voix: "v1" }, (h: File) => [h, h, MATRICE]],
    ["motif-conditionnel", { Avant: "-nappe", "Après": "+v1" }, (h: File) => [h, h, MATRICE, null]],
  ] as [string, Reglages, (h: File) => unknown[]][]) {
    it(id, async () => {
      const h = (await lancerFiche(fiche("harmonie-motifs"), { "Motifs d'accords": "Am/4,+F/4,+C/4,+G/4", Mesures: 4, "Tics par temps": "4" },
        { entrees: [] })).valeurs[0] as File;
      const fr = await avecLangue("fr", () => lancerFiche(fiche(id), reglages, { entrees: entrees(h) }));
      expect(fr.erreurRendue, fr.levee ?? fr.message).toBe(true);
      expect(fr.message).toBe("la matrice n'a pas de voix « v1 » ; elle a : nappe, basse");
      const en = await avecLangue("en", () => lancerFiche(fiche(id), reglages, { entrees: entrees(h) }));
      expect(en.message).toBe("the matrix has no voice « v1 »; it has: nappe, basse");
    });
  }

  it("une matrice sans voix le dit", async () => {
    const h = await harmonie();
    const r = await lancerFiche(fiche("nappe-accords"), { Voix: "nappe" }, { entrees: [h, "# aucune voix"] });
    expect(r.message).toBe("la matrice n'a pas de voix « nappe », ni aucune autre");
  });
});

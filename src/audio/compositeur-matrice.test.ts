// audio/compositeur-matrice.test.ts — Une matrice d'activité se trouve quelles que soient les voix
// retirées : le constructeur ne demande à la matrice que des comptes que les voix présentes tiennent.
//
// LOT L0 DU PLAN DU 2026-11-29 (« Composer par styles »). Relevé avant lui : un ensemble sans nappe,
// sans arpège ni batterie rendait « aucune matrice en 100000 essais · le plus souvent bloquée :
// « entree » de « melodie » ». L'« Entrée » 1,2,3,4 voulait quatre voix à la quatrième section, quand
// la mélodie et le contrechant n'avaient le droit d'entrer qu'à la cinquième. LE TEST JOUE l'harmonie
// et la matrice du graphe bâti, sur trente graines : un garde qui ne lirait que les réglages
// passerait sur une matrice introuvable, et une seule graine peut tomber juste par chance. Sans la
// basse ne tombait qu'à la vingt-cinquième, et ce défaut-là existait avant le lot.
//
// VU ROUGE, règle par règle de `compositeur-matrice.ts` retirée : la règle 0 sur deux ensembles à
// l'entrée et deux à la sortie, la 1 sur six, la 2 sur trois, la 4 sur deux, la 5 sur onze ; et
// avant le lot, huit ensembles sur dix-huit tombaient.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { lancerFiche } from "./lancer-fiche";
import { lireGrille } from "./compositeur-grille";
import { grilleParDefaut } from "./compositeur-grille-defaut";
import { lirePhrase } from "./compositeur-lecture";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { comptesTenables } from "./compositeur-matrice";
import { lireActivite } from "./soundhelix-activite";
import { lireVoix } from "./soundhelix-arrangement";

type Fiche = { id: string; parametres: ParametreDef[]; entrees?: unknown[] };
const fiches = new Map((toutesLesFiches as unknown as Fiche[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };
const GRILLE = lireGrille(grilleParDefaut("fr"));

/** Le graphe bâti pour une phrase, son harmonie jouée, puis sa matrice jouée sur cette harmonie. */
async function matriceDe(phrase: string) {
  const g = batirGraphe(lirePhrase(phrase, GRILLE), CATALOGUE, phrase);
  const reglages = (cle: string) => g.noeuds.find((n) => n.cle === cle)!.parametres;
  const h = await lancerFiche(fiches.get("harmonie-motifs") as never, reglages("harmonie"), { entrees: [] });
  expect(h.erreurRendue, h.message).toBe(false);
  const m = await lancerFiche(fiches.get("matrice-activite") as never, reglages("matrice"), { entrees: [h.valeurs[0]] });
  return { g, m, contraintes: lireVoix(String(reglages("matrice")["Voix"])) };
}

/** Les ensembles éprouvés : chaque voix retirée seule, puis les ensembles réduits que le plan nomme. */
const PHRASES = [
  "", "sans la nappe", "sans la basse", "sans l'arpège", "sans l'accompagnement", "sans le contrechant",
  "sans la mélodie", "sans la batterie", "tutti",
  "sans la nappe, sans l'arpège, sans la batterie",
  "court, sans la nappe, sans l'arpège, sans la batterie",
  "seulement les accords", "seulement la nappe", "seulement la mélodie",
  "seulement la mélodie et la basse", "seulement la batterie et les claves",
  // UNE VOIX QUI ENTRE OU SORT AU MILIEU : le minimum du milieu ne compte que les voix qui y jouent.
  "seulement la mélodie et la basse, la mélodie entre tard", "seulement la mélodie et la basse, la basse sort tôt",
  "une valse sans la batterie", "une valse, seulement les accords",
];
const GRAINES = Array.from({ length: 30 }, (_, k) => k + 1);

// DES LIGNES QUE LA GRILLE ÉCRIT ELLE-MÊME NE S'OUVRENT PAS : les comptes se bornent sans supposer des
// fenêtres ou des parts que les lignes, gardées telles quelles, n'auraient pas.
it("sans ouverture, ni fenêtre ni part ne bouge, et les comptes restent bornés", () => {
  const voix = lireVoix("accomp    part=30-70 entree=5- longueur=2-");
  const comptes = { entree: [1, 2, 3, 4], sortie: [3, 2], min: 3, max: 6 };
  const ouverts = comptesTenables(voix, comptes);
  expect([ouverts.entreesOuvertes, ouverts.parts, ouverts.entree]).toEqual([["accomp"], { accomp: 100 }, [1, 1, 1, 1]]);
  const fermes = comptesTenables(voix, comptes, false);
  expect([fermes.entreesOuvertes, fermes.parts, fermes.entree, fermes.sortie, fermes.min, fermes.max])
    .toEqual([[], {}, [0, 0, 0, 0], [1, 1], 1, 1]);
});

// CE QUE LES VOIX TIENNENT N'EST PAS TOUCHÉ : les bornes ne changent ni les comptes ni les parts de la
// grille par défaut, du tutti, ni de la phrase de l'exemple livré « Une valse composée par la grille ».
describe("un ensemble qui tient garde ses comptes et ses parts", () => {
  for (const phrase of ["", "tutti", "une valse lente et sombre en sol mineur, la mélodie au violon entre tard"]) {
    it(`« ${phrase || "(la grille seule)"} »`, () => {
      const g = batirGraphe(lirePhrase(phrase, GRILLE), CATALOGUE, phrase);
      const m = g.noeuds.find((n) => n.cle === "matrice")!.parametres;
      expect([m["Entrée"], m["Sortie"], m["Voix actives min"]]).toEqual([undefined, undefined, undefined]);
      expect(m["Voix actives max"]).toBe(phrase === "tutti" ? 8 : undefined);
      const parts = String(m["Voix"]).split("\n").map((l) => `${l.split(/\s+/)[0]} ${/part=(\S+)/.exec(l)?.[1]}`);
      expect(parts).toEqual(expect.arrayContaining(["nappe 50-90", "basse 50-90", "arpege 30-70", "accomp 30-70", "contre 10-40", "melodie 20-50", "batterie 40-80"]));
    });
  }
});

describe("la matrice se trouve quelles que soient les voix retirées", () => {
  for (const phrase of PHRASES) {
    it(`« ${phrase || "(la grille seule)"} », graines ${GRAINES.join(", ")}`, async () => {
      for (const graine of GRAINES) {
        const { g, m, contraintes } = await matriceDe(`${phrase}, graine ${graine}`);
        expect(m.levee, `graine ${graine}`).toBeNull();
        expect(m.erreurRendue, `graine ${graine} : ${m.message}`).toBe(false);
        const lue = lireActivite(String(m.valeurs[0]));
        expect(lue.map((v) => v.nom)).toEqual(g.voix.map((v) => v.role));
        // UNE VOIX PRÉSENTE JOUE, sauf celle que sa ligne dit muette : posée, elle doit s'entendre.
        for (const v of lue) {
          if (contraintes.find((c) => c.nom === v.nom)?.muette) continue;
          expect(v.sections.some(Boolean), `graine ${graine} : « ${v.nom} » ne joue jamais`).toBe(true);
        }
        // LE MORCEAU NE COMMENCE NI NE FINIT PAR UNE SECTION MUETTE : la batterie seule ouvre le morceau
        // même si elle était écrite pour entrer à la troisième section, après d'autres voix.
        const derniere = lue[0].sections.length - 1;
        expect(lue.some((v) => v.sections[0]), `graine ${graine} : la première section se tait`).toBe(true);
        expect(lue.some((v) => v.sections[derniere]), `graine ${graine} : la dernière section se tait`).toBe(true);
      }
    }, 180_000);
  }
});

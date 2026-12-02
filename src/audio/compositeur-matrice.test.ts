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
import { type Affectation, type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { comptesTenables } from "./compositeur-matrice";
import { ROLES, type Role } from "./compositeur-styles";
import { lireActivite } from "./soundhelix-activite";
import { lireVoix } from "./soundhelix-arrangement";

type Fiche = { id: string; parametres: ParametreDef[]; entrees?: unknown[] };
const fiches = new Map((toutesLesFiches as unknown as Fiche[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

/**
 * Un ensemble de voix, toutes « Présente » sur la techno, dont aucune voix n'écrit ses contraintes : elles
 * sont celles des rôles communs, recopiées de l'ancienne grille par défaut (lot L2, où la grille est
 * retirée et ses phrases avec elle). `ajouts` porte ce que les réglages ne disent pas, l'entrée tardive
 * d'une voix par exemple ; `style` remplace la techno, ses voix à leur présence quand `voix` manque.
 */
interface Ensemble { nom: string; voix?: readonly Role[]; style?: string; courte?: boolean; ajouts?: Affectation[] }

/** Le graphe bâti pour un ensemble, son harmonie jouée, puis sa matrice jouée sur cette harmonie. */
async function matriceDe(e: Ensemble, graine: number) {
  const presences = e.voix ? Object.fromEntries(ROLES.map((r) => [r, { presence: e.voix!.includes(r) ? "presente" : "absente" }])) : {};
  const c = composer(retoucher(reglagesDuStyle(e.style ?? "techno", graine), e.courte ? { longueur: "courte" } : {}, presences));
  c.lecture.affectations.push(...(e.ajouts ?? []));
  const g = batirGraphe(c.lecture, CATALOGUE, "", [], { graineDe: c.graineDe });
  const reglages = (cle: string) => g.noeuds.find((n) => n.cle === cle)!.parametres;
  const h = await lancerFiche(fiches.get("harmonie-motifs") as never, reglages("harmonie"), { entrees: [] });
  expect(h.erreurRendue, h.message).toBe(false);
  const m = await lancerFiche(fiches.get("matrice-activite") as never, reglages("matrice"), { entrees: [h.valeurs[0]] });
  return { g, m, contraintes: lireVoix(String(reglages("matrice")["Voix"])) };
}

/** Les sept voix de l'ancienne grille par défaut : toutes, sauf les percussions. */
const SEPT = ROLES.filter((r) => r !== "percussions");
const QUATRE: Role[] = ["melodie", "contre", "accomp", "basse"];
const tardive = (cible: string, reglage: string, valeur: string): Affectation[] => [{ cible, reglage, valeur }];

/** Les ensembles éprouvés : chaque voix retirée seule, puis les ensembles réduits que le plan nomme. */
const ENSEMBLES: Ensemble[] = [
  { nom: "les sept voix par défaut", voix: SEPT },
  ...SEPT.map((r) => ({ nom: `sans « ${r} »`, voix: SEPT.filter((x) => x !== r) })),
  { nom: "les huit voix", voix: ROLES },
  { nom: "sans nappe, arpège ni batterie", voix: QUATRE },
  { nom: "le même, court", voix: QUATRE, courte: true },
  { nom: "les accords seuls", voix: ["accomp"] }, { nom: "la nappe seule", voix: ["nappe"] }, { nom: "la mélodie seule", voix: ["melodie"] },
  { nom: "la mélodie et la basse", voix: ["melodie", "basse"] }, { nom: "la batterie et les percussions", voix: ["batterie", "percussions"] },
  // UNE VOIX QUI ENTRE OU SORT AU MILIEU : le minimum du milieu ne compte que les voix qui y jouent.
  { nom: "la mélodie et la basse, la mélodie entrant tard", voix: ["melodie", "basse"], ajouts: tardive("melodie", "entree", "6-") },
  { nom: "la mélodie et la basse, la basse sortant tôt", voix: ["melodie", "basse"], ajouts: tardive("basse", "sortie", "4-") },
  { nom: "le tango, ses voix", style: "tango" }, { nom: "le tango, les accords seuls", style: "tango", voix: ["accomp"] },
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

// CE QUE LES VOIX TIENNENT N'EST PAS TOUCHÉ : les bornes ne changent ni les comptes ni les parts des sept
// voix de l'ancienne grille par défaut, des huit, ni des sept quand la mélodie entre tard.
describe("un ensemble qui tient garde ses comptes et ses parts", () => {
  const INTACTS: Ensemble[] = [{ nom: "les sept voix", voix: SEPT }, { nom: "les huit voix", voix: ROLES },
    { nom: "les sept voix, la mélodie entrant tard", voix: SEPT, ajouts: tardive("melodie", "entree", "6-") }];
  for (const e of INTACTS) {
    it(e.nom, () => {
      const presences = Object.fromEntries(ROLES.map((r) => [r, { presence: e.voix!.includes(r) ? "presente" : "absente" }]));
      // LA FORME D'AVANT F2, 1,2,3,4 PUIS 3,2, que « Variations : faible » garde : les formes plus
      // courtes que la graine tire depuis F2 se prolongent par la règle 4, ce que ce cas ne mesure pas.
      const c = composer(retoucher(reglagesDuStyle("techno", 1), { variations: "faible" }, presences));
      c.lecture.affectations.push(...(e.ajouts ?? []));
      const g = batirGraphe(c.lecture, CATALOGUE, "", [], { graineDe: c.graineDe });
      const m = g.noeuds.find((n) => n.cle === "matrice")!.parametres;
      expect([m["Entrée"], m["Sortie"], m["Voix actives min"], m["Voix actives max"]]).toEqual(["1,2,3,4", "3,2", undefined, undefined]);
      const parts = String(m["Voix"]).split("\n").map((l) => `${l.split(/\s+/)[0]} ${/part=(\S+)/.exec(l)?.[1]}`);
      // LA BATTERIE DE LA TECHNO ÉCRIT SA PART depuis la coupure des styles à danser (décision E2, 2026-12-01).
      expect(parts).toEqual(expect.arrayContaining(["nappe 50-90", "basse 50-90", "arpege 30-70", "accomp 30-70", "contre 10-40", "melodie 20-50", "batterie 60-85"]));
    });
  }
});

describe("la matrice se trouve quelles que soient les voix retirées", () => {
  for (const e of ENSEMBLES) {
    it(`${e.nom}, graines 1 à ${GRAINES.length}`, async () => {
      for (const graine of GRAINES) {
        const { g, m, contraintes } = await matriceDe(e, graine);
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

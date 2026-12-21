// src/docs/couverture-empreintes.test.ts — Un calcul déplacé sans empreinte surveillée est refusé.
//
// POURQUOI CE TEST, ET C'EST LE GARDE QUI COMPTE LE PLUS.
//
// La base d'empreintes ne protège que ce qu'elle contient. Une liste écrite à la main vieillit : je
// déplace un onzième composant, j'oublie de l'y inscrire, et la protection ne couvre plus le travail
// du jour. C'est précisément la forme de la faute que tout cet appareil existe pour empêcher — une
// modification incomplète dont rien ne signale l'incomplétude.
//
// LE LIEN MÉCANIQUE. Déplacer un calcul hors du fil crée un worker qui appelle `servirParCanal` ou
// `servirParLot`. Ce test exige que chacun de ces workers soit RÉCLAMÉ par un composant de la liste
// surveillée. On ne peut donc pas déplacer un calcul sans étendre la surveillance : l'un force
// l'autre.
//
// LES DEUX SOCLES SONT CHERCHÉS, ET LE SECOND MANQUAIT. Ce test ne connaissait que le dialogue par
// canal ; le jour où un composant a été réparti par TÂCHE, son worker est devenu invisible au garde.
// Il était réclamé, par chance et non par construction, et c'est exactement le genre de trou que ce
// fichier existe pour empêcher.
//
// ET LE CATALOGUE ENTIER, DEPUIS LE 2026-12-14. Un worker n'est qu'une des façons d'échapper à la
// base : 94 composants sur 554 y étaient, et rien ne disait pourquoi les 460 autres n'y étaient pas.
// Chaque identifiant du catalogue est désormais ou bien dans la base, ou bien déclaré dans
// `tests-e2e/empreintes-hors-de-portee.json` sous une raison d'une liste fermée. Un composant neuf
// qui n'a ni l'un ni l'autre fait tomber ce garde, et ce qu'une raison affirme se vérifie au
// registre quand il peut le lire.
//
// LA BASE EST EN DEUX FICHIERS DEPUIS LE LOT 2. La base rapide, `empreintes.json`, rejouée par
// `empreintes.spec.ts` ; la base complète, `empreintes-catalogue.json`, rejouée par
// `empreintes-catalogue.spec.ts`. Les deux tournent sur chaque pull request, chacune dans son étape.
// « Dans la base » veut dire dans l'une des deux, jamais dans les deux.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { toutesLesFiches } from "../plugins/catalogue-pret";

const RACINE = resolve(__dirname, "../..");
const WORKERS = resolve(RACINE, "src", "workers");
const SPEC = resolve(RACINE, "tests-e2e", "empreintes.spec.ts");
const BASE = resolve(RACINE, "tests-e2e", "empreintes.json");
const COMPLETE = resolve(RACINE, "tests-e2e", "empreintes-catalogue.json");
const HORS_DE_PORTEE = resolve(RACINE, "tests-e2e", "empreintes-hors-de-portee.json");
const ORDRE = resolve(RACINE, "src", "plugins", "ordre-du-catalogue.txt");

/** Les dialogues de worker du dépôt : un worker de calcul en importe un. */
const SOCLES = ['from "./servir-par-canal"', 'from "./servir-par-lot"', 'from "./servir-par-demande"'];

/**
 * Les workers qui servent un calcul, c'est-à-dire un calcul sorti du fil.
 *
 * LA DÉTECTION PORTE SUR L'IMPORT, et non sur le seul nom : `servir-par-canal.ts` DÉFINIT
 * `servirParCanal` sans être le worker d'aucun composant, et la première version de ce test le
 * signalait comme orphelin. Chercher le nom était un substitut ; l'import est la dépendance.
 *
 * LES TROIS SOCLES SONT CHERCHÉS. Un socle ajouté sans être inscrit ici rendrait ses workers
 * invisibles au garde, ce qui est précisément le trou que ce fichier ferme.
 */
/**
 * Les workers qui servent le MOTEUR et non un composant, avec la spec qui en tient le son.
 *
 * LE BANC DES EMPREINTES APPELLE UN COMPOSANT SEUL, sans moteur : il ne traverse jamais ces
 * workers, et inscrire l'un d'eux au nom d'un composant ferait un garde vert qui ne prouve rien.
 * La preuve est donc faite dans l'application, par la spec nommée : le moteur convertit par ses
 * workers, le calcul dans le fil convertit le même son, et pas un échantillon ne doit différer.
 * Elle a été vue rouge sur un millième ajouté au premier échantillon du worker.
 */
const DU_MOTEUR: Record<string, string> = {
  "frequence-worker.ts": "gel-de-conversion-dans-application.spec.ts",
  // La pastille d'écart de niveau : le même nombre, au bit près, et non le même son.
  "niveau-worker.ts": "ecart-de-niveau-dans-application.spec.ts",
};

/**
 * Les workers d'un composant qui ne rend PAS DE SON, avec la spec qui en tient la sortie.
 *
 * LA BASE D'EMPREINTES EXIGE UNE SORTIE AUDIO, et c'est voulu : un composant qui n'en rend plus est
 * un changement en soi. Un composant qui ne rend qu'un fichier, MIDI par exemple, ne peut donc pas
 * y entrer. Sa preuve est faite dans l'application par la spec nommée : le composant rend son
 * fichier par son worker, puis sans worker, dans le fil, et pas un octet ne doit différer. Décidé
 * par Fabien le 2026-11-07, plutôt que d'apprendre au banc l'empreinte d'un fichier MIDI.
 *
 * LA LISTE A ÉTÉ VIDE DU 2026-11-14 AU 2026-11-22 : son premier inscrit, le worker du « Transcripteur
 * MIDI », est parti avec ce composant. Le second rend un modèle harmonique, non du son. Le troisième,
 * arrivé le 2026-11-25, décrit un son pour « Écart à une référence », qui ne rend qu'un rapport.
 */
const SANS_SORTIE_AUDIO: Record<string, string> = {
  "apprendre-corpus-worker.ts": "apprendre-corpus-dans-application.spec.ts",
  "ecart-reference-worker.ts": "ecart-reference-dans-application.spec.ts",
  // Le modèle MIDI qui compose : la même pièce par ses ouvriers et dans le fil, à l'octet.
  "composer-modele-worker.ts": "composer-modele-dans-application.spec.ts",
  // Et l'ouvrier qui l'entraîne, sur la carte graphique : il n'a pas de calcul dans le fil à qui se
  // comparer, et la même spec tient sa perte et ses gradients contre le processeur.
  "apprentissage-worker.ts": "apprentissage-moteur.spec.ts",
};

function workersDeCalcul(): string[] {
  return readdirSync(WORKERS)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .filter((f) => {
      const source = readFileSync(resolve(WORKERS, f), "utf8");
      return SOCLES.some((socle) => source.includes(socle));
    })
    .sort();
}

describe("la couverture de la base d'empreintes", () => {
  it("CHAQUE WORKER DE CALCUL EST RÉCLAMÉ par un composant surveillé", () => {
    const spec = readFileSync(SPEC, "utf8");
    const reclamePar = (w: string) => {
      const autre = DU_MOTEUR[w] ?? SANS_SORTIE_AUDIO[w];
      return autre !== undefined && readFileSync(resolve(RACINE, "tests-e2e", autre), "utf8").includes(w);
    };
    const orphelins = workersDeCalcul().filter((w) => !spec.includes(w) && !reclamePar(w));
    expect(orphelins, [
      "Un calcul a été déplacé hors du fil sans que son composant rejoigne la base d'empreintes.",
      "Ajoutez-le à SURVEILLES dans tests-e2e/empreintes.spec.ts, avec le nom de son worker,",
      "puis établissez son empreinte : ECRIRE_EMPREINTES=1 npx playwright test tests-e2e/empreintes.spec.ts",
    ].join("\n")).toEqual([]);
  });

  // SANS CE TEST, LA LISTE DES SOCLES VIEILLIRAIT COMME LA LISTE DES COMPOSANTS. C'est la faute qui
  // s'est produite : `servir-par-lot.ts` est né sans que le garde en entende parler, et ses workers
  // ont échappé à la couverture sans que rien ne le signale.
  it("CHAQUE DIALOGUE DE WORKER est cherché par ce garde", () => {
    const dialogues = readdirSync(WORKERS)
      .filter((f) => /^servir-par-.*\.ts$/.test(f) && !f.endsWith(".test.ts"))
      .map((f) => `from "./${f.replace(/\.ts$/, "")}"`);
    expect(dialogues.filter((d) => !SOCLES.includes(d)), [
      "Un socle de worker existe sans que ce garde le cherche : les workers qui l'emploient",
      "échappent donc à la base d'empreintes. Ajoutez-le à SOCLES, juste au-dessus.",
    ].join("\n")).toEqual([]);
    expect(dialogues.length, "aucun dialogue de worker trouvé : la détection est cassée")
      .toBeGreaterThan(0);
  });

  it("aucun composant surveillé ne réclame un worker qui n'existe pas", () => {
    const spec = readFileSync(SPEC, "utf8");
    const reclames = [...spec.matchAll(/worker:\s*"([^"]+)"/g)].map((m) => m[1]);
    const presents = new Set(readdirSync(WORKERS));
    expect(reclames.filter((w) => !presents.has(w)),
      "Un worker réclamé par la base d'empreintes a disparu.").toEqual([]);
    expect(Object.keys(DU_MOTEUR).filter((w) => !presents.has(w)),
      "Un worker du moteur inscrit dans ce garde a disparu.").toEqual([]);
    expect(Object.keys(SANS_SORTIE_AUDIO).filter((w) => !presents.has(w)),
      "Un worker sans sortie audio inscrit dans ce garde a disparu.").toEqual([]);
  });

  it("la base d'empreintes existe et couvre tous les composants surveillés", () => {
    const spec = readFileSync(SPEC, "utf8");
    const ids = [...spec.matchAll(/\{\s*id:\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length, "SURVEILLES est vide ou illisible").toBeGreaterThan(10);
    const base = JSON.parse(readFileSync(resolve(RACINE, "tests-e2e", "empreintes.json"), "utf8"));
    const manquants = ids.filter((id) => !(id in base.composants));
    expect(manquants, [
      "Un composant surveillé n'a pas d'empreinte enregistrée.",
      "Lancez ECRIRE_EMPREINTES=1 npx playwright test tests-e2e/empreintes.spec.ts",
    ].join("\n")).toEqual([]);
  });
});

// ═══ LE CATALOGUE ENTIER : EMPREINT, OU DÉCLARÉ HORS DE PORTÉE AVEC SA RAISON ═══

/** Les types de sortie dont le banc sait prendre l'empreinte (`tests-e2e/banc-mesure.ts`). */
const EMPREINTABLES = new Set(["audio", "courbe", "spectrogramme"]);

/**
 * LA DETTE DU LOT 2, ET ELLE NE FAIT QUE DÉCROÎTRE. `aEmpreindre` range les composants mesurés
 * reproductibles au banc et pas encore dans la base. Ce plafond est leur nombre au jour du
 * classement : un composant qui entre dans la base l'abaisse, et un composant neuf ne peut pas y
 * être rangé sans qu'on le relève ici, dans le diff, au vu de tous.
 *
 * 246 au classement du 2026-12-14, sur bebd1a6d. 222 sont entrés dans la base complète au lot 2 ;
 * restent les 24 séquences dont la sortie Audio n'est rendue que branchée (`plugins/sortie-audio.ts`),
 * ce que le banc ne fait pas encore.
 *
 * RELEVÉ DE 24 À 28 LE 2026-12-19, pour les quatre séquences de la boucle de graphe : leur sortie Audio
 * est de la même sorte, mesurée reproductible une fois branchée. Elles ne peuvent entrer dans la base
 * qu'avec les vingt-quatre autres, le jour où le banc branchera cette sortie.
 */
const PLAFOND_A_EMPREINDRE = 28;

interface Fiche { id: string; sorties?: { type: string }[]; parametres?: { nom: string }[] }

/**
 * Ce que chaque raison affirme, et que le registre permet de vérifier. Une raison sans contrôle
 * n'est pas crue pour autant : elle porte son détail, et ce détail est relu au versement. Une raison
 * qui n'est pas ici est refusée : la liste est fermée.
 */
const CONTROLES: Record<string, { detailExige: boolean; tient?: (f: Fiche) => string | null }> = {
  aEmpreindre: {
    detailExige: false,
    tient: (f) => (f.sorties ?? []).some((s) => EMPREINTABLES.has(s.type))
      ? null : "n'a aucune sortie que le banc sache empreindre",
  },
  sortieNonEmpreintable: {
    detailExige: false,
    tient: (f) => {
      const t = (f.sorties ?? []).map((s) => s.type).filter((x) => EMPREINTABLES.has(x));
      return t.length === 0 ? null : `rend pourtant ${[...new Set(t)].join(", ")}, que le banc sait empreindre`;
    },
  },
  modele: { detailExige: true },
  bureau: { detailExige: true },
  saisie: { detailExige: true },
  reseau: { detailExige: true },
  nonReproductible: { detailExige: true },
  rienDeMesurable: { detailExige: true },
};

interface HorsDePortee { raisons: Record<string, string>; composants: Record<string, Record<string, string>> }

const lireJson = <T>(chemin: string): T => JSON.parse(readFileSync(chemin, "utf8")) as T;
const catalogue = () => readFileSync(ORDRE, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const surveilles = () => [...readFileSync(SPEC, "utf8").matchAll(/\{\s*id:\s*"([^"]+)"/g)].map((m) => m[1]);
const baseRapide = () => Object.keys(lireJson<{ composants: Record<string, unknown> }>(BASE).composants);

interface EntreeComplete {
  parametres?: Record<string, string | number>;
  entreesAudio?: number[];
  empreintes: (string | null)[] | null;
  message: string | null;
}
interface BaseComplete { frequence: number; dureeSec: number; composants: Record<string, EntreeComplete> }
const baseComplete = () => lireJson<BaseComplete>(COMPLETE);
/** Les deux bases ensemble : un composant est « dans la base » s'il est dans l'une ou l'autre. */
const base = () => [...baseRapide(), ...Object.keys(baseComplete().composants)];

/** `id → raison`, à plat, pour les cas qui ne regardent pas la raison. */
function declares(h: HorsDePortee): Map<string, string> {
  const m = new Map<string, string>();
  for (const [raison, ids] of Object.entries(h.composants)) for (const id of Object.keys(ids)) m.set(id, raison);
  return m;
}

describe("le catalogue entier, empreint ou déclaré hors de portée", () => {
  const h = lireJson<HorsDePortee>(HORS_DE_PORTEE);

  it("LA BASE RAPIDE ET LA LISTE DU SPEC SONT LES MÊMES : une ligne que le spec ne rejoue pas ne garde rien", () => {
    const s = new Set(surveilles());
    const b = new Set(baseRapide());
    expect([...b].filter((id) => !s.has(id)),
      "Ces composants ont une empreinte que `empreintes.spec.ts` ne rejoue jamais : ajoutez-les à SURVEILLES.")
      .toEqual([]);
    expect([...s].filter((id) => !b.has(id)), "Ces composants surveillés n'ont pas d'empreinte enregistrée.")
      .toEqual([]);
  });

  it("CHAQUE COMPOSANT DU CATALOGUE EST EMPREINT, OU DÉCLARÉ HORS DE PORTÉE, et jamais les deux", () => {
    const cat = catalogue();
    expect(cat.length, "le catalogue est vide ou illisible").toBeGreaterThan(500);
    const b = new Set(base());
    const d = declares(h);
    const ni = cat.filter((id) => !b.has(id) && !d.has(id));
    expect(ni, ["",
      "Ces composants du catalogue n'ont ni empreinte ni raison d'en être privés.",
      "Ou bien établissez leur empreinte : dans la base complète, tests-e2e/empreintes-catalogue.json",
      "(son spec dit comment), ou dans la base rapide (SURVEILLES de tests-e2e/empreintes.spec.ts,",
      "voir AGENTS.md, section 5). Ou bien déclarez-les dans tests-e2e/empreintes-hors-de-portee.json,",
      "sous une des raisons de ce fichier, avec le détail qu'elle exige :", ...ni.map((id) => `  ${id}`), ""].join("\n"))
      .toEqual([]);
    const rapide = new Set(baseRapide());
    expect(Object.keys(baseComplete().composants).filter((id) => rapide.has(id)),
      "Ces composants sont dans la base rapide ET dans la base complète : une seule les tient.").toEqual([]);
    expect(cat.filter((id) => b.has(id) && d.has(id)),
      "Ces composants sont dans la base ET déclarés hors de portée : retirez leur déclaration.").toEqual([]);
    expect([...d.keys()].filter((id) => !cat.includes(id)),
      "Ces composants déclarés hors de portée ne sont plus au catalogue : retirez leur déclaration.").toEqual([]);
  });

  it("CHAQUE RAISON EST DE LA LISTE FERMÉE, expliquée, et porte le détail qu'elle exige", () => {
    expect(Object.keys(h.raisons).sort(), "les raisons du fichier et celles de ce garde divergent")
      .toEqual(Object.keys(CONTROLES).sort());
    expect(Object.keys(h.composants).filter((r) => !(r in CONTROLES)), "raison inconnue de ce garde").toEqual([]);
    for (const [r, texte] of Object.entries(h.raisons)) expect(texte.length, `raison « ${r} » sans explication`).toBeGreaterThan(60);
    const sansDetail = Object.entries(h.composants).flatMap(([r, ids]) => CONTROLES[r]?.detailExige
      ? Object.entries(ids).filter(([, detail]) => detail.trim().length < 8).map(([id]) => `${r} · ${id}`) : []);
    expect(sansDetail, "ces déclarations n'ont pas le détail que leur raison exige").toEqual([]);
  });

  it("CE QU'UNE RAISON AFFIRME DU REGISTRE Y EST VRAI", () => {
    const parId = new Map((toutesLesFiches as Fiche[]).map((f) => [f.id, f]));
    const faux = Object.entries(h.composants).flatMap(([r, ids]) => Object.keys(ids).flatMap((id) => {
      const f = parId.get(id);
      if (!f) return [`${r} · ${id} : absent du registre`];
      const ecart = CONTROLES[r]?.tient?.(f) ?? null;
      return ecart ? [`${r} · ${id} : ${ecart}`] : [];
    }));
    expect(faux, "ces déclarations sont démenties par le registre : rangez-les sous leur vraie raison").toEqual([]);
  });

  // UNE CONDITION MAL ÉCRITE NE SE VOIT PAS AU BANC : un réglage dont le nom ne mord sur rien est
  // ignoré, et le composant est mesuré à son défaut, vert, sur autre chose que ce qu'on croit.
  it("LA BASE COMPLÈTE EST BIEN FORMÉE, et ses conditions désignent des réglages qui existent", () => {
    const c = baseComplete();
    const r = lireJson<{ frequence: number; dureeSec: number }>(BASE);
    expect([c.frequence, c.dureeSec], "les deux bases ne sont pas écrites aux mêmes réglages du banc")
      .toEqual([r.frequence, r.dureeSec]);
    const parId = new Map((toutesLesFiches as Fiche[]).map((f) => [f.id, f]));
    const fautes = Object.entries(c.composants).flatMap(([id, e]) => {
      const f = parId.get(id);
      if (!f) return [`${id} : absent du registre`];
      const noms = new Set((f.parametres ?? []).map((p) => p.nom));
      return [
        ...(!Array.isArray(e.empreintes) || !e.empreintes.some((x) => typeof x === "string")
          ? ["aucune empreinte écrite : ECRIRE_EMPREINTES_CATALOGUE=1"] : []),
        ...Object.keys(e.parametres ?? {}).filter((n) => !noms.has(n)).map((n) => `réglage « ${n} » inconnu de la fiche`),
        ...(e.entreesAudio ?? []).filter((k) => !Number.isInteger(k) || k < 0).map((k) => `rang d'entrée ${k} invalide`),
      ].map((x) => `${id} : ${x}`);
    });
    expect(fautes, "ces entrées de tests-e2e/empreintes-catalogue.json sont fautives").toEqual([]);
  });

  it("LA DETTE « À EMPREINDRE » NE FAIT QUE DÉCROÎTRE", () => {
    const n = Object.keys(h.composants.aEmpreindre ?? {}).length;
    expect(n, [
      `« aEmpreindre » compte ${n} composants pour un plafond de ${PLAFOND_A_EMPREINDRE}.`,
      "Un composant neuf reproductible entre dans la base, pas dans la dette.",
    ].join("\n")).toBeLessThanOrEqual(PLAFOND_A_EMPREINDRE);
    expect(n, `La dette est descendue à ${n} : abaissez PLAFOND_A_EMPREINDRE à ${n}, il ne remonte plus.`)
      .toBe(PLAFOND_A_EMPREINDRE);
  });

  // LE NOMBRE ANNONCÉ EN TOUTES LETTRES A DÉJÀ VIEILLI : le commentaire de la CI disait 72 composants
  // et 38 workers quand la base en tenait 94 et 43. Celui d'AGENTS.md est relu par
  // `generer-catalogue.test.ts` ; celui de la CI ne l'était par personne.
  it("LE NOMBRE DE COMPOSANTS ET DE WORKERS ANNONCÉ PAR LA CI EST CELUI DE LA BASE RAPIDE", () => {
    const workers = new Set([...readFileSync(SPEC, "utf8").matchAll(/worker:\s*"([^"]+)"/g)].map((m) => m[1])).size;
    const ci = /pour (\d+) composants et (\d+) workers de calcul/.exec(readFileSync(resolve(RACINE, ".github/workflows/ci.yml"), "utf8"));
    expect(ci, "le motif « pour N composants et M workers de calcul » ne mord plus sur ci.yml").not.toBeNull();
    expect([Number(ci![1]), Number(ci![2])], "le commentaire de l'étape « Empreintes des composants » de ci.yml")
      .toEqual([baseRapide().length, workers]);
  });
});

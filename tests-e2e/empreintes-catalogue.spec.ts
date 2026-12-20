// tests-e2e/empreintes-catalogue.spec.ts — La base complète : le son de chaque composant mesurable.
//
// POURQUOI UN SECOND FICHIER. `empreintes.spec.ts` tient 95 composants, choisis un à un, et tourne sur
// chaque pull request. Celui-ci tient ceux que le classement du 2026-12-14 a mesurés
// reproductibles au banc et qui n'étaient pas dans la base : ils étaient rangés `aEmpreindre` dans
// `empreintes-hors-de-portee.json`, la dette que `src/docs/couverture-empreintes.test.ts` fait
// décroître.
//
// IL TOURNE SUR CHAQUE PULL REQUEST, dans sa propre étape de `.github/workflows/ci.yml`, décision
// E7-A de Fabien, le 2026-12-19. Le partage d'abord validé le laissait à la seule passe e2e
// hebdomadaire ; posé dans la CI le temps de #718, il y a arrêté #723 sur cinq sons changés avant la
// fusion. La passe hebdomadaire (`e2e-nuit.yml`), qui lance tout `tests-e2e/`, le rejoue aussi. Les
// deux fichiers restent séparés : celui-ci prend de 9 à 14 min sur la CI, la base rapide de 4 à 6.
//
// LES CONDITIONS DE CHAQUE MESURE SONT DANS LA BASE, et non dans une liste du spec : les réglages
// imposés (toute graine épinglée à 1, comme au relevé) et les rangs d'entrée nourris. Deux cents
// lignes de liste auraient doublé ce fichier pour redire ce que la base dit déjà.
//
// POUR AJOUTER UN COMPOSANT : poser son entrée dans `empreintes-catalogue.json`, ses conditions et
// `"empreintes": null`, puis lancer
//
//   ECRIRE_EMPREINTES_CATALOGUE=1 npx playwright test tests-e2e/empreintes-catalogue.spec.ts
//
// SEULES LES ENTRÉES SANS EMPREINTE SONT ÉCRITES. Une empreinte déjà écrite ne se réécrit que si on la
// nomme, `REECRIRE=<id>,<id>` : la base rapide se réécrit en entier, et une empreinte qui change sans
// qu'on l'ait demandé se perdrait dans le diff. `COMPOSANTS=<id>,<id>` borne une passe de contrôle.
//
// IL NE S'ARRÊTE PAS AU PREMIER ÉCHEC. Sur deux cents composants, une passe qui s'arrêterait au
// premier tairait tous les suivants jusqu'à la passe d'après : les échecs et les écarts sont
// recueillis, puis rendus ensemble.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

import { DUREE_SEC, FREQUENCE, mesurerComposant } from "./banc-mesure";
import { couperLeSoundFont } from "./couper-le-soundfont";
import { serveurDeVerification } from "./serveur-de-developpement";
import { ecartDeSommes, SOMME_TROP_LARGE, TEMOIN_ATTENDU, temoinDuReleve } from "./sommes-hors-ligne";

const devUrl = serveurDeVerification(5304);
const ICI = dirname(fileURLToPath(import.meta.url));
const CHEMIN = resolve(ICI, "empreintes-catalogue.json");
const liste = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ecrire = process.env.ECRIRE_EMPREINTES_CATALOGUE === "1";
const REECRIRE = new Set(liste(process.env.REECRIRE));
const COMPOSANTS = liste(process.env.COMPOSANTS);

interface Entree {
  parametres?: Record<string, string | number>;
  entreesAudio?: number[];
  empreintes: (string | null)[] | null;
  message: string | null;
}
interface Base { frequence: number; dureeSec: number; composants: Record<string, Entree> }

/** Le temps de calcul qu'un message annonce ne se compare pas : la même règle que la base rapide. */
const messageComparable = (m: string | null) => m === null ? null : m.replace(/\d+(?:[.,]\d+)?\s*ms\b/g, "« durée »");

/**
 * LE DÉLAI D'UN COMPOSANT. Le banc attend le calcul dans `page.evaluate`, sans borne, et un composant
 * qui ne rend jamais la main tenait toute la passe jusqu'au délai du test, sans dire lequel : c'est
 * arrivé au premier contrôle, le 2026-12-14, vingt-deux minutes sans un calcul. Le plus long relevé,
 * « Continuation spectrale AR », calcule 85 s sur la machine qui a écrit la base ; six minutes
 * laissent à un coureur quatre fois plus lent de quoi finir.
 */
const DELAI_PAR_COMPOSANT = 6 * 60_000;

function avecDelai<T>(p: Promise<T>, ms: number): Promise<T> {
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const borne = new Promise<never>((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new Error(`aucune réponse en ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([p, borne]).finally(() => clearTimeout(minuterie));
}

/**
 * LA BANQUE SOUNDFONT EST COUPÉE, comme dans `empreintes.spec.ts` : `couper-le-soundfont.ts` dit
 * pourquoi. La passe e2e la pose, et un générateur en synthèse « Automatique » la prend si elle est
 * déjà chargée.
 */
async function pageSansBanque(page: Page): Promise<Page> {
  await couperLeSoundFont(page);
  return page;
}

/** L'entrée réécrite dans l'ordre de ses clés, pour que le diff ne montre que ce qui change. */
function ligne(e: Entree, empreintes: (string | null)[], message: string | null): Entree {
  return {
    ...(e.parametres ? { parametres: e.parametres } : {}),
    ...(e.entreesAudio ? { entreesAudio: e.entreesAudio } : {}),
    empreintes, message,
  };
}

test("les empreintes de la base complète n'ont pas changé", async ({ page }) => {
  // Plus de deux cents composants, dont deux qui calculent plus d'une minute chacun.
  test.setTimeout(90 * 60_000);
  let p = await pageSansBanque(page);
  expect(await temoinDuReleve(p, devUrl), "le relevé des sommes ne compte plus juste").toEqual(TEMOIN_ATTENDU);

  const base: Base = JSON.parse(readFileSync(CHEMIN, "utf8"));
  expect([base.frequence, base.dureeSec], "la base a été écrite à d'autres réglages du banc")
    .toEqual([FREQUENCE, DUREE_SEC]);
  const inconnus = COMPOSANTS.filter((id) => !(id in base.composants));
  expect(inconnus, "COMPOSANTS nomme des composants absents de la base complète").toEqual([]);
  const ids = Object.keys(base.composants)
    .filter((id) => COMPOSANTS.length === 0 || COMPOSANTS.includes(id))
    .filter((id) => !ecrire || base.composants[id].empreintes === null || REECRIRE.has(id));

  const echecs: string[] = [];
  const ecarts: string[] = [];
  const ecrites: string[] = [];
  const sommes: string[] = [];
  for (const [rang, id] of ids.entries()) {
    const e = base.composants[id];
    const debut = Date.now();
    // UNE LIGNE PAR COMPOSANT, avant sa mesure : si la passe se tait, la dernière dit qui la tient.
    console.log(`[empreintes-catalogue] ${rang + 1}/${ids.length} ${id}`);
    let m: Awaited<ReturnType<typeof mesurerComposant>>;
    try {
      m = await avecDelai(mesurerComposant(p, devUrl, id, { parametres: e.parametres, entreesAudio: e.entreesAudio }),
        DELAI_PAR_COMPOSANT);
    } catch (err) {
      echecs.push(`${id} : le banc n'a pas pu le mesurer — ${String((err as Error)?.message ?? err).split("\n")[0]}`);
      // La page peut calculer encore, ou attendre pour toujours : le composant suivant en prend une neuve.
      await p.close().catch(() => undefined);
      p = await pageSansBanque(await page.context().newPage());
      continue;
    }
    if (Date.now() - debut > 60_000) console.log(`[empreintes-catalogue]   ${id} : ${Math.round((Date.now() - debut) / 1000)} s`);
    if (m.erreur) { echecs.push(`${id} a échoué : ${m.erreur}`); continue; }
    if (!m.empreintes.some((x) => x !== null)) {
      echecs.push(`${id} ne rend aucune sortie dont on sache prendre l'empreinte — il dit : « ${m.message} »`);
      continue;
    }
    const somme = ecartDeSommes(id, m.sommes);
    if (somme) sommes.push(somme);
    const message = messageComparable(m.message);
    if (ecrire) {
      base.composants[id] = ligne(e, m.empreintes, message);
      ecrites.push(id);
      continue;
    }
    if (e.empreintes === null) {
      ecarts.push(`${id} : pas encore d'empreinte, établissez-la avec ECRIRE_EMPREINTES_CATALOGUE=1`);
    } else if (JSON.stringify(e.empreintes) !== JSON.stringify(m.empreintes)) {
      ecarts.push(`${id} : ${JSON.stringify(e.empreintes)} → ${JSON.stringify(m.empreintes)}`);
    } else if (e.message !== message) {
      ecarts.push(`${id} : message « ${e.message} » → « ${message} »`);
    }
  }

  if (ecrire && ecrites.length) {
    writeFileSync(CHEMIN, `${JSON.stringify(base, null, 2)}\n`, "utf8");
    console.log(`[empreintes-catalogue] ${ecrites.length} empreinte(s) écrite(s) : ${ecrites.join(", ")}`);
  }
  // `soft` : les échecs ne taisent pas les écarts, la passe rend les deux.
  expect.soft(echecs, `${echecs.length} composant(s) de la base complète n'ont pas pu être mesurés.`).toEqual([]);
  expect.soft(sommes, SOMME_TROP_LARGE).toEqual([]);
  expect(ecarts, [
    "Le son d'un composant de la base complète a changé.",
    "Si ce n'était pas voulu, c'est le défaut que ce test existe pour attraper.",
    "Si c'était voulu, relisez le diff puis relancez avec ECRIRE_EMPREINTES_CATALOGUE=1 REECRIRE=<id>.",
  ].join("\n")).toEqual([]);
});

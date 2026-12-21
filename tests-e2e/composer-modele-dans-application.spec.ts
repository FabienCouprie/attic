// tests-e2e/composer-modele-dans-application.spec.ts — « Composer avec un modèle » et « Éprouver un modèle »
// rendent par leurs ouvriers ce qu'ils rendent dans le fil.
//
// ═══ POURQUOI CETTE SPEC, ET NON LA BASE D'EMPREINTES ═══
//
// Les deux composants calculent hors du fil, par `workers/composer-modele-worker.ts`. L'un rend un MIDI,
// l'autre un bilan, et aucun du son : `src/docs/couverture-empreintes.test.ts` les accepte sur la preuve
// faite ici, et seulement si cette spec nomme leur ouvrier. C'est la règle décidée par Fabien le 2026-11-07.
//
// ═══ CE QU'ELLE COMPARE ═══
//
// LE MÊME COMPOSANT, DEUX FOIS, DANS LA MÊME PAGE : par ses ouvriers, puis sans constructeur `Worker`, ce qui
// le fait calculer dans le fil. Le fichier MIDI, la fiche, le bilan et les messages doivent être identiques,
// à l'octet. Les ouvriers doivent avoir été créés, et sous leur nom : un composant retombé dans le fil
// passerait la comparaison sans rien prouver.
//
// ELLE NE DEMANDE PAS DE CARTE GRAPHIQUE : composer se calcule sur le processeur, et le modèle d'essai n'a
// rien appris.
import { expect, test } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5322);

test("Composer et Éprouver rendent par leurs ouvriers ce qu'ils rendent dans le fil", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(devUrl);
  await page.waitForSelector(".attic-app", { timeout: 15000 });
  const r = await page.evaluate(async () => {
    const urls: string[] = [];
    const Origine = window.Worker;
    class Espion extends Origine {
      constructor(u: string | URL, o?: WorkerOptions) { super(u, o); urls.push(String(u)); }
    }
    const { fiches } = await import("/src/plugins/modele-usage.ts");
    const { modeleMidiDEssai } = await import("/src/audio/apprentissage/modele-essai.ts");
    const { corpusDExercice } = await import("/src/audio/apprentissage/corpus-exercice.ts");
    const { etiqueter } = await import("/src/audio/apprentissage/etiquettes.ts");
    const modele = modeleMidiDEssai(), exercice = corpusDExercice(12, 5, "fr");
    const corpus = { ...exercice, pieces: exercice.pieces.map((p) => etiqueter(p, "fr")) };
    const reglages: Record<string, number | string> = { Demande: "une valse lente à la flûte", Mesures: 4, Graine: 9, Demandes: 6 };
    const lire = async (id: string, entrees: unknown[]) => {
      const res = await (fiches as any[]).find((f) => f.id === id).executer({
        noeud: { id: "x", data: {} }, runtime: null, repertoireTravail: null,
        entree: (i: number) => entrees[i] ?? null, entrees: () => entrees,
        paramNombre: (p: string, def: number) => (typeof reglages[p] === "number" ? reglages[p] as number : def),
        paramTexte: (p: string, def: string) => (typeof reglages[p] === "string" ? reglages[p] as string : def),
        onProgress: () => {}, signal: new AbortController().signal,
      });
      const valeurs = [];
      for (const v of res.valeurs) valeurs.push(v instanceof Blob ? Array.from(new Uint8Array(await v.arrayBuffer())) : v);
      return { message: res.message as string, erreur: !!res.erreur, valeurs };
    };
    const lesDeux = async () => ({ composer: await lire("composer-modele", [modele]), eprouver: await lire("eprouver-modele", [modele, corpus]) });
    (window as any).Worker = Espion;
    const parOuvriers = await lesDeux();
    (window as any).Worker = undefined;
    const dansLeFil = await lesDeux();
    (window as any).Worker = Origine;
    return { urls, parOuvriers, dansLeFil };
  });
  expect(r.urls.filter((u) => u.includes("composer-modele-worker")).length, `ouvriers créés : ${r.urls.join(", ")}`).toBeGreaterThan(1);
  expect(r.parOuvriers.composer.erreur, r.parOuvriers.composer.message).toBe(false);
  expect(r.parOuvriers.eprouver.erreur, r.parOuvriers.eprouver.message).toBe(false);
  expect((r.parOuvriers.composer.valeurs[0] as number[]).length).toBeGreaterThan(100);
  expect(r.dansLeFil).toEqual(r.parOuvriers);
});

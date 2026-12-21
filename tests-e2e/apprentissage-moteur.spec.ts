// tests-e2e/apprentissage-moteur.spec.ts — Le moteur d'apprentissage de la carte graphique dit vrai.
//
// ═══ POURQUOI DANS UN NAVIGATEUR ═══
//
// Le moteur est écrit en WGSL, que node ne sait pas exécuter : les essais de `src/audio/apprentissage/`
// couvrent tout sauf lui. Une passe arrière fausse n'échoue pas, elle apprend moins bien, et rien ne le
// dirait.
//
// ═══ CE QU'ELLE PROUVE ═══
//
// 1. LA PERTE DE LA CARTE EST CELLE DU PROCESSEUR, qui refait le même calcul par un autre code
//    (`composition.ts`) : c'est lui qui composera avec les poids que la carte a appris.
// 2. CHAQUE GRADIENT EST LA PENTE DE CETTE PERTE. Pour chaque poids du modèle, on fait un petit pas dans
//    la direction de son gradient, puis dans une direction tirée au sort, et l'on compare la perte
//    mesurée à celle que le gradient annonce. Le processeur mesure : la carte ne se juge pas elle-même.
// 3. L'OUVRIER APPREND, S'ARRÊTE QUAND ON LE LUI DEMANDE, ET REPREND AU MÊME POINT.
//
// SANS CARTE, ELLE SE PASSE, et le dit : une CI n'en a pas.
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5321);

let navigateur: Browser, page: Page, carte: string | null = null;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  navigateur = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--force_high_performance_gpu"] });
  page = await navigateur.newPage();
  await page.goto(devUrl);
  await page.waitForSelector(".attic-app", { timeout: 30_000 });
  carte = await page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter();
    return a ? `${a.info.vendor} ${a.info.architecture}` : null;
  });
});
test.afterAll(async () => { await navigateur?.close(); });
test.beforeEach(() => { test.skip(!carte, "aucune carte graphique WebGPU sur cette machine"); });

for (const jeu of [false, true]) test(`la perte de la carte est celle du processeur, et chaque gradient en est la pente : transformeur ${jeu ? "probabiliste" : "simple"}`, async () => {
  test.setTimeout(120_000);
  const r = await page.evaluate(async (jeu) => {
    const { corpusDExercice } = await import("/src/audio/apprentissage/corpus-exercice.ts");
    const { etiqueter } = await import("/src/audio/apprentissage/etiquettes.ts");
    const { aEcrire, decouper, enSignes, monterLot, MUETTE } = await import("/src/audio/apprentissage/suites.ts");
    const { Codeur, vocabulaireDuCorpus } = await import("/src/audio/apprentissage/vocabulaire.ts");
    const { poidsDeDepart, poidsDuModele } = await import("/src/audio/apprentissage/configuration.ts");
    const { Lecteur } = await import("/src/audio/apprentissage/composition.ts");
    const { MoteurCarte } = await import("/src/audio/apprentissage/moteur-carte.ts");
    const { creerAleatoire } = await import("/src/core/hasard.ts");
    const { POIDS_DU_JEU, SANS_JEU, surpriseDuJeu } = await import("/src/audio/apprentissage/jeu.ts");
    const forme = { largeur: 32, couches: 2, tetes: 2, contexte: 96, ...(jeu ? { jeu: true as const } : {}) }, rangee = 80, lot = 3;
    const pieces = corpusDExercice(12, 1, "fr").pieces.map((p) => etiqueter(p, "fr")), hasard = creerAleatoire(3);
    // Un jeu tiré au sort, large : quelques notes tombent au-delà du coude de la surprise, et le prouvent aussi.
    for (const p of pieces) for (const n of p.sequence.notes) { n.velocite = 20 + Math.floor(hasard() * 100); n.debut += (hasard() - 0.3) * 0.02; }
    const ecrites = pieces.map(aEcrire), co = new Codeur(vocabulaireDuCorpus(ecrites, pieces.flatMap((p) => p.phrases ?? []), undefined, forme.jeu));
    const signes = pieces.map((p) => enSignes(co, p)), extraits = decouper(signes, rangee).slice(0, lot);
    // Des poids plus grands que ceux du départ : à deux centièmes, presque tout gradient d'attention est nul.
    const poids = poidsDeDepart(forme, co.taille, 4).map((x) => (Math.abs(x) < 0.5 ? x * 6 : x * 0.9));
    const l0 = monterLot(co, signes, extraits, { rangee, lot, poidsDeLaFiche: 30 }), { jetons, cibles, jeux } = l0;
    const mesurer = (w: Float32Array, pese: boolean) => {
      const l = new Lecteur(forme, co.taille, w);
      let somme = 0, utiles = 0;
      for (let b = 0; b < lot; b++) {
        l.recommencer();
        for (let i = 0; i < rangee; i++) {
          const k = b * rangee + i, joue = jeux && i > 0 && jeux[2 * k - 2] !== SANS_JEU;
          const notes = joue ? l.lire(jetons[k], jeux[2 * k - 2], jeux[2 * k - 1]) : l.lire(jetons[k]), c = cibles[k];
          if (jeux && jeux[2 * k] !== SANS_JEU) somme += (pese ? POIDS_DU_JEU : 1) * surpriseDuJeu(l.loisDuJeu, jeux[2 * k], jeux[2 * k + 1]).reduce((s, x) => s + x);
          if (c === MUETTE) continue;
          const haut = Math.max(...notes), total = notes.reduce((s, x) => s + Math.exp(x - haut), 0);
          somme += (pese ? Math.max(1, c >>> 16) : 1) * (Math.log(total) + haut - notes[c & 0xffff]);
          utiles++;
        }
      }
      return somme / utiles;
    };
    const moteur = await MoteurCarte.creer({ forme, mots: co.taille, rangee, lot, poids });
    const { perte: surCarte, jeu: duJeu } = await moteur.evaluer(l0), surProcesseur = mesurer(poids, false);
    const g = await moteur.gradients(l0);
    moteur.fermer();
    const ecarts: { nom: string; annonce: number; mesure: number }[] = [];
    let o = 0;
    for (const p of poidsDuModele(forme, co.taille)) {
      const morceau = g.slice(o, o + p.nombre), norme = Math.sqrt(morceau.reduce((s, x) => s + x * x, 0));
      const sien = morceau.map((x) => x / norme), tire = morceau.map((x) => ((hasard() < 0.5 ? -1 : 1) * (0.5 + hasard()) * Math.sign(x)) / Math.sqrt(p.nombre));
      // La direction tirée garde un accord partiel avec le gradient : sans lui la pente attendue serait
      // presque nulle, et noyée dans la précision des nombres de 32 bits.
      const melee = tire.map((x, i) => x + sien[i]);
      for (const [nom, d] of [["sien", sien], ["tiré", melee]] as const) {
        const pas = 0.01;
        const decaler = (k: number) => { const w = poids.slice(); for (let i = 0; i < p.nombre; i++) w[o + i] += k * pas * d[i]; return mesurer(w, true); };
        ecarts.push({ nom: `${p.nom} ${nom}`, annonce: morceau.reduce((s, x, i) => s + x * d[i], 0), mesure: (decaler(1) - decaler(-1)) / (2 * pas) });
      }
      o += p.nombre;
    }
    return { surCarte, surProcesseur, ecarts, carte: moteur.carte, duJeu, jouees: jeux ? jeux.filter((x) => x !== SANS_JEU).length / 2 : 0 };
  }, jeu);
  expect(!!r.duJeu).toBe(jeu);
  expect(r.jouees > 20).toBe(jeu);
  console.log(`carte ${r.carte} : perte ${r.surCarte.toFixed(6)} contre ${r.surProcesseur.toFixed(6)} au processeur`);
  expect(Math.abs(r.surCarte - r.surProcesseur)).toBeLessThan(1e-4 * r.surProcesseur);
  const pires = r.ecarts.map((e) => ({ ...e, ecart: Math.abs(e.mesure - e.annonce) / Math.abs(e.annonce) })).sort((a, b) => b.ecart - a.ecart);
  console.log(`${pires.length} pentes, la moins juste : ${pires.slice(0, 3).map((p) => `${p.nom} à ${(p.ecart * 100).toFixed(2)} %`).join(" ; ")}`);
  for (const p of pires) expect(p.ecart, `${p.nom} : ${p.annonce} annoncé, ${p.mesure} mesuré`).toBeLessThan(0.03);
});

test("l'ouvrier apprend, s'arrête à la demande, et reprend au même point", async () => {
  test.setTimeout(180_000);
  const r = await page.evaluate(async () => {
    const { corpusDExercice } = await import("/src/audio/apprentissage/corpus-exercice.ts");
    const { etiqueter } = await import("/src/audio/apprentissage/etiquettes.ts");
    const pieces = corpusDExercice(110, 1, "fr").pieces.map((p) => etiqueter(p, "fr"));
    const demande = {
      nom: "essai", modele: { nom: "", taille: "petite" as const, forme: { largeur: 64, couches: 2, tetes: 2, contexte: 512 }, graine: 1, appris: null },
      apprentissage: pieces.slice(0, 100), validation: pieces.slice(100), corpus: "exercice", langue: "fr" as const,
      reglages: { passes: 6, taux: 1.5e-3, poidsDeLaFiche: 30, arreterSiRemonte: false, graine: 2 }, enCours: null as any,
    };
    const lancer = (d: typeof demande, arretApres?: number) => new Promise<any>((resolve, reject) => {
      const w = new Worker(new URL("/src/workers/apprentissage-worker.ts", location.href), { type: "module" });
      const points: number[] = [];
      w.onmessage = (e) => {
        if (e.data.quoi === "point") { points.push(e.data.point.pas); if (arretApres !== undefined && e.data.point.pas >= arretApres) w.postMessage({ type: "arreter" }); }
        if (e.data.type === "done") { w.terminate(); resolve({ ...e.data.resultat, points }); }
        if (e.data.type === "error") { w.terminate(); reject(new Error(e.data.msg)); }
      };
      w.postMessage({ type: "apprendre", demande: d });
    });
    const entier = await lancer(demande);
    const coupe = await lancer(demande, 20);
    const repris = await lancer({ ...demande, enCours: coupe });
    const refait = await lancer({ ...demande, enCours: repris });
    const bref = (x: any) => ({ pas: x.capture.pas, fin: x.modele.appris.carte.fin, courbe: x.capture.courbe.map((p: any) => [p.pas, p.apprentissage, p.validation]), dejaFait: x.dejaFait });
    const ecart = (a: Float32Array, b: Float32Array) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
    return { entier: bref(entier), coupe: bref(coupe), repris: bref(repris), refait: bref(refait), ecart: ecart(entier.capture.derniers, repris.capture.derniers) };
  });
  console.log(JSON.stringify(r.entier.courbe.map((l: number[]) => l.map((x) => Math.round(x * 1000) / 1000))));
  const [premier, dernier] = [r.entier.courbe[0], r.entier.courbe.at(-1)!];
  expect(dernier[1]).toBeLessThan(premier[1] * 0.75);
  expect(r.entier.fin).toBe("passes");
  expect(r.coupe.fin).toBe("arret");
  expect(r.coupe.pas).toBeGreaterThanOrEqual(20);
  expect(r.coupe.pas).toBeLessThan(r.entier.pas);
  expect(r.repris.pas).toBe(r.entier.pas);
  // La même carte refait les mêmes sommes : l'apprentissage coupé finit où finit celui d'une traite.
  expect(r.ecart).toBeLessThan(1e-4);
  expect(r.refait.dejaFait).toBe(true);
});

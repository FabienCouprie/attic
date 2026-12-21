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

for (const [nom, jeu, idee] of [["simple", false, 0], ["probabiliste", true, 0], ["variationnel", false, 6], ["probabiliste et variationnel", true, 6]] as const) test(`la perte de la carte est celle du processeur, et chaque gradient en est la pente : transformeur ${nom}`, async () => {
  test.setTimeout(120_000);
  const r = await page.evaluate(async ({ jeu, idee }) => {
    const { corpusDExercice } = await import("/src/audio/apprentissage/corpus-exercice.ts");
    const { etiqueter } = await import("/src/audio/apprentissage/etiquettes.ts");
    const { aEcrire, decouper, enSignes, monterLot, MUETTE } = await import("/src/audio/apprentissage/suites.ts");
    const { Codeur, vocabulaireDuCorpus } = await import("/src/audio/apprentissage/vocabulaire.ts");
    const { poidsDeDepart, poidsDuModele } = await import("/src/audio/apprentissage/configuration.ts");
    const { Lecteur } = await import("/src/audio/apprentissage/composition.ts");
    const { MoteurCarte } = await import("/src/audio/apprentissage/moteur-carte.ts");
    const { creerAleatoire } = await import("/src/core/hasard.ts");
    const { POIDS_DU_JEU, SANS_JEU, surpriseDuJeu } = await import("/src/audio/apprentissage/jeu.ts");
    const { aLEchelle, autourDe, PRIX_D_UN_NOMBRE, signesDits, tirerDesIdees } = await import("/src/audio/apprentissage/idee.ts");
    const forme = { largeur: 32, couches: 2, tetes: 2, contexte: 96, ...(jeu ? { jeu: true as const } : {}), ...(idee ? { idee } : {}) }, rangee = 80, lot = 3;
    const pieces = corpusDExercice(12, 1, "fr").pieces.map((p) => etiqueter(p, "fr")), hasard = creerAleatoire(3);
    // Un jeu tiré au sort, large : quelques notes tombent au-delà du coude de la surprise, et le prouvent aussi.
    for (const p of pieces) for (const n of p.sequence.notes) { n.velocite = 20 + Math.floor(hasard() * 100); n.debut += (hasard() - 0.3) * 0.02; }
    const ecrites = pieces.map(aEcrire), co = new Codeur(vocabulaireDuCorpus(ecrites, pieces.flatMap((p) => p.phrases ?? []), undefined, forme.jeu));
    const signes = pieces.map((p) => enSignes(co, p)), extraits = decouper(signes, rangee).slice(0, lot);
    // Des poids plus grands que ceux du départ : à deux centièmes, presque tout gradient d'attention est nul.
    const poids = poidsDeDepart(forme, co.taille, 4).map((x) => (Math.abs(x) < 0.5 ? x * 6 : x * 0.9));
    const l0 = monterLot(co, signes, extraits, { rangee, lot, poidsDeLaFiche: 30 }), { jetons, cibles, jeux } = l0;
    // L'ÉCHELLE DE L'IDÉE est celle du modèle, donnée ici : des moyennes, puis des covariances qui lient ses nombres.
    const rangs = poidsDuModele(forme, co.taille), rangDe = (nom: string) => rangs.slice(0, rangs.findIndex((p) => p.nom === nom)).reduce((s, p) => s + p.nombre, 0);
    // Ce que l'idée rend aux notes est grossi : au hasard des poids, l'échanger pourrait ne presque rien changer.
    if (idee) for (let i = rangDe("ideeRendue"); i < poids.length; i++) poids[i] *= 80;
    if (idee) for (let i = 0; i < idee; i++) { poids[rangDe("ideeEchelle") + i] = 0.01 * (i - 2); for (let j = 0; j < idee; j++) poids[rangDe("ideeEchelle") + idee + i * idee + j] = (0.05 + 0.01 * i) * (0.05 + 0.01 * j) * (i === j ? 1 : 0.4); }
    // Ce que la fiche fait attendre de l'idée, un peu au hasard : la carte et le processeur doivent en retrancher autant.
    const attendue = rangDe("ideeAttendue");
    if (idee) for (let i = 0; i < co.taille * idee; i++) poids[attendue + i] = 0.1 * (hasard() - 0.5);
    const tirages = tirerDesIdees(lot * idee, l0.graine), rangees = Array.from({ length: lot }, (_, b) => b);
    const extraitDe = (b: number) => { let fin = rangee; while (fin && cibles[b * rangee + fin - 1] === MUETTE) fin--; return [...jetons.subarray(b * rangee, b * rangee + fin)]; };
    const echelleDuLot = (l: InstanceType<typeof Lecteur>) => {
      const lues = rangees.map((b) => l.resumer(extraitDe(b))), centre = Array.from({ length: idee }, (_, k) => lues.reduce((s, x) => s + x[k], 0) / lot);
      return [...centre, ...centre.flatMap((c, j) => centre.map((e, k) => lues.reduce((s, x) => s + (x[j] - c) * (x[k] - e), 0) / lot))];
    };
    const mesurer = (w: Float32Array, pese: boolean, rang = 0) => {
      const l = new Lecteur(forme, co.taille, w), echelle = idee ? w.subarray(rangDe("ideeEchelle")) : [];
      let somme = lot * idee * PRIX_D_UN_NOMBRE, utiles = 0;
      for (const b of rangees) {
        if (idee) l.penser(autourDe(aLEchelle(l.resumer(extraitDe((b + rang) % lot)), echelle), tirages.subarray(b * idee, (b + 1) * idee)));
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
      return { perte: somme / utiles, utiles };
    };
    const moteur = await MoteurCarte.creer({ forme, mots: co.taille, rangee, lot, poids });
    const { perte: surCarte, jeu: duJeu, idee: deLIdee } = await moteur.evaluer(l0), { perte: surProcesseur, utiles } = mesurer(poids, false);
    const apprise = idee ? ((mesurer(poids, false, 1).perte - surProcesseur) * utiles) / lot : undefined;
    const g = await moteur.gradients(l0), intacts = (await moteur.lirePoids()).every((x, i) => x === poids[i]);
    // Le premier pas prend l'échelle du lot telle quelle ; les suivants n'en gardent qu'une part.
    let echelles: number[][] = [];
    if (idee) {
      moteur.apprendre(l0, 1e-3, 0);
      const apres = await moteur.lirePoids(), l = new Lecteur(forme, co.taille, poids), dits = signesDits(jetons, rangee, co.taille), restes = rangees.map((b) => l.resumer(extraitDe(b)));
      echelles = [[...apres.slice(rangDe("ideeEchelle"), rangDe("ideeEchelle") + idee + idee * idee)], echelleDuLot(l)];
      // Ce que la fiche fait attendre se corrige de ce qui restait : le mot le plus dit, comparé au calcul du processeur.
      const mot = dits.indexOf(Math.max(...dits)) % co.taille;
      echelles[0].push(...apres.slice(attendue + mot * idee, attendue + (mot + 1) * idee));
      echelles[1].push(...Array.from({ length: idee }, (_, k) => poids[attendue + mot * idee + k] + restes.reduce((s, x, b) => s + (dits[b * co.taille + mot] * x[k]) / lot, 0)));
    }
    moteur.fermer();
    const ecarts: { nom: string; annonce: number; mesure: number }[] = [];
    let o = 0;
    for (const p of rangs) {
      // L'échelle et l'attendu ne s'apprennent pas : leur gradient reste nul, et l'optimiseur n'y touche pas.
      if (["ideeEchelle", "ideeAttendue"].includes(p.nom)) { if (g.slice(o, o + p.nombre).some((x) => x !== 0)) throw new Error(`${p.nom} a un gradient`); o += p.nombre; continue; }
      const morceau = g.slice(o, o + p.nombre), norme = Math.sqrt(morceau.reduce((s, x) => s + x * x, 0));
      const sien = morceau.map((x) => x / norme), tire = morceau.map((x) => ((hasard() < 0.5 ? -1 : 1) * (0.5 + hasard()) * Math.sign(x)) / Math.sqrt(p.nombre));
      // La direction tirée garde un accord partiel avec le gradient : sans lui la pente attendue serait
      // presque nulle, et noyée dans la précision des nombres de 32 bits.
      const melee = tire.map((x, i) => x + sien[i]);
      for (const [nom, d] of [["sien", sien], ["tiré", melee]] as const) {
        // Un pas d'un centième franchissait assez de coudes chez les neurones pour fausser
        // la pente de 4 % ; l'écart fond avec le pas, et il en reste moins d'un centième ici. Où la pente est raide, il se raccourcit.
        const pas = 0.00125 / Math.max(1, norme / 10);
        const decaler = (k: number) => { const w = poids.slice(); for (let i = 0; i < p.nombre; i++) w[o + i] += k * pas * d[i]; return mesurer(w, true).perte; };
        ecarts.push({ nom: `${p.nom} ${nom}`, annonce: morceau.reduce((s, x, i) => s + x * d[i], 0), mesure: (decaler(1) - decaler(-1)) / (2 * pas) });
      }
      o += p.nombre;
    }
    return { surCarte, surProcesseur, ecarts, carte: moteur.carte, duJeu, deLIdee, apprise, intacts, echelles, jouees: jeux ? jeux.filter((x) => x !== SANS_JEU).length / 2 : 0 };
  }, { jeu, idee });
  expect(!!r.duJeu).toBe(jeu);
  if (idee) {
    expect(Math.abs(r.deLIdee! - r.apprise!), `l'idée d'un autre : ${r.deLIdee} contre ${r.apprise}`).toBeLessThan(5e-4);
    expect(Math.abs(r.deLIdee!), `échanger les idées change la perte : ${r.deLIdee}`).toBeGreaterThan(3e-3);
    expect(r.echelles[0]).toHaveLength(idee * idee + 2 * idee);
    r.echelles[0].forEach((x, i) => expect(x).toBeCloseTo(r.echelles[1][i], 4));
  } else expect(r.deLIdee).toBeUndefined();
  expect(r.intacts, "les gradients se lisent sans rien changer au modèle").toBe(true);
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

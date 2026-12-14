// tests-e2e/compositeur-dans-application.spec.ts — « Composer à la SoundHelix » dans l'application, en
// français et en anglais, sur l'exemple « Composer un tango ».
//
// ═══ CE QU'IL TIENT, DANS L'ORDRE ═══
//
//   1. LE PREMIER LANCER POSE LE GRAPHE QUE LE STYLE ET LES RÉGLAGES DÉCRIVENT : un nœud par nœud
//      demandé, sous les identifiants de la demande. La Lecture arrive dans la « Sortie texte », le
//      message dit les comptes.
//   2. CTRL+Z RETIRE LA POSE D'UN COUP, et Ctrl+Y la rend.
//   3. ENREGISTRÉ, le fichier garde chaque nœud réglé comme la demande le dit et marqué d'elle, et
//      chaque câble.
//   4. ROUVERT ET RELANCÉ, le compositeur rend la même demande et ne repose rien, la marque ayant
//      survécu ; le graphe posé joue, et son point d'écoute rend le tango.
//   5. L'INSPECTEUR MONTRE LES 47 RÉGLAGES DANS LEUR ORDRE, et grise ceux d'une voix absente, raison
//      écrite sous eux, jusqu'à ce que sa présence la pose.
//   6. UN GRAPHE ENREGISTRÉ AVANT LES STYLES, sa phrase sur l'entrée 0 et ses réglages « Prompt » et
//      « Grille », s'ouvre sur le nouveau nœud, qui refuse la phrase en nommant les styles qu'il connaît.
//   7. À LA GRAINE 0, LA GRAINE SE TIRE À CHAQUE EXÉCUTION, comme celle de tout nœud à graine : un
//      Lancer sans changement reprend le cache et sa graine, et ↺ puis Lancer en tire une autre et
//      pose un graphe neuf, sans retirer le premier.
//
// LA DEMANDE ATTENDUE SE CALCULE DANS LA PAGE, par les modules qu'elle sert, et non par une copie de
// ses règles ici. LOT L2 DU 2026-11-29 : le nœud se règle par un style, la grille de texte étant retirée.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { apercusEnWav, etatDesNoeuds, recharger, relancerEtAttendre, semer } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5298);
const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");

interface Exemple { nodes: { id: string; data: { ficheId: string; parametres: Record<string, string | number> } }[] }
const lireExemple = (nom: string) => readFileSync(join(RACINE, "exemples", nom), "utf8");
const reglagesDuCompositeur = (texte: string) => (JSON.parse(texte) as Exemple).nodes.find((n) => n.id === "compositeur")!.data.parametres;
const EXEMPLE = lireExemple("composer-un-tango.json");
const STYLE = (JSON.parse(EXEMPLE) as Exemple).nodes.find((n) => n.id === "style")!.data.parametres.Texte as string;
const EXEMPLE_SEUL = ["note", "style", "compositeur", "lecture"];

interface Attendue {
  signature: string; nodes: { ficheId: string; parametres: Record<string, number | string> }[]; aretes: number;
  reprises: { entree: number; cible: number }[]; message: string;
}

/** La demande que le compositeur fera, et son message, calculés dans la page ; `branches` dit ses sons branchés. */
async function attendue(page: Page, reglages: Record<string, string | number>, style: string, branches: number[] = []): Promise<Attendue> {
  return page.evaluate(async ([r, s, sons]) => {
    const m = (chemin: string) => import(/* @vite-ignore */ chemin) as Promise<any>;
    const [{ registreUI }, { batirGraphe }, { versDemande }, cr, i18n, dim, reg] = await Promise.all([
      m("/src/ui/registre-actif.ts"), m("/src/audio/compositeur-graphe.ts"), m("/src/audio/compositeur-ecriture.ts"),
      m("/src/audio/compositeur-compte-rendu.ts"), m("/src/i18n.tsx"), m("/src/audio/compositeur-dimensions.ts"),
      m("/src/plugins/compositeur-reglages.ts")]);
    const langue = i18n.langueCourante() === "en" ? "en" : "fr";
    const c = dim.composer(reg.lireReglages((nom: string, d: string) => (r[nom] !== undefined ? String(r[nom]) : d), s, Number(r.Graine)));
    const g = batirGraphe(c.lecture, {
      parametres: (id: string) => registreUI().trouverDef(id)?.parametres,
      canoniserChoix: (d: unknown, v: string) => i18n.valeurCanoniqueChoix(d, v),
    }, c.titre[langue], sons, { graineDe: c.graineDe });
    const d = versDemande(g);
    return { signature: d.signature, nodes: d.nodes.map((n: any) => ({ ficheId: n.ficheId, parametres: n.parametres })),
      aretes: d.edges.length, reprises: (d.reprises ?? []).map((x: any) => ({ entree: x.entreeDuDemandeur, cible: x.target })),
      message: cr.messageDeLecture(c, g, langue) };
  }, [reglages, style, branches] as const);
}

/** La crête et la durée d'un aperçu, décodé dans la page. */
async function mesure(page: Page, base64: string): Promise<{ duree: number; crete: number }> {
  return page.evaluate(async (b64) => {
    const octets = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const b = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(octets.buffer);
    let crete = 0;
    for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) crete = Math.max(crete, Math.abs(x));
    return { duree: b.duration, crete };
  }, base64);
}

/** Les nœuds du canevas, dans l'ordre, une fois qu'ils sont `n`. */
async function noeuds(page: Page, n: number): Promise<string[]> {
  const lire = () => page.evaluate(() => [...document.querySelectorAll(".react-flow__node")].map((x) => x.getAttribute("data-id") ?? ""));
  await expect.poll(async () => (await lire()).length, { timeout: 15_000 }).toBe(n);
  return lire();
}

interface Fichier { nodes: { id: string; data: { ficheId: string; parametres: Record<string, unknown>; engendrePar?: unknown } }[]; edges: unknown[] }

for (const langue of ["fr", "en"] as const) {
  test(`« Composer un tango » (${langue}) : pose réglée, Ctrl+Z, enregistrée, rouverte ; relancée, elle joue sans reposer`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.addInitScript((l) => { localStorage.setItem("attic-lang", l); }, langue);
    await semer(page, devUrl, EXEMPLE);
    const a = await attendue(page, reglagesDuCompositeur(EXEMPLE), STYLE);
    const ids = a.nodes.map((_, i) => `compositeur-${a.signature}-n${i}`);
    const tous = [...EXEMPLE_SEUL, ...ids];

    // ─── 1. LE PREMIER LANCER POSE LE GRAPHE ───
    await relancerEtAttendre(page);
    expect(await noeuds(page, tous.length)).toEqual(tous);
    const etat = await etatDesNoeuds(page);
    expect(etat.find((n) => n.id === "compositeur")).toMatchObject({ statut: "termine", message: a.message });
    // LA SORTIE TEXTE MONTRE LA LECTURE DANS SON CORPS, et non dans le message du nœud.
    const montre = await page.locator('.react-flow__node[data-id="lecture"]').evaluate((n) =>
      [(n as HTMLElement).innerText, ...[...n.querySelectorAll("textarea")].map((t) => t.value)].join("\n"));
    expect(montre).toContain("melodie.Instrument = 23");

    // ─── 2. CTRL+Z RETIRE LA POSE D'UN COUP, CTRL+Y LA REND ───
    await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("Control+z");
    expect(await noeuds(page, EXEMPLE_SEUL.length)).toEqual(EXEMPLE_SEUL);
    await page.keyboard.press("Control+y");
    expect(await noeuds(page, tous.length)).toEqual(tous);

    // ─── 3. ENREGISTRÉ, LE FICHIER GARDE LES RÉGLAGES, LA MARQUE ET LES CÂBLES ───
    const [telechargement] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+s")]);
    const fichier = JSON.parse(readFileSync((await telechargement.path())!, "utf8")) as Fichier;
    expect(fichier.nodes.map((n) => n.id)).toEqual(tous);
    fichier.nodes.slice(EXEMPLE_SEUL.length).forEach((n, i) => {
      expect(n.data).toMatchObject({ ficheId: a.nodes[i].ficheId, parametres: a.nodes[i].parametres,
        engendrePar: { demandeur: "compositeur", signature: a.signature } });
    });
    expect(fichier.edges).toHaveLength(2 + a.aretes);

    // ─── 4. ROUVERT ET RELANCÉ : RIEN DE REPOSÉ, ET LE TANGO JOUE ───
    // LE SOUNDFONT SE RECHARGE AVEC LA PAGE, et `recharger` l'attend : lancé avant lui, le MIDI se rend sans lui.
    await recharger(page);
    expect(await noeuds(page, tous.length)).toEqual(tous);
    await relancerEtAttendre(page, { delaiRunMs: 400_000 });
    expect(await noeuds(page, tous.length)).toEqual(tous);
    expect((await etatDesNoeuds(page)).filter((n) => n.statut !== "termine")).toEqual([]);
    const ecoute = ids[a.nodes.findIndex((n) => n.ficheId === "point-ecoute-midi")];
    const wav = (await apercusEnWav(page)).find((x) => x.id === ecoute);
    expect(wav, "le point d'écoute du graphe posé ne rend aucun son").toBeDefined();
    const son = await mesure(page, wav!.base64);
    console.log(`[compositeur ${langue}] ${a.nodes.length} nœuds, ${a.aretes} câbles ; le tango : ${son.duree.toFixed(2)} s, crête ${son.crete.toFixed(3)}`);
    expect(son.duree).toBeGreaterThan(60);
    // LE PLANCHER DIT SEULEMENT QUE LE TANGO SONNE. Il était de 0,1 quand toutes les voix jouaient le piano,
    // à 0,177 de crête ; depuis qu'elles jouent leur instrument (2026-11-30), bandonéon, violon et
    // contrebasse, des sons tenus aux attaques moins vives, la crête est de 0,099.
    expect(son.crete).toBeGreaterThan(0.05);
    expect(son.crete, "le tango écrête").toBeLessThan(0.8);
  });
}

// ═══ DEUX VOIX JOUÉES PAR DEUX SONS FAITS DANS ATTIC ═══
test("« Un tango à deux sons, composé » : les deux sons repris vers leurs banques, et la sortie audio rend le tango", async ({ page }) => {
  test.setTimeout(600_000);
  const exemple = lireExemple("un-tango-a-deux-sons-compose.json");
  const seuls = ["note", "son1", "son2", "compositeur", "lecture"];
  await page.addInitScript(() => { localStorage.setItem("attic-lang", "fr"); });
  await semer(page, devUrl, exemple);
  const a = await attendue(page, reglagesDuCompositeur(exemple), "tango", [1, 2]);
  const ids = a.nodes.map((_, i) => `compositeur-${a.signature}-n${i}`);
  const tous = [...seuls, ...ids];
  const id = (ficheId: string, k = 0) => ids.filter((_, i) => a.nodes[i].ficheId === ficheId)[k];

  await relancerEtAttendre(page);
  expect(await noeuds(page, tous.length)).toEqual(tous);
  expect((await etatDesNoeuds(page)).find((n) => n.id === "compositeur")).toMatchObject({ statut: "termine", message: a.message });

  // LES CÂBLES DES DEUX SONS, recopiés vers les banques que la demande désigne.
  await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
  const [telechargement] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Control+s")]);
  const fichier = JSON.parse(readFileSync((await telechargement.path())!, "utf8")) as { edges: { source: string; target: string; targetHandle: string }[] };
  expect(a.reprises.map((r) => fichier.edges.some((e) => e.source === `son${r.entree}` && e.target === ids[r.cible] && e.targetHandle === "in:0")))
    .toEqual([true, true]);

  await relancerEtAttendre(page, { delaiRunMs: 400_000 });
  expect((await etatDesNoeuds(page)).filter((n) => n.statut !== "termine")).toEqual([]);
  const apercus = await apercusEnWav(page);
  const releve: Record<string, { duree: number; crete: number }> = {};
  for (const [nom, cle] of [["écoute", id("point-ecoute-midi")], ["sampler 1", id("sampler-multizones", 0)],
    ["sampler 2", id("sampler-multizones", 1)], ["mélangeur", id("melangeur")], ["sortie", id("sortie-audio")]] as const) {
    const wav = apercus.find((x) => x.id === cle);
    expect(wav, `« ${nom} » ne rend aucun son`).toBeDefined();
    releve[nom] = await mesure(page, wav!.base64);
  }
  console.log(`[compositeur sons] ${Object.entries(releve).map(([k, v]) => `${k} ${v.duree.toFixed(2)} s, crête ${v.crete.toFixed(3)}`).join(" · ")}`);
  expect(releve.sortie.duree).toBeGreaterThan(60);
  expect(releve.sortie.crete).toBeGreaterThan(0.1);
  // LE NIVEAU DES SAMPLERS, à 50 % dans les rôles communs : le mélangeur additionne sans borner, et deux
  // samplers à 80 % portaient la crête de la sortie à 0,983 le 2026-11-28. Il se lit au mélangeur depuis que
  // la chaîne de fin (décision S4, 2026-11-30) le suit : son limiteur amène la sortie à son plafond.
  expect(releve.mélangeur.crete).toBeLessThan(0.8);
  // LA SORTIE TIENT LE PLAFOND DU LIMITEUR, −1 dBTP, soit 0,891 en échantillons ; elle y était le 2026-11-30.
  expect(releve.sortie.crete).toBeLessThanOrEqual(10 ** (-1 / 20) + 0.001);
});

// ═══ L'INSPECTEUR ═══
for (const langue of ["fr", "en"] as const) {
  test(`l'inspecteur (${langue}) : les 47 réglages dans leur ordre, et une voix absente grisée jusqu'à ce qu'elle soit posée`, async ({ page }) => {
    await page.addInitScript((l) => { localStorage.setItem("attic-lang", l); }, langue);
    await semer(page, devUrl, EXEMPLE);
    // LES LIBELLÉS ATTENDUS, lus dans la fiche servie : le nom ou le nom anglais de chaque réglage.
    const libelles = await page.evaluate(async (en) => {
      const reg = await import(/* @vite-ignore */ "/src/plugins/compositeur-reglages.ts") as { parametresDuCompositeur: () => { nom: string; nomEn?: string }[] };
      return Object.fromEntries(reg.parametresDuCompositeur().map((p) => [p.nom, en && p.nomEn ? p.nomEn : p.nom]));
    }, langue === "en");
    const ordre = Object.values(libelles);
    // 47 DEPUIS « GAMME DE LA MÉLODIE » (fdda9e23, 2026-12-07) : un réglage ajouté se compte ici.
    expect(ordre).toHaveLength(47);
    await page.locator('.react-flow__node[data-id="compositeur"]').click();
    const lus = () => page.locator(".inspecteur-param > .inspecteur-param-ligne > label").allTextContents();
    await expect.poll(async () => (await lus()).filter((x) => ordre.includes(x)), { timeout: 15_000 }).toEqual(ordre);

    /** Le contrôle d'un réglage, grisé ou non, et la raison écrite sous son libellé. */
    const etat = (nom: string) => page.locator(".inspecteur-param").filter({ has: page.locator(`label:text-is("${libelles[nom]}")`) }).first()
      .evaluate((e) => ({
        grise: (e.querySelector("select") as HTMLElement | null)?.style.opacity === "0.4",
        raison: (e.querySelector(".inspecteur-param-doc") as HTMLElement | null)?.textContent ?? "",
      }));
    // LE TANGO TAIT LA BATTERIE (son arpège joue, discret, depuis la décision F3) : ses réglages sont
    // grisés, et disent pourquoi sans qu'on clique.
    for (const nom of ["Instrument de la batterie", "Rythme de la batterie"]) {
      const e = await etat(nom);
      expect(e.grise, `« ${nom} » n'est pas grisé`).toBe(true);
      expect(e.raison, `« ${nom} » ne dit pas pourquoi`).toMatch(/absente|absent/i);
    }
    expect(await etat("Instrument de la mélodie")).toEqual({ grise: false, raison: "" });
    expect((await etat("Octave de la batterie")).grise, "l'octave d'une batterie est toujours grisée").toBe(true);
    // POSÉE, LA VOIX REND LA MAIN À SES RÉGLAGES.
    await page.locator(".inspecteur-param").filter({ has: page.locator(`label:text-is("${libelles["Présence de la batterie"]}")`) })
      .first().locator("select").selectOption("presente");
    await expect.poll(async () => (await etat("Instrument de la batterie")).grise).toBe(false);
  });
}

/** Le nombre de nœuds du canevas. */
const compte = (page: Page) => page.locator(".react-flow__node").count();

/** La graine que le message du compositeur dit. */
async function graineDite(page: Page): Promise<number> {
  const message = (await etatDesNoeuds(page)).find((n) => n.id === "compositeur")?.message ?? "";
  return Number(/graine (\d+)/.exec(message)?.[1] ?? Number.NaN);
}

// ═══ L'ANCIEN GRAPHE ═══
test("un graphe enregistré avant les styles s'ouvre sur le nouveau nœud, qui refuse sa phrase en nommant les styles", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem("attic-lang", "fr"); });
  // L'ANCIEN « Composer une valse » : sa phrase sur l'entrée 0, que le nœud lisait par sa grille, et deux
  // réglages qu'il n'a plus.
  const PHRASE = "une valse lente et sombre en sol mineur, la mélodie au violon entre tard";
  const ancien = JSON.parse(EXEMPLE) as Exemple;
  ancien.nodes.find((n) => n.id === "style")!.data.parametres = { Texte: PHRASE };
  ancien.nodes.find((n) => n.id === "compositeur")!.data.parametres = { Prompt: PHRASE, Grille: "[valse]\nharmonie.Temps par mesure = 3" };
  await semer(page, devUrl, JSON.stringify(ancien));
  expect(await compte(page)).toBe(EXEMPLE_SEUL.length);
  await relancerEtAttendre(page);
  // L'ENTRÉE « STYLE » ATTEND LE NOM D'UN STYLE : la phrase n'en nomme aucun, et rien n'est posé.
  expect((await etatDesNoeuds(page)).find((n) => n.id === "compositeur"))
    .toMatchObject({ statut: "erreur", message: "« Style » attend le nom d'un style : Tango, Valse, Bossa nova, Marche, Techno, Ballade, Rock, Reggae, Jazz swing, Blues, Funk, Samba, Salsa, Country, Valse musette, Rumba flamenca, Électro-pop, House, Trance, Ambient" });
  expect(await compte(page)).toBe(EXEMPLE_SEUL.length);
});

// ═══ LA GRAINE 0 ═══
test("à la graine 0, le cache garde la graine tirée, et ↺ puis Lancer en tire une autre et pose un graphe neuf", async ({ page }) => {
  test.setTimeout(900_000);
  await page.addInitScript(() => { localStorage.setItem("attic-lang", "fr"); });
  const sansGraine = JSON.parse(EXEMPLE) as Exemple;
  sansGraine.nodes.find((n) => n.id === "compositeur")!.data.parametres = {};
  await semer(page, devUrl, JSON.stringify(sansGraine));
  await relancerEtAttendre(page);
  const premier = (await etatDesNoeuds(page)).find((n) => n.id === "compositeur")!;
  expect(premier.statut).toBe("termine");
  expect(premier.message).toMatch(/^Tango · graine \d+ · 6 voix · \d+ nœuds, \d+ câbles demandés$/);
  const poses = await compte(page) - EXEMPLE_SEUL.length;
  expect(poses, "le premier Lancer ne pose aucun graphe").toBeGreaterThan(0);
  const g1 = await graineDite(page);

  // LE SECOND LANCER JOUE LE GRAPHE POSÉ ; le compositeur, rien n'ayant bougé, rend son résultat d'avant
  // et sa graine (`core/cache-execution.ts`), et ne repose rien.
  await relancerEtAttendre(page, { delaiRunMs: 400_000 });
  expect(await graineDite(page), "rien n'a bougé : le cache rend la même graine").toBe(g1);
  expect(await compte(page)).toBe(EXEMPLE_SEUL.length + poses);

  // ↺ PUIS LANCER : le compositeur rejoue, tire une autre graine, et pose un graphe neuf à côté du premier.
  await page.locator('[data-id="compositeur"] .attic-node-btn-reset').dispatchEvent("click", undefined, { timeout: 15000 });
  await relancerEtAttendre(page, { delaiRunMs: 400_000 });
  const g2 = await graineDite(page);
  console.log(`[compositeur graine 0] ${poses} nœuds posés par Lancer ; graines ${g1} puis ${g2}`);
  expect(g2, "la graine 0 n'a pas été tirée à nouveau").not.toBe(g1);
  expect(await compte(page)).toBe(EXEMPLE_SEUL.length + 2 * poses);
});

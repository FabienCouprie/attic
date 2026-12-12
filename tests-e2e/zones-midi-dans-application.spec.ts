// tests-e2e/zones-midi-dans-application.spec.ts — Des zones tracées à la souris sur le rouleau du
// « Sélecteur multi-zones MIDI » donnent l'extrait que donnent les mêmes zones écrites en secondes.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Lot 3 de l'étude du 2026-12-12 sur la sélection d'une partie d'un MIDI. Les calculs de la vue sont
// tenus par leurs tests, et la vue elle-même par un montage sous jsdom, où la largeur du dessin est
// posée à la main. Le geste entier ne se démontre que dans l'application : un vrai glissé sur un
// dessin mis à l'échelle par le canevas, l'aimant, « Ajouter », le lancer suivant, et ce que
// l'extracteur en fait.
//
// ═══ L'ATTENDU EST CALCULÉ DE ZÉRO ═══
//
// Le même graphe est d'abord semé avec les deux zones écrites en secondes, `ZONES`, puis lancé : le
// message de l'extracteur et le son du point d'écoute sont l'attendu. Le geste, sur le graphe semé
// sans zone, doit rendre ce message et ce son, octet pour octet. Les deux zones tombent sur des
// barres, à 100 à la noire en 4/4, soit 2,4 s la mesure : l'aimant « Mesure » doit y ramener des
// glissés partis à 0,2 s des barres, dont un tracé de droite à gauche. La seconde finit au bout du
// fichier, qui est toujours un point d'aimant.
//
// ═══ CE QU'ELLE TIENT ENCORE ═══
//
// - AJOUTER UNE ZONE REMET L'AVAL EN ATTENTE, et le sélecteur garde son rouleau : il n'est pas
//   recalculé, ses zones ne passant que par sa sortie.
// - LES ZONES SURVIVENT À UN RECHARGEMENT, et le lancer suivant rend encore l'attendu. C'est le
//   chemin de la session, écrit par le journal. L'aller-retour par un fichier de projet est tenu
//   pour tout champ de nœud, `zonesSelectionnees` compris, par `persistance-aller-retour.spec.ts`.
// - LA MOLETTE ZOOME LE ROULEAU, ET NON LE CANEVAS.
// - RETIRER UNE ZONE PAR SA CROIX REMET L'AVAL EN ATTENTE.
//
// ═══ UN PIÈGE DE L'AMORÇAGE ═══
//
// `semer` pose l'en-cours sans date, et le journal de session n'écrase jamais un en-cours qu'il n'a
// pas écrit lui-même : voir `ecritPourAutrui` dans `ui/hooks/useJournalDeSession.ts`. Un
// rechargement rendrait alors la graine, et les zones tracées sembleraient perdues. La graine est
// donc retirée une fois le graphe chargé : l'application écrit ensuite le sien, daté, comme dans
// une session ordinaire.
import { expect, test, type Page } from "@playwright/test";

import { apercusEnWav, etatDesNoeuds, recharger, relancerEtAttendre, semerEtLancer } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5300);

type Zone = { debut: number; duree: number; basse?: number; haute?: number };

const arete = (id: string, source: string, target: string, sortie = 0, entree = 0) =>
  ({ id, source, target, sourceHandle: `out:${sortie}`, targetHandle: `in:${entree}`, type: "arete-personnalisee" });

/**
 * Une mélodie et des accords roulés mêlés, 22 notes en 9,60 s à 100 à la noire, puis le sélecteur,
 * l'extracteur et un point d'écoute. Les graines sont fixes.
 */
const graphe = (zones: Zone[]) => JSON.stringify({
  nodes: [
    { id: "melodie", position: { x: 0, y: 0 },
      data: { ficheId: "melodie-aleatoire", parametres: { "Tempo": 100, "Mesures": 4, "Graine": 7, "Instrument": 0 } } },
    { id: "accords", position: { x: 0, y: 320 },
      data: { ficheId: "accords-joues", parametres: { "Tempo": 120, "Durée": 8, "Façon": "roule", "Graine": 1, "Instrument": 48 } } },
    { id: "melangeur", position: { x: 330, y: 150 },
      data: { ficheId: "melangeur-midi", parametres: { "Vélocité 2": 70, "Transposition 2": -12 } } },
    { id: "selecteur", position: { x: 640, y: 60 },
      data: { ficheId: "selecteur-multi-zones-midi", parametres: {}, zonesSelectionnees: zones } },
    { id: "extrait", position: { x: 1160, y: 120 }, data: { ficheId: "extraire-zones-midi", parametres: {} } },
    { id: "ecoute", position: { x: 1480, y: 120 }, data: { ficheId: "point-ecoute-midi", parametres: {} } },
  ],
  edges: [
    arete("e1", "melodie", "melangeur", 1, 0), arete("e2", "accords", "melangeur", 1, 1),
    arete("e3", "melangeur", "selecteur"), arete("e4", "selecteur", "extrait"),
    arete("e5", "selecteur", "extrait", 1, 1), arete("e6", "extrait", "ecoute"),
  ],
  metas: [],
  viewport: { x: 20, y: 20, zoom: 0.9 },
});

/** Les deux zones que les glissés doivent rendre : les mesures 2 et 4, la seconde jusqu'au bout. */
const ZONES: Zone[] = [{ debut: 2.4, duree: 2.4 }, { debut: 7.2, duree: 2.4 }];
const TITRES = ["2.40–4.80 s", "7.20–9.60 s"];

const SEL = '[data-id="selecteur"]';
const DESSIN = `${SEL} .rouleau-dessin`;

const statut = async (page: Page, id: string) => (await etatDesNoeuds(page)).find((n) => n.id === id);
const messageDe = async (page: Page, id: string) => (await statut(page, id))?.message ?? null;
const sonDe = async (page: Page, id: string) => (await apercusEnWav(page)).find((a) => a.id === id)?.base64 ?? "";
const titresDesZones = (page: Page) =>
  page.locator(`${SEL} .attic-node-zones-item`).evaluateAll((els) => els.map((e) => e.getAttribute("title")));

/** La fenêtre visible du rouleau, en secondes, lue dans la `viewBox` du dessin. */
async function fenetreVisible(page: Page): Promise<{ debut: number; largeur: number }> {
  const vb = await page.locator(`${DESSIN} svg.rouleau-svg`).getAttribute("viewBox");
  const [debut, , largeur] = (vb ?? "").split(/\s+/).map(Number);
  return { debut, largeur };
}

/**
 * Un vrai glissé sur le dessin, d'un instant à un autre, en secondes du fichier.
 *
 * LE POINT DOIT TOMBER SUR LE DESSIN, et non sur un panneau qui le couvrirait : la souris de
 * Playwright ne regarde pas ce qu'elle presse. On le vérifie avant d'appuyer.
 */
async function glisser(page: Page, de: number, a: number): Promise<void> {
  const boite = await page.locator(DESSIN).boundingBox();
  if (!boite) throw new Error("le rouleau du sélecteur n'est pas affiché");
  const f = await fenetreVisible(page);
  const x = (t: number) => boite.x + ((t - f.debut) / f.largeur) * boite.width;
  const y = boite.y + boite.height / 2;
  const touche = await page.evaluate(([px, py]) =>
    document.elementFromPoint(px, py)?.closest(".rouleau-dessin") !== null, [x(de), y] as const);
  expect(touche, "le point de départ du glissé ne tombe pas sur le rouleau : un panneau le couvre").toBe(true);
  await page.mouse.move(x(de), y);
  await page.mouse.down();
  await page.mouse.move(x(a), y, { steps: 8 });
  await page.mouse.up();
}

/** Le sélecteur garde son résultat, l'aval attend le lancer suivant. */
async function avalEnAttente(page: Page, quoi: string): Promise<void> {
  const etats = await etatDesNoeuds(page);
  const de = (id: string) => etats.find((n) => n.id === id)?.statut;
  expect([de("selecteur"), de("extrait"), de("ecoute")], quoi).toEqual(["termine", "attente", "attente"]);
}

test("DES ZONES TRACÉES À LA SOURIS SUR LE ROULEAU D'UN MIDI DONNENT L'EXTRAIT DES MÊMES ZONES ÉCRITES", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1800, height: 1000 });

  // ── L'attendu, calculé de zéro. ──
  await semerEtLancer(page, devUrl, graphe(ZONES));
  const messageAttendu = await messageDe(page, "extrait");
  const sonAttendu = await sonDe(page, "ecoute");
  expect(messageAttendu, "l'extracteur ne dit rien des zones écrites").not.toBeNull();
  expect(sonAttendu, "le point d'écoute ne fait rien entendre").not.toBe("");
  await expect(page.locator(`${SEL} .attic-node-zones-item`)).toHaveCount(2);
  expect(await titresDesZones(page), "les zones écrites ne sont pas dites en secondes").toEqual(TITRES);

  // ── Le même graphe sans zone : le rouleau est là, l'extracteur n'a rien. ──
  await semerEtLancer(page, devUrl, graphe([]));
  await expect(page.locator(`${DESSIN} .rouleau-note`).first()).toBeVisible();
  expect(await messageDe(page, "extrait"), "sans zone, l'extracteur rend pourtant l'extrait").not.toBe(messageAttendu);
  // Le piège de l'amorçage : voir l'en-tête.
  await page.evaluate(() => localStorage.removeItem("attic-encours"));

  // ── Deux glissés aimantés à la mesure, le second de droite à gauche. ──
  await page.locator(`${SEL} .zones-midi-aimant select`).selectOption("mesure");
  const ajouter = page.locator(`${SEL} .attic-node-zones-ajouter`);
  await expect(ajouter, "« Ajouter » est permis sans sélection").toBeDisabled();
  await glisser(page, 2.6, 4.6);
  await expect(page.locator(`${DESSIN} .zones-midi-selection`)).toHaveCount(1);
  await expect(ajouter, "le glissé de gauche à droite n'a laissé aucune sélection à ajouter").toBeEnabled();
  await ajouter.click();
  await glisser(page, 9.4, 7.4);
  await expect(ajouter, "le glissé de droite à gauche n'a laissé aucune sélection à ajouter").toBeEnabled();
  await ajouter.click();
  await expect(page.locator(`${SEL} .attic-node-zones-item`)).toHaveCount(2);
  expect(await titresDesZones(page), "les glissés ne sont pas retombés sur les barres").toEqual(TITRES);
  await expect(page.locator(`${SEL} .attic-node-zones-item`).first()).toContainText("2.1 → 3.1");
  await expect(page.locator(`${DESSIN} .zones-midi-zone`)).toHaveCount(2);
  await avalEnAttente(page, "après « Ajouter », l'aval ne doit plus servir l'extrait d'avant");

  // ── Le lancer suivant rend l'attendu. ──
  await relancerEtAttendre(page);
  expect(await messageDe(page, "extrait"), "l'extrait des zones tracées n'est pas celui des zones écrites").toBe(messageAttendu);
  expect(await sonDe(page, "ecoute") === sonAttendu, "le son des zones tracées n'est pas celui des zones écrites").toBe(true);

  // ── Les zones survivent au rechargement. ──
  await expect.poll(() => page.evaluate(() => {
    const brut = localStorage.getItem("attic-encours");
    if (!brut) return "aucun en-cours";
    const g = JSON.parse(brut) as { date?: string; nodes?: { id: string; data?: { zonesSelectionnees?: unknown[] } }[] };
    if (!g.date) return "un en-cours sans date, que le journal n'a pas écrit";
    return `${g.nodes?.find((n) => n.id === "selecteur")?.data?.zonesSelectionnees?.length ?? 0} zone(s)`;
  }), { message: "le journal de session n'a pas écrit les zones", timeout: 15_000 }).toBe("2 zone(s)");
  await recharger(page);
  await expect(page.locator(`${SEL} .attic-node-zones-item`)).toHaveCount(2);
  expect(await titresDesZones(page), "les zones ont changé au rechargement").toEqual(TITRES);
  await relancerEtAttendre(page);
  expect(await sonDe(page, "ecoute") === sonAttendu, "après le rechargement, le son n'est plus l'attendu").toBe(true);

  // ── La molette zoome le rouleau, et non le canevas. ──
  const canevas = () => page.locator(".react-flow__viewport").getAttribute("style");
  const canevasAvant = await canevas();
  const largeurAvant = (await fenetreVisible(page)).largeur;
  const boite = await page.locator(DESSIN).boundingBox();
  if (!boite) throw new Error("le rouleau du sélecteur n'est pas affiché");
  await page.mouse.move(boite.x + boite.width / 2, boite.y + boite.height / 2);
  await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await fenetreVisible(page)).largeur,
    { message: "la molette n'a pas zoomé le rouleau : le canevas l'a-t-il prise ? La classe `nowheel` la lui retire" })
    .toBeLessThan(largeurAvant * 0.95);
  expect(await canevas(), "la molette a zoomé le canevas").toBe(canevasAvant);

  // ── Retirer une zone remet l'aval en attente. ──
  await page.locator(`${SEL} .attic-node-zones-retirer`).nth(1).click();
  await expect(page.locator(`${SEL} .attic-node-zones-item`)).toHaveCount(1);
  expect(await titresDesZones(page), "la croix n'a pas retiré la zone pressée").toEqual([TITRES[0]]);
  await avalEnAttente(page, "après le retrait d'une zone, l'aval ne doit plus servir l'extrait d'avant");
});

// ═══ LE LOT 4 : LE RECTANGLE DE HAUTEURS (D6 C) ET L'ÉCOUTE DANS LA VUE (D11 B) ═══
//
// Le rectangle va des mesures 2 et 3, de 2,4 à 7,2 s, et de si3 à do3 : les accords, transposés
// d'une octave plus bas par le mélangeur, y tombent, la mélodie au-dessus non. L'attendu est encore
// calculé de zéro, par la même zone écrite avec sa plage ; la zone pleine du même temps doit dire
// autre chose, sans quoi la plage n'aurait rien trié.

/** La zone que le rectangle doit rendre : 2,4 à 7,2 s, do3 (48) à si3 (59). */
const RECTANGLE = { debut: 2.4, duree: 4.8, basse: 48, haute: 59 };

/**
 * L'ordonnée, en pixels de page, du milieu de la rangée d'une touche, lue sur le rouleau : sa hauteur
 * en rangées dans la `viewBox`, et un do nommé à gauche, dont la position donne la touche du haut.
 */
async function yDeLaTouche(page: Page, touche: number): Promise<number> {
  const boite = await page.locator(DESSIN).boundingBox();
  if (!boite) throw new Error("le rouleau du sélecteur n'est pas affiché");
  const vb = await page.locator(`${DESSIN} svg.rouleau-svg`).getAttribute("viewBox");
  const rangees = Number((vb ?? "").split(/\s+/)[3]);
  const dos = await page.locator(`${SEL} .rouleau-nom-hauteur`).evaluateAll((els) =>
    els.map((e) => ({ nom: e.textContent ?? "", haut: parseFloat((e as HTMLElement).style.top) })));
  const do3 = dos.find((d) => d.nom === "C3");
  if (!do3) throw new Error(`aucun do3 nommé sur le rouleau : ${dos.map((d) => d.nom).join(", ")}`);
  const aigue = 48 + Math.round((do3.haut / 100) * rangees - 0.5);
  return boite.y + ((aigue - touche + 0.5) / rangees) * boite.height;
}

/** L'abscisse, en pixels de page, d'un instant du fichier sur le rouleau. */
async function xDeLInstant(page: Page, t: number): Promise<number> {
  const boite = await page.locator(DESSIN).boundingBox();
  if (!boite) throw new Error("le rouleau du sélecteur n'est pas affiché");
  const f = await fenetreVisible(page);
  return boite.x + ((t - f.debut) / f.largeur) * boite.width;
}

test("UN RECTANGLE TRACÉ SUR LE ROULEAU NE GARDE QUE SES HAUTEURS, ET LE ROULEAU S'ÉCOUTE AVEC SA TÊTE DE LECTURE", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1800, height: 1000 });

  // ── L'attendu, calculé de zéro ; la zone pleine du même temps dit autre chose. ──
  await semerEtLancer(page, devUrl, graphe([{ debut: RECTANGLE.debut, duree: RECTANGLE.duree }]));
  const messagePlein = await messageDe(page, "extrait");
  await semerEtLancer(page, devUrl, graphe([RECTANGLE]));
  const messageAttendu = await messageDe(page, "extrait");
  const sonAttendu = await sonDe(page, "ecoute");
  expect(messageAttendu, "la plage n'a rien trié : l'extrait est celui de la zone pleine").not.toBe(messagePlein);
  await expect(page.locator(`${SEL} .attic-node-zones-item`).first()).toContainText("· C3–B3");

  // ── Le même graphe sans zone, et le rectangle tracé à la souris. ──
  await semerEtLancer(page, devUrl, graphe([]));
  await expect(page.locator(`${DESSIN} .rouleau-note`).first()).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("attic-encours"));
  await page.locator(`${SEL} .zones-midi-aimant select`).selectOption("mesure");
  await page.locator(`${SEL} .zones-midi-hauteurs input`).check();
  const de = { x: await xDeLInstant(page, 2.6), y: await yDeLaTouche(page, 59) };
  const a = { x: await xDeLInstant(page, 7.0), y: await yDeLaTouche(page, 48) };
  await page.mouse.move(de.x, de.y);
  await page.mouse.down();
  await page.mouse.move(a.x, a.y, { steps: 8 });
  await page.mouse.up();
  const ajouter = page.locator(`${SEL} .attic-node-zones-ajouter`);
  await expect(ajouter, "le rectangle n'a laissé aucune sélection à ajouter").toBeEnabled();
  await ajouter.click();
  await expect(page.locator(`${SEL} .attic-node-zones-item`)).toHaveCount(1);
  expect(await titresDesZones(page), "le rectangle n'est pas retombé sur les barres").toEqual(["2.40–7.20 s"]);
  await expect(page.locator(`${SEL} .attic-node-zones-item`).first(), "la zone ne dit pas sa plage").toContainText("· C3–B3");
  const hauteurZone = Number(await page.locator(`${DESSIN} .zones-midi-zone`).getAttribute("height"));
  const rangees = Number(((await page.locator(`${DESSIN} svg.rouleau-svg`).getAttribute("viewBox")) ?? "").split(/\s+/)[3]);
  expect(hauteurZone, "la zone est dessinée sur toute la hauteur, et non sur sa plage").toBe(12);
  expect(hauteurZone).toBeLessThan(rangees);
  await avalEnAttente(page, "après « Ajouter », l'aval ne doit plus servir l'extrait d'avant");
  await relancerEtAttendre(page);
  expect(await messageDe(page, "extrait"), "l'extrait du rectangle n'est pas celui de la zone écrite avec sa plage").toBe(messageAttendu);
  expect(await sonDe(page, "ecoute") === sonAttendu, "le son du rectangle n'est pas celui de la zone écrite").toBe(true);

  // ── Un clic sans glisser place la tête de lecture, et ne trace rien. ──
  const lire = page.locator(`${SEL} .zones-midi-lire`);
  await expect(lire, "le sélecteur rend un son, mais sa vue n'a pas de bouton de lecture").toBeVisible();
  const boite = await page.locator(DESSIN).boundingBox();
  if (!boite) throw new Error("le rouleau du sélecteur n'est pas affiché");
  await page.mouse.click(await xDeLInstant(page, 8.5), boite.y + boite.height * 0.1);
  const tete = page.locator(`${DESSIN} .zones-midi-tete`);
  await expect(tete, "le clic n'a pas posé de tête de lecture").toHaveCount(1);
  expect(Number(await tete.getAttribute("x1")), "la tête n'est pas tombée sous le clic").toBeCloseTo(8.5, 1);
  await expect(page.locator(`${DESSIN} .zones-midi-selection`), "le clic a tracé une sélection").toHaveCount(0);

  // ── Le bouton joue le son du sélecteur, au niveau d'écoute, depuis la tête ; la tête suit. ──
  const audio = page.locator(`${SEL} audio`);
  await expect(audio, "aucun lecteur, ou le lecteur générique double celui de la vue").toHaveCount(1);
  await lire.click();
  await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused), { message: "le bouton n'a pas lancé la lecture" }).toBe(false);
  expect(await audio.evaluate((el: HTMLAudioElement) => el.volume), "la lecture ne s'ouvre pas au niveau d'écoute").toBeCloseTo(0.3, 5);
  await expect.poll(async () => Number(await tete.getAttribute("x1")), { message: "la tête ne suit pas le son" }).toBeGreaterThan(8.6);
  await lire.click();
  await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused), { message: "le second appui n'a pas arrêté la lecture" }).toBe(true);
});

// tests-e2e/recablage-dans-application.spec.ts — Deux câbles intervertis font rejouer le nœud qui les
// reçoit, et ce qu'on entend est le câblage qu'on voit.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE DU DÉPÔT LE 2026-12-06 ═══
//
// La clé de cache d'un nœud ne disait de son câblage d'entrée que les SOURCES. Intervertir deux
// câbles sur ses deux entrées la laissait donc intacte, et l'empreinte des valeurs ne rattrapait rien
// dès que les deux sons avaient la même forme : même durée, même fréquence, même nombre de canaux.
// Le nœud rendait le résultat de l'ancien câblage, « terminé », sans un mot. Mesuré d'abord dans la
// boucle du moteur (`src/core/cablage-entree.test.ts`), puis ici, par les gestes.
//
// ═══ CE QUE CE CAS REFAIT, ET CE QU'IL EXIGE ═══
//
// Deux sinus d'une seconde, l'un fort et l'autre vingt décibels plus bas, vers les deux pistes d'une
// « Jointure audio » sans chevauchement : la première demi-seconde dit qui est sur la piste 1, la
// dernière qui est sur la piste 2. Un premier lancement, puis les deux câbles intervertis À LA
// SOURIS, de poignée à poignée, puis un second lancement. La jointure doit passer « en cours », et
// le son doit s'être retourné : faible d'abord, fort ensuite.
//
// LES DEUX SINUS ONT LA MÊME FORME, ET C'EST TOUT LE CAS. Deux durées différentes auraient changé
// l'empreinte des valeurs, et le défaut ne se serait pas montré.
//
// ET UN TROISIÈME LANCEMENT NE REFAIT RIEN : la clé neuve ne doit pas coûter le cache.
//
// ═══ LE MÊME DÉFAUT DANS UNE BOUCLE DE GRAPHE, LE 2026-12-20 ═══
//
// Une boucle inchangée se saute, et c'est l'empreinte de la boucle entière qui le dit
// (`core/saut-de-boucle.ts`). L'ordre des câbles d'une même entrée n'y figurait pas. Le second cas retire
// à la souris le premier des deux câbles d'un « Réunir des voix » placé dans une boucle, le repose, et
// il passe ainsi derrière l'autre : les voix doivent s'échanger. Un lancement de plus ne refait rien.
import { expect, test, type Page } from "@playwright/test";

import { apercusEnWav, lireLesRelances, observerLesRelances, relancerEtAttendre, semerEtLancer } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";
import { suivreLaBoite } from "./boite-attic";
import { niveauxParTranche } from "../src/audio/empreinte-wav";

const devUrl = serveurDeVerification(5299);

const sinus = (id: string, y: number, volume: number) => ({
  id, type: "atelier", position: { x: 0, y }, width: 260, height: 170,
  data: { ficheId: "oscillateur", parametres: { Forme: "Sinus", "Fréquence": 440, "Durée": 1, Volume: volume } },
});

const GRAPHE = JSON.stringify({
  nodes: [
    sinus("fort", 0, 80), sinus("faible", 300, 8),
    { id: "joint", type: "atelier", position: { x: 460, y: 120 }, width: 280, height: 200,
      data: { ficheId: "jointure-audio", parametres: { Chevauchement: 0 } } },
    { id: "out", type: "atelier", position: { x: 900, y: 120 }, width: 260, height: 200,
      data: { ficheId: "sortie-audio", parametres: {} } },
  ],
  edges: [
    { id: "e1", source: "fort", target: "joint", sourceHandle: "out:0", targetHandle: "in:0" },
    { id: "e2", source: "faible", target: "joint", sourceHandle: "out:0", targetHandle: "in:1" },
    { id: "e3", source: "joint", target: "out", sourceHandle: "out:0", targetHandle: "in:0" },
  ],
  viewport: { x: 40, y: 60, zoom: 0.8 },
  date: new Date().toISOString(),
});

/** Le niveau de la première et de la dernière demi-seconde de ce que la sortie fait entendre. */
async function niveaux(page: Page): Promise<{ debut: number; fin: number; tranches: number }> {
  const a = (await apercusEnWav(page)).find((x) => x.id === "out");
  expect(a, "la sortie n'a pas d'aperçu").toBeTruthy();
  const db = niveauxParTranche(Uint8Array.from(Buffer.from(a!.base64, "base64")).buffer, 0.5).map((t) => t.db);
  return { debut: db[0], fin: db[db.length - 1], tranches: db.length };
}
const dits = (n: { debut: number; fin: number }) => `${n.debut.toFixed(1)} dB puis ${n.fin.toFixed(1)} dB`;

/** Le câblage de la jointure tel que l'en-cours le garde : « source>entrée », trié. */
const cablage = (page: Page) => page.evaluate(() => {
  const g = JSON.parse(localStorage.getItem("attic-encours") ?? "{}") as
    { edges?: { source: string; target: string; targetHandle?: string }[] };
  return (g.edges ?? []).filter((e) => e.target === "joint").map((e) => `${e.source}>${e.targetHandle}`).sort();
});

const poignee = (page: Page, id: string, nom: string) =>
  page.locator(`.react-flow__node[data-id="${id}"] .react-flow__handle[data-handleid="${nom}"]`);

test.describe("deux câbles intervertis entre deux lancements", () => {
  test.setTimeout(300_000);

  test("LA JOINTURE REJOUE, ET LE SON SE RETOURNE : faible d'abord, fort ensuite", async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await suivreLaBoite(page);

    // ── 1. LE CÂBLAGE DE DÉPART : le fort sur la piste 1, le faible sur la piste 2. ──
    await semerEtLancer(page, devUrl, GRAPHE);
    const avant = await niveaux(page);
    console.log(`avant : ${dits(avant)}, ${avant.tranches} tranches`);
    expect(avant.tranches, "deux sons d'une seconde bout à bout font quatre demi-secondes").toBe(4);
    expect(avant.debut - avant.fin, "le fort ouvre, le faible ferme").toBeGreaterThan(15);

    // ── 2. LES DEUX CÂBLES INTERVERTIS À LA SOURIS. Un câble posé sur une entrée la reprend. ──
    await poignee(page, "fort", "out:0").dragTo(poignee(page, "joint", "in:1"));
    await page.waitForTimeout(600);
    await poignee(page, "faible", "out:0").dragTo(poignee(page, "joint", "in:0"));
    await expect.poll(() => cablage(page), { timeout: 15_000, message: "les deux câbles ne sont pas intervertis" })
      .toEqual(["faible>in:0", "fort>in:1"]);

    // ── 3. LE SECOND LANCEMENT : la jointure repart, et sa sortie avec elle. ──
    await observerLesRelances(page);
    await relancerEtAttendre(page);
    const relances = await lireLesRelances(page);
    const apres = await niveaux(page);
    console.log(`après : ${dits(apres)} ; refaits : ${relances.join(", ") || "aucun"}`);
    expect(relances, [
      "",
      "DEUX CÂBLES INTERVERTIS N'ONT PAS FAIT REJOUER LE NŒUD QUI LES REÇOIT.",
      "",
      "La clé de câblage doit porter le rang de chaque entrée et de chaque sortie, et non les sources",
      "seules : voir `empreinteEntrees` dans `core/graphe.ts`, et `core/cablage-entree.test.ts`.",
      "",
    ].join("\n")).toEqual(["joint", "out"]);
    expect(apres.fin - apres.debut, "le faible ouvre, le fort ferme : c'est le câblage qu'on voit").toBeGreaterThan(15);

    // ── 4. ET RIEN NE REPART AU LANCEMENT SUIVANT : le cache tient toujours. ──
    await observerLesRelances(page);
    await relancerEtAttendre(page);
    expect(await lireLesRelances(page), "un lancement sans changement ne refait rien").toEqual([]);
    const encore = await niveaux(page);
    expect(encore.fin - encore.debut).toBeGreaterThan(15);
  });
});

/** Deux tours : `t` monte d'un demi-ton et `u` d'une octave ; `x` en fait deux voix, dans l'ordre de ses câbles. */
const BOUCLE = JSON.stringify({
  nodes: [
    { id: "s", x: 0, y: 0, ficheId: "texte-vers-midi", parametres: { Notation: "C4 1", Tempo: 120 } },
    { id: "q", x: 340, y: 0, ficheId: "midi-vers-sequence" },
    { id: "d", x: 680, y: 0, ficheId: "boucle-graphe-sequence-debut", parametres: { Tours: 2 } },
    { id: "t", x: 0, y: 420, ficheId: "transposition-sequence", parametres: { Transposition: 1 } },
    { id: "u", x: 0, y: 760, ficheId: "transposition-sequence", parametres: { Transposition: 12 } },
    { id: "x", x: 480, y: 560, ficheId: "reunir-voix" },
    { id: "f", x: 860, y: 560, ficheId: "boucle-graphe-sequence-fin-b" },
    { id: "v", x: 1240, y: 560, ficheId: "reunir-voix" },
    { id: "table", x: 1240, y: 0, ficheId: "sortie-texte" },
  ].map(({ id, x, y, ficheId, parametres = {} }) => ({ id, type: "atelier", position: { x, y }, data: { ficheId, parametres } })),
  edges: ["s.1>q", "q.0>d", "d.0>t", "d.0>u", "t.0>x", "u.0>x", "x.0>f", "f.0>v", "v.1>table"].map((c) => {
    const [, source, sortie, target] = /^(\w+)\.(\d)>(\w+)$/.exec(c)!;
    return { id: `${source}-${target}`, source, target, sourceHandle: `out:${sortie}`, targetHandle: "in:0", type: "arete-personnalisee" };
  }),
  date: new Date().toISOString(),
});

/** Les sources des câbles de `x`, dans l'ordre où l'en-cours les garde : c'est celui que le moteur lit. */
const voixCablees = (page: Page) => page.evaluate(() => {
  const g = JSON.parse(localStorage.getItem("attic-encours") ?? "{}") as { edges?: { source: string; target: string }[] };
  return (g.edges ?? []).filter((e) => e.target === "x").map((e) => e.source);
});

/** La table des voix que la boucle rend, lue sur la sortie texte : une ligne par voix, sous son en-tête. */
const tableDesVoix = (page: Page) => page.evaluate(() => {
  const zone = document.querySelector('.react-flow__node[data-id="table"] .attic-node-sortie-texte')!;
  const texte = zone.querySelector("textarea")?.value ?? (zone as HTMLElement).innerText;
  return texte.split("\n").filter((l) => /^\d+ {2}/.test(l));
});

/** Retire un câble à la souris : un clic au milieu de son tracé, puis Suppr. */
async function retirerLeCable(page: Page, id: string): Promise<void> {
  const avant = await page.locator(".react-flow__edge").count();
  const milieu = await page.evaluate((cable) => {
    const trace = document.querySelector(`.react-flow__edge[data-id="${cable}"] path`) as SVGPathElement;
    const p = trace.getPointAtLength(trace.getTotalLength() / 2);
    const ecran = new DOMPoint(p.x, p.y).matrixTransform(trace.getScreenCTM()!);
    return { x: ecran.x, y: ecran.y };
  }, id);
  await page.mouse.click(milieu.x, milieu.y);
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__edge"), `le câble ${id} n'est pas parti`).toHaveCount(avant - 1);
}

test.describe("deux câbles intervertis dans une boucle de graphe", () => {
  test.setTimeout(300_000);

  test("LA BOUCLE SE REFAIT, ET LES VOIX S'ÉCHANGENT ; sans recâblage, elle se saute", async ({ page, browser }) => {
    const o = { attentesAdmises: ["d"] };
    await page.setViewportSize({ width: 1800, height: 1000 });
    await suivreLaBoite(page);

    // ── 1. LE MÊME CÂBLAGE QU'À L'ARRIVÉE, « u puis t », PARTI DE ZÉRO : c'est le témoin. ──
    // DANS UN NAVIGATEUR NEUF : resemé dans la même page, un second graphe se fait recouvrir par l'en-cours
    // du premier, que l'application réécrit en se rechargeant, et les deux relevés seraient le même.
    const arrivee = JSON.parse(BOUCLE) as { edges: { id: string }[] };
    arrivee.edges.push(...arrivee.edges.splice(arrivee.edges.findIndex((e) => e.id === "t-x"), 1));
    const neuf = await browser.newContext();
    const pageDuTemoin = await neuf.newPage();
    await suivreLaBoite(pageDuTemoin);
    await semerEtLancer(pageDuTemoin, devUrl, JSON.stringify(arrivee), o);
    const temoin = await tableDesVoix(pageDuTemoin);
    await neuf.close();

    // ── 2. LE CÂBLAGE DE DÉPART, « t puis u ». ──
    await semerEtLancer(page, devUrl, BOUCLE, o);
    const avant = await tableDesVoix(page);
    console.log(`témoin : ${temoin.join(" / ")}\navant : ${avant.join(" / ")}`);
    expect(avant, "deux tours de deux voix").toHaveLength(4);
    expect(avant, "les deux câblages se distinguent").not.toEqual(temoin);

    // ── 3. LE CÂBLE DE `t` RETIRÉ PUIS REPOSÉ : il passe derrière celui de `u`. ──
    await page.locator(".react-flow__controls-fitview").first().click();
    await page.waitForTimeout(600);
    expect(await voixCablees(page)).toEqual(["t", "u"]);
    await retirerLeCable(page, "t-x");
    await poignee(page, "t", "out:0").dragTo(poignee(page, "x", "in:0"));
    await expect.poll(() => voixCablees(page), { timeout: 15_000, message: "le câble n'est pas passé derrière l'autre" }).toEqual(["u", "t"]);

    // ── 4. LE SECOND LANCEMENT refait la boucle, et elle seule avec son aval. ──
    await observerLesRelances(page);
    await relancerEtAttendre(page, o);
    const relances = await lireLesRelances(page);
    const apres = await tableDesVoix(page);
    console.log(`après : ${apres.join(" / ")} ; refaits : ${relances.join(", ") || "aucun"}`);
    expect(apres, [
      "",
      "DEUX CÂBLES INTERVERTIS DANS UNE BOUCLE N'ONT PAS CHANGÉ CE QU'ELLE REND.",
      "",
      "L'empreinte de la boucle doit porter l'ordre des câbles d'une même entrée : voir",
      "`empreinteDeBoucle` dans `core/saut-de-boucle.ts`, et `plugins/cables-intervertis-dans-une-boucle.test.ts`.",
      "",
    ].join("\n")).toEqual(temoin);
    expect(relances).toEqual(["f", "t", "table", "u", "v", "x"]);

    // ── 5. ET RIEN NE REPART AU LANCEMENT SUIVANT : la boucle inchangée se saute toujours. ──
    await observerLesRelances(page);
    await relancerEtAttendre(page, o);
    expect(await lireLesRelances(page), "un lancement sans changement ne refait rien").toEqual([]);
    expect(await tableDesVoix(page)).toEqual(temoin);
  });
});

// tests-e2e/compositeur-dans-application.spec.ts — « Composer à la SoundHelix » dans l'application, en
// français et en anglais, sur l'exemple « Composer une valse ».
//
// ═══ CE QU'IL TIENT, DANS L'ORDRE ═══
//
//   1. LE PREMIER LANCER POSE LE GRAPHE QUE LA PHRASE DÉCRIT : un nœud par nœud demandé, sous les
//      identifiants de la demande. La Lecture arrive dans la « Sortie texte », le message dit les comptes.
//   2. CTRL+Z RETIRE LA POSE D'UN COUP, et Ctrl+Y la rend.
//   3. ENREGISTRÉ, le fichier garde chaque nœud réglé comme la demande le dit et marqué d'elle, et
//      chaque câble.
//   4. ROUVERT ET RELANCÉ, le compositeur relit la même phrase et ne repose rien, la marque ayant
//      survécu ; le graphe posé joue, et son point d'écoute rend la valse.
//
// LA DEMANDE ATTENDUE SE CALCULE DANS LA PAGE, par les modules qu'elle sert, et non par une copie de
// ses règles ici.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { apercusEnWav, etatDesNoeuds, relancerEtAttendre, semer } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5298);
const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXEMPLE = readFileSync(join(RACINE, "exemples", "composer-une-valse.json"), "utf8");
const PHRASE = (JSON.parse(EXEMPLE) as { nodes: { id: string; data: { parametres: { Texte?: string } } }[] })
  .nodes.find((n) => n.id === "phrase")!.data.parametres.Texte!;
const EXEMPLE_SEUL = ["note", "phrase", "compositeur", "lecture"];

interface Attendue {
  signature: string; nodes: { ficheId: string; parametres: Record<string, number | string> }[]; aretes: number;
  reprises: { entree: number; cible: number }[]; message: string;
}

/** La demande que le compositeur fera, et son message, calculés dans la page ; `branches` dit ses sons branchés. */
async function attendue(page: Page, phrase: string, branches: number[] = []): Promise<Attendue> {
  return page.evaluate(async ([p, sons]) => {
    const m = (chemin: string) => import(/* @vite-ignore */ chemin) as Promise<any>;
    const [{ registreUI }, { lireGrille }, { grilleParDefaut }, { lirePhrase }, { batirGraphe }, { versDemande }, cr, i18n] = await Promise.all([
      m("/src/ui/registre-actif.ts"), m("/src/audio/compositeur-grille.ts"), m("/src/audio/compositeur-grille-defaut.ts"),
      m("/src/audio/compositeur-lecture.ts"), m("/src/audio/compositeur-graphe.ts"), m("/src/audio/compositeur-ecriture.ts"),
      m("/src/audio/compositeur-compte-rendu.ts"), m("/src/i18n.tsx")]);
    const langue = i18n.langueCourante() === "en" ? "en" : "fr";
    const lecture = lirePhrase(p, lireGrille(grilleParDefaut(langue)));
    const g = batirGraphe(lecture, {
      parametres: (id: string) => registreUI().trouverDef(id)?.parametres,
      canoniserChoix: (d: unknown, v: string) => i18n.valeurCanoniqueChoix(d, v),
    }, p, sons);
    const d = versDemande(g);
    return { signature: d.signature, nodes: d.nodes.map((n: any) => ({ ficheId: n.ficheId, parametres: n.parametres })),
      aretes: d.edges.length, reprises: (d.reprises ?? []).map((r: any) => ({ entree: r.entreeDuDemandeur, cible: r.target })),
      message: cr.messageDeLecture(lecture, g, langue) };
  }, [phrase, branches] as const);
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
  test(`« Composer une valse » (${langue}) : pose réglée, Ctrl+Z, enregistrée, rouverte ; relancée, elle joue sans reposer`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.addInitScript((l) => { localStorage.setItem("attic-lang", l); }, langue);
    await semer(page, devUrl, EXEMPLE);
    const a = await attendue(page, PHRASE);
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
    expect(montre).toContain("violon => melodie.Instrument=40");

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

    // ─── 4. ROUVERT ET RELANCÉ : RIEN DE REPOSÉ, ET LA VALSE JOUE ───
    await page.reload();
    await page.waitForSelector(".attic-app", { timeout: 15000 });
    expect(await noeuds(page, tous.length)).toEqual(tous);
    await relancerEtAttendre(page, { delaiRunMs: 400_000 });
    expect(await noeuds(page, tous.length)).toEqual(tous);
    expect((await etatDesNoeuds(page)).filter((n) => n.statut !== "termine")).toEqual([]);
    const ecoute = ids[a.nodes.findIndex((n) => n.ficheId === "point-ecoute-midi")];
    const wav = (await apercusEnWav(page)).find((x) => x.id === ecoute);
    expect(wav, "le point d'écoute du graphe posé ne rend aucun son").toBeDefined();
    const son = await mesure(page, wav!.base64);
    console.log(`[compositeur ${langue}] ${a.nodes.length} nœuds, ${a.aretes} câbles ; la valse : ${son.duree.toFixed(2)} s, crête ${son.crete.toFixed(3)}`);
    expect(son.duree).toBeGreaterThan(60);
    expect(son.crete).toBeGreaterThan(0.1);
  });
}

// ═══ LE LOT 5 : DEUX VOIX JOUÉES PAR DEUX SONS FAITS DANS ATTIC ═══
test("« Une valse à deux sons, composée » : les deux sons repris vers leurs banques, et la sortie audio rend la valse", async ({ page }) => {
  test.setTimeout(600_000);
  const exemple = readFileSync(join(RACINE, "exemples", "une-valse-a-deux-sons-composee.json"), "utf8");
  const phrase = (JSON.parse(exemple) as { nodes: { id: string; data: { parametres: { Texte?: string } } }[] })
    .nodes.find((n) => n.id === "phrase")!.data.parametres.Texte!;
  const seuls = ["note", "phrase", "son1", "son2", "compositeur", "lecture"];
  await page.addInitScript(() => { localStorage.setItem("attic-lang", "fr"); });
  await semer(page, devUrl, exemple);
  const a = await attendue(page, phrase, [1, 2]);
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
    ["sampler 2", id("sampler-multizones", 1)], ["sortie", id("sortie-audio")]] as const) {
    const wav = apercus.find((x) => x.id === cle);
    expect(wav, `« ${nom} » ne rend aucun son`).toBeDefined();
    releve[nom] = await mesure(page, wav!.base64);
  }
  console.log(`[compositeur sons] ${Object.entries(releve).map(([k, v]) => `${k} ${v.duree.toFixed(2)} s, crête ${v.crete.toFixed(3)}`).join(" · ")}`);
  expect(releve.sortie.duree).toBeGreaterThan(60);
  expect(releve.sortie.crete).toBeGreaterThan(0.1);
  // LE NIVEAU DES SAMPLERS, sous [toujours] : le mélangeur additionne sans borner, et deux samplers à 80 %
  // portaient la crête de la sortie à 0,983. À 50 %, elle était de 0,618 le 2026-11-28.
  expect(releve.sortie.crete).toBeLessThan(0.8);
});

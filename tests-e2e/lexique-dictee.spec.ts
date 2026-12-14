// tests-e2e/lexique-dictee.spec.ts — Le moteur vocal ne jette aucun mot de la grammaire.
//
// ═══ LE SEUL INSTRUMENT QUI PUISSE VÉRIFIER CECI ═══
//
// `plugins/lexique-vosk.ts` tient la liste des mots que le modèle français n'a pas, et son en-tête
// dit comment elle a été faite : démarrer la dictée, lire la console, relever chaque ligne
// « Ignoring word missing in vocabulary ». Cette liste est INCOMPLÈTE PAR CONSTRUCTION, et tout
// garde unitaire qui s'y fie l'est aussi.
//
// CE QUE CELA A COÛTÉ, MESURÉ LE 2026-10-26. Cent quarante noms parlés avaient été écrits et
// vérifiés contre cette liste. Lancée pour de bon, la dictée a rendu ONZE mots manquants — dont
// TROIS employés dans ces noms. « atténuateur », « inharmonique » et « résonants » ne se
// prononçaient pas davantage que les mots qu'ils remplaçaient : trois composants réparés sur le
// papier, muets en vrai. Les huit autres entraient amputés dans la grammaire depuis toujours.
//
// ═══ POURQUOI IL N'EST PAS DANS LA PASSE ORDINAIRE ═══
//
// Il lance son propre navigateur avec un micro simulé, charge le modèle — une archive de
// quarante mégaoctets — et attend que la grammaire soit bâtie. Cela se compte en minutes. C'est un
// garde qu'on lance, comme la base d'empreintes :
//
//   npm run test:lexique-dictee
//
// ET LES AVERTISSEMENTS SORTENT DU WORKER de `vosk-browser`, non du fil principal : un
// `page.on("console")` seul ne les voit pas. On s'attache donc à toutes les cibles par CDP.
//
// ═══ LES DEUX LANGUES, PARCE QUE LES DEUX MODÈLES N'ONT PAS LES MÊMES MANQUES ═══
//
// Il ne lançait que la grammaire française, et `HORS_LEXIQUE_EN` restait vide « faute de mesure ».
// Lancé dans l'interface anglaise le 2026-11-28, le modèle anglais a jeté QUATRE-VINGT-SEPT mots,
// « flanger » et « vocoder » compris, que l'en-tête du lexique disait des mots anglais ordinaires :
// cent douze composants entraient amputés dans la grammaire anglaise. Relancé le 2026-12-07 sur le
// catalogue d'alors, il en a jeté trois de plus, « sf2 », « soundfont » et « soundhelix » ; le
// français, aucun. Chaque langue a donc son cas, son modèle, son bouton et sa liste à remplir.
import { expect, test, chromium } from "@playwright/test";

import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5258);

/** Le temps qu'il faut pour dégeler l'archive du modèle et bâtir la machine d'états. */
const ATTENTE_GRAMMAIRE_MS = 90_000;

/** Ce qui distingue une langue de l'autre : le libellé du bouton, l'archive du modèle, la liste. */
const LANGUES = [
  { langue: "fr", bouton: "Dicter le graphe", modele: "vosk-model-small-fr", liste: "HORS_LEXIQUE_FR" },
  { langue: "en", bouton: "Dictate the graph", modele: "vosk-model-small-en-us", liste: "HORS_LEXIQUE_EN" },
] as const;

for (const { langue, bouton, modele, liste } of LANGUES) test(`AUCUN MOT DE LA GRAMMAIRE NE MANQUE AU LEXIQUE DU MOTEUR (${langue})`, async () => {
  test.setTimeout(600_000);
  const navigateur = await chromium.launch({
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  try {
    const contexte = await navigateur.newContext({ permissions: ["microphone"] });
    // LA LANGUE EST POSÉE AVANT LE CHARGEMENT : c'est elle qui choisit le modèle et les noms que la
    // grammaire porte, et l'interface la lit au démarrage.
    await contexte.addInitScript((l) => localStorage.setItem("attic-lang", l), langue);
    const page = await contexte.newPage();

    const lignes: string[] = [];
    const noter = (t: string) => { if (t && !lignes.includes(t)) lignes.push(t); };
    page.on("console", (m) => noter(m.text()));

    const cdp = await contexte.newCDPSession(page);
    await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    cdp.on("Target.attachedToTarget" as never, async (ev: never) => {
      const { sessionId } = ev as unknown as { sessionId: string };
      try {
        // @ts-expect-error `send` de Playwright ne prend pas de troisième argument : `sessionId` n'est pas lu, et la commande part sur la session de la page.
        await cdp.send("Runtime.enable" as never, {} as never, sessionId as never);
        // @ts-expect-error même cause.
        await cdp.send("Log.enable" as never, {} as never, sessionId as never);
      } catch { /* une cible partie avant qu'on s'y attache */ }
    });
    cdp.on("Runtime.consoleAPICalled" as never, (ev: never) => {
      const e = ev as unknown as { args?: { value?: unknown }[] };
      noter((e.args ?? []).map((a) => String(a?.value ?? "")).join(" "));
    });
    cdp.on("Log.entryAdded" as never, (ev: never) => {
      noter(String((ev as unknown as { entry?: { text?: string } }).entry?.text ?? ""));
    });

    await page.goto(devUrl);
    await page.waitForSelector(".attic-app", { timeout: 30_000 });
    await page.waitForTimeout(2500);
    await page.locator(`button[title*="${bouton}"]`).first().click({ timeout: 20_000 });
    await page.waitForTimeout(ATTENTE_GRAMMAIRE_MS);

    // LE MODÈLE DOIT AVOIR ÉTÉ CHARGÉ, sans quoi ce cas serait vert pour n'avoir rien fait : le
    // silence d'un moteur qui n'a pas démarré ressemble trait pour trait à celui d'une grammaire
    // parfaite. La ligne de dégel de l'archive est la preuve qu'il a travaillé, et c'est aussi elle
    // qui prouve la langue : chaque interface charge le modèle de la sienne, et lui seul.
    expect(lignes.some((l) => l.includes(modele)), [
      "",
      "LE MODÈLE VOCAL N'A PAS ÉTÉ CHARGÉ, et ce cas ne prouve donc rien.",
      "",
      "Il attend la ligne de dégel de l'archive. Le modèle vit dans `public/oonx/` et se récupère",
      "par le panneau des modèles ; sans lui, la dictée ne démarre pas et la console reste muette.",
      "",
    ].join("\n")).toBe(true);

    const manquants = [...new Set(lignes
      .map((l) => /Ignoring word missing in vocabulary:\s*'([^']+)'/.exec(l)?.[1])
      .filter((m): m is string => !!m))].sort();
    console.log(`mots jetés par le moteur (${langue}) : ${manquants.length ? manquants.join(" ") : "aucun"}`);
    expect(manquants, [
      "",
      "LE MOTEUR JETTE DES MOTS DE LA GRAMMAIRE.",
      "",
      "Chacun est un composant qui entre AMPUTÉ dans la reconnaissance : il reste de son nom ce que",
      "le lexique sait dire, et ce reste concurrence un nom bien réel. C'est le défaut que",
      "`plugins/lexique-vosk.ts` existe pour empêcher.",
      "",
      `Les ajouter à \`${liste}\`, puis relancer \`src/plugins/noms-parles.test.ts\` : il dira`,
      "quels composants deviennent indicibles, et quels noms parlés sont à refaire.",
      "",
    ].join("\n")).toEqual([]);
  } finally {
    await navigateur.close();
  }
});

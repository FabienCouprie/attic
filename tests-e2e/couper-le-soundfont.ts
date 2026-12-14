// tests-e2e/couper-le-soundfont.ts — Une page qui ne charge aucun SoundFont, d'une navigation à l'autre.
//
// POURQUOI. Un nœud dont la synthèse vaut « Automatique » lit l'état de la banque AU MOMENT OÙ IL
// JOUE : SoundFont si elle est chargée, synthèse FM sinon. Une page neuve la charge en tâche de fond,
// et deux passes d'un même composant peuvent tomber de part et d'autre de ce chargement. C'est ce
// qu'a rendu la passe de nuit du 2026-12-14 (run 49365826186), la banque posée : « Boîte à groove »
// `0.188704993` puis `0.171573496`, « Camelot » `0.019760431` puis `0.162892582`. Sans banque, sur un
// poste, les deux rendent exactement leur seconde valeur : la graine tenait, la banque non.
//
// COUPÉE, LA REQUÊTE ÉCHOUE COMME UN FICHIER ABSENT, et la mesure est la même partout, la banque
// posée ou non : sur la passe de nuit, qui la pose pour les specs qui sèment un graphe, et sur un
// poste qui l'a dans `public/sf2/`.
//
// DEUX SPECS L'EMPLOIENT, `empreintes.spec.ts` et `graines-tenues.spec.ts` (décision N7-A) : la
// première avait écrit cette coupure en ligne, la seconde en avait besoin à son tour.
//
// PAR LE PROTOCOLE DE CHROMIUM, ET NON PAR `page.route`. Une route fait passer chaque requête par
// Node et coupe le cache HTTP de la page : sur une sonde qui recharge la page à chaque mesure, le
// relevé est passé de 6 à 8 s à quelque 50 s par composant (session des empreintes, 2026-12-14). Le
// blocage tient d'une navigation à l'autre, la page restant la même cible.
import type { Page } from "@playwright/test";

/** Bloque toute requête vers `sf2/` pour la page, à poser avant sa première navigation. */
export async function couperLeSoundFont(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setBlockedURLs", { urls: ["*/sf2/*"] });
}

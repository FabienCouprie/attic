// tests-e2e/boite-attic.ts — Les alertes et les questions de la page, relevées et répondues dans la
// boîte d'Attic.
//
// DEPUIS D41-A (décision de Fabien du 2026-12-13), `alert()` et `confirm()` ne servent plus : la page dit
// ses messages dans sa propre boîte (`src/ui/BoiteAttic.tsx`), et `page.on("dialog")` n'en voit plus
// aucun. `suivreLaBoite` en tient la place : chaque message est noté, puis on y répond, « OK » par
// défaut, comme le faisait `d.accept()`. Le message noté est le texte de l'appel : le titre et le
// détail que la boîte sépare sont recollés par la ligne vide qui les séparait.
//
// LA PAGE N'EN SAIT RIEN : l'observateur est posé de l'extérieur, à chaque chargement, et ne lit que ce
// qui est à l'écran.
import type { Page } from "@playwright/test";

export interface SuiviDeLaBoite {
  /** Les messages vus, dans l'ordre ; un tableau partagé entre plusieurs pages, si on le passe. */
  notes?: string[];
  /** La réponse à un message : `true` pour « OK », `false` pour « Annuler ». « OK » par défaut. */
  repondre?: (message: string, genre: "alerte" | "question") => boolean;
}

/**
 * L'observateur, évalué dans la page : il ne prend rien de ce module, seulement le nom de la liaison.
 * SANS RÉPONSE À DEMANDER, « OK » EST CLIQUÉ DANS LA PAGE MÊME, sans attendre l'aller-retour de la
 * liaison : la boîte ne barre pas le geste suivant de l'épreuve plus longtemps qu'une mutation.
 */
function observer({ liaison, demander }: { liaison: string; demander: boolean }): void {
  const w = window as unknown as Record<string, unknown>;
  const marque = `${liaison}-pose`;
  if (w[marque]) return;
  w[marque] = true;
  const lire = () => {
    for (const fond of document.querySelectorAll<HTMLElement>(".attic-boite-fond:not([data-relevee])")) {
      fond.setAttribute("data-relevee", "");
      const titre = fond.querySelector(".attic-boite-titre")?.textContent;
      const texte = fond.querySelector("#attic-boite-texte")?.textContent ?? "";
      const message = titre != null ? `${titre}\n\n${texte}` : texte;
      const genre = fond.dataset.genre ?? "alerte";
      const boutons = fond.querySelectorAll("button");
      const vue = (w[liaison] as (m: string, g: string) => Promise<boolean>)(message, genre);
      if (!demander) { boutons[0]?.click(); continue; }
      void vue.then((oui) => { (oui || boutons.length < 2 ? boutons[0] : boutons[1])?.click(); });
    }
  };
  const poser = () => {
    new MutationObserver(lire).observe(document.documentElement, { childList: true, subtree: true });
    lire();
  };
  if (document.documentElement) poser();
  else document.addEventListener("DOMContentLoaded", poser, { once: true });
}

let compte = 0;

/** Note et répond à chaque message de la boîte d'Attic de `page`, ce chargement et les suivants. */
export async function suivreLaBoite(page: Page, suivi: SuiviDeLaBoite = {}): Promise<string[]> {
  const notes = suivi.notes ?? [];
  const liaison = `__boiteAtticSuivie${++compte}__`;
  await page.exposeFunction(liaison, (message: string, genre: "alerte" | "question") => {
    notes.push(message);
    return suivi.repondre ? suivi.repondre(message, genre) : true;
  });
  const arg = { liaison, demander: Boolean(suivi.repondre) };
  await page.addInitScript(observer, arg);
  await page.evaluate(observer, arg).catch(() => { /* la page se recharge : le script d'ouverture la prendra */ });
  return notes;
}

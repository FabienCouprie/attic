// tests-e2e/boite-du-principal.ts — La boîte d'Attic du processus principal, attendue et répondue comme
// une personne le ferait.
//
// ELLE EST UNE FENÊTRE À ELLE (`electron/boite-attic.cjs`, D42-A) : sa page `boite.html` paraît dans
// `application.windows()`, et ses boutons se cliquent. LA BOÎTE DU SYSTÈME, qui prend sa place quand elle
// ne paraît pas à temps, ne se clique pas : `remplacerLaBoiteDuSysteme` la remplace par un relevé qui
// répond « Annuler », pour qu'aucune boîte native ne bloque l'écran pendant une épreuve.
import type { ElectronApplication, Page } from "@playwright/test";

type Releve = { __boitesDuSysteme?: unknown[] };

/** La prochaine boîte d'Attic du principal, une fois ses boutons posés. À appeler AVANT le geste. */
export async function prochaineBoite(application: ElectronApplication, delai = 15000): Promise<Page> {
  const boite = await application.waitForEvent("window", { predicate: (p) => p.url().includes("boite.html"), timeout: delai });
  await boite.waitForSelector("#boutons button", { timeout: delai });
  return boite;
}

/** Le texte de la boîte : son titre, puis son détail. */
export async function texteDeLaBoite(boite: Page): Promise<string> {
  return `${await boite.locator("#titre").innerText()}\n\n${await boite.locator("#detail").innerText()}`;
}

/** Clique le bouton de ce libellé, et attend que la boîte se ferme. */
export async function repondre(boite: Page, libelle: string): Promise<void> {
  const fermee = boite.waitForEvent("close");
  await boite.getByRole("button", { name: libelle, exact: true }).click();
  await fermee;
}

/** La boîte du système, remplacée par un relevé qui répond « Annuler » (`cancelId`). */
export async function remplacerLaBoiteDuSysteme(application: ElectronApplication): Promise<void> {
  await application.evaluate(({ dialog }) => {
    const g = globalThis as unknown as Releve;
    g.__boitesDuSysteme = [];
    (dialog as unknown as { showMessageBox: unknown }).showMessageBox = async (a: unknown, b?: unknown) => {
      const options = (b ?? a) as { cancelId?: number };
      g.__boitesDuSysteme!.push(options);
      return { response: options.cancelId ?? 0, checkboxChecked: false };
    };
  });
}

/** Combien de fois la boîte du système a pris la place de celle d'Attic. */
export async function boitesDuSysteme(application: ElectronApplication): Promise<number> {
  return application.evaluate(() => ((globalThis as unknown as Releve).__boitesDuSysteme ?? []).length);
}

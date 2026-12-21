// electron/page-du-journal.test.ts — La page de la fenêtre du journal, son bouton « Vider » surtout.
//
// `public/journal.html` et `public/journal.js` tels qu'ils sont livrés, dans jsdom, sous un pont à la
// main. Ce que ces cas protègent : la liste se vide quand le principal a effacé, et seulement alors ;
// une entrée arrivée pendant le vidage n'est pas emportée, et une ancienne en retard ne revient pas.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import type { EntreeDuJournal, EtatDuJournal, PontDuJournal } from "../types/ponts-des-pages";

const T = createRequire(import.meta.url)("./plantages-textes.cjs");
const lire = (nom: string) => readFileSync(new URL(`../public/${nom}`, import.meta.url), "utf8");

const entree = (n: number, message: string): EntreeDuJournal =>
  ({ n, t: "2026-12-21T10:00:00.000Z", niveau: "erreur", source: "page", message });
const attendre = () => new Promise((r) => setTimeout(r, 0));

async function ouvrir({ langue = "fr", entrees = [entree(1, "un"), entree(2, "deux")], vider = async () => null as number | null } = {}) {
  const dom = new JSDOM(lire("journal.html"), { runScripts: "outside-only", url: "http://localhost/" });
  let recevoir: (e: EntreeDuJournal) => void = () => {};
  const pont: PontDuJournal = {
    etat: async (): Promise<EtatDuJournal> => ({ langue, theme: "black", textes: T.textesDeLaPage(langue), niveaux: ["erreur", "avertissement", "info", "detail"], entrees }),
    surEntree: (rappel) => { recevoir = rappel; return () => {}; },
    surTheme: () => () => {},
    ouvrirDossier: async () => {},
    copier: async () => {},
    vider,
  };
  dom.window.journal = pont;
  dom.window.eval(lire("journal.js"));
  await attendre();
  const document = dom.window.document;
  return {
    bouton: document.getElementById("vider") as HTMLButtonElement,
    recevoir: (e: EntreeDuJournal) => recevoir(e),
    messages: () => [...document.querySelectorAll(".ligne .message")].map((m) => (m as HTMLElement).textContent),
    vide: () => document.querySelector(".vide")?.textContent,
    compte: () => document.getElementById("compte")!.textContent,
  };
}

describe("le bouton « Vider » de la page du journal", () => {
  it("se lit dans la langue de l'interface", async () => {
    expect((await ouvrir()).bouton.textContent).toBe("Vider");
    expect((await ouvrir({ langue: "en" })).bouton.textContent).toBe("Clear");
  });

  it("vide la liste et le compte quand le principal a effacé, puis montre l'entrée suivante", async () => {
    const p = await ouvrir({ vider: async () => 3 });
    expect(p.messages(), "TÉMOIN").toEqual(["un", "deux"]);
    p.bouton.click();
    await attendre();
    expect(p.messages()).toEqual([]);
    expect(p.vide()).toBe("Rien à ce niveau pour l'instant.");
    expect(p.compte()).toBe("0 sur 0");
    p.recevoir(entree(4, "après"));
    expect(p.messages()).toEqual(["après"]);
    expect(p.compte()).toBe("1 sur 1");
  });

  it("ne touche à rien quand on annule ou que le disque refuse", async () => {
    const p = await ouvrir({ vider: async () => null });
    p.bouton.click();
    await attendre();
    expect(p.messages()).toEqual(["un", "deux"]);
    expect(p.compte()).toBe("2 sur 2");
  });

  it("garde une entrée arrivée avant la réponse mais après l'effacement, et refuse une ancienne en retard", async () => {
    let repondre: (n: number) => void = () => {};
    const p = await ouvrir({ vider: () => new Promise<number>((r) => { repondre = r; }) });
    p.bouton.click();
    p.recevoir(entree(5, "pendant"));
    repondre(4);
    await attendre();
    expect(p.messages()).toEqual(["pendant"]);
    p.recevoir(entree(3, "ancienne en retard"));
    expect(p.messages()).toEqual(["pendant"]);
  });
});

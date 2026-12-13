// @vitest-environment jsdom
// ui/BoiteAttic.test.ts — La boîte d'Attic dit les alertes et les questions de la page à la place de la
// boîte du système (D41-A), montée pour de bon, et la boîte du système revient quand elle n'est pas là.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { BoiteAttic } from "./BoiteAttic";
import { alerter, demander } from "./boite-attic";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let hote: HTMLDivElement;
let racine: Root;
let systeme: { alert: ReturnType<typeof vi.fn>; confirm: ReturnType<typeof vi.fn> };

beforeEach(() => {
  systeme = { alert: vi.fn(), confirm: vi.fn(() => false) };
  vi.stubGlobal("alert", systeme.alert);
  vi.stubGlobal("confirm", systeme.confirm);
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
});
afterEach(async () => {
  act(() => racine.unmount());
  hote.remove();
  // Le démontage rend la file au système un tour plus tard : on laisse passer ce tour.
  await new Promise((r) => setTimeout(r, 0));
  vi.unstubAllGlobals();
});

const monter = () => act(() => racine.render(createElement(BoiteAttic)));
const boite = () => hote.querySelector<HTMLElement>('[role="alertdialog"]');
const bouton = (texte: string) => [...hote.querySelectorAll("button")].find((b) => b.textContent === texte)!;
const touche = (key: string, options: KeyboardEventInit = {}) =>
  act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...options })); });
/** Les promesses tenues par une réponse passent avant la lecture. */
const repondu = async <T>(p: Promise<T>) => { let v!: T; await act(async () => { v = await p; }); return v; };

describe("sans boîte montée, la boîte du système", () => {
  it("dit l'alerte tout de suite, et rend la réponse de la question", async () => {
    await alerter("un message");
    expect(systeme.alert).toHaveBeenCalledWith("un message");
    systeme.confirm.mockReturnValue(true);
    expect(await demander("une question ?")).toBe(true);
    expect(systeme.confirm).toHaveBeenCalledWith("une question ?");
  });

  it("hors d'un navigateur, une question vaut accord, comme l'ouverture d'un projet le faisait", async () => {
    vi.stubGlobal("confirm", undefined);
    expect(await demander("une question ?")).toBe(true);
  });
});

describe("la boîte d'Attic montée", () => {
  it("DIT L'ALERTE À LA PLACE DE LA BOÎTE DU SYSTÈME, et « OK » la ferme", async () => {
    monter();
    let fermee = false;
    let p!: Promise<void>;
    act(() => { p = alerter("Le fichier n'a pas été enregistré.").then(() => { fermee = true; }); });
    expect(systeme.alert).not.toHaveBeenCalled();
    expect(boite()?.textContent).toContain("Le fichier n'a pas été enregistré.");
    expect(boite()?.querySelectorAll("button")).toHaveLength(1);
    expect(fermee).toBe(false);
    act(() => bouton("OK").click());
    await repondu(p);
    expect(fermee).toBe(true);
    expect(boite()).toBeNull();
  });

  it("UNE QUESTION REND « OK » ET « ANNULER », dans la langue de l'interface", async () => {
    monter();
    let p!: Promise<boolean>;
    act(() => { p = demander("Vider quand même ?"); });
    expect(systeme.confirm).not.toHaveBeenCalled();
    act(() => bouton("Annuler").click());
    expect(await repondu(p)).toBe(false);
    act(() => { p = demander("Vider quand même ?"); });
    act(() => bouton("OK").click());
    expect(await repondu(p)).toBe(true);
  });

  it("ENTRÉE VAUT LE BOUTON QUI A LE FOCUS, « OK » à l'ouverture ; ÉCHAP VAUT « ANNULER »", async () => {
    monter();
    let p!: Promise<boolean>;
    act(() => { p = demander("Recharger ?"); });
    expect(document.activeElement).toBe(bouton("OK"));
    touche("Enter");
    expect(await repondu(p)).toBe(true);
    act(() => { p = demander("Recharger ?"); });
    touche("Escape");
    expect(await repondu(p)).toBe(false);
    act(() => { p = demander("Recharger ?"); });
    touche("Tab");
    expect(document.activeElement).toBe(bouton("Annuler"));
    touche("Enter");
    expect(await repondu(p)).toBe(false);
  });

  it("RIEN DE L'ATELIER NE REÇOIT LES TOUCHES tant qu'elle est ouverte, et le focus revient où il était", async () => {
    const champ = document.createElement("input");
    document.body.appendChild(champ);
    champ.focus();
    const atelier = vi.fn();
    window.addEventListener("keydown", atelier);
    document.addEventListener("keydown", atelier);
    monter();
    let p!: Promise<void>;
    act(() => { p = alerter("Sélectionnez au moins deux composants."); });
    touche("Delete");
    touche("z", { ctrlKey: true });
    expect(atelier).not.toHaveBeenCalled();
    touche("Escape");
    await repondu(p);
    expect(document.activeElement).toBe(champ);
    touche("Delete");
    expect(atelier).toHaveBeenCalled();
    window.removeEventListener("keydown", atelier);
    document.removeEventListener("keydown", atelier);
    champ.remove();
  });

  it("LES MESSAGES ATTENDENT LEUR TOUR, dans l'ordre où ils sont venus", async () => {
    monter();
    let a!: Promise<void>, b!: Promise<boolean>;
    act(() => { a = alerter("premier"); b = demander("second ?"); });
    expect(boite()?.textContent).toContain("premier");
    act(() => bouton("OK").click());
    await repondu(a);
    expect(boite()?.textContent).toContain("second ?");
    act(() => bouton("OK").click());
    expect(await repondu(b)).toBe(true);
  });

  it("UN MESSAGE DE PLUSIEURS PARAGRAPHES montre le premier comme un titre, le texte restant le même", () => {
    monter();
    act(() => { void alerter("Le projet s'est chargé avec des pertes.\n\n3 réglages perdus.\n\n1 câble rejeté."); });
    expect(hote.querySelector(".attic-boite-titre")?.textContent).toBe("Le projet s'est chargé avec des pertes.");
    expect(hote.querySelector(".attic-boite-detail")?.textContent).toBe("3 réglages perdus.\n\n1 câble rejeté.");
  });

  it("DÉMONTÉE AVEC DES MESSAGES EN ATTENTE, elle les rend à la boîte du système", async () => {
    monter();
    let p!: Promise<boolean>;
    act(() => { void alerter("en attente"); p = demander("toujours là ?"); });
    systeme.confirm.mockReturnValue(true);
    act(() => racine.unmount());
    racine = createRoot(hote);
    expect(await p).toBe(true);
    expect(systeme.alert).toHaveBeenCalledWith("en attente");
    expect(systeme.confirm).toHaveBeenCalledWith("toujours là ?");
  });
});

describe("où elle est posée, et qui passe par elle", () => {
  it("est posée par main.tsx sous sa frontière, AVANT la frontière globale", () => {
    const main = readFileSync(resolve(__dirname, "..", "main.tsx"), "utf8");
    const boiteIci = main.indexOf("<BoiteAttic />");
    expect(boiteIci).toBeGreaterThan(0);
    expect(main.indexOf("<ErreurBoundary><App /></ErreurBoundary>")).toBeGreaterThan(boiteIci);
    expect(main).toMatch(/<FrontiereLocale lieu="frontiere\.boite"[^>]*><BoiteAttic \/><\/FrontiereLocale>/);
  });

  // LE GARDE CHERCHE UN APPEL, et non un mot : `alert(` ou `confirm(`, précédés ou non de `window.`,
  // hors des commentaires de ligne. Seul `boite-attic.ts`, qui en fait son repli, en porte.
  it("AUCUN alert() NI confirm() DANS src/ hors de la boîte : chacun passe par alerter() ou demander()", () => {
    const racineSrc = resolve(__dirname, "..");
    const sources = (dossier: string): string[] => readdirSync(dossier).flatMap((e) => {
      const chemin = join(dossier, e);
      if (statSync(chemin).isDirectory()) return sources(chemin);
      return /\.tsx?$/.test(e) && !/\.test\.tsx?$/.test(e) ? [chemin] : [];
    });
    const fichiers = sources(racineSrc);
    expect(fichiers.length).toBeGreaterThan(100);
    const APPEL = /(?<![\w.])(?:window\.)?(?:alert|confirm)\(/;
    const fautifs = fichiers
      .filter((f) => !f.endsWith(join("ui", "boite-attic.ts")))
      .flatMap((f) => readFileSync(f, "utf8").split("\n")
        .map((ligne, i) => ({ ligne: ligne.replace(/\/\/.*$/, ""), i }))
        .filter(({ ligne }) => APPEL.test(ligne))
        .map(({ i }) => `${f.slice(racineSrc.length + 1).replace(/\\/g, "/")}:${i + 1}`));
    expect(fautifs, [
      "Une alerte ou une question ouvre la boîte du système, grise, au titre « attic » et aux boutons",
      "dans la langue de Windows (D41-A). Passer par `alerter()` ou `demander()` de `ui/boite-attic.ts`.",
    ].join("\n")).toEqual([]);
  });
});

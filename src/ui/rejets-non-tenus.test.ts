// @vitest-environment jsdom
// ui/rejets-non-tenus.test.ts — Une promesse rejetée que personne n'attend se dit (D29-C), et une erreur
// synchrone que rien n'attrape aussi (D51-A).
//
// MESURÉ LE 2026-12-13, avant le filet : un geste dont la promesse rejetait après un `await` ne
// laissait rien à l'écran, et dans Electron une ligne d'avertissement que la pastille du journal ne
// compte pas. Ces cas posent le filet sur la fenêtre de jsdom et lui envoient l'événement que
// Chromium envoie : jsdom ne le lève pas de lui-même pour une vraie promesse. Le chemin entier,
// d'un vrai geste à l'avis, est éprouvé dans la page et dans Electron (voir le fragment du CHANGELOG).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ErreurAnnulation } from "../core/annulation";
import { I18nProvider } from "../i18n";
import { AvisDesRejets } from "./AvisDesRejets";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import {
  AVIS_MAX, DUREE_AVIS_MS, lireLesAvis, messageDuRejet, oublierLesAvis, poserLeFilet, poserUnAvis, rejetSansConsequence,
} from "./rejets-non-tenus";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** L'événement que Chromium envoie pour un rejet que personne n'attend. */
function rejet(raison: unknown): Event {
  const e = new Event("unhandledrejection", { cancelable: true });
  Object.assign(e, { reason: raison, promise: null });
  return e;
}

const IPC = "Error invoking remote method 'fichier:sauvegarder': Error: EPERM: operation not permitted, open 'C:\\t\\projet.json'";

let retirer: () => void;
let erreurs: unknown[][];
beforeEach(() => {
  oublierLesAvis();
  localStorage.clear();
  erreurs = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { erreurs.push(a); });
  retirer = poserLeFilet(window);
});
afterEach(() => { retirer(); oublierLesAvis(); vi.restoreAllMocks(); });

describe("le message d'un rejet", () => {
  it("UN REFUS DU PONT SE LIT SANS LE PRÉFIXE D'ELECTRON", () => {
    expect(messageDuRejet(new Error(IPC))).toBe("EPERM: operation not permitted, open 'C:\\t\\projet.json'");
    expect(messageDuRejet(new Error("Error invoking remote method 'x': TypeError: y est indéfini"))).toBe("y est indéfini");
  });
  it("une erreur sans message dit son nom, et sa contrainte", () => {
    expect(messageDuRejet({ name: "OverconstrainedError", message: "", constraint: "deviceId" })).toBe("OverconstrainedError (deviceId)");
    expect(messageDuRejet({ name: "NotAllowedError", message: "" })).toBe("NotAllowedError");
  });
  it("ce qui n'est pas une erreur se lit tel quel", () => {
    expect(messageDuRejet("refusé")).toBe("refusé");
    expect(messageDuRejet(42)).toBe("42");
    expect(messageDuRejet(undefined)).toBe("undefined");
  });
  it("seul un AbortError est sans conséquence", () => {
    expect(rejetSansConsequence({ name: "AbortError", message: "The play() request was interrupted" })).toBe(true);
    expect(rejetSansConsequence(new Error("AbortError"))).toBe(false);
    expect(rejetSansConsequence({ name: "NotAllowedError" })).toBe(false);
    expect(rejetSansConsequence(null)).toBe(false);
  });
});

describe("le filet", () => {
  it("UN REJET QUE PERSONNE N'ATTEND DEVIENT UN AVIS ET UNE ERREUR MARQUÉE, et Chromium ne l'écrit pas en plus", () => {
    const e = rejet(new Error(IPC));
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(lireLesAvis().map((a) => a.message)).toEqual(["EPERM: operation not permitted, open 'C:\\t\\projet.json'"]);
    expect(erreurs).toHaveLength(1);
    expect(erreurs[0][0]).toBe(`${MARQUE_FRONTIERE} Une action n'a pas abouti.`);
    expect(erreurs[0][1]).toBeInstanceOf(Error);
  });
  it("un AbortError passe comme avant : ni avis, ni ligne, ni retenue", () => {
    const e = rejet({ name: "AbortError", message: "interrupted by a call to pause()" });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(lireLesAvis()).toEqual([]);
    expect(erreurs).toEqual([]);
  });
  it("la ligne du journal est dans la langue de l'interface", () => {
    localStorage.setItem("attic-lang", "en");
    window.dispatchEvent(rejet("x"));
    expect(erreurs[0][0]).toBe(`${MARQUE_FRONTIERE} An action did not complete.`);
  });
  it("retiré, il n'écoute plus", () => {
    retirer();
    const e = rejet(new Error("après"));
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(lireLesAvis()).toEqual([]);
    retirer = () => {};
  });
  it("le même message compte une fois de plus au lieu de se doubler, et une avalanche garde les derniers", () => {
    poserUnAvis("a"); poserUnAvis("a");
    expect(lireLesAvis().map((a) => [a.message, a.fois])).toEqual([["a", 2]]);
    for (const m of ["b", "c", "d"]) poserUnAvis(m);
    expect(lireLesAvis().map((a) => a.message)).toEqual(["b", "c", "d"]);
    expect(lireLesAvis()).toHaveLength(AVIS_MAX);
  });
});

/** L'événement que Chromium envoie pour une erreur synchrone que rien n'attrape. */
const erreur = (objet: unknown, message = "x") => new ErrorEvent("error", { error: objet, message, cancelable: true });

describe("l'erreur synchrone que rien n'attrape (D51-A)", () => {
  it("ELLE DEVIENT UN AVIS, et n'est ni retenue ni réécrite : la ligne « Uncaught » de Chromium reste celle du journal", () => {
    const e = erreur(new Error("SYNCHRONE"));
    window.dispatchEvent(e);
    expect(lireLesAvis().map((a) => a.message)).toEqual(["SYNCHRONE"]);
    expect(e.defaultPrevented).toBe(false);
    expect(erreurs).toEqual([]);
  });
  it("un événement sans objet d'erreur passe sans avis : la boucle de ResizeObserver, « Script error. »", () => {
    window.dispatchEvent(erreur(null, "ResizeObserver loop completed with undelivered notifications."));
    window.dispatchEvent(erreur(undefined, "Script error."));
    expect(lireLesAvis()).toEqual([]);
  });
  it("ce qui est levé sans être une erreur se dit tel quel", () => {
    window.dispatchEvent(erreur("refusé"));
    expect(lireLesAvis().map((a) => a.message)).toEqual(["refusé"]);
  });
  it("retiré, il n'écoute plus l'erreur non plus", () => {
    retirer();
    // Sans écoute de la page, vitest prendrait l'erreur pour une erreur du cas : on la retient.
    const retenir = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener("error", retenir);
    window.dispatchEvent(erreur(new Error("après")));
    window.removeEventListener("error", retenir);
    expect(lireLesAvis()).toEqual([]);
    retirer = () => {};
  });
});

describe("ce que l'utilisateur a arrêté ne se dit pas (demande du 2026-12-19)", () => {
  // MESURÉ SUR SON ÉCRAN : « Une action n'a pas abouti. ×46 — exécution annulée ». Un worker de modèle
  // continue après « Arrêter », et chaque ligne d'avancement fait lever `onProgress` dans son écouteur.
  it("QUARANTE-SIX ANNULATIONS LEVÉES DANS UN ÉCOUTEUR : aucun avis, et Chromium n'en écrit aucune ligne", () => {
    for (let i = 0; i < 46; i++) {
      const e = erreur(new ErreurAnnulation());
      window.dispatchEvent(e);
      expect(e.defaultPrevented, "non retenue, elle s'écrirait « Uncaught » et la pastille du journal monterait").toBe(true);
    }
    expect(lireLesAvis()).toEqual([]);
    expect(erreurs).toEqual([]);
  });
  it("une annulation rejetée que personne n'attend, pas davantage", () => {
    const e = rejet(new ErreurAnnulation());
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(lireLesAvis()).toEqual([]);
    expect(erreurs).toEqual([]);
  });
  it("une vraie faute au même texte se dit : c'est la marque qui compte, et non les mots", () => {
    window.dispatchEvent(erreur(new Error("exécution annulée")));
    expect(lireLesAvis().map((a) => a.message)).toEqual(["exécution annulée"]);
  });
});

describe("l'avis à l'écran", () => {
  let conteneur: HTMLDivElement;
  let racine: Root;
  beforeEach(async () => {
    conteneur = document.createElement("div");
    document.body.appendChild(conteneur);
    racine = createRoot(conteneur);
    await act(async () => { racine.render(createElement(I18nProvider, null, createElement(AvisDesRejets))); });
  });
  afterEach(async () => { await act(async () => { racine.unmount(); }); conteneur.remove(); });

  it("rien tant qu'aucun rejet n'est venu", () => {
    expect(conteneur.innerHTML).toBe("");
  });
  it("UN REJET S'AFFICHE, avec son message, revient compté, et se ferme", async () => {
    await act(async () => { window.dispatchEvent(rejet(new Error(IPC))); });
    const avis = conteneur.querySelector('[role="alert"]')!;
    expect(avis.textContent).toContain("Une action n'a pas abouti.");
    expect(avis.textContent).toContain("EPERM: operation not permitted");
    await act(async () => { window.dispatchEvent(rejet(new Error(IPC))); });
    expect(conteneur.querySelector(".attic-avis-rejet-fois")!.textContent).toBe(" ×2");
    expect(conteneur.querySelectorAll(".attic-avis-rejet")).toHaveLength(1);
    await act(async () => { conteneur.querySelector<HTMLButtonElement>('button[aria-label="Fermer"]')!.click(); });
    expect(conteneur.innerHTML).toBe("");
  });

  describe("s'efface de lui-même (demande du 2026-12-19)", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    const passer = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
    const montres = () => [...conteneur.querySelectorAll(".attic-avis-rejet-message")].map((n) => n.textContent);

    it("APRÈS CINQ SECONDES, et pas avant ; revenu ensuite, il se montre de nouveau", async () => {
      expect(DUREE_AVIS_MS).toBe(5000);
      await act(async () => { poserUnAvis("a"); });
      await passer(4999);
      expect(montres()).toEqual(["a"]);
      await passer(1);
      expect(conteneur.innerHTML).toBe("");
      expect(lireLesAvis()).toEqual([]);
      await act(async () => { poserUnAvis("a"); });
      expect(montres()).toEqual(["a"]);
      expect(conteneur.querySelector(".attic-avis-rejet-fois"), "le compte repart").toBeNull();
    });
    it("une erreur qui se répète chaque seconde ne le rend pas permanent", async () => {
      for (let i = 0; i < 5; i++) {
        await act(async () => { poserUnAvis("a"); });
        expect(conteneur.querySelector(".attic-avis-rejet")).not.toBeNull();
        await passer(1000);
      }
      expect(conteneur.innerHTML).toBe("");
    });
    it("chacun a ses cinq secondes : en fermer un, ou en voir un partir, laisse l'autre aux siennes", async () => {
      await act(async () => { poserUnAvis("a"); });
      await passer(2000);
      await act(async () => { poserUnAvis("b"); });
      await passer(3000);
      expect(montres()).toEqual(["b"]);
      await act(async () => { poserUnAvis("c"); });
      await act(async () => { conteneur.querySelector<HTMLButtonElement>('button[aria-label="Fermer"]')!.click(); });
      expect(montres()).toEqual(["c"]);
      await passer(4999);
      expect(montres()).toEqual(["c"]);
      await passer(1);
      expect(conteneur.innerHTML).toBe("");
    });
  });

  it("UN CLIC DE REACT QUI LÈVE S'AFFICHE (D51-A) : React 19 le rend à la fenêtre, et non à une frontière", async () => {
    // Ce qui atteint la fenêtre est retenu après le filet, comme le ferait Chromium en l'écrivant :
    // vitest prendrait sinon l'erreur pour une erreur du cas.
    const vues: unknown[] = [];
    const retenir = (e: ErrorEvent) => { vues.push(e.error); e.preventDefault(); };
    window.addEventListener("error", retenir);
    const hote = document.createElement("div");
    document.body.appendChild(hote);
    const r = createRoot(hote);
    const lever = () => { throw new Error("LE THÈME N'A PAS CHANGÉ"); };
    await act(async () => { r.render(createElement("button", { onClick: lever }, "thème")); });
    try {
      await act(async () => { hote.querySelector("button")!.click(); });
      expect(vues, "le clic n'a pas atteint la fenêtre : le cas ne mesurerait rien").toHaveLength(1);
      const avis = conteneur.querySelector('[role="alert"]');
      expect(avis?.textContent, "avant D51-A, le clic ne faisait rien, sans un mot").toContain("Une action n'a pas abouti.");
      expect(avis?.textContent).toContain("LE THÈME N'A PAS CHANGÉ");
    } finally {
      await act(async () => { r.unmount(); });
      hote.remove();
      window.removeEventListener("error", retenir);
    }
  });
});

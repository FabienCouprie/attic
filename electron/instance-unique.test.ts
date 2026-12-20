// electron/instance-unique.test.ts — Une seule instance par profil (D13-A), et une relance pendant la
// sortie n'est pas perdue (D55-A).
//
// Ce que ces tests protègent : un second lancement ne démarre plus une instance sans stockage, dont le
// travail était perdu et qui faisait mentir le journal (voir l'en-tête du module). Les premiers cas
// tiennent la pose et le retour de la fenêtre ; les derniers lisent `main.cjs`, où l'ordre décide de
// tout : posé avant le profil du développement, le verrou serait celui de l'application installée ;
// posé après le journal, la seconde instance écrirait son faux constat avant de partir.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const { poserInstanceUnique } = require_("./instance-unique.cjs");

/** Une application d'Electron réduite au verrou et à ses écouteurs. */
function application(verrou: boolean) {
  const ecouteurs = new Map<string, () => void>();
  return {
    ecouteurs,
    app: {
      requestSingleInstanceLock: vi.fn(() => verrou),
      on: (nom: string, f: () => void) => { ecouteurs.set(nom, f); },
    },
  };
}

/** Une fenêtre qui note ce qu'on lui fait. */
function fenetre({ reduite = false, detruite = false } = {}) {
  const gestes: string[] = [];
  return {
    gestes,
    isDestroyed: () => detruite,
    isMinimized: () => reduite,
    restore: () => { gestes.push("restore"); },
    show: () => { gestes.push("show"); },
    focus: () => { gestes.push("focus"); },
  };
}

describe("poserInstanceUnique", () => {
  it("rend false et ne pose rien quand une autre instance tient le profil", () => {
    const { app, ecouteurs } = application(false);
    const creerFenetre = vi.fn();
    expect(poserInstanceUnique({ app, fenetres: () => [], creerFenetre })).toBe(false);
    expect(app.requestSingleInstanceLock).toHaveBeenCalledTimes(1);
    expect(ecouteurs.size).toBe(0);
    expect(creerFenetre).not.toHaveBeenCalled();
  });

  it("au second lancement, restaure la fenêtre réduite, la montre et lui donne la main, et le dit", () => {
    const { app, ecouteurs } = application(true);
    const dire = vi.fn();
    const principale = fenetre({ reduite: true });
    expect(poserInstanceUnique({ app, fenetres: () => [principale], creerFenetre: vi.fn(), dire })).toBe(true);
    ecouteurs.get("second-instance")!();
    expect(principale.gestes).toEqual(["restore", "show", "focus"]);
    expect(dire).toHaveBeenCalledWith("[attic] second lancement : la fenêtre ouverte revient au premier plan");
  });

  it("ne restaure pas une fenêtre qui n'est pas réduite, et saute une principale détruite", () => {
    const { app, ecouteurs } = application(true);
    const detruite = fenetre({ detruite: true });
    const autre = fenetre();
    poserInstanceUnique({ app, fenetres: () => [detruite, null, autre], creerFenetre: vi.fn(), dire: vi.fn() });
    ecouteurs.get("second-instance")!();
    expect(detruite.gestes).toEqual([]);
    expect(autre.gestes).toEqual(["show", "focus"]);
  });

  it("crée une fenêtre quand il n'en reste aucune", () => {
    const { app, ecouteurs } = application(true);
    const creerFenetre = vi.fn();
    poserInstanceUnique({ app, fenetres: () => [null], creerFenetre, dire: vi.fn() });
    ecouteurs.get("second-instance")!();
    expect(creerFenetre).toHaveBeenCalledTimes(1);
  });
});

describe("une relance pendant la sortie (D55-A)", () => {
  // MESURÉ dans Electron le 2026-12-14, avant : `will-quit` retenu, une relance passait la main à
  // l'instance qui sortait ; elle créait une fenêtre, que la sortie refermait, et plus aucune Attic ne
  // tournait. L'instance qui sort demande maintenant à Electron de la relancer une fois sortie.
  function sortante() {
    const { app, ecouteurs } = application(true);
    const relaunch = vi.fn();
    const creerFenetre = vi.fn();
    const dire = vi.fn();
    const principale = fenetre();
    poserInstanceUnique({ app: { ...app, relaunch }, fenetres: () => [principale], creerFenetre, dire });
    return { ecouteurs, relaunch, creerFenetre, dire, principale };
  }

  it("TÉMOIN : hors de la sortie, la relance ramène la fenêtre et ne relance rien", () => {
    const { ecouteurs, relaunch, principale } = sortante();
    ecouteurs.get("second-instance")!();
    expect(principale.gestes).toEqual(["show", "focus"]);
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("UNE RELANCE APRÈS `before-quit` DEMANDE À ELECTRON DE RELANCER, sans créer ni montrer de fenêtre, et le dit", () => {
    const { ecouteurs, relaunch, creerFenetre, dire, principale } = sortante();
    ecouteurs.get("before-quit")!();
    ecouteurs.get("second-instance")!();
    expect(relaunch, "avant D55-A, la fenêtre créée ici était refermée par la sortie").toHaveBeenCalledTimes(1);
    expect(creerFenetre).not.toHaveBeenCalled();
    expect(principale.gestes).toEqual([]);
    expect(dire).toHaveBeenCalledWith("[attic] second lancement pendant la sortie : Attic sera relancée une fois sortie");
  });

  it("deux relances pendant la même sortie ne lancent qu'une instance", () => {
    const { ecouteurs, relaunch } = sortante();
    ecouteurs.get("before-quit")!();
    ecouteurs.get("second-instance")!();
    ecouteurs.get("second-instance")!();
    expect(relaunch).toHaveBeenCalledTimes(1);
  });
});

describe("main.cjs prend le verrou après le profil et avant toute écriture", () => {
  /** Le code seul : un nom cité en commentaire n'est pas un appel. */
  const code = readFileSync(new URL("./main.cjs", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/(\s)\/\/.*$/, "$1")).join("\n");
  const verrou = code.indexOf("poserInstanceUnique(");

  it("le verrou suit la pose du profil du développement", () => {
    const profil = code.indexOf("poserProfilDeDeveloppement(");
    expect(verrou, "main.cjs ne prend plus le verrou").toBeGreaterThan(-1);
    expect(profil).toBeGreaterThan(-1);
    expect(verrou, "le verrou précède le profil : le développement prendrait celui de l'installée").toBeGreaterThan(profil);
  });

  // LES TEMPORAIRES AUSSI : sous « effacer » (D80-C), une seconde instance effacerait ceux du calcul de la première.
  it("le verrou précède le journal, la navigation, la configuration, les temporaires et la fenêtre", () => {
    for (const apres of ["installerPlantages(", "installerNavigationEtPont(", "chargerConfiguration(", "installerTemporaires(", "app.whenReady("]) {
      const i = code.indexOf(apres);
      expect(i, `${apres} n'est plus dans main.cjs : ce cas ne garde plus rien`).toBeGreaterThan(-1);
      expect(verrou, `${apres} précède le verrou`).toBeLessThan(i);
    }
    const lecture = code.search(/getPath\(\s*["']userData["']\s*\)/);
    expect(lecture).toBeGreaterThan(-1);
    expect(verrou, "un getPath(\"userData\") précède le verrou").toBeLessThan(lecture);
  });

  it("sans le verrou, main.cjs quitte et s'arrête là", () => {
    expect(code).toMatch(/if\s*\(\s*!poserInstanceUnique\([^;]*?\)\)\s*\{\s*app\.quit\(\);\s*return;\s*\}/);
  });
});

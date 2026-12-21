// electron/carte-graphique.test.ts — La carte rapide se demande au lancement, sauf si le lanceur a choisi.
//
// CE QUI NE SE TIENT PAS ICI : que Chromium prenne vraiment l'autre carte. `tests-e2e/` l'éprouve dans
// Electron, où la carte dit son nom (`modele-midi-dans-application.spec.ts`).
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const { demanderLaCarteRapide } = createRequire(import.meta.url)("./carte-graphique.cjs");

function ligne(...deja: string[]) {
  const posees: string[] = [];
  return { posees, hasSwitch: (n: string) => deja.includes(n), appendSwitch: (n: string) => { posees.push(n); } };
}

describe("la carte graphique rapide", () => {
  it("se demande au lancement", () => {
    const l = ligne();
    expect(demanderLaCarteRapide(l)).toBe(true);
    expect(l.posees).toEqual(["force_high_performance_gpu"]);
  });

  it("ne se demande pas quand le lanceur a déjà choisi, l'une ou l'autre", () => {
    for (const choix of ["force_high_performance_gpu", "force_low_power_gpu"]) {
      const l = ligne(choix);
      expect(demanderLaCarteRapide(l), choix).toBe(false);
      expect(l.posees).toEqual([]);
    }
  });

  it("le principal la demande avant que l'application soit prête", () => {
    const principal = readFileSync(new URL("./main.cjs", import.meta.url), "utf8");
    const appel = principal.indexOf("demanderLaCarteRapide(app.commandLine)");
    expect(appel).toBeGreaterThan(0);
    expect(appel).toBeLessThan(principal.indexOf("app.whenReady().then("));
  });
});

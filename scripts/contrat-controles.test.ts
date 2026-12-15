// scripts/contrat-controles.test.ts — Le contrat des contrôles distants voit-il une PR pas prête ?
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { classerControles, direLAlerte, verdict } from "./contrat-controles.mjs";

const check = (name: string, status: string, conclusion: string | null = null) => ({
  __typename: "CheckRun", name, status, conclusion, detailsUrl: `https://exemple/${name}`,
});
const contexte = (context: string, state: string) => ({ __typename: "StatusContext", context, state });

describe("le contrat des contrôles distants", () => {
  it("laisse passer une PR ouverte dont tous les contrôles sont verts", () => {
    const pr = {
      number: 719, url: "https://example/pr/719", state: "OPEN",
      statusCheckRollup: [
        check("Lint, build and test", "COMPLETED", "SUCCESS"),
        check("Optionnel", "COMPLETED", "SKIPPED"),
        check("Neutre", "COMPLETED", "NEUTRAL"),
        contexte("ancien", "SUCCESS"),
      ],
    };
    expect(verdict(pr)).toMatchObject({ code: 0, nombre: 4, enAttente: [], rouges: [] });
  });

  it("retient la main quand un contrôle est en attente", () => {
    for (const c of [
      check("Lint", "IN_PROGRESS"),
      check("CodeQL", "QUEUED"),
      contexte("statut", "PENDING"),
    ]) {
      const v = verdict({ number: 719, state: "OPEN", statusCheckRollup: [c] });
      expect(v.code, JSON.stringify(c)).toBe(2);
      expect(v.enAttente.length).toBe(1);
    }
  });

  it("retient la main et nomme un contrôle en échec", () => {
    for (const c of [
      check("CodeQL", "COMPLETED", "FAILURE"),
      check("Annulé", "COMPLETED", "CANCELLED"),
      check("Délai", "COMPLETED", "TIMED_OUT"),
      contexte("statut", "FAILURE"),
      contexte("statut", "ERROR"),
    ]) {
      const v = verdict({ number: 719, state: "OPEN", statusCheckRollup: [c] });
      expect(v.code, JSON.stringify(c)).toBe(2);
      expect(v.rouges.length).toBe(1);
    }
  });

  it("retient la main quand aucun contrôle n'est encore publié", () => {
    const v = verdict({ number: 719, state: "OPEN", statusCheckRollup: [] });
    expect(v).toMatchObject({ code: 2, nombre: 0 });
  });

  it("ne dit rien pour une PR absente, fermée ou fusionnée, ni sur master", () => {
    expect(verdict(null).code).toBe(0);
    expect(verdict({ number: 1, state: "CLOSED", statusCheckRollup: [] }).code).toBe(0);
    expect(verdict({ number: 1, state: "MERGED", statusCheckRollup: [check("x", "COMPLETED", "FAILURE")] }).code).toBe(0);
  });

  it("le hook Stop appelle bien ce contrat", () => {
    const settings = JSON.parse(readFileSync(resolve(__dirname, "../.claude/settings.json"), "utf8"));
    const commandes = (settings.hooks?.Stop ?? [])
      .flatMap((entree: { hooks?: { command?: string }[] }) => entree.hooks ?? [])
      .map((h: { command?: string }) => h.command ?? "");
    expect(commandes.some((c: string) => c.includes("scripts/contrat-controles.mjs"))).toBe(true);
  });

  it("le message nomme la PR, ce qui bloque et la commande de lecture", () => {
    const pr = {
      number: 719, url: "https://example/pr/719", state: "OPEN",
      statusCheckRollup: [
        check("CodeQL", "COMPLETED", "FAILURE"),
        check("Lint, build and test", "IN_PROGRESS"),
      ],
    };
    const v = verdict(pr);
    const dit = direLAlerte(pr, v);
    expect(dit).toContain("pull request #719");
    expect(dit).toContain("CodeQL");
    expect(dit).toContain("Lint, build and test");
    expect(dit).toContain("En échec : CodeQL");
    expect(dit).toContain("En attente : Lint, build and test");
    expect(dit).toContain("gh pr checks 719 --watch");
    expect(classerControles(pr).rouges).toEqual(["CodeQL"]);
  });
});

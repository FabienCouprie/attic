// scripts/bilan-passe-e2e.test.ts — Le bilan de la passe de nuit compte-t-il comme Playwright ?
//
// LE RAPPORT D'ÉPREUVE A LA FORME D'UN VRAI. Il a été relevé le 2026-12-14 sur un rapport JSON de
// Playwright 1.62, produit par des specs témoins : un vert, un rouge, un instable, un saut dans le
// corps, un `fixme`, un groupe sauté, un cas coupé par `--global-timeout` et des cas que la borne a
// empêchés de partir. Le bilan y a retrouvé les comptes que Playwright imprime, et `stats` les mêmes.
// Ici il est réduit aux champs que le bilan lit.
//
// CE QUE CE TEST TIENT : qu'un saut, une interruption et un cas non lancé restent trois choses ; que
// les comptes du bilan soient confrontés à ceux de Playwright, et l'écart dit ; qu'une passe sans
// rapport se dise et fasse tomber l'étape, au lieu d'un bilan vide qui aurait l'air d'une passe vide.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { bilanMarkdown, compter, etatsDesSpecs, lireCas, principal, RAPPORT } from "./bilan-passe-e2e.mjs";

type Resultat = { status: string; duration: number; error?: { message: string }; annotations?: unknown[] };
const cas = (title: string, line: number, status: string, results: Resultat[], annotations: unknown[] = []) =>
  ({ title, line, file: "", tests: [{ status, annotations, results }] });
const dans = (file: string, specs: ReturnType<typeof cas>[]) => specs.map((s) => ({ ...s, file }));

/** Le rapport d'épreuve. Ses comptes : 2 verts, 1 rouge, 1 instable, 5 sautés, 1 interrompu, 2 non lancés. */
function rapport(stats: Record<string, number> = { expected: 2, unexpected: 1, flaky: 1, skipped: 8 }) {
  return {
    suites: [
      {
        file: "a-mixte.spec.ts",
        specs: dans("a-mixte.spec.ts", [
          cas("vert", 3, "expected", [{ status: "passed", duration: 1200 }]),
          cas("rouge | avec barre", 4, "unexpected", [
            { status: "failed", duration: 500, error: { message: "\u001b[31mError: un rouge attendu\u001b[39m\n\nExpected: 2" } },
            { status: "failed", duration: 400, error: { message: "Error: un rouge attendu" } },
          ]),
          cas("instable", 5, "flaky", [
            { status: "failed", duration: 100, error: { message: "Error: première fois" } },
            { status: "passed", duration: 100 },
          ]),
          // LA RAISON N'EST QUE DANS LE RÉSULTAT : un saut écrit dans le corps du cas.
          cas("saute dans le corps", 6, "skipped",
            [{ status: "skipped", duration: 2, annotations: [{ type: "skip", description: "Modèle absent." }] }]),
          cas("fixme", 7, "skipped", [{ status: "skipped", duration: 0 }], [{ type: "fixme" }]),
        ]),
        suites: [{
          title: "groupe sauté",
          specs: dans("a-mixte.spec.ts", [
            cas("cas 1", 10, "skipped", [{ status: "skipped", duration: 0 }], [{ type: "skip", description: "Aucun build." }]),
          ]),
        }],
      },
      {
        file: "b-long.spec.ts",
        specs: dans("b-long.spec.ts", [
          cas("cas 3", 4, "skipped", [{ status: "skipped", duration: 0 }], [{ type: "skip", description: "Aucun build." }]),
          cas("long", 7, "skipped", [{ status: "interrupted", duration: 5600 }]),
          cas("après le long", 8, "skipped", []),
        ]),
      },
      { file: "c-jamais.spec.ts", specs: dans("c-jamais.spec.ts", [cas("jamais", 3, "skipped", [])]) },
      { file: "d-verte.spec.ts", specs: dans("d-verte.spec.ts", [
        cas("verte", 3, "expected", [{ status: "passed", duration: 61_000 }]),
        cas("sautée à côté", 9, "skipped", [{ status: "skipped", duration: 0 }], [{ type: "skip", description: "Modèle absent." }]),
      ]) },
    ],
    errors: [{ message: "\u001b[31mTimed out waiting 8s for the test suite to run\u001b[39m" }],
    stats: { startTime: "2026-12-14T18:25:46.004Z", duration: 180_000, ...stats },
  };
}

describe("les cas d'un rapport", () => {
  it("UN SAUT, UNE INTERRUPTION ET UN CAS NON LANCÉ RESTENT TROIS CHOSES", () => {
    expect(compter(lireCas(rapport()))).toEqual(
      { vert: 2, rouge: 1, instable: 1, saute: 5, interrompu: 1, "non-lance": 2 });
  });

  it("LA RAISON D'UN SAUT SE LIT SUR LE CAS COMME SUR SON RÉSULTAT, ET SON ABSENCE SE DIT", () => {
    const raisons = Object.fromEntries(lireCas(rapport()).filter((c) => c.etat === "saute").map((c) => [c.titre, c.raison]));
    expect(raisons).toEqual({
      "saute dans le corps": "Modèle absent.", fixme: "(sans raison écrite)",
      "cas 1": "Aucun build.", "cas 3": "Aucun build.", "sautée à côté": "Modèle absent.",
    });
  });

  it("L'ERREUR D'UN ROUGE EST LA PREMIÈRE LIGNE DE SON DERNIER ÉCHEC, SANS SES COULEURS", () => {
    const rouge = lireCas(rapport()).find((c) => c.etat === "rouge");
    expect(rouge).toMatchObject({ fichier: "a-mixte.spec.ts", ligne: 4, erreur: "Error: un rouge attendu", duree: 900 });
  });

  it("UNE SPEC EST ROUGE SI UN CAS L'EST, VERTE SI UN CAS A TOURNÉ VERT, SAUTÉE SI TOUS SE SONT SAUTÉS", () => {
    const etats = Object.fromEntries(etatsDesSpecs(lireCas(rapport())).map((s) => [s.fichier, s.etat]));
    expect(etats).toEqual({
      "a-mixte.spec.ts": "rouge", "b-long.spec.ts": "coupée", "c-jamais.spec.ts": "coupée", "d-verte.spec.ts": "verte",
    });
  });
});

describe("le bilan en Markdown", () => {
  const texte = bilanMarkdown("passe-complete", rapport());

  it("DIT LA DURÉE ET LES COMPTES, PAR CAS ET PAR SPEC", () => {
    expect(texte).toContain("**Durée : 3,0 min** · 12 cas dans 4 specs");
    expect(texte).toContain("| Verts | 2 | 1 |");
    expect(texte).toContain("| Rouges | 1 | 1 |");
    expect(texte).toContain("| Sautés par eux-mêmes | 5 | 0 |");
    expect(texte).toContain("| Coupés par la borne : interrompus 1, non lancés 2 | 3 | 2 |");
  });

  it("NOMME CHAQUE ROUGE AVEC SON ERREUR, SANS CASSER LE MARKDOWN", () => {
    expect(texte).toContain("- **rouge** `a-mixte.spec.ts:4` rouge \\| avec barre (1 s)\n  - Error: un rouge attendu");
    expect(texte).toContain("- **interrompu** `b-long.spec.ts:7` long (6 s)");
    expect(texte).toContain("- Timed out waiting 8s for the test suite to run");
  });

  it("ÉCHAPPE LA BARRE OBLIQUE INVERSE AVANT LA BARRE VERTICALE", () => {
    const r = rapport();
    r.suites[0].specs[1].title = "C:\\dossier\\| cellule";
    expect(bilanMarkdown("x", r)).toContain("`a-mixte.spec.ts:4` C:\\\\dossier\\\\\\| cellule (1 s)");
  });

  it("REGROUPE LES SAUTS PAR RAISON, LA PLUS FRÉQUENTE D'ABORD", () => {
    expect(texte).toContain("- **Aucun build.** : 2 cas, 2 specs (a-mixte.spec.ts, b-long.spec.ts)\n"
      + "- **Modèle absent.** : 2 cas, 2 specs (a-mixte.spec.ts, d-verte.spec.ts)\n"
      + "- **(sans raison écrite)** : 1 cas, 1 spec (a-mixte.spec.ts)");
  });

  it("CLASSE LES SPECS PAR DURÉE", () => {
    expect(texte).toContain("| `d-verte.spec.ts` | verte | 2 | 61 s |\n| `b-long.spec.ts` | coupée | 3 | 6 s |");
  });

  it("SE TAIT SUR SES COMPTES QUAND ILS SONT CEUX DE PLAYWRIGHT, ET DIT L'ÉCART SINON", () => {
    expect(texte).not.toContain("ne compte pas comme Playwright");
    const faux = bilanMarkdown("x", rapport({ expected: 3, unexpected: 1, flaky: 1, skipped: 6 }));
    expect(faux).toContain("**Le bilan ne compte pas comme Playwright** : verts 2 ici, 3 pour lui ; "
      + "sautés, coupés compris 8 ici, 6 pour lui.");
  });
});

describe("le script, sur un dossier de passes", () => {
  const racine = mkdtempSync(join(tmpdir(), "attic-bilan-e2e-"));
  afterAll(() => rmSync(racine, { recursive: true, force: true }));
  const poser = (dossier: string, passe: string, contenu: string | null) => {
    mkdirSync(join(racine, dossier, passe), { recursive: true });
    if (contenu !== null) writeFileSync(join(racine, dossier, passe, RAPPORT), contenu);
    return join(racine, dossier);
  };

  it("REND ZÉRO, LA PASSE COMPLÈTE EN TÊTE, QUAND CHAQUE PASSE A SON RAPPORT", () => {
    poser("bon", "a-avant", JSON.stringify(rapport()));
    const { code, sortie } = principal(poser("bon", "passe-complete", JSON.stringify(rapport())));
    expect(code).toBe(0);
    expect(sortie.indexOf("## passe-complete")).toBeLessThan(sortie.indexOf("## a-avant"));
  });

  it("REND UN, EN LE DISANT, QUAND UNE PASSE N'A PAS ÉCRIT SON RAPPORT", () => {
    poser("coupe", "a-avant", JSON.stringify(rapport()));
    const { code, sortie } = principal(poser("coupe", "passe-complete", null));
    expect(code).toBe(1);
    expect(sortie).toContain("## passe-complete\n\n**Aucun rapport** : `resultats.json` manque.");
    expect(sortie).toContain("## a-avant");
  });

  it("REND UN QUAND UN RAPPORT NE SE LIT PAS, QUAND LE DOSSIER EST VIDE OU ABSENT", () => {
    expect(principal(poser("illisible", "passe-complete", "{ coupé")).code).toBe(1);
    mkdirSync(join(racine, "vide"));
    expect(principal(join(racine, "vide"))).toMatchObject({ code: 1 });
    expect(principal(join(racine, "absent"))).toMatchObject({ code: 1 });
    expect(principal(undefined as unknown as string)).toMatchObject({ code: 1 });
  });
});

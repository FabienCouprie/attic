// @vitest-environment jsdom
// plugins/verovio-identifiants.test.ts — Deux gravures de la même notation sont identiques à l'octet, et
// les identifiants d'une gravure ne sont pas ceux d'un autre air.
//
// LE DÉFAUT, relevé le 2026-12-09 : Verovio tirait au hasard les identifiants de chaque rendu,
// `id="w1mih6p7"` puis `id="j1a5cezf"` pour la même page, glyphes `E003-<id>` compris. Le garde de
// croisement compare deux gravures par leur empreinte (`empreinteValeurs`) : il voyait donc chaque
// réglage des trois graveurs agir, « Page » compris sur une gamme d'une seule page, et sortait vert
// sans rien voir. `verovio-outil.ts` pose depuis `xmlIdChecksum` sur chaque moteur, et y dit pourquoi.
//
// L'HEURE CHANGE ENTRE LES DEUX GRAVURES. Le MEI que rend Verovio porte l'heure de sa lecture, à la
// seconde (`<application isodate>`), et « Partition piano » comme « Partition guitare » regravent ce
// MEI : des identifiants tirés de ce qu'on charge changeraient alors d'une seconde à l'autre. Le
// premier cas prouve que l'horloge que l'on déplace est bien celle que Verovio lit.
//
// DEUX AIRS N'ONT EN COMMUN QUE LEURS IDENTIFIANTS DE LIGNE. L'import ABC de Verovio nomme quelques
// éléments par leur ligne dans le texte (`abcLine07`), ce qu'aucune graine ne règle ; tout le reste
// doit différer, sans quoi deux airs posés dans un même dessin, ou deux gravures sur un même écran, se
// prendraient leurs glyphes. Une graine fixe, la même pour tout chargement, en partageait 24 sur 40
// entre deux airs de la sonde du 2026-12-09.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { outilVerovio } from "./verovio-outil";

const F = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const GRAVEURS = ["partition-verovio", "partition-piano", "partition-guitare"];
const DEUX_AIRS = "X:1\nT:Un\nM:4/4\nL:1/4\nK:G\nG, A, B, C | D E F G |]\n\nX:2\nT:Deux\nM:3/4\nL:1/4\nK:D\nD E F | A B c | d3 |]";

const ids = (svg: string) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

/** Le premier écart de deux textes, avec ce qui l'entoure ; `null` s'ils sont identiques. */
function premierEcart(a: string, b: string): string | null {
  if (a === b) return null;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `à l'octet ${i} sur ${a.length} et ${b.length} : « ${a.slice(Math.max(0, i - 40), i + 40)} » contre « ${b.slice(Math.max(0, i - 40), i + 40)} »`;
}

async function graver(id: string, reglages: Record<string, string | number> = {}): Promise<string> {
  const r = await lancerFiche(F(id), reglages, { entrees: [null] });
  expect(r.erreurRendue, r.message).toBeFalsy();
  return String(r.valeurs[0] ?? "");
}

afterEach(() => { vi.useRealTimers(); });

describe("l'horloge que lit Verovio", () => {
  it("se déplace avec celle du test : le MEI rendu porte l'heure posée", async () => {
    const heure = async (iso: string) => {
      vi.setSystemTime(new Date(iso));
      const tk = await outilVerovio(false);
      try {
        tk.setOptions({ inputFrom: "abc" });
        tk.loadData("X:1\nT:Heure\nM:4/4\nL:1/4\nK:C\nC D E F |");
        return /isodate="([^"]+)"/.exec(tk.getMEI({}))?.[1] ?? "";
      } finally {
        tk.destroy?.();
      }
    };
    const [a, b] = [await heure("2026-12-09T03:00:00"), await heure("2026-12-09T04:00:00")];
    expect(a).not.toBe(b);
    expect(a).toMatch(/^2026-12-09/);
  }, 60_000);
});

describe.each(GRAVEURS)("%s", (id) => {
  it("DEUX GRAVURES DE LA MÊME NOTATION SONT IDENTIQUES À L'OCTET, une heure plus tard", async () => {
    vi.setSystemTime(new Date("2026-12-09T03:00:00"));
    const a = await graver(id);
    vi.setSystemTime(new Date("2026-12-09T04:00:00"));
    const b = await graver(id);
    expect(a).toContain("<svg");
    expect(premierEcart(a, b)).toBeNull();
  }, 60_000);

  it("chaque identifiant d'une gravure y est unique", async () => {
    const tous = ids(await graver(id));
    expect(tous.length).toBeGreaterThan(10);
    expect(tous.filter((x, i) => tous.indexOf(x) !== i)).toEqual([]);
  }, 60_000);

  it("DEUX AIRS D'UN MÊME TEXTE N'ONT EN COMMUN QUE LEURS IDENTIFIANTS DE LIGNE ABC", async () => {
    // Une page à la fois : sous « Toutes », le défaut, les deux airs sont dans un même SVG.
    const un = await graver(id, { Notation: DEUX_AIRS, Pages: "une", Page: 1 });
    const deux = new Set(ids(await graver(id, { Notation: DEUX_AIRS, Pages: "une", Page: 2 })));
    expect(deux.size).toBeGreaterThan(10);
    expect(ids(un).filter((x) => deux.has(x) && !/^abcLine\d+$/.test(x))).toEqual([]);
  }, 60_000);
});

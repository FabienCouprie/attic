// @vitest-environment jsdom
// plugins/partition-toutes-les-pages.test.ts — Une pièce de plusieurs pages se grave en entier, sur les
// deux sorties, chez chacun des trois graveurs par Verovio.
//
// LE DÉFAUT, RELEVÉ LE 2026-12-09 SUR LE SIGNALEMENT DE FABIEN : « les nodes de partition comme
// partition piano ne peuvent écrire qu'une partition d'une seule page alors que plus sont générées dans
// le message du node ». Sur une gamme de 160 mesures, « Partition gravée » annonçait « page 1 sur 3 » et
// ses deux sorties n'en portaient que 65 ; « Partition piano » 35 mesures sur 48, « Partition guitare »
// 25. `graverAirs` comptait les pages par `getPageCount()` et n'en rendait qu'une, par `renderToSVG`.
//
// CE QUE CE GARDE EXIGE, sous les réglages par défaut : chaque mesure de la pièce est gravée, une seule
// fois, réparties sur autant de pages marquées que le message en annonce ; la sortie « Fichier SVG »
// porte octet pour octet le texte de la sortie « SVG » ; et les pages se relisent une à une telles que
// « SVG vers PDF » les imprimera, la somme de leurs mesures faisant la pièce.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { pagesDuSvg } from "./pages-svg";

const F = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const mesure = (k: number) => ["C D E F", "G A B c", "c B A G", "F E D C"][k % 4];
/** Une gamme de `n` mesures en 4/4, une note par temps. */
const gamme = (n: number) => "X:1\nT:Gamme\nM:4/4\nL:1/4\nK:C\n" + Array.from({ length: n }, (_, k) => mesure(k)).join(" | ") + " |]";
const mesures = (svg: string) => (svg.match(/class="measure[ "]/g) ?? []).length;

describe("UNE PIÈCE DE PLUSIEURS PAGES SE GRAVE EN ENTIER", () => {
  it.each([
    ["partition-verovio", 160],
    ["partition-piano", 48],
    ["partition-guitare", 48],
  ])("%s, %i mesures : toutes gravées, sur les pages que le message annonce", async (id, n) => {
    const r = await lancerFiche(F(id), { Notation: gamme(n) }, { entrees: [null] });
    expect(r.erreurRendue, r.message).toBe(false);
    const svg = String(r.valeurs[0] ?? "");
    const annoncees = Number(/· (\d+) pages$/.exec(r.message)?.[1]);
    expect(annoncees, r.message).toBeGreaterThan(1);
    expect(mesures(svg)).toBe(n);
    expect(svg.match(/<svg data-page="/g)).toHaveLength(annoncees);
    const fichier = r.valeurs[1];
    expect(fichier).toBeInstanceOf(File);
    expect(await (fichier as File).text()).toBe(svg);
    const pages = pagesDuSvg(svg);
    expect(pages).toHaveLength(annoncees);
    expect(pages.every((p) => mesures(p) > 0)).toBe(true);
    expect(pages.reduce((s, p) => s + mesures(p), 0)).toBe(n);

    // SOUS « UNE SEULE », la page que donne « Page », et elle seule : la deuxième de « Toutes ».
    const seule = await lancerFiche(F(id), { Notation: gamme(n), Pages: "une", Page: 2 }, { entrees: [null] });
    expect(seule.message).toMatch(new RegExp(`· page 2 sur ${annoncees}$`));
    const deuxieme = String(seule.valeurs[0]);
    expect(deuxieme).not.toContain("data-page");
    expect(mesures(deuxieme)).toBe(mesures(pages[1]));
  }, 120_000);
});

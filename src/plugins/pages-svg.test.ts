// plugins/pages-svg.test.ts — Des pages assemblées en un seul SVG se relisent telles qu'elles sont
// entrées, et un SVG qui n'a pas été assemblé est sa seule page.
//
// LA FORME DES PAGES EST CELLE DE VEROVIO : une racine `<svg viewBox>` sans largeur ni hauteur, qui
// porte ses glyphes, sa feuille de style et un second `<svg class="definition-scale">`. L'assemblage
// doit garder ce second `<svg>` dans sa page, et ne pas prendre un `<svg` écrit dans du texte pour une
// balise.
import { describe, expect, it } from "vitest";
import { assemblerPages, pagesDuSvg, tailleDuSvg } from "./pages-svg";

const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
/** Une page à la façon de Verovio, `largeur` sur `hauteur`, qui porte un texte à elle. */
const page = (texte: string, largeur = 720, hauteur = 1000) =>
  `<svg viewBox="0 0 ${largeur} ${hauteur}" version="1.1" ${NS} overflow="visible" id="p${texte}">` +
  `<defs><g id="E050-p${texte}"><path d="M0 0"/></g></defs><style type="text/css"><![CDATA[g.page-margin{} /* <svg> */]]></style>` +
  `<svg class="definition-scale" viewBox="0 0 ${largeur * 25} ${hauteur * 25}"><g class="page-margin"><text>${texte}</text></g></svg></svg>`;
/** Une page relue, sans les cinq attributs que l'assemblage a posés en tête de sa balise. */
const sansPose = (p: string) => p.replace(/^<svg data-page="\d+" x="0" y="[\d.]+" width="[\d.]+" height="[\d.]+"/, "<svg");

describe("des pages assemblées", () => {
  const pages = [page("un"), page("deux", 720, 800), page("trois", 720, 300)];
  const svg = assemblerPages(pages);

  it("SE RELISENT TELLES QU'ELLES SONT ENTRÉES, dans l'ordre, chacune un SVG entier", () => {
    const relues = pagesDuSvg(svg);
    expect(relues.map(sansPose)).toEqual(pages);
    expect(relues.map((p) => tailleDuSvg(p))).toEqual([
      { largeur: 720, hauteur: 1000 }, { largeur: 720, hauteur: 800 }, { largeur: 720, hauteur: 300 },
    ]);
  });

  it("SONT POSÉES L'UNE SOUS L'AUTRE, un écart entre deux, la racine à la hauteur de toutes", () => {
    const ecart = Math.round(720 * 0.05);
    expect(svg.startsWith(`<svg ${NS} version="1.1" viewBox="0 0 720 ${1000 + 800 + 300 + 2 * ecart}" data-pages="3">`)).toBe(true);
    const poses = [...svg.matchAll(/<svg data-page="(\d+)" x="0" y="([\d.]+)" width="720" height="(\d+)"/g)].map((m) => m.slice(1).map(Number));
    expect(poses).toEqual([[1, 0, 1000], [2, 1000 + ecart, 800], [3, 1800 + 2 * ecart, 300]]);
    expect(svg.match(/data-saut-de-page/g)).toHaveLength(2);
    expect(tailleDuSvg(svg)).toEqual({ largeur: 720, hauteur: 2100 + 2 * ecart });
  });

  it("une page seule est rendue telle quelle, sans racine ajoutée", () => {
    expect(assemblerPages([pages[0]])).toBe(pages[0]);
  });

  it("une page sans viewBox fait lever, en nommant son rang", () => {
    expect(() => assemblerPages([pages[0], `<svg ${NS}><g/></svg>`])).toThrow(/page 2/);
  });

  it("des attributs de pose déjà présents sont remplacés, et non doublés", () => {
    const posee = page("un").replace("<svg viewBox", '<svg width="5" height="6" viewBox');
    const [premiere] = pagesDuSvg(assemblerPages([posee, page("deux")]));
    expect(premiere.match(/\swidth="/g)).toHaveLength(1);
    expect(premiere).toContain('width="720" height="1000"');
  });
});

describe("un SVG qui n'a pas été assemblé", () => {
  it("est sa seule page, même s'il imbrique des <svg>", () => {
    const seul = page("seul");
    expect(pagesDuSvg(seul)).toEqual([seul]);
    expect(pagesDuSvg(`<?xml version="1.0"?>\n${seul}`)).toEqual([`<?xml version="1.0"?>\n${seul}`]);
  });

  it("une racine qui se dit paginée sans porter de page marquée reste entière", () => {
    const faux = `<svg ${NS} viewBox="0 0 10 10" data-pages="2"><svg viewBox="0 0 1 1"/><g/></svg>`;
    expect(pagesDuSvg(faux)).toEqual([faux]);
  });
});

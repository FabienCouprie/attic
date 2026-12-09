// plugins/pages-svg.ts — Plusieurs pages dans un seul SVG, l'une sous l'autre, et ce SVG redécoupé en
// pages.
//
// DEMANDÉ PAR FABIEN LE 2026-12-09 : « les nodes de partition comme partition piano ne peuvent écrire
// qu'une partition d'une seule page alors que plus sont générées dans le message du node ». Les
// graveurs par Verovio ne rendaient que la page du réglage « Page ». Sa décision : un seul SVG qui
// porte toutes les pages, sur les deux sorties et dans l'aperçu, et « SVG vers PDF » qui imprime une
// page de PDF par page de partition.
//
// UN SVG ORDINAIRE, QUI S'OUVRE PARTOUT. Chaque page est le `<svg>` que Verovio a rendu, imbriqué tel
// quel dans une racine qui les pose l'une sous l'autre. Seule sa balise ouvrante change : `data-page`,
// `x`, `y`, `width` et `height` y sont posés en tête. Un trait pointillé marque le saut entre deux
// pages. La racine porte `data-pages`, le nombre de pages : c'est à elle que « SVG vers PDF »
// reconnaît un SVG à redécouper.
//
// EN CHAÎNE, ET NON PAR UN DOM. « Partition gravée » s'exécute aussi hors d'une page : ses tests
// tournent sous Node, sans `DOMParser`. La lecture ne cherche que ce que l'assemblage écrit.

const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';

/** La balise ouvrante de la racine d'un SVG : la déclaration et les commentaires qui la précèdent sont sautés. */
const RACINE = /<svg\b[^>]*>/;

/** Les attributs que l'assemblage pose sur une page, retirés d'abord s'ils y sont déjà. */
const POSES = /\s(?:data-page|x|y|width|height)="[^"]*"/g;

/** L'écart entre deux pages, en part de la largeur de la plus large. */
const ECART = 0.05;

/** La largeur et la hauteur d'un SVG, lues sur le `viewBox` de sa racine. */
export function tailleDuSvg(svg: string): { largeur: number; hauteur: number } | null {
  const balise = svg.match(RACINE)?.[0];
  const vue = balise?.match(/\sviewBox="\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/);
  if (!vue) return null;
  const [largeur, hauteur] = [Number(vue[3]), Number(vue[4])];
  return largeur > 0 && hauteur > 0 ? { largeur, hauteur } : null;
}

/**
 * Les pages, l'une sous l'autre, dans un seul SVG. Une page seule est rendue telle quelle.
 *
 * Lève si une page n'a pas de `viewBox` : sa hauteur ne se lirait pas, et la suivante la recouvrirait.
 */
export function assemblerPages(pages: readonly string[]): string {
  if (pages.length === 1) return pages[0];
  const tailles = pages.map((p, k) => {
    const t = tailleDuSvg(p);
    if (!t) throw new Error(`page ${k + 1} : SVG sans viewBox`);
    return t;
  });
  const largeur = Math.max(...tailles.map((t) => t.largeur));
  const ecart = Math.round(largeur * ECART);
  const corps: string[] = [];
  let y = 0;
  pages.forEach((page, k) => {
    if (k > 0) {
      const milieu = y + ecart / 2;
      corps.push(`<line data-saut-de-page="${k}" x1="0" y1="${milieu}" x2="${largeur}" y2="${milieu}" stroke="#999" stroke-width="1" stroke-dasharray="6 6"/>`);
      y += ecart;
    }
    const { largeur: l, hauteur: h } = tailles[k];
    const debut = page.search(RACINE);
    const balise = page.slice(debut).match(RACINE)![0];
    const posee = balise.replace(POSES, "").replace(/^<svg\b/, `<svg data-page="${k + 1}" x="0" y="${y}" width="${l}" height="${h}"`);
    corps.push(posee + page.slice(debut + balise.length).trimEnd());
    y += h;
  });
  return `<svg ${NS} version="1.1" viewBox="0 0 ${largeur} ${y}" data-pages="${pages.length}">\n${corps.join("\n")}\n</svg>\n`;
}

/**
 * Les pages d'un SVG assemblé, chacune un SVG entier. Un SVG que l'assemblage n'a pas écrit est sa
 * seule page.
 *
 * Les `<svg>` se comptent en profondeur, et une page est un `<svg data-page>` enfant de la racine. Les
 * sections CDATA et les commentaires sont sautés : un `<svg` y est du texte.
 */
export function pagesDuSvg(svg: string): string[] {
  const racine = svg.match(RACINE);
  if (!racine || !/\sdata-pages="\d+"/.test(racine[0])) return [svg];
  const jetons = /<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<svg\b[^>]*>|<\/svg\s*>/g;
  jetons.lastIndex = racine.index!;
  const pages: string[] = [];
  let profondeur = 0, debut = -1;
  for (let m = jetons.exec(svg); m; m = jetons.exec(svg)) {
    const jeton = m[0];
    if (jeton.startsWith("<!") || jeton.endsWith("/>")) continue;
    if (jeton.startsWith("</")) {
      profondeur--;
      if (profondeur === 1 && debut >= 0) { pages.push(svg.slice(debut, m.index + jeton.length)); debut = -1; }
      if (profondeur === 0) break;
    } else {
      profondeur++;
      if (profondeur === 2 && /\sdata-page="\d+"/.test(jeton)) debut = m.index;
    }
  }
  return pages.length > 0 ? pages : [svg];
}

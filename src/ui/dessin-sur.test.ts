// @vitest-environment jsdom
// ui/dessin-sur.test.ts — Ce qu'un dessin reçu garde, et ce qu'il perd.
//
// LE JUGE EST ÉCRIT À PART DU NETTOYEUR, et c'est ce qui donne un sens au vert : `fautes` parcourt un
// arbre et dit ce qui s'y exécuterait ou en sortirait, sans rien savoir de la liste de
// `dessin-sur.ts`. Un premier cas le fait juger l'arbre BRUT de chaque texte hostile, celui que
// `innerHTML` posait : il doit y trouver une faute, sans quoi le vert des cas suivants ne dirait rien.
import { describe, expect, it } from "vitest";
import { BALISES_PERMISES, dessinSur } from "./dessin-sur";

const SVG = "http://www.w3.org/2000/svg";
const AILLEURS = "https://ailleurs.example/x";

/** Les textes fabriqués pour exécuter ou pour sortir du dessin, chacun par une voie différente. */
const HOSTILES: Record<string, string> = {
  // LE CAS PROUVÉ DANS LA PAGE le 2026-12-06 : le dessin se ferme, et une image suit.
  "une image après le dessin": `<svg xmlns="${SVG}" width="8" height="8"></svg><img src="x" onerror="document.title='EXECUTE'">`,
  "un gestionnaire sur la racine": `<svg xmlns="${SVG}" onload="document.title='EXECUTE'"><rect width="1" height="1"/></svg>`,
  "un gestionnaire en capitales": `<svg xmlns="${SVG}"><rect ONCLICK="document.title='EXECUTE'" width="1" height="1"/></svg>`,
  "un script": `<svg xmlns="${SVG}"><script>document.title='EXECUTE'</script></svg>`,
  "un script par adresse": `<svg xmlns="${SVG}"><script href="${AILLEURS}.js"></script></svg>`,
  "du HTML dans un objet étranger": `<svg xmlns="${SVG}"><foreignObject><img src="x" onerror="document.title='EXECUTE'"></foreignObject></svg>`,
  "du HTML dans un titre": `<svg xmlns="${SVG}"><title><img src="x" onerror="document.title='EXECUTE'"></title></svg>`,
  "un lien à script": `<svg xmlns="${SVG}"><a href="javascript:document.title='EXECUTE'"><text>ici</text></a></svg>`,
  "un lien à script, espace xlink": `<svg xmlns="${SVG}" xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="javascript:void 0"><text>ici</text></a></svg>`,
  "une animation qui écrit une adresse": `<svg xmlns="${SVG}"><use href="#a"><set attributeName="href" to="${AILLEURS}.svg#a"/></use></svg>`,
  "une animation qui écrit un gestionnaire": `<svg xmlns="${SVG}"><rect width="1" height="1"><set attributeName="onmouseover" to="document.title='EXECUTE'"/></rect></svg>`,
  "un dessin pris ailleurs": `<svg xmlns="${SVG}"><use href="${AILLEURS}.svg#a"/></svg>`,
  "une image prise ailleurs": `<svg xmlns="${SVG}"><image href="${AILLEURS}.png" width="1" height="1"/></svg>`,
  "un filtre pris ailleurs": `<svg xmlns="${SVG}"><filter id="f"><feImage href="${AILLEURS}.png"/></filter></svg>`,
  "un remplissage pris ailleurs": `<svg xmlns="${SVG}"><rect width="1" height="1" fill="url(${AILLEURS}.svg#g)"/></svg>`,
  "un remplissage pris ailleurs, échappé": `<svg xmlns="${SVG}"><rect width="1" height="1" fill="u\\72l(${AILLEURS}.svg#g)"/></svg>`,
  "un style en ligne qui va chercher": `<svg xmlns="${SVG}"><rect width="1" height="1" style="background:url(${AILLEURS}.png)"/></svg>`,
  "une feuille qui importe": `<svg xmlns="${SVG}"><style>@import url(${AILLEURS}.css);</style></svg>`,
  "une feuille qui va chercher": `<svg xmlns="${SVG}"><style>input[value^="a"]{background:url(${AILLEURS}?a)}</style></svg>`,
  "un cadre": `<svg xmlns="${SVG}"><iframe srcdoc="&lt;script&gt;top.document.title='EXECUTE'&lt;/script&gt;"></iframe></svg>`,
  "des mathématiques": `<math><mtext><img src="x" onerror="document.title='EXECUTE'"></mtext></math><svg xmlns="${SVG}"></svg>`,
  "un script avant le dessin": `<script>document.title='EXECUTE'</script><svg xmlns="${SVG}"></svg>`,
  "une base avant le dessin": `<base href="${AILLEURS}/"><svg xmlns="${SVG}"><use href="#a"/></svg>`,
};

/**
 * Les balises de l'espace SVG qui exécutent, qui mènent ailleurs ou qui chargent : aucune n'a sa
 * place dans un dessin reçu. La liste est écrite ICI, et non relue dans `dessin-sur.ts` : une balise
 * qu'on y permettrait à tort resterait une faute pour ce juge.
 */
const DANGEREUSES = new Set(["script", "foreignObject", "a", "image", "feImage", "iframe", "object", "embed", "audio", "video", "handler", "listener"]);

/**
 * Ce qui, dans un arbre, s'exécuterait ou irait chercher hors du dessin.
 *
 * ÉCRIT SANS RIEN LIRE DE `dessin-sur.ts` : une balise se juge à son espace et à la liste ci-dessus,
 * un gestionnaire à son nom, une adresse à ce qu'elle ne désigne pas un fragment du dessin.
 */
function fautes(racines: readonly Element[]): string[] {
  const dites: string[] = [];
  const voir = (e: Element) => {
    if (e.namespaceURI !== SVG) dites.push(`balise hors SVG <${e.localName}>`);
    else if (DANGEREUSES.has(e.localName)) dites.push(`balise <${e.localName}>`);
    for (const a of Array.from(e.attributes)) {
      const nom = a.name.toLowerCase();
      if (nom.startsWith("on")) dites.push(`gestionnaire ${e.localName}@${a.name}`);
      if (nom.endsWith("href") && !a.value.trim().startsWith("#")) dites.push(`adresse ${e.localName}@${a.name}`);
      if (/https?:|javascript:|\\/i.test(a.value) && nom !== "xmlns" && !nom.startsWith("xmlns:")) dites.push(`valeur ${e.localName}@${a.name}`);
      if (nom === "attributename" && /^on|href$/i.test(a.value.trim())) dites.push(`animation de ${a.value}`);
    }
    if (e.localName === "style" && /@|https?:/.test(e.textContent ?? "")) dites.push("feuille qui sort du dessin");
    for (const enfant of Array.from(e.children)) voir(enfant);
  };
  racines.forEach(voir);
  return dites;
}

/** L'arbre que `innerHTML` posait : tout ce que l'analyseur rend, sans rien retirer. */
const brut = (texte: string): Element[] => {
  const lu = new DOMParser().parseFromString(texte, "text/html");
  return [...Array.from(lu.head.children), ...Array.from(lu.body.children)];
};

describe("un dessin reçu", () => {
  it("LE JUGE VOIT CHAQUE TEXTE HOSTILE tant que rien n'est retiré, sans quoi le vert ne dirait rien", () => {
    expect(Object.keys(HOSTILES).length).toBeGreaterThanOrEqual(23);
    const aveugle = Object.entries(HOSTILES).filter(([, texte]) => fautes(brut(texte)).length === 0).map(([nom]) => nom);
    expect(aveugle, "le juge ne voit rien dans ces textes : il ne peut pas dire qu'ils sont rendus sûrs").toEqual([]);
  });

  it("AUCUNE BALISE DANGEREUSE N'EST PERMISE", () => {
    expect([...DANGEREUSES].filter((b) => BALISES_PERMISES.has(b))).toEqual([]);
  });

  it("NE GARDE RIEN QUI S'EXÉCUTE NI QUI SORTE DU DESSIN, et dit ce qu'il a écarté", () => {
    const restes = Object.entries(HOSTILES).flatMap(([nom, texte]) => {
      const { racines, ecartes } = dessinSur(texte);
      const dites = fautes(racines);
      if (ecartes.length === 0) dites.push("rien n'est dit écarté");
      return dites.map((f) => `${nom} : ${f}`);
    });
    expect(restes).toEqual([]);
  });

  // CE QUE CES CAS NE DISENT PAS : qu'un script ne tourne pas. jsdom ne lance ni gestionnaire ni
  // script posé par `innerHTML`, le texte brut y passerait donc aussi ; un cas « le titre n'a pas
  // changé » serait vert sans rien prouver. L'exécution s'éprouve dans la page, et son relevé est au
  // CHANGELOG ; ici, c'est la forme de l'arbre qui est tenue.

  it("GARDE LE DESSIN QUI ENTOURE CE QU'IL ÉCARTE : la forme voisine d'un script reste", () => {
    const { racines, ecartes } = dessinSur(`<svg xmlns="${SVG}" viewBox="0 0 8 8" onload="x()"><script>x()</script><rect id="r" width="4" height="4" fill="url(#g)"/><text x="1" y="2">do</text></svg>`);
    expect(racines.length).toBe(1);
    expect(racines[0].getAttribute("viewBox")).toBe("0 0 8 8");
    expect(racines[0].querySelector("rect")?.getAttribute("fill")).toBe("url(#g)");
    expect(racines[0].querySelector("text")?.textContent).toBe("do");
    expect(ecartes.sort()).toEqual(["<script>", "svg@onload"]);
  });

  it("NE REFAIT PAS EN SVG UNE BALISE D'UN AUTRE ESPACE : le HTML glissé dans un titre est écarté, non recopié", () => {
    // Une balise HTML refaite dans l'espace SVG serait inerte ; elle resterait pourtant dans le dessin
    // sans qu'on la dise écartée, et ce qu'on écarte doit se lire.
    const { racines, ecartes } = dessinSur(`<svg xmlns="${SVG}"><title>do<img src="x"><b>ré</b></title></svg>`);
    expect(racines[0].querySelector("title")?.textContent).toBe("do");
    expect(racines[0].querySelectorAll("*").length).toBe(1);
    expect(ecartes.sort()).toEqual(["<b>", "<img>"]);
  });

  it("GARDE PLUSIEURS RACINES, comme les nœuds VexFlow les rendent, et écarte ce qui les sépare", () => {
    const { racines, ecartes } = dessinSur(`<svg xmlns="${SVG}" id="un"></svg><p>entre</p><svg xmlns="${SVG}" id="deux"></svg>`);
    expect(racines.map((r) => r.id)).toEqual(["un", "deux"]);
    expect(ecartes).toEqual(["<p>"]);
  });

  it("REND LES BALISES DANS L'ESPACE SVG ET DANS LE DOCUMENT DEMANDÉ, casse des noms comprise", () => {
    const { racines, ecartes } = dessinSur(
      `<svg xmlns="${SVG}" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 8 8"><defs><radialGradient id="g"><stop offset="0%" stop-color="#fff"/></radialGradient>`
      + `<filter id="f"><feGaussianBlur stdDeviation="2"/></filter></defs><circle r="1" filter="url(#f)"><animate attributeName="r" values="1;2" dur="1s" repeatCount="indefinite"/></circle>`
      + `<use xlink:href="#g"/></svg>`);
    expect(ecartes).toEqual([]);
    const tous = [racines[0], ...Array.from(racines[0].querySelectorAll("*"))];
    expect(tous.map((e) => e.localName)).toEqual(["svg", "defs", "radialGradient", "stop", "filter", "feGaussianBlur", "circle", "animate", "use"]);
    expect(tous.every((e) => e.namespaceURI === SVG && e.ownerDocument === document)).toBe(true);
    expect(racines[0].querySelector("animate")?.getAttribute("attributeName")).toBe("r");
    expect(racines[0].querySelector("use")?.getAttributeNS("http://www.w3.org/1999/xlink", "href")).toBe("#g");
  });

  it("UNE FEUILLE DE STYLE SIMPLE RESTE, celle de Verovio comprise", () => {
    const feuille = "#s1 g.ending, #s1 g.tempo {font-weight:bold;}#s1 path, #s1 rect {stroke:currentColor}";
    const { racines, ecartes } = dessinSur(`<svg xmlns="${SVG}" id="s1"><style type="text/css">${feuille}</style></svg>`);
    expect(ecartes).toEqual([]);
    expect(racines[0].querySelector("style")?.textContent).toBe(feuille);
  });

  it("UN TEXTE QUI N'EST PAS UN DESSIN REND UN DESSIN VIDE, et ne lève pas", () => {
    expect(dessinSur("").racines).toEqual([]);
    expect(dessinSur("12 notes · 4 mesures").racines).toEqual([]);
    expect(dessinSur("<div><svg></svg></div>").racines).toEqual([]);
  });
});

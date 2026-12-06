// ui/dessin-sur.ts — Un dessin SVG reçu en texte, refait nœud par nœud, sans rien qui s'exécute.
//
// POURQUOI CE MODULE EXISTE. Relevé par la revue du dépôt du 2026-12-06, et prouvé dans la page :
// trois vues versaient un texte SVG dans la page par `dangerouslySetInnerHTML`, et ce texte ne vient
// pas toujours d'un graveur d'Attic. Un projet reçu le pose sur un nœud, le cache d'un paquet
// `.attic` le rend au moteur, un nœud installé le renvoie en message. Un fichier d'un seul nœud,
// dont le « dessin » fermait son `<svg>` puis ouvrait une image à gestionnaire d'erreur, a exécuté
// son script à l'ouverture, sans Lancer ; la politique du document porte `'unsafe-inline'` et ne
// l'arrête pas.
//
// CE QUI EST PERMIS EST ÉCRIT, et le reste est écarté : c'est une liste d'autorisation, comme celle
// de `electron/chemin-sur.cjs`, et pour la même raison — une liste de refus est une course perdue.
// Les balises sont celles du dessin : formes, texte, groupes, dégradés, découpes, flou, et
// l'animation SMIL du cercle pulsant. MESURÉ le 2026-12-06 sur les graveurs du dépôt (Verovio en
// portée, en tablature et en piano, les trois nœuds VexFlow, le cercle pulsant) : dix-huit balises,
// toutes de l'espace SVG, toutes dans la liste ; aucun `href` qui ne désigne un fragment du dessin,
// aucune `url()` qui en sorte.
//
// RIEN N'EST REMIS EN TEXTE, et c'est ce qui tient le reste. Le texte reçu est lu par l'analyseur
// HTML du navigateur dans un document inerte (`DOMParser` : aucun script n'y tourne, aucune ressource
// n'y est chargée), c'est-à-dire lu comme `innerHTML` le lisait. Puis chaque balise permise est
// RECRÉÉE dans la page, attribut par attribut. Un nettoyeur qui réécrirait du texte pour le faire
// relire s'exposerait à ce que la seconde lecture ne rende pas l'arbre de la première ; ici il n'y a
// pas de seconde lecture.
//
// CE QUE CE MODULE NE FAIT PAS. Une feuille `<style>` gardée s'applique à toute la page, comme
// avant : celle de Verovio préfixe ses règles par l'identifiant de son dessin, une feuille fabriquée
// peut ne pas le faire. Elle ne peut ni exécuter ni aller chercher quoi que ce soit — toute règle
// `@`, toute `url()` hors du dessin, tout échappement la font écarter —, mais elle peut changer
// l'apparence de l'atelier tant que le projet est ouvert.

const SVG = "http://www.w3.org/2000/svg";

/** Les balises qu'un dessin garde. Les noms sont ceux que l'analyseur HTML rend, casse comprise. */
export const BALISES_PERMISES: ReadonlySet<string> = new Set([
  "svg", "g", "defs", "symbol", "use", "desc", "title", "style",
  "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan",
  "linearGradient", "radialGradient", "stop", "clipPath", "mask", "pattern", "marker",
  "filter", "feGaussianBlur", "feOffset", "feMerge", "feMergeNode", "feColorMatrix", "feFlood", "feComposite", "feBlend",
  "animate", "animateTransform", "animateMotion", "mpath", "set",
]);

/** Les balises d'animation : ce qu'elles animent se vérifie, puisqu'elles écrivent un attribut. */
const ANIMATIONS: ReadonlySet<string> = new Set(["animate", "animateTransform", "animateMotion", "set"]);

/** Un gestionnaire d'événement, ou une adresse : ce qu'aucune animation n'a le droit d'écrire. */
const CIBLE_REFUSEE = /^on|(^|:)href$/i;

/** Une `url()` qui désigne un fragment du dessin lui-même : un dégradé, un flou, une découpe. */
const URL_DU_DESSIN = /url\(\s*(["']?)#[^)"']*\1\s*\)/gi;

/**
 * Ce qui, dans une valeur lue comme du CSS, irait chercher hors du dessin.
 *
 * UN ÉCHAPPEMENT EST REFUSÉ AVEC LE RESTE : `u\72l(` se lit `url(` pour le navigateur et non pour
 * cette expression. Aucune valeur relevée sur les graveurs ne porte de barre oblique inverse.
 */
const HORS_DU_DESSIN = /url\s*\(|image-set|\\/i;
const sortDuDessin = (valeur: string): boolean => HORS_DU_DESSIN.test(valeur.replace(URL_DU_DESSIN, ""));

/** Un attribut qu'une balise permise garde : ni gestionnaire, ni adresse hors du dessin. */
function attributPermis(a: Attr): boolean {
  const nom = a.name.toLowerCase();
  // TOUT GESTIONNAIRE D'ÉVÉNEMENT S'ÉCRIT `on` SUIVI DE L'ÉVÉNEMENT : la règle est celle de la
  // plate-forme, et elle n'a pas à suivre la liste des événements.
  if (nom.startsWith("on")) return false;
  if (/(^|:)href$/.test(nom)) return a.value.trim().startsWith("#");
  return !sortDuDessin(a.value);
}

/** Une feuille de style gardée : des règles simples, sans `@`, sans adresse, sans échappement. */
const feuillePermise = (css: string): boolean => !css.includes("@") && !sortDuDessin(css);

function copier(source: Element, doc: Document, ecartes: Set<string>): Element | null {
  const nom = source.localName;
  if (source.namespaceURI !== SVG || !BALISES_PERMISES.has(nom)) { ecartes.add(`<${nom}>`); return null; }
  if (ANIMATIONS.has(nom) && CIBLE_REFUSEE.test((source.getAttribute("attributeName") ?? "").trim())) {
    ecartes.add(`<${nom}> sur ${source.getAttribute("attributeName")}`);
    return null;
  }
  if (nom === "style" && !feuillePermise(source.textContent ?? "")) { ecartes.add("<style>"); return null; }
  const copie = doc.createElementNS(SVG, nom);
  for (const a of Array.from(source.attributes)) {
    if (!attributPermis(a)) { ecartes.add(`${nom}@${a.name}`); continue; }
    // UN NOM QUE LA PAGE REFUSE EST ÉCARTÉ, et ne fait pas tomber le dessin : l'analyseur accepte des
    // noms d'attribut que `setAttribute` ne prend pas.
    try {
      if (a.namespaceURI) copie.setAttributeNS(a.namespaceURI, a.name, a.value);
      else copie.setAttribute(a.name, a.value);
    } catch { ecartes.add(`${nom}@${a.name}`); }
  }
  for (const enfant of Array.from(source.childNodes)) {
    if (enfant.nodeType === 3) copie.appendChild(doc.createTextNode(enfant.nodeValue ?? ""));
    else if (enfant.nodeType === 1) {
      const c = copier(enfant as Element, doc, ecartes);
      if (c) copie.appendChild(c);
    }
    // Un commentaire, une section CDATA, une instruction de traitement : rien de cela ne se dessine.
  }
  return copie;
}

/** Un dessin rendu sûr : ses racines `<svg>`, prêtes à poser, et ce qui en a été écarté. */
export interface DessinSur {
  racines: Element[];
  /** Les formes écartées, une fois chacune : `<script>`, `svg@onload`, `<set> sur href`. */
  ecartes: string[];
}

/**
 * Refait dans `doc` les dessins `<svg>` que `texte` porte à son premier niveau.
 *
 * PLUSIEURS RACINES SONT PERMISES : les nœuds VexFlow rendent leurs portées l'une après l'autre dans
 * le même texte. Ce qui n'est pas un `<svg>` au premier niveau est écarté avec ce qu'il contient.
 * Un texte que l'analyseur ne sait pas lire rend un dessin vide, et ne lève pas.
 */
export function dessinSur(texte: string, doc: Document = document): DessinSur {
  const ecartes = new Set<string>();
  const racines: Element[] = [];
  try {
    const lu = new DOMParser().parseFromString(texte, "text/html");
    for (const e of Array.from(lu.body?.children ?? [])) {
      if (e.namespaceURI === SVG && e.localName === "svg") {
        const c = copier(e, doc, ecartes);
        if (c) racines.push(c);
      } else ecartes.add(`<${e.localName}>`);
    }
    // CE QUE L'ANALYSEUR A RANGÉ DANS L'EN-TÊTE N'EST PAS UN DESSIN : un `<script>`, un `<style>` ou un
    // `<base>` écrits avant le premier `<svg>` y vont, et n'en sortent pas.
    for (const e of Array.from(lu.head?.children ?? [])) ecartes.add(`<${e.localName}>`);
  } catch (e) {
    // Un arbre trop profond pour la pile, un analyseur absent : rien ne se dessine, et cela se dit.
    ecartes.add(`dessin illisible (${(e as Error)?.message ?? e})`);
    racines.length = 0;
  }
  return { racines, ecartes: [...ecartes] };
}

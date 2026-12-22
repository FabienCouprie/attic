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
// UNE FEUILLE `<style>` NE S'APPLIQUE QU'À SON DESSIN (revue du 2026-12-22). Une feuille posée dans la
// page vaut pour toute la page : celle d'un dessin fabriqué pouvait masquer ou déguiser l'atelier tant
// que le projet restait ouvert, `* { display: none }` suffisait. Elle n'est gardée que si CHACUN de
// ses sélecteurs commence par l'identifiant d'une balise du dessin qui la contient, suivi d'un
// descendant : c'est la forme que Verovio écrit, et aucune règle de cette forme n'atteint ce qui est
// hors du dessin. L'identifiant ne doit pas être déjà porté par la page hors d'un dessin, sans quoi
// `<svg id="root">` rendrait à la feuille ce que le préfixe lui retire.
//
// CE QUE CE MODULE NE FAIT PAS. Il juge l'identifiant au moment de poser le dessin : une balise que
// l'atelier créerait plus tard sous ce même identifiant recevrait les règles de la feuille. Et un
// dessin règle toujours SES PROPRES formes, par ses attributs comme par sa feuille, leur place
// comprise : ce module ne borne pas l'endroit où un dessin se peint. La feuille ne peut toujours ni
// exécuter ni aller chercher quoi que ce soit — toute règle `@`, toute `url()` hors du dessin, tout
// échappement la font écarter.

const SVG = "http://www.w3.org/2000/svg";

/** L'attribut du cadre où un dessin est posé (`ui/DessinSur.tsx`) : ce qu'il contient est un dessin. */
export const ATTRIBUT_DU_CADRE = "data-dessin-sur";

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

/**
 * Les sélecteurs d'une feuille, un par un ; `null` si elle n'a pas la forme simple qui permet de les lire.
 *
 * LA FORME SIMPLE EST CELLE OÙ CETTE LECTURE ET CELLE DU NAVIGATEUR NE PEUVENT PAS DIFFÉRER : des
 * règles `sélecteurs { déclarations }` à la suite, sans chaîne, sans commentaire, sans règle imbriquée
 * et sans parenthèse dans un sélecteur. Une accolade dans une chaîne ou une virgule dans `:is(…)`
 * feraient lire ici un autre sélecteur que celui que le navigateur applique, et une règle imbriquée
 * remonte par `&` : la feuille qui en porte est écartée entière.
 */
function selecteursDe(css: string): string[] | null {
  if (/["']|\/\*/.test(css)) return null;
  const selecteurs: string[] = [];
  for (const regle of css.split("}")) {
    if (!regle.trim()) continue;
    const i = regle.indexOf("{");
    if (i < 0 || regle.includes("{", i + 1)) return null;
    const tete = regle.slice(0, i);
    if (/[()]/.test(tete)) return null;
    selecteurs.push(...tete.split(","));
  }
  return selecteurs;
}

/** Ce sélecteur ne désigne-t-il que `#id` ou ce qu'il contient ? `#id ~ p` et `#id + p` en sortent. */
function resteDans(selecteur: string, id: string): boolean {
  const s = selecteur.trim();
  if (!id || !s.startsWith(`#${id}`)) return false;
  const suite = s.slice(id.length + 1);
  return suite === "" || /^(\s+|\s*>\s*)[^\s>+~]/.test(suite);
}

/** Une balise de la page porte-t-elle déjà cet identifiant, hors d'un cadre où un dessin est posé ? */
function porteParLaPage(doc: Document, id: string): boolean {
  for (const e of Array.from(doc.querySelectorAll("[id]"))) {
    if (e.id === id && !e.closest(`[${ATTRIBUT_DU_CADRE}]`)) return true;
  }
  return false;
}

/** Une feuille dont chaque sélecteur reste dans le dessin : voir l'en-tête. `ids` sont ceux des balises qui la contiennent. */
function feuilleDuDessin(css: string, ids: readonly string[], doc: Document): boolean {
  const selecteurs = selecteursDe(css);
  if (!selecteurs) return false;
  const libres = ids.filter((id) => !porteParLaPage(doc, id));
  return selecteurs.every((s) => libres.some((id) => resteDans(s, id)));
}

function copier(source: Element, doc: Document, ecartes: Set<string>, ids: readonly string[] = []): Element | null {
  const nom = source.localName;
  if (source.namespaceURI !== SVG || !BALISES_PERMISES.has(nom)) { ecartes.add(`<${nom}>`); return null; }
  if (ANIMATIONS.has(nom) && CIBLE_REFUSEE.test((source.getAttribute("attributeName") ?? "").trim())) {
    ecartes.add(`<${nom}> sur ${source.getAttribute("attributeName")}`);
    return null;
  }
  if (nom === "style") {
    const css = source.textContent ?? "";
    if (!feuillePermise(css)) { ecartes.add("<style>"); return null; }
    if (!feuilleDuDessin(css, ids, doc)) { ecartes.add("<style> qui sort de son dessin"); return null; }
  }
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
  // L'IDENTIFIANT DE LA COPIE, et non celui du texte : c'est celui que la page portera.
  const idsDessous = copie.id ? [...ids, copie.id] : ids;
  for (const enfant of Array.from(source.childNodes)) {
    if (enfant.nodeType === 3) copie.appendChild(doc.createTextNode(enfant.nodeValue ?? ""));
    else if (enfant.nodeType === 1) {
      const c = copier(enfant as Element, doc, ecartes, idsDessous);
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

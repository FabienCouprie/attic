// ui/projet-lu.ts — Ce qu'un JSON lu porte d'un projet : rien s'il n'en est pas un, et sinon des nœuds et
// des câbles que l'atelier sait tenir.
//
// ═══ MESURÉ DANS ELECTRON 43 LE 2026-12-20, SUR UN PROFIL JETABLE ═══
//
// - UN JSON QUI N'EST PAS D'ATTIC S'OUVRAIT SANS UN MOT. « Importer un projet » sur un `package.json`
//   montrait un canevas vide titré « package.json » ; un nœud posé, et la sauvegarde automatique
//   réécrivait ce fichier 24 s plus tard. Cinq fichiers étrangers sur six y passaient : avec lui, des
//   réglages, un tableau, un nombre, le flux d'un autre logiciel.
// - UN SEUL CÂBLE SANS PORT, dans une séance à reprendre, vidait le canevas : la reprise levait, et seule
//   la console le disait. Un câble sans identifiant faisait tomber l'atelier entier. Sur 300 séances
//   abîmées au hasard, 33 canevas vides et 7 chutes.
// - UN NŒUD ABÎMÉ faisait refuser tout le projet, par un message du moteur : « Cannot read properties of
//   null (reading 'data') ».
//
// ═══ CE QUE CE MODULE FAIT ═══
//
// L'OUVERTURE ET LA REPRISE LISENT PAR LUI, pour ne plus différer. Ce qui n'a ni nœud ni outil d'Attic
// n'est pas un projet : il rend `null`, et l'appelant refuse le fichier avant d'avoir rien touché. Un
// nœud sans identifiant ou sans composant n'a rien à rendre : il est écarté, et nommé. Un câble à qui il
// manque un bout l'est aussi. Le reste se répare, position, réglages, identifiant d'un câble, taille.
//
// UN PROJET SAIN EN SORT INCHANGÉ, ses nœuds et ses câbles étant les objets mêmes qu'on a lus.

type Objet = Record<string, unknown>;
export interface NoeudLu extends Objet { id: string; data: Objet & { ficheId: string } }
export interface AreteLue extends Objet { id: string; source: string; target: string; sourceHandle: string; targetHandle: string }

export interface ProjetLu {
  nodes: NoeudLu[];
  edges: AreteLue[];
  metas: unknown[];
  /** La vue du projet, si elle se tient ; sans elle, l'atelier cadre. */
  viewport: { x: number; y: number; zoom: number } | null;
  /** Ce qui n'a pas pu être tenu, nommé pour le rapport. */
  ecartes: { noeuds: string[]; aretes: string[] };
}

const estObjet = (v: unknown): v is Objet => typeof v === "object" && v !== null && !Array.isArray(v);
const estTexte = (v: unknown): v is string => typeof v === "string" && v !== "";
const estNombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const liste = (v: unknown): unknown[] => Array.isArray(v) ? v : [];

/** Le nœud, réparé s'il le faut ; `null` s'il n'a pas d'identifiant ou pas de composant. */
function noeudLu(n: unknown): NoeudLu | null {
  if (!estObjet(n) || !estTexte(n.id) || !estObjet(n.data) || !estTexte(n.data.ficheId)) return null;
  let lu = n as NoeudLu;
  const p = n.position;
  if (!estObjet(p) || !estNombre(p.x) || !estNombre(p.y)) lu = { ...lu, position: { x: 0, y: 0 } };
  // UNE TAILLE QUI N'EN EST PAS UNE S'OUBLIE : la reprise pose alors celle du composant.
  for (const cote of ["width", "height"]) {
    if (lu[cote] !== undefined && !estNombre(lu[cote])) lu = { ...lu, [cote]: undefined };
  }
  const { parametres } = n.data;
  if (parametres !== undefined && !estObjet(parametres)) lu = { ...lu, data: { ...lu.data, parametres: {} } };
  return lu;
}

/** Le câble, son identifiant refait s'il le faut ; `null` s'il lui manque un bout. */
function areteLue(a: unknown, rang: number): AreteLue | null {
  if (!estObjet(a) || !estTexte(a.source) || !estTexte(a.target) || !estTexte(a.sourceHandle) || !estTexte(a.targetHandle)) return null;
  return estTexte(a.id) ? a as AreteLue : { ...a, id: `arete-relue-${rang + 1}` } as AreteLue;
}

/** Le nom d'un nœud ou d'un câble écarté : son identifiant s'il en a un, son composant, ou son rang. */
function nomEcarte(v: unknown, rang: number): string {
  const id = estObjet(v) && estTexte(v.id) ? v.id : `n° ${rang + 1}`;
  const fiche = estObjet(v) && estObjet(v.data) && estTexte(v.data.ficheId) ? ` (${v.data.ficheId})` : "";
  return `${id}${fiche}`;
}

function trier<T>(lus: unknown[], lire: (v: unknown, rang: number) => T | null): { gardes: T[]; ecartes: string[] } {
  const gardes: T[] = [], ecartes: string[] = [];
  lus.forEach((v, rang) => {
    const garde = lire(v, rang);
    if (garde) gardes.push(garde); else ecartes.push(nomEcarte(v, rang));
  });
  return { gardes, ecartes };
}

/**
 * Le projet que ce JSON porte, ou `null` s'il n'en porte pas.
 *
 * UN PROJET SE RECONNAÎT À SES NŒUDS, dont un au moins nomme son composant dans `data.ficheId` : d'autres
 * logiciels à nœuds écrivent aussi une liste `nodes`. Un projet vide se reconnaît à ses deux listes,
 * qu'Attic écrit toujours ensemble, et un fichier qui n'a plus que ses outils à eux, ce que l'ouverture
 * dit déjà par son propre message.
 */
export function projetLu(json: unknown): ProjetLu | null {
  if (!estObjet(json)) return null;
  const metas = liste(json.metas);
  const noeuds = trier(liste(json.nodes), noeudLu);
  const vide = Array.isArray(json.nodes) && json.nodes.length === 0 && Array.isArray(json.edges);
  const desOutilsSeuls = liste(json.nodes).length === 0 && metas.some((m) => estObjet(m) && Array.isArray(m.sousNoeuds));
  if (!noeuds.gardes.length && !vide && !desOutilsSeuls) return null;
  const aretes = trier(liste(json.edges), areteLue);
  const v = json.viewport;
  const viewport = estObjet(v) && estNombre(v.x) && estNombre(v.y) && estNombre(v.zoom) && v.zoom > 0
    ? v as { x: number; y: number; zoom: number } : null;
  return {
    nodes: noeuds.gardes, edges: aretes.gardes, metas, viewport,
    ecartes: { noeuds: noeuds.ecartes, aretes: aretes.ecartes },
  };
}

// core/meta.ts — Méta-composants (sous-graphes, spec §3.8).
// Logique pure (sans React ni DOM) : construction d'un méta-composant à partir
// d'une sélection, et aplatissement d'un graphe (expansion des méta-nœuds) avant
// exécution. Réutilise le moteur DAG existant sans le modifier.
import type { PortDef } from "./types";
import { CHAMPS_DE_SAISIE } from "./saisies";

export interface NoeudG {
  id: string;
  type?: string;
  position?: { x: number; y: number };
  width?: number;
  height?: number;
  selected?: boolean;
  data: { ficheId: string; parametres?: Record<string, unknown>; [k: string]: unknown };
}

export interface AreteG {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  [k: string]: unknown;
}

// Un port exposé pointe vers un port d'un nœud intérieur.
export interface PortInterne { noeudInterne: string; portIndex: number }

export interface MetaComposant {
  id: string;
  nom: string;
  nomEn?: string;
  /**
   * Ce que son auteur dit de ce méta-composant, quand il l'a écrit.
   *
   * SEUL UN MÉTA-COMPOSANT EN PORTE UNE. Les composants du catalogue ont un résumé et une notice
   * rédigés dans leur fiche, éprouvés par le contrat de notice ; un méta n'a que ce qu'on calcule
   * sur lui, « sous-graphe de cinq nœuds, deux entrées, une sortie », qui dit sa forme et jamais ce
   * qu'il fait. Celui qui le fabrique est le seul à le savoir, et c'est pourquoi il peut l'écrire.
   *
   * ELLE N'EST PAS TRADUITE, et ce n'est pas un oubli. C'est le texte de son auteur, pas une chaîne
   * de l'application : le rendre bilingue demanderait de le lui faire écrire deux fois, et une
   * traduction automatique mettrait dans sa bouche ce qu'il n'a pas dit. Le même texte paraît donc
   * dans les deux langues.
   */
  description?: string;
  entrees: PortDef[];
  sorties: PortDef[];
  mapEntrees: PortInterne[]; // parallèle à entrees
  mapSorties: PortInterne[]; // parallèle à sorties
  sousNoeuds: NoeudG[];
  sousAretes: AreteG[];
}

export interface DefPorts { entrees: PortDef[]; sorties: PortDef[] }

// Identifiants des nœuds-frontière (ports exposés visibles dans la vue interne).
export const ID_ENTREE_FRONTIERE = "__entree-frontiere";
export const ID_SORTIE_FRONTIERE = "__sortie-frontiere";
export function estFrontiere(ficheId: string): boolean {
  return ficheId === ID_ENTREE_FRONTIERE || ficheId === ID_SORTIE_FRONTIERE;
}

export function indexPort(handle: string | null | undefined, defaut = 0): number {
  if (!handle) return defaut;
  const n = parseInt(handle.split(":")[1]);
  return Number.isNaN(n) ? defaut : n;
}

/**
 * Ce qu'un nœud emporte dans le sous-graphe d'un méta : ce que la personne y a posé, et rien d'autre.
 *
 * LA LISTE VIENT DE `core/saisies.ts`, ET C'EST LA RÉPARATION. Elle était écrite ici à la main,
 * douze noms qui ne suivaient pas la table : elle gardait `imageNom` sans `imageFichier`. MESURÉ dans
 * l'application, une « Entrée image » groupée en outil puis dégroupée montrait encore le nom de son
 * image et passait en erreur au run. Treize saisies se perdaient ainsi : le fichier d'une image,
 * d'un SVG, d'un PDF et son nom, d'une réponse impulsionnelle et son nom, d'un patch Pure Data, le
 * chemin d'un son, les coupes d'un montage, le nom du fichier d'origine, le nom donné au nœud dans
 * les deux langues, et sa couleur.
 *
 * UNE ADRESSE `blob:` NE SUIT PAS, quel que soit son champ. La définition d'un méta n'est pas une
 * racine du registre de `ui/urls-medias.ts` : une adresse qui n'y vivrait plus serait révoquée sous
 * lui. Le fichier, lui, suit, et l'adresse se refait. Ni les gestionnaires, ni les résultats, ni
 * les statuts ne sont des saisies : ils restent dehors.
 */
export function nettoyerNoeud(n: NoeudG): NoeudG {
  const d = n.data as Record<string, unknown>;
  const data: NoeudG["data"] = { ficheId: d.ficheId as string, parametres: (d.parametres as Record<string, unknown>) ?? {} };
  for (const cle of CHAMPS_DE_SAISIE) {
    const v = d[cle];
    if (v === undefined || (typeof v === "string" && v.startsWith("blob:"))) continue;
    data[cle] = v;
  }
  return { id: n.id, type: n.type, position: n.position ?? { x: 0, y: 0 }, width: n.width, height: n.height, data };
}

// Construit un méta-composant à partir d'une sélection de nœuds, et renvoie le
// nouveau graphe principal (nœuds sélectionnés remplacés par le méta-nœud, arêtes
// externes recâblées). Les ports exposés sont les arêtes qui traversent la frontière.
export function creerMeta(
  metaId: string,
  metaNoeudId: string,
  nom: string,
  selection: Set<string>,
  noeuds: NoeudG[],
  aretes: AreteG[],
  getDef: (ficheId: string) => DefPorts | undefined,
  nouvelIdArete: () => string,
): { meta: MetaComposant; noeudMeta: NoeudG; nouveauxNoeuds: NoeudG[]; nouvellesAretes: AreteG[] } {
  const interne = noeuds.filter((n) => selection.has(n.id));
  const externe = noeuds.filter((n) => !selection.has(n.id));
  const ficheDe = (id: string) => noeuds.find((n) => n.id === id)?.data.ficheId ?? "";

  const entrees: PortDef[] = [];
  const sorties: PortDef[] = [];
  const mapEntrees: PortInterne[] = [];
  const mapSorties: PortInterne[] = [];
  const cleEntree = new Map<string, number>();
  const cleSortie = new Map<string, number>();
  const sousAretes: AreteG[] = [];
  const nouvellesAretes: AreteG[] = [];

  for (const a of aretes) {
    const sIn = selection.has(a.source);
    const tIn = selection.has(a.target);
    if (sIn && tIn) {
      sousAretes.push(a); // arête interne : part dans le sous-graphe
    } else if (!sIn && tIn) {
      // externe → entrée d'un nœud interne : port d'ENTRÉE exposé
      const ti = indexPort(a.targetHandle, 0);
      const cle = `${a.target}:${ti}`;
      let idx = cleEntree.get(cle);
      if (idx === undefined) {
        idx = entrees.length;
        cleEntree.set(cle, idx);
        const type = getDef(ficheDe(a.target))?.entrees[ti]?.type ?? "audio";
        entrees.push({ nom: `In ${idx + 1}`, type });
        mapEntrees.push({ noeudInterne: a.target, portIndex: ti });
      }
      nouvellesAretes.push({ ...a, id: nouvelIdArete(), target: metaNoeudId, targetHandle: `in:${idx}` });
    } else if (sIn && !tIn) {
      // sortie d'un nœud interne → externe : port de SORTIE exposé
      const si = indexPort(a.sourceHandle, 0);
      const cle = `${a.source}:${si}`;
      let idx = cleSortie.get(cle);
      if (idx === undefined) {
        idx = sorties.length;
        cleSortie.set(cle, idx);
        const type = getDef(ficheDe(a.source))?.sorties[si]?.type ?? "audio";
        sorties.push({ nom: `Out ${idx + 1}`, type });
        mapSorties.push({ noeudInterne: a.source, portIndex: si });
      }
      nouvellesAretes.push({ ...a, id: nouvelIdArete(), source: metaNoeudId, sourceHandle: `out:${idx}` });
    } else {
      nouvellesAretes.push(a); // entièrement externe : inchangée
    }
  }

  const meta: MetaComposant = {
    id: metaId,
    nom,
    entrees,
    sorties,
    mapEntrees,
    mapSorties,
    sousNoeuds: interne.map(nettoyerNoeud),
    sousAretes: sousAretes.map((a) => ({ ...a })),
  };

  // Position du méta-nœud : barycentre de la sélection.
  const cx = interne.reduce((s, n) => s + (n.position?.x ?? 0), 0) / Math.max(1, interne.length);
  const cy = interne.reduce((s, n) => s + (n.position?.y ?? 0), 0) / Math.max(1, interne.length);
  const noeudMeta: NoeudG = { id: metaNoeudId, type: "atelier", position: { x: cx, y: cy }, data: { ficheId: metaId, nom, parametres: {} } };

  const nouveauxNoeuds = [...externe, noeudMeta];
  return { meta, noeudMeta, nouveauxNoeuds, nouvellesAretes };
}

/**
 * Les méta-composants dont un graphe a besoin, emboîtements compris.
 *
 * POURQUOI CETTE FONCTION EXISTE, relevé par Fabien. L'enregistrement d'un projet y recopiait
 * TOUTE la bibliothèque de métas de la session, et non ceux que le graphe emploie. Tant que les
 * projets restaient sur la machine, cela ne se voyait pas ; le jour où un graphe est livré, il
 * emporte les composants personnels de qui l'a enregistré, et les pose dans la palette de qui
 * l'ouvre. Deux graphes d'exemple portaient ainsi deux métas qu'aucun de leurs nœuds n'employait.
 *
 * LA CLÔTURE EST TRANSITIVE, parce qu'un méta peut en contenir un autre. Ne garder que ceux que le
 * graphe nomme directement laisserait un méta imbriqué sans définition, et le projet rouvert aurait
 * un composant creux là où il y avait un sous-graphe.
 *
 * ELLE SUPPORTE LES CYCLES, un méta pouvant se contenir lui-même : `aplatirGraphe` le tolère par sa
 * garde de boucle, et cette fonction par l'ensemble de ce qu'elle a déjà vu.
 *
 * L'ORDRE DE LA BIBLIOTHÈQUE EST CONSERVÉ : deux enregistrements du même graphe doivent donner le
 * même fichier, sans quoi chaque sauvegarde ferait une différence dans le dépôt.
 */
export function metasEmployes(
  noeuds: readonly { data: { ficheId: string } }[],
  metas: readonly MetaComposant[],
): MetaComposant[] {
  const parId = new Map(metas.map((m) => [m.id, m]));
  const retenus = new Set<string>();
  const aVoir: string[] = [];

  const ajouter = (ficheId: string) => {
    if (!parId.has(ficheId) || retenus.has(ficheId)) return;
    retenus.add(ficheId);
    aVoir.push(ficheId);
  };

  for (const n of noeuds) ajouter(n.data?.ficheId);
  while (aVoir.length > 0) {
    const meta = parId.get(aVoir.pop()!)!;
    for (const sous of meta.sousNoeuds ?? []) ajouter(sous.data?.ficheId);
  }
  return metas.filter((m) => retenus.has(m.id));
}

// Aplatit un graphe : remplace chaque méta-nœud par ses nœuds/arêtes intérieurs
// (id préfixés par l'id du méta-nœud), et recâble les arêtes externes vers les
// ports intérieurs correspondants. Récursif : gère les méta-composants imbriqués.
export function aplatirGraphe(
  noeuds: NoeudG[],
  aretes: AreteG[],
  getMeta: (ficheId: string) => MetaComposant | undefined,
): { noeuds: NoeudG[]; aretes: AreteG[]; expansions: Map<string, string> } {
  // expansions : id de nœud interne aplati → id du méta-nœud d'origine (pour
  // remonter un résultat vers le méta-nœud affiché).
  const expansions = new Map<string, string>();
  let courantN = noeuds.map((n) => ({ ...n }));
  let courantE = aretes.map((a) => ({ ...a }));
  let encore = true;
  // LES OUTILS D'OÙ VIENT CHAQUE NŒUD DÉPLIÉ : posé dans lui-même, un outil ne s'y déplie pas une seconde fois, et reste. Une
  // garde de cent passages arrêtait le dépliage ; deux exemplaires doublaient à chacun, et « Lancer » figeait la page (seconde
  // revue du 2026-12-24). Un chemin ne passe donc qu'une fois par chaque outil, et la boucle finit d'elle-même.
  const venuDe = new Map<string, readonly string[]>();

  while (encore) {
    encore = false;
    const outN: NoeudG[] = [];
    const outE: AreteG[] = courantE.map((a) => ({ ...a }));
    for (const n of courantN) {
      const meta = getMeta(n.data.ficheId);
      const chemin = venuDe.get(n.id) ?? [];
      if (!meta || chemin.includes(meta.id)) { outN.push(n); continue; }
      encore = true;
      const prefixe = `${n.id}::`;
      const racine = expansions.get(n.id) ?? n.id;
      for (const sn of meta.sousNoeuds) {
        const nid = prefixe + sn.id;
        expansions.set(nid, racine);
        venuDe.set(nid, [...chemin, meta.id]);
        outN.push({ ...sn, id: nid });
      }
      for (const se of meta.sousAretes) {
        outE.push({ ...se, id: prefixe + se.id, source: prefixe + se.source, target: prefixe + se.target });
      }
      for (const e of outE) {
        if (e.target === n.id) {
          const m = meta.mapEntrees[indexPort(e.targetHandle, 0)];
          if (m) { e.target = prefixe + m.noeudInterne; e.targetHandle = `in:${m.portIndex}`; }
        }
        if (e.source === n.id) {
          const m = meta.mapSorties[indexPort(e.sourceHandle, 0)];
          if (m) { e.source = prefixe + m.noeudInterne; e.sourceHandle = `out:${m.portIndex}`; }
        }
      }
    }
    courantN = outN;
    courantE = outE;
  }

  return { noeuds: courantN, aretes: courantE, expansions };
}

// Synthétise les nœuds-frontière (et leurs arêtes vers les ports internes) pour
// l'édition de l'intérieur d'un méta : un nœud « ▸ entrée » / « sortie ◂ » par
// port exposé, relié au port interne correspondant.
export function frontieresPourEdition(meta: MetaComposant): { noeuds: NoeudG[]; aretes: AreteG[] } {
  const noeuds: NoeudG[] = [];
  const aretes: AreteG[] = [];
  // Placement relatif à la boîte englobante des nœuds internes : les frontières
  // se posent juste à gauche (entrées) et à droite (sorties) du contenu, pour
  // une vue interne compacte et lisible plutôt qu'étalée.
  const xs = meta.sousNoeuds.map((n) => n.position?.x ?? 0);
  const ys = meta.sousNoeuds.map((n) => n.position?.y ?? 0);
  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 0;
  const baseY = ys.length ? Math.min(...ys) : 0;
  meta.entrees.forEach((p, i) => {
    const m = meta.mapEntrees[i];
    if (!m?.noeudInterne) return;
    const id = `__fe-${i}`;
    noeuds.push({ id, type: "atelier", position: { x: minX - 200, y: baseY + i * 96 }, data: { ficheId: ID_ENTREE_FRONTIERE, parametres: {}, frontiereNom: p.nom } });
    aretes.push({ id: `__fe-e-${i}`, source: id, sourceHandle: "out:0", target: m.noeudInterne, targetHandle: `in:${m.portIndex}` });
  });
  meta.sorties.forEach((p, i) => {
    const m = meta.mapSorties[i];
    if (!m?.noeudInterne) return;
    const id = `__fs-${i}`;
    noeuds.push({ id, type: "atelier", position: { x: maxX + 240, y: baseY + i * 96 }, data: { ficheId: ID_SORTIE_FRONTIERE, parametres: {}, frontiereNom: p.nom } });
    aretes.push({ id: `__fs-e-${i}`, source: m.noeudInterne, sourceHandle: `out:${m.portIndex}`, target: id, targetHandle: "in:0" });
  });
  return { noeuds, aretes };
}

/** Ce qu'un outil exposait à l'ouverture : les câbles du dehors nomment ces ports par leur rang. */
export type PortsExposes = Pick<MetaComposant, "entrees" | "sorties" | "mapEntrees" | "mapSorties">;

/** Où mène un port fermé : nulle part. Un nœud sans nom, et non une place vide, qu'une version antérieure lirait mal. */
const NULLE_PART: PortInterne = { noeudInterne: "", portIndex: 0 };

// Reconstruit les ports exposés d'un méta à partir de son intérieur édité :
// chaque nœud-frontière relié à un port interne devient un port exposé (type
// hérité du port interne). Les nœuds réels et leurs arêtes forment le sous-graphe.
//
// CHAQUE PORT GARDE SON RANG, que nomment les câbles du dehors : « __fe-i » est au rang i, et une frontière ajoutée se range
// après ceux d'`avant`. Un port retiré, ou décâblé, laisse à sa place un port FERMÉ, qui ne se montre pas. Les suivants
// descendaient d'un rang, et le câble de l'un nourrissait l'autre sans que rien le dise (seconde revue du 2026-12-24).
export function redériverMeta(
  noeuds: NoeudG[],
  aretes: AreteG[],
  getDef: (ficheId: string) => DefPorts | undefined,
  avant: PortsExposes = { entrees: [], sorties: [], mapEntrees: [], mapSorties: [] },
): PortsExposes & { sousNoeuds: NoeudG[]; sousAretes: AreteG[] } {
  const reels = noeuds.filter((n) => !estFrontiere(n.data.ficheId));
  const idsReels = new Set(reels.map((n) => n.id));
  const ficheDe = (id: string) => noeuds.find((n) => n.id === id)?.data.ficheId ?? "";

  const exposer = (entree: boolean): { ports: PortDef[]; mene: PortInterne[] } => {
    const ouverts = avant[entree ? "entrees" : "sorties"], menait = avant[entree ? "mapEntrees" : "mapSorties"];
    const parRang = new Map<number, { nom: string; type: string; mene: PortInterne }>();
    const neufs: { y: number; nom: string; type: string; mene: PortInterne }[] = [];
    for (const f of noeuds) {
      if (f.data.ficheId !== (entree ? ID_ENTREE_FRONTIERE : ID_SORTIE_FRONTIERE)) continue;
      const e = aretes.find((a) => (entree ? a.source === f.id && idsReels.has(a.target) : a.target === f.id && idsReels.has(a.source)));
      if (!e) continue; // frontière non reliée → son port est fermé
      const noeudInterne = entree ? e.target : e.source;
      const portIndex = indexPort(entree ? e.targetHandle : e.sourceHandle, 0);
      const def = getDef(ficheDe(noeudInterne));
      const port = {
        nom: (f.data.frontiereNom as string) || "", type: (entree ? def?.entrees : def?.sorties)?.[portIndex]?.type ?? "audio",
        mene: { noeudInterne, portIndex },
      };
      const rang = /^__f[es]-(\d+)$/.exec(f.id);
      if (rang) parRang.set(parseInt(rang[1]), port); else neufs.push({ ...port, y: f.position?.y ?? 0 });
    }
    // UNE FRONTIÈRE AJOUTÉE QUE CTRL+Z RAPPORTE D'UNE VISITE PRÉCÉDENTE retrouve son rang par ce qu'elle nourrit : l'outil,
    // rouvert depuis, la montrait sous « __fe-i ».
    for (const { y: _, ...port } of neufs.sort((a, b) => a.y - b.y)) {
      const connu = menait.findIndex((m, r) => !parRang.has(r)
        && m.noeudInterne === port.mene.noeudInterne && m.portIndex === port.mene.portIndex);
      parRang.set(connu >= 0 ? connu : Math.max(ouverts.length, ...[...parRang.keys()].map((r) => r + 1)), port);
    }
    const ports: PortDef[] = [], mene: PortInterne[] = [];
    for (let r = 0; r < Math.max(ouverts.length, ...[...parRang.keys()].map((k) => k + 1)); r++) {
      const p = parRang.get(r);
      ports.push(p ? { nom: p.nom || `${entree ? "In" : "Out"} ${r + 1}`, type: p.type }
        : { ...(ouverts[r] ?? { nom: "", type: "audio" }), requis: false, ferme: true });
      mene.push(p?.mene ?? NULLE_PART);
    }
    return { ports, mene };
  };

  const e = exposer(true), s = exposer(false);
  return {
    entrees: e.ports, mapEntrees: e.mene, sorties: s.ports, mapSorties: s.mene,
    sousNoeuds: reels.map(nettoyerNoeud),
    sousAretes: aretes.filter((a) => idsReels.has(a.source) && idsReels.has(a.target)).map((a) => ({ ...a })),
  };
}

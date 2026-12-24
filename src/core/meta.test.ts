import { describe, it, expect } from "vitest";
import { creerMeta, aplatirGraphe, frontieresPourEdition, metasEmployes, nettoyerNoeud, redériverMeta,
  ID_ENTREE_FRONTIERE, ID_SORTIE_FRONTIERE,
  type NoeudG, type AreteG, type DefPorts, type MetaComposant } from "./meta";
import { CHAMPS_DE_SAISIE } from "./saisies";

const DEFS: Record<string, DefPorts> = {
  "entree-audio": { entrees: [], sorties: [{ nom: "Audio", type: "audio" }] },
  effet: { entrees: [{ nom: "Audio", type: "audio" }], sorties: [{ nom: "Audio", type: "audio" }] },
  sortie: { entrees: [{ nom: "Audio", type: "audio" }], sorties: [] },
  // Nœud à sortie de contrôle (ex. « Extraire durée » → tempo/durée).
  "extraire-duree": { entrees: [{ nom: "Audio", type: "audio" }], sorties: [{ nom: "Audio", type: "audio" }, { nom: "Durée", type: "controle" }] },
};
const getDef = (id: string) => DEFS[id];
const getMetaFrom = (m: any) => (id: string) => (id === m.id ? m : undefined);

describe("méta-composants", () => {
  const noeuds: NoeudG[] = [
    { id: "A", data: { ficheId: "entree-audio" } },
    { id: "B", data: { ficheId: "effet", parametres: { Gain: 5 } } },
    { id: "C", data: { ficheId: "sortie" } },
  ];
  const aretes: AreteG[] = [
    { id: "e1", source: "A", target: "B", sourceHandle: "out:0", targetHandle: "in:0" },
    { id: "e2", source: "B", target: "C", sourceHandle: "out:0", targetHandle: "in:0" },
  ];

  it("expose les ports frontière et recâble le graphe", () => {
    let c = 0;
    const { meta, nouveauxNoeuds, nouvellesAretes } = creerMeta(
      "meta-1", "m1", "Groupe", new Set(["B"]), noeuds, aretes, getDef, () => `ne${c++}`,
    );
    expect(meta.entrees).toEqual([{ nom: "In 1", type: "audio" }]);
    expect(meta.sorties).toEqual([{ nom: "Out 1", type: "audio" }]);
    expect(meta.mapEntrees).toEqual([{ noeudInterne: "B", portIndex: 0 }]);
    expect(meta.mapSorties).toEqual([{ noeudInterne: "B", portIndex: 0 }]);
    expect(meta.sousNoeuds.map((n) => n.id)).toEqual(["B"]);
    expect(meta.sousNoeuds[0].data.parametres).toEqual({ Gain: 5 });
    // graphe principal : A, C, m1 ; arêtes recâblées vers le méta-nœud
    expect(nouveauxNoeuds.map((n) => n.id).sort()).toEqual(["A", "C", "m1"]);
    const versMeta = nouvellesAretes.find((a) => a.target === "m1");
    const depuisMeta = nouvellesAretes.find((a) => a.source === "m1");
    expect(versMeta?.source).toBe("A");
    expect(versMeta?.targetHandle).toBe("in:0");
    expect(depuisMeta?.target).toBe("C");
    expect(depuisMeta?.sourceHandle).toBe("out:0");
  });

  it("aplatit le graphe en restaurant la topologie interne", () => {
    let c = 0;
    const { meta, nouveauxNoeuds, nouvellesAretes } = creerMeta(
      "meta-1", "m1", "Groupe", new Set(["B"]), noeuds, aretes, getDef, () => `ne${c++}`,
    );
    const { noeuds: fN, aretes: fE } = aplatirGraphe(nouveauxNoeuds, nouvellesAretes, getMetaFrom(meta));
    // B réapparaît sous l'id préfixé, avec ses paramètres
    const b = fN.find((n) => n.id === "m1::B");
    expect(b?.data.parametres).toEqual({ Gain: 5 });
    expect(fN.map((n) => n.id).sort()).toEqual(["A", "C", "m1::B"]);
    // topologie A -> m1::B -> C restaurée
    expect(fE.some((a) => a.source === "A" && a.target === "m1::B")).toBe(true);
    expect(fE.some((a) => a.source === "m1::B" && a.target === "C")).toBe(true);
    // plus aucun méta-nœud dans le graphe aplati
    expect(fN.some((n) => n.data.ficheId === "meta-1")).toBe(false);
  });

  it("survit à un aller-retour JSON (persistance export/import)", () => {
    let c = 0;
    const { meta, nouveauxNoeuds, nouvellesAretes } = creerMeta(
      "meta-3", "m3", "Persist", new Set(["B"]), noeuds, aretes, getDef, () => `ne${c++}`);
    // Simule export → JSON → import
    const copie = JSON.parse(JSON.stringify(meta)) as typeof meta;
    const { noeuds: fN, aretes: fE } = aplatirGraphe(nouveauxNoeuds, nouvellesAretes, (id) => (id === copie.id ? copie : undefined));
    expect(fN.find((n) => n.id === "m3::B")?.data.parametres).toEqual({ Gain: 5 });
    expect(fE.some((a) => a.source === "A" && a.target === "m3::B")).toBe(true);
    expect(fE.some((a) => a.source === "m3::B" && a.target === "C")).toBe(true);
  });

  // Deux exemplaires de lui-même doublaient à chaque passage : la garde de cent n'arrivait jamais, la mémoire si.
  it("UN OUTIL POSÉ DANS LUI-MÊME NE S'Y DÉPLIE QU'UNE FOIS, deux exemplaires compris, et le dit en restant", () => {
    const soi = { id: "meta-soi", nom: "Soi", entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousAretes: [],
      sousNoeuds: [{ id: "g", data: { ficheId: "effet" } }, ...["x", "y"].map((id) => ({ id, data: { ficheId: "meta-soi" } }))] };
    const { noeuds: plats } = aplatirGraphe([{ id: "m", data: { ficheId: "meta-soi" } }], [], getMetaFrom(soi));
    expect(plats.map((n) => n.id)).toEqual(["m::g", "m::x", "m::y"]);
  });

  it("DEUX OUTILS QUI SE CONTIENNENT L'UN L'AUTRE S'ARRÊTENT DE MÊME, et un outil posé deux fois côte à côte se déplie deux fois", () => {
    const outil = (id: string, ...dedans: string[]) => ({ id, nom: id, entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousAretes: [],
      sousNoeuds: dedans.map((ficheId, i) => ({ id: `n${i}`, data: { ficheId } })) });
    const metas = [outil("meta-a", "effet", "meta-b"), outil("meta-b", "effet", "meta-a")];
    const { noeuds: plats } = aplatirGraphe(["p", "q"].map((id) => ({ id, data: { ficheId: "meta-a" } })), [], (id) => metas.find((m) => m.id === id));
    expect(plats.map((n) => `${n.id} ${n.data.ficheId}`)).toEqual([
      "p::n0 effet", "p::n1::n0 effet", "p::n1::n1 meta-a", "q::n0 effet", "q::n1::n0 effet", "q::n1::n1 meta-a",
    ]);
  });

  it("mutualise une sortie interne qui alimente plusieurs cibles externes", () => {
    const n2: NoeudG[] = [
      { id: "B", data: { ficheId: "effet" } },
      { id: "C", data: { ficheId: "sortie" } },
      { id: "D", data: { ficheId: "sortie" } },
    ];
    const a2: AreteG[] = [
      { id: "e1", source: "B", target: "C", sourceHandle: "out:0", targetHandle: "in:0" },
      { id: "e2", source: "B", target: "D", sourceHandle: "out:0", targetHandle: "in:0" },
    ];
    let c = 0;
    const { meta, nouvellesAretes } = creerMeta("meta-2", "m2", "G", new Set(["B"]), n2, a2, getDef, () => `ne${c++}`);
    expect(meta.sorties).toHaveLength(1); // une seule sortie exposée
    expect(nouvellesAretes.filter((a) => a.source === "m2")).toHaveLength(2); // vers C et D
  });

  it("édition des ports : synthèse des frontières puis re-dérivation à l'identique", () => {
    let c = 0;
    const { meta } = creerMeta("meta-4", "m4", "Edit", new Set(["B"]), noeuds, aretes, getDef, () => `ne${c++}`);
    const fr = frontieresPourEdition(meta);
    const noeudsInt = [...meta.sousNoeuds, ...fr.noeuds];
    const aretesInt = [...meta.sousAretes, ...fr.aretes];
    const r = redériverMeta(noeudsInt, aretesInt, getDef);
    expect(r.entrees).toEqual(meta.entrees);
    expect(r.sorties).toEqual(meta.sorties);
    expect(r.mapEntrees).toEqual(meta.mapEntrees);
    expect(r.mapSorties).toEqual(meta.mapSorties);
    expect(r.sousNoeuds.map((n) => n.id)).toEqual(["B"]);
  });

  it("édition des ports : ajouter une sortie exposée depuis l'intérieur", () => {
    const inner: NoeudG[] = [
      { id: "B", position: { x: 0, y: 0 }, data: { ficheId: "effet" } },
      { id: "C", position: { x: 200, y: 0 }, data: { ficheId: "effet" } },
      { id: "__fe-0", position: { x: -200, y: 0 }, data: { ficheId: ID_ENTREE_FRONTIERE, frontiereNom: "In 1" } },
      { id: "__fs-0", position: { x: 400, y: 0 }, data: { ficheId: ID_SORTIE_FRONTIERE, frontiereNom: "Sortie audio" } },
    ];
    const aretesInt: AreteG[] = [
      { id: "a1", source: "__fe-0", sourceHandle: "out:0", target: "B", targetHandle: "in:0" },
      { id: "a2", source: "B", sourceHandle: "out:0", target: "C", targetHandle: "in:0" },
      { id: "a3", source: "C", sourceHandle: "out:0", target: "__fs-0", targetHandle: "in:0" },
    ];
    const r = redériverMeta(inner, aretesInt, getDef);
    expect(r.entrees).toEqual([{ nom: "In 1", type: "audio" }]);
    expect(r.sorties).toEqual([{ nom: "Sortie audio", type: "audio" }]);
    expect(r.mapEntrees).toEqual([{ noeudInterne: "B", portIndex: 0 }]);
    expect(r.mapSorties).toEqual([{ noeudInterne: "C", portIndex: 0 }]);
    expect(r.sousNoeuds.map((n) => n.id).sort()).toEqual(["B", "C"]);
    expect(r.sousAretes.map((a) => a.id)).toEqual(["a2"]); // seule l'arête interne B->C
  });

  it("robuste à l'ajout d'un port de sortie de contrôle (ex. tempo/durée) + stabilité des paramètres internes", () => {
    const inner: NoeudG[] = [
      { id: "E", position: { x: 0, y: 0 }, data: { ficheId: "extraire-duree", parametres: { Facteur: 2 } } },
      { id: "__fe-0", position: { x: -200, y: 0 }, data: { ficheId: ID_ENTREE_FRONTIERE, frontiereNom: "Audio" } },
      { id: "__fs-0", position: { x: 400, y: 0 }, data: { ficheId: ID_SORTIE_FRONTIERE, frontiereNom: "Audio" } },
      // sortie de contrôle ajoutée à la main (id non préfixé → placée après)
      { id: "noeud-9", position: { x: 400, y: 200 }, data: { ficheId: ID_SORTIE_FRONTIERE, frontiereNom: "Durée" } },
    ];
    const aretesInt: AreteG[] = [
      { id: "a1", source: "__fe-0", sourceHandle: "out:0", target: "E", targetHandle: "in:0" },
      { id: "a2", source: "E", sourceHandle: "out:0", target: "__fs-0", targetHandle: "in:0" }, // audio (out 0)
      { id: "a3", source: "E", sourceHandle: "out:1", target: "noeud-9", targetHandle: "in:0" }, // contrôle (out 1)
    ];
    const r = redériverMeta(inner, aretesInt, getDef);
    // Paramètre interne préservé à travers la re-dérivation (ouvrir → sauvegarder).
    expect(r.sousNoeuds.find((n) => n.id === "E")?.data.parametres).toEqual({ Facteur: 2 });
    // La sortie audio pré-existante garde l'index 0 ; la nouvelle sortie CONTRÔLE
    // est ajoutée à l'index 1 avec le bon type (hérité du port interne).
    expect(r.sorties).toEqual([{ nom: "Audio", type: "audio" }, { nom: "Durée", type: "controle" }]);
    expect(r.mapSorties).toEqual([{ noeudInterne: "E", portIndex: 0 }, { noeudInterne: "E", portIndex: 1 }]);
    // Le nouveau port de contrôle s'aplatit correctement vers la sortie interne.
    const metaFictif: any = { id: "mx", nom: "mx", entrees: r.entrees, sorties: r.sorties, mapEntrees: r.mapEntrees, mapSorties: r.mapSorties, sousNoeuds: r.sousNoeuds, sousAretes: r.sousAretes };
    const g = { noeuds: [{ id: "N", position: { x: 0, y: 0 }, data: { ficheId: "mx" } }], aretes: [] as AreteG[] };
    const flat = aplatirGraphe(g.noeuds, g.aretes, getMetaFrom(metaFictif));
    expect(flat.noeuds.find((n) => n.id === "N::E")?.data.parametres).toEqual({ Facteur: 2 });
  });
});

// CE QUI A FAIT ÉCRIRE CETTE PARTIE, relevé par Fabien. L'enregistrement d'un projet y recopiait
// TOUTE la bibliothèque de métas de la session. Deux graphes d'exemple portaient ainsi deux métas
// qu'aucun de leurs nœuds n'employait, et un graphe livré aurait posé les composants personnels de
// qui l'avait enregistré dans la palette de qui l'ouvre.
describe("les métas qu'un graphe emploie", () => {
  const meta = (id: string, sous: string[] = []): MetaComposant => ({
    id, nom: id, entrees: [], sorties: [], mapEntrees: [], mapSorties: [],
    sousNoeuds: sous.map((f, i) => ({ id: `${id}-s${i}`, data: { ficheId: f } })),
    sousAretes: [],
  });
  const noeud = (ficheId: string) => ({ id: `n-${ficheId}`, data: { ficheId } });

  it("UN GRAPHE SANS MÉTA N'EN EMPORTE AUCUN, si garnie que soit la bibliothèque", () => {
    const bib = [meta("meta-a"), meta("meta-b")];
    expect(metasEmployes([noeud("oscillateur"), noeud("melangeur")], bib)).toEqual([]);
  });

  it("IL N'EMPORTE QUE CEUX QU'IL NOMME, et non ceux d'à côté", () => {
    const bib = [meta("meta-a"), meta("meta-b"), meta("meta-c")];
    const pris = metasEmployes([noeud("oscillateur"), noeud("meta-b")], bib);
    expect(pris.map((m) => m.id)).toEqual(["meta-b"]);
  });

  it("LA CLÔTURE EST TRANSITIVE : un méta imbriqué suit celui qui le contient", () => {
    // Sans cela, le projet rouvert aurait un composant creux là où il y avait un sous-graphe.
    const bib = [meta("meta-a", ["meta-b"]), meta("meta-b", ["meta-c"]), meta("meta-c"), meta("meta-seul")];
    const pris = metasEmployes([noeud("meta-a")], bib);
    expect(pris.map((m) => m.id)).toEqual(["meta-a", "meta-b", "meta-c"]);
  });

  it("UN MÉTA QUI SE CONTIENT LUI-MÊME NE BOUCLE PAS", () => {
    const bib = [meta("meta-cycle", ["meta-cycle"])];
    expect(metasEmployes([noeud("meta-cycle")], bib).map((m) => m.id)).toEqual(["meta-cycle"]);
  });

  it("deux métas qui se contiennent l'un l'autre ne bouclent pas non plus", () => {
    const bib = [meta("meta-a", ["meta-b"]), meta("meta-b", ["meta-a"])];
    expect(metasEmployes([noeud("meta-a")], bib).map((m) => m.id)).toEqual(["meta-a", "meta-b"]);
  });

  it("L'ORDRE DE LA BIBLIOTHÈQUE EST CONSERVÉ, sans quoi chaque sauvegarde ferait une différence", () => {
    const bib = [meta("meta-a"), meta("meta-b"), meta("meta-c")];
    const pris = metasEmployes([noeud("meta-c"), noeud("meta-a")], bib);
    expect(pris.map((m) => m.id)).toEqual(["meta-a", "meta-c"]);
  });

  it("un nœud qui nomme un méta inconnu est ignoré plutôt que de faire échouer l'enregistrement", () => {
    expect(metasEmployes([noeud("meta-disparu")], [meta("meta-a")])).toEqual([]);
  });
});

// CE QU'UN NŒUD EMPORTE DANS UN MÉTA. La liste était écrite à la main dans `nettoyerNoeud`, et elle
// gardait `imageNom` sans `imageFichier` : MESURÉ dans l'application, une « Entrée image » groupée
// en outil puis dégroupée montrait encore le nom de son image, et passait en erreur au run. La liste
// vient désormais de `core/saisies.ts`, et ce cas la parcourt telle que la table la déclare : un
// genre de saisie ajouté demain y est éprouvé sans qu'on y pense.
describe("ce qu'un nœud emporte dans un méta-composant", () => {
  it("TOUTE SAISIE QUE LA TABLE DÉCLARE suit le nœud, fichier compris", () => {
    const data: Record<string, unknown> = { ficheId: "entree-image", parametres: { Chemin: "x.png" } };
    for (const champ of CHAMPS_DE_SAISIE) if (!(champ in data)) data[champ] = { marque: champ };
    const garde = nettoyerNoeud({ id: "n", data } as NoeudG).data as Record<string, unknown>;
    const perdus = [...CHAMPS_DE_SAISIE].filter((champ) => garde[champ] !== data[champ]);
    expect(perdus, "des saisies que le méta perd").toEqual([]);
  });

  it("UNE ADRESSE `blob:` NE SUIT PAS, quel que soit son champ : la définition d'un méta ne la tient pas", () => {
    const garde = nettoyerNoeud({ id: "n", data: {
      ficheId: "entree-audio", audioFichier: { marque: "fichier" }, audioUrl: "blob:http://local/son",
      enregistrementUrl: "blob:http://local/prise", nom: "Mon son",
    } } as NoeudG).data as Record<string, unknown>;
    expect(garde).toMatchObject({ audioFichier: { marque: "fichier" }, nom: "Mon son" });
    expect("audioUrl" in garde).toBe(false);
    expect("enregistrementUrl" in garde).toBe(false);
  });

  it("NI UN GESTIONNAIRE, NI UN RÉSULTAT, NI UN STATUT : ce qui n'est pas une saisie reste dehors", () => {
    const garde = nettoyerNoeud({ id: "n", data: {
      ficheId: "effet", parametres: { Gain: 5 }, onReset: () => {}, statut: "termine",
      audioResultatUrl: "blob:http://local/rendu", _affichage: { url: "blob:http://local/film" },
    } } as NoeudG).data;
    expect(garde).toEqual({ ficheId: "effet", parametres: { Gain: 5 } });
  });
});

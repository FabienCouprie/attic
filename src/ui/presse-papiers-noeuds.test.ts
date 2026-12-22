// ui/presse-papiers-noeuds.test.ts — Ce qu'une copie de nœuds écrit, et ce qu'un collage accepte.
//
// Le presse-papiers est désormais celui du système (mesuré le 2026-10-29 : il ne l'était pas). Deux
// choses s'y jouent, et ces cas les tiennent : un texte copié ailleurs ne devient jamais un nœud, et
// ce qui ne traverse pas un JSON — fichiers, tampons, adresses `blob:` — n'y entre pas.
import { describe, expect, it } from "vitest";

import { CHAMPS_COPIABLES, CHAMPS_MEDIA_LOCAL, CHAMPS_RESULTAT, CHAMPS_UTILISATEUR } from "../core/classes-de-champs";
import { CHAMPS_DE_STRUCTURE, CHAMPS_ENREGISTRES } from "../core/saisies";
import {
  FORMAT_PRESSE_PAPIERS, VERSION_PRESSE_PAPIERS, dataDuNoeudColle, lireCopie, serialiserCopie, trierCollage,
  type ElementCopie,
} from "./presse-papiers-noeuds";

const element = (sur: Partial<ElementCopie> = {}): ElementCopie => ({
  ficheId: "oscillateur", parametres: { Fréquence: 440 }, width: 230, height: 200, data: { nom: "La" }, dx: 0, dy: 0, ...sur,
});

describe("le presse-papiers de nœuds", () => {
  it("SE RELIT TEL QU'IL A ÉTÉ ÉCRIT, jeton et coupe compris", () => {
    const texte = serialiserCopie({ jeton: "j1", coupe: true, elements: [element({ dx: 40 })] });
    expect(lireCopie(texte)).toEqual({ jeton: "j1", coupe: true, elements: [element({ dx: 40 })] });
  });

  it("UN TEXTE QUELCONQUE NE DEVIENT PAS UN NŒUD", () => {
    expect(lireCopie("Bonjour")).toBeNull();
    expect(lireCopie("{\"nodes\":[]}"), "même un JSON d'Attic qui n'est pas une copie").toBeNull();
    expect(lireCopie(""), "ni un presse-papiers vide").toBeNull();
    expect(lireCopie(null)).toBeNull();
  });

  it("une autre version du format n'est pas lue", () => {
    expect(lireCopie(JSON.stringify({ format: FORMAT_PRESSE_PAPIERS, version: 99, jeton: "j", elements: [] }))).toBeNull();
  });

  it("CE QUI NE TRAVERSE PAS UN JSON N'Y ENTRE PAS : fichier, tampon, adresse blob", () => {
    const fichier = new File(["x"], "son.wav");
    const texte = serialiserCopie({ jeton: "j", coupe: true, elements: [element({
      data: { audioFichier: fichier, audioUrl: "blob:file:///abc", audioChemin: "E:/son.wav", tampon: new Float32Array(4) },
    })] });
    const data = lireCopie(texte)!.elements[0].data;
    expect(data, "le chemin passe, et lui seul").toEqual({ audioChemin: "E:/son.wav" });
  });

  it("un élément sans fiche est écarté plutôt que posé sous un identifiant vide", () => {
    const brut = JSON.parse(serialiserCopie({ jeton: "j", coupe: false, elements: [element()] }));
    brut.elements.push({ parametres: {} });
    expect(lireCopie(JSON.stringify(brut))!.elements).toHaveLength(1);
  });

  // LE DÉFAUT DU 2026-10-31 : le tri ne demandait qu'au registre, où une note et un cadre n'ont pas
  // de fiche. Ils étaient refusés comme inconnus, et une coupe les effaçait.
  it("UNE NOTE ET UN CADRE SE COLLENT sans fiche au registre, et seul l'inconnu est refusé", () => {
    const registre = new Set(["oscillateur"]);
    const { posables, inconnus } = trierCollage(
      [element({ ficheId: "comment" }), element({ ficheId: "frame" }), element(), element({ ficheId: "disparu" })],
      (id) => registre.has(id),
    );
    expect(posables.map((e) => e.ficheId)).toEqual(["comment", "frame", "oscillateur"]);
    expect(inconnus).toEqual(["disparu"]);
  });
});

// ═══ UN TEXTE LU NE POSE QUE DES SAISIES, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// Le presse-papiers du système s'écrit depuis n'importe quel programme. `data` y était lu tel quel,
// et étalé sur le nœud APRÈS la fiche et les réglages de l'élément : un texte fabriqué posait des
// champs de résultat, et une autre fiche que celle que le tri avait jugée.
describe("ce qu'un texte lu a le droit de poser", () => {
  const fabrique = (elements: unknown[]) => JSON.stringify({
    format: FORMAT_PRESSE_PAPIERS, version: VERSION_PRESSE_PAPIERS, jeton: "ailleurs", elements,
  });

  it("LES CHAMPS QU'UNE EXÉCUTION DÉPOSE NE SE COLLENT PAS : ni message, ni dessin, ni adresse de son", () => {
    const resultats = Object.fromEntries([...CHAMPS_RESULTAT].map((c) => [c, "fabriqué"]));
    const lu = lireCopie(fabrique([{ ficheId: "comment", data: { ...resultats, message: "Terminé", nom: "Note" } }]))!;
    expect(lu.elements[0].data, "seule la saisie passe").toEqual({ nom: "Note" });
  });

  it("NI LA STRUCTURE D'UN GRAPHE : un nœud collé n'arrive dans aucune bulle, et n'a été demandé par personne", () => {
    const structure = Object.fromEntries(Object.keys(CHAMPS_DE_STRUCTURE).map((c) => [c, "fabriqué"]));
    expect(Object.keys(structure).length, "aucun champ de structure : le cas ne prouverait rien").toBeGreaterThan(0);
    expect(lireCopie(fabrique([{ ficheId: "oscillateur", data: structure }]))!.elements[0].data).toEqual({});
  });

  it("`data` NE PORTE NI FICHE NI RÉGLAGES : ceux de l'élément sont les seuls", () => {
    const lu = lireCopie(fabrique([{
      ficheId: "comment", parametres: { Texte: "a" },
      data: { ficheId: "fiche-inconnue", parametres: "x", nom: "Note" },
    }]))!;
    expect(lu.elements[0]).toMatchObject({ ficheId: "comment", parametres: { Texte: "a" }, data: { nom: "Note" } });
  });

  it.each([["un texte", "x"], ["une liste", [1, 2]], ["un nombre", 3], ["rien", null]])(
    "DES RÉGLAGES QUI NE SONT PAS UN OBJET (%s) S'OUBLIENT", (_nom, parametres) => {
      expect(lireCopie(fabrique([{ ficheId: "oscillateur", parametres }]))!.elements[0].parametres).toEqual({});
    });

  it("UN `data` QUI N'EST PAS UN OBJET S'OUBLIE, une liste comprise", () => {
    for (const data of ["x", [{ nom: "a" }], 3, null]) {
      expect(lireCopie(fabrique([{ ficheId: "oscillateur", data }]))!.elements[0].data, JSON.stringify(data)).toEqual({});
    }
  });

  it("LA FICHE QUE LE TRI A JUGÉE EST CELLE QUI SE POSE, même devant un `data` qui en nomme une autre", () => {
    // `dataDuNoeudColle` sert aussi la copie gardée par la fenêtre, que `lireCopie` ne relit pas.
    const pose = dataDuNoeudColle({
      ficheId: "comment", parametres: { Texte: "a" }, width: 230, height: 200, dx: 0, dy: 0,
      data: { ficheId: "fiche-inconnue", parametres: { Texte: "b" }, nom: "Note" },
    });
    expect(pose).toEqual({ ficheId: "comment", parametres: { Texte: "a" }, nom: "Note" });
  });

  it("LE NŒUD COLLÉ A SES RÉGLAGES À LUI : les changer ne touche pas la copie", () => {
    const element: ElementCopie = { ficheId: "oscillateur", parametres: { Fréquence: 440 }, width: 230, height: 200, data: {}, dx: 0, dy: 0 };
    const pose = dataDuNoeudColle(element);
    (pose.parametres as Record<string, number>).Fréquence = 880;
    expect(element.parametres.Fréquence).toBe(440);
  });

  // CE QUI REND LE FILTRE SANS PERTE, et qui se casserait le jour où un genre de saisie léger serait
  // déclaré sans être conservé : sa valeur suivrait une copie dans la fenêtre, et pas dans l'autre.
  it("UNE COPIE FAITE ICI N'Y PERD RIEN : toute saisie qui n'est pas un média est conservée", () => {
    const perdus = [...CHAMPS_COPIABLES].filter((c) => !CHAMPS_ENREGISTRES.has(c));
    expect(perdus, "une saisie copiable que le collage d'une autre fenêtre perdrait").toEqual([]);
    const nonConserves = [...CHAMPS_UTILISATEUR].filter((c) => !CHAMPS_ENREGISTRES.has(c));
    expect(nonConserves.filter((c) => !CHAMPS_MEDIA_LOCAL.has(c)), "seul un média a des champs non conservés").toEqual([]);
  });

  it("ET ELLE SE RELIT ENTIÈRE, champ par champ, fiche et réglages rendus par l'élément", () => {
    const data = Object.fromEntries([...CHAMPS_COPIABLES].map((c) => [c, c === "parametres" ? { Fréquence: 440 } : `valeur de ${c}`]));
    data.ficheId = "oscillateur";
    const element: ElementCopie = { ficheId: "oscillateur", parametres: { Fréquence: 440 }, width: 230, height: 200, data, dx: 0, dy: 0 };
    const lu = lireCopie(serialiserCopie({ jeton: "j", coupe: false, elements: [element] }))!.elements[0];
    expect(dataDuNoeudColle(lu)).toEqual(data);
  });
});

// ui/sauvegarde-auto.test.ts — Quand la sauvegarde automatique écrit, et quand non.
//
// Elle existait déjà, mais ne se déclenchait quasiment jamais pendant qu'on travaille :
// son minuteur dépendait d'une fonction recréée à chaque rendu, donc chaque modification
// du graphe relançait le compte à zéro. Mesuré dans l'application avant correction : dix
// changements de paramètre espacés de dix secondes, cent une secondes de travail, aucune
// écriture — alors qu'au repos, elle écrivait bien au bout de trente secondes.
//
// Le minuteur est désormais monté une fois par fichier ; ces tests tiennent l'autre
// moitié : ce que chaque battement décide.
import { describe, expect, it } from "vitest";
import {
  CLE_PREFERENCE, PERIODE_SAUVEGARDE_MS, contenuEtRendu, decisionSauvegardeAuto, enCoursMarque, fichierDejaAJour, lirePreference,
} from "./sauvegarde-auto";

const BASE = { cheminFichier: "C:/projets/morceau.json", ecritureDirecte: true, json: "{a:1}" };

describe("décision de sauvegarde automatique", () => {
  it("écrit quand un fichier est ouvert et que le graphe a changé", () => {
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: "{a:0}" })).toBe("a-ecrire");
  });

  it("écrit la première fois, quand rien n'a encore été sauvegardé", () => {
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: null })).toBe("a-ecrire");
    expect(decisionSauvegardeAuto(BASE)).toBe("a-ecrire");
  });

  it("ne réécrit pas un fichier identique — une sauvegarde invisible ne remue rien", () => {
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: BASE.json })).toBe("inchange");
  });

  it("ne touche à rien sans fichier de projet : c'est le sens de « détacher »", () => {
    expect(decisionSauvegardeAuto({ ...BASE, cheminFichier: null })).toBe("sans-fichier");
    expect(decisionSauvegardeAuto({ ...BASE, cheminFichier: "" })).toBe("sans-fichier");
    expect(decisionSauvegardeAuto({ ...BASE, cheminFichier: undefined })).toBe("sans-fichier");
  });

  it("s'abstient quand l'écriture directe n'existe pas, plutôt que d'ouvrir un dialogue", () => {
    // En mode web, `sauvegarder` déclenche un téléchargement : un minuteur ne doit jamais
    // provoquer cela dans le dos de l'utilisateur.
    expect(decisionSauvegardeAuto({ ...BASE, ecritureDirecte: false })).toBe("sans-ecriture-directe");
    // Et l'absence de fichier prime, quoi qu'il arrive.
    expect(decisionSauvegardeAuto({ ...BASE, cheminFichier: null, ecritureDirecte: false })).toBe("sans-fichier");
  });

  it("N'ÉCRIT PAS UN EXEMPLE LIVRÉ, même changé : c'est elle qui les réécrivait trente secondes après", () => {
    // DÉCIDÉ PAR FABIEN LE 2026-12-01 : l'édition reste libre, l'écriture sur le fichier est refusée.
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: "{a:0}", exempleLivre: true })).toBe("exemple-livre");
    expect(decisionSauvegardeAuto({ ...BASE, exempleLivre: true }), "ni la première fois").toBe("exemple-livre");
    // Le reste prime, comme pour tout fichier : rien n'est à décider s'il n'y a rien à écrire.
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: BASE.json, exempleLivre: true })).toBe("inchange");
    expect(decisionSauvegardeAuto({ ...BASE, active: false, exempleLivre: true })).toBe("desactivee");
    // Et un fichier qui n'en est pas un s'écrit comme avant.
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: "{a:0}", exempleLivre: false })).toBe("a-ecrire");
  });

  it("garde une période de 30 secondes", () => {
    expect(PERIODE_SAUVEGARDE_MS).toBe(30_000);
  });
});

describe("le projet et ce que l'affichage y pose se comparent à part", () => {
  const ECRIT = { ...BASE, dernierJson: BASE.json };

  it("UNE VUE DÉPLACÉE OU UNE NOTE AGRANDIE S'ÉCRIVENT, comme avant, quand le fichier en porte de connues", () => {
    expect(decisionSauvegardeAuto({ ...ECRIT, rendu: "{x:5}", dernierRendu: "{x:0}" })).toBe("a-ecrire");
    expect(decisionSauvegardeAuto({ ...ECRIT, rendu: "{x:0}", dernierRendu: "{x:0}" })).toBe("inchange");
  });

  it("POUR UN FICHIER QU'ON VIENT D'OUVRIR, RIEN DE CELA N'EST CONNU, ET NE FAIT RIEN ÉCRIRE", () => {
    // La vue se pose après le graphe, un fichier sans vue est cadré, et chaque nœud reçoit la taille
    // que son rendu mesure : les comparer à l'instant réécrirait un projet que personne n'a touché.
    expect(decisionSauvegardeAuto({ ...ECRIT, rendu: "{x:5}", dernierRendu: undefined })).toBe("inchange");
  });

  it("MAIS UN PROJET CHANGÉ S'ÉCRIT, connu ou non ce que l'affichage pose", () => {
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: "{a:0}", rendu: "{x:0}", dernierRendu: "{x:0}" })).toBe("a-ecrire");
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: "{a:0}", rendu: "{x:0}" })).toBe("a-ecrire");
  });

  type Essai = { vue?: unknown; x?: number; taille?: [number, number] };
  const texte = ({ vue, x = 0, taille }: Essai = {}) => JSON.stringify({
    formatVersion: 1,
    nodes: [{ id: "a", position: { x, y: 0 }, width: taille?.[0], height: taille?.[1], data: { viewport: "un champ de nœud", width: 7, parametres: { height: 3 } } }],
    edges: [],
    metas: [{ id: "m", sousNoeuds: [{ id: "s", width: 120, height: 60 }] }],
    viewport: vue,
  }, null, 2);

  it("`contenuEtRendu` ÔTE DU PROJET LA VUE ET LA TAILLE DE SES NŒUDS, ET ELLES SEULES", () => {
    const { contenu, rendu } = contenuEtRendu(texte({ vue: { x: 1, y: 2, zoom: 0.5 }, taille: [316, 101] }));
    expect(JSON.parse(rendu)).toEqual({ vue: { x: 1, y: 2, zoom: 0.5 }, tailles: [["a", 316, 101]] });
    const projet = JSON.parse(contenu) as { nodes: Record<string, unknown>[]; metas: { sousNoeuds: unknown[] }[] };
    expect(Object.keys(projet), "la vue est restée dans le contenu").toEqual(["formatVersion", "nodes", "edges", "metas"]);
    expect(Object.keys(projet.nodes[0]), "la taille est restée dans le contenu").toEqual(["id", "position", "data"]);
    // CE QUI PORTE LES MÊMES NOMS AILLEURS RESTE DU CONTENU : un champ d'un nœud, un réglage, et
    // l'intérieur d'un méta, que rien ne mesure tant qu'on n'y entre pas.
    expect(projet.nodes[0].data).toEqual({ viewport: "un champ de nœud", width: 7, parametres: { height: 3 } });
    expect(projet.metas[0].sousNoeuds).toEqual([{ id: "s", width: 120, height: 60 }]);
  });

  it("le même projet sous deux vues ou deux tailles a le même contenu, et deux projets non", () => {
    const un = contenuEtRendu(texte({ vue: { x: 1, y: 2, zoom: 0.5 }, taille: [316, 101] }));
    const autreVue = contenuEtRendu(texte({ vue: { x: -40, y: 9, zoom: 2 }, taille: [316, 101] }));
    const autreTaille = contenuEtRendu(texte({ vue: { x: 1, y: 2, zoom: 0.5 }, taille: [320, 140] }));
    expect([autreVue.contenu, autreTaille.contenu]).toEqual([un.contenu, un.contenu]);
    expect(autreVue.rendu).not.toBe(un.rendu);
    expect(autreTaille.rendu).not.toBe(un.rendu);
    expect(contenuEtRendu(texte({ x: 60 })).contenu).not.toBe(contenuEtRendu(texte({ x: 0 })).contenu);
  });

  it("un fichier écrit sans vue ni taille a le contenu de celui qui en porte", () => {
    expect(JSON.parse(contenuEtRendu(texte()).rendu)).toEqual({ vue: null, tailles: [["a", null, null]] });
    expect(contenuEtRendu(texte()).contenu).toBe(contenuEtRendu(texte({ vue: { x: 1, y: 2, zoom: 0.5 }, taille: [316, 101] })).contenu);
  });
});

describe("l'en-cours dit quand son fichier le porte déjà, pour la séance reprise", () => {
  const ENCOURS = { nodes: [{ id: "a" }], date: "2026-12-06T10:00:00.000Z" };
  const DEJA = { contenu: "{a:1}" };

  it("MARQUÉ quand le fichier courant porte ce contenu, et l'objet reçu n'est pas touché", () => {
    const marque = enCoursMarque(ENCOURS, "{a:1}", "C:/p/un.json", DEJA);
    expect(marque).toEqual({ ...ENCOURS, fichierAJour: true });
    expect("fichierAJour" in ENCOURS).toBe(false);
    expect(fichierDejaAJour(JSON.parse(JSON.stringify(marque)))).toBe(true);
  });

  it("PAS MARQUÉ quand le contenu a changé, quand rien n'a été écrit ni ouvert, ou sans fichier", () => {
    expect(enCoursMarque(ENCOURS, "{a:2}", "C:/p/un.json", DEJA)).toBe(ENCOURS);
    expect(enCoursMarque(ENCOURS, "{a:1}", "C:/p/un.json", null)).toBe(ENCOURS);
    expect(enCoursMarque(ENCOURS, "{a:1}", null, DEJA)).toBe(ENCOURS);
    expect(enCoursMarque(ENCOURS, "{a:1}", "", DEJA)).toBe(ENCOURS);
  });

  it("un en-cours sans marque, d'une version antérieure ou illisible, ne dit rien de son fichier", () => {
    for (const e of [ENCOURS, { ...ENCOURS, fichierAJour: "oui" }, { ...ENCOURS, fichierAJour: false }, null, undefined, "texte", 1]) {
      expect(fichierDejaAJour(e), JSON.stringify(e)).toBe(false);
    }
  });
});

describe("bascule de la barre d'outils", () => {
  it("coupée, n'écrit rien — ni au battement, ni à la fermeture", () => {
    // « Couper la sauvegarde automatique » ne peut pas vouloir dire « sauf une fois de
    // temps en temps » : la même décision sert aux deux moments.
    expect(decisionSauvegardeAuto({ ...BASE, active: false })).toBe("desactivee");
    expect(decisionSauvegardeAuto({ ...BASE, active: false, dernierJson: "{a:0}" })).toBe("desactivee");
  });

  it("active, se comporte comme avant qu'elle existe", () => {
    expect(decisionSauvegardeAuto({ ...BASE, active: true, dernierJson: "{a:0}" })).toBe("a-ecrire");
    expect(decisionSauvegardeAuto({ ...BASE, active: true, dernierJson: BASE.json })).toBe("inchange");
  });

  it("absente, vaut active : le réglage est venu après", () => {
    expect(decisionSauvegardeAuto({ ...BASE, dernierJson: "{a:0}" })).toBe("a-ecrire");
  });

  it("prime sur tout le reste — inutile de chercher plus loin", () => {
    expect(decisionSauvegardeAuto({ ...BASE, active: false, cheminFichier: null })).toBe("desactivee");
    expect(decisionSauvegardeAuto({ ...BASE, active: false, ecritureDirecte: false })).toBe("desactivee");
  });
});

describe("préférence retenue d'une session à l'autre", () => {
  const stockage = (valeur: string | null) => ({ getItem: () => valeur });

  it("est active par défaut, y compris à la toute première ouverture", () => {
    expect(lirePreference(stockage(null))).toBe(true);
  });

  it("ne retient que le « coupé » explicite", () => {
    expect(lirePreference(stockage("0"))).toBe(false);
    expect(lirePreference(stockage("1"))).toBe(true);
  });

  it("reste active si le stockage refuse de répondre", () => {
    // Navigation privée, stockage bloqué : mieux vaut sauvegarder que se taire.
    expect(lirePreference({ getItem() { throw new Error("bloqué"); } })).toBe(true);
  });

  it("porte une clé distincte des autres préférences", () => {
    expect(CLE_PREFERENCE).toBe("attic-sauvegarde-auto");
  });
});

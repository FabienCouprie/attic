// plugins/boucle-deux-mecaniques.test.ts — Les deux façons de répéter ne se mélangent pas.
//
// CE QUE CE FICHIER TIENT. Attic répète de deux manières, et elles sont incompatibles par
// construction. La boucle de GRAPHE recopie la chaîne avant l'exécution, sous des identifiants
// engendrés — « d#0::n ». Les boucles PAR PASSES — par voix, par créneau, par cercle — rejouent le
// graphe entier une fois par morceau, et apparient un nœud à sa boucle PAR SON IDENTIFIANT
// (`boucleDuDebut`). Une boucle par passes tombée dans le ventre d'une boucle de graphe est donc
// recopiée en nœuds que le pilote ne reconnaît plus : la découverte n'a jamais lieu, la boucle reste
// à zéro morceau, et le graphe aboutit sans avoir bouclé.
//
// MESURÉ DANS L'APPLICATION AVANT LE GARDE : seule, une boucle par voix annonce « voix 1/1 ·
// 10 notes » ; la même, posée dans un ventre, n'annonce rien, le graphe aboutit et aucun
// avertissement ne paraît. Un résultat faux et muet est le pire des deux.
//
// POURQUOI LE CAS EST ICI ET NON DANS LE CŒUR. `core/boucle-graphe.ts` refuse ce câblage, et il lit
// pour cela le rôle `boucleParPasses` sur la fiche, depuis la pièce P2 du 2026-11-21 ; il tenait
// avant une liste des six identifiants, égale à celle du pilote. Le cœur n'importe rien des fiches,
// et ne peut donc pas vérifier qu'elles déclarent toutes ce rôle. C'est ce cas-ci qui l'y oblige :
// une septième boucle par passes qui l'oublierait demain échouera ici.
import { describe, expect, it } from "vitest";

import "node-web-audio-api/polyfill.js";
import { COPIES_MAX } from "../core/boucle-graphe";
import { toutesLesFiches } from "./catalogue-pret";
import "../audio/adaptateur";
import { aplatirGraphe } from "../core/meta";
import type { AreteG, MetaComposant, NoeudG } from "../core/meta";
import { ancetres, descendants } from "../core/graphe";
import {
  FICHES_BOUCLE_DEBUT, FICHES_BOUCLE_FIN, FICHE_CRENEAU_DEBUT, FICHE_CRENEAU_FIN, planifierBoucles,
} from "./boucleSequencesGlobal";

describe("le garde du dépliage connaît toutes les boucles par passes", () => {
  it("LES FICHES QUE LE PILOTE MÈNE PAR PASSES DÉCLARENT CE RÔLE, et elles seules", () => {
    const declarees = [...FICHES_BOUCLE_DEBUT, ...FICHES_BOUCLE_FIN].sort();
    const portent = toutesLesFiches.filter((f) => f.boucleParPasses === true).map((f) => f.id).sort();
    expect(portent).toEqual(declarees);
  });

  it("ET IL Y EN A BIEN À CONNAÎTRE, le compte étant écrit", () => {
    // Un cas qui ne trouve rien passe, et l'on croirait qu'il garde quelque chose.
    // Quatre depuis le 2026-11-22 : la boucle qui fabrique un corpus (`plugins/fabriquer-corpus.ts`).
    // Cinq débuts et sept fins depuis le 2026-12-19 : la boucle par canal MIDI, et les fins par créneau MIDI et son.
    expect(FICHES_BOUCLE_DEBUT.length).toBe(5);
    expect(FICHES_BOUCLE_FIN.length).toBe(7);
  });
});

describe("le nombre de tours d'une boucle est un champ ouvert", () => {
  // DÉCIDÉ PAR FABIEN : « je n'aime pas l'idée des boucles plafonnees a 32, nous allons déroger à
  // une règle et laisser le champ ouvert pour l'utilisateur, sans slider sur toutes les boucles
  // start ». La dérogation est à la règle des réglages, qui veut qu'une grandeur bornée porte une
  // glissière ; une grandeur sans borne haute ne le peut pas, et l'inspecteur n'en dessine donc
  // aucune. CE CAS EXISTE POUR QUE LE PLAFOND NE REVIENNE PAS SANS QU'ON LE VEUILLE : reposer un
  // nombre fini sur l'un de ces réglages le fera échouer.
  const COMPTES: [string, string][] = [
    ["boucle-graphe-debut", "Tours"],
    ["boucle-graphe-midi-debut", "Tours"],
    ["boucle-graphe-sequence-debut", "Tours"],
    ["boucle-creneau-debut", "Créneaux"],
    ["cercle-boucle-debut", "Variations"],
    ["boucle-collection-nombre-debut", "Pièces"],
  ];

  it.each(COMPTES)("« %s » : le réglage « %s » n'a pas de borne haute", (ficheId, nom) => {
    const fiches = toutesLesFiches as unknown as { id: string; parametres?: { nom: string; plage?: [number, number] }[] }[];
    const f = fiches.find((x) => x.id === ficheId);
    expect(f, `« ${ficheId} » introuvable`).toBeTruthy();
    const p = (f!.parametres ?? []).find((x) => x.nom === nom);
    expect(p, `« ${ficheId} » ne déclare pas « ${nom} »`).toBeTruthy();
    expect(p!.plage, `« ${nom} » doit garder une borne basse`).toBeTruthy();
    expect(p!.plage![0], "un tour au moins").toBeGreaterThanOrEqual(1);
    expect(Number.isFinite(p!.plage![1]), `« ${nom} » ne doit pas avoir de plafond`).toBe(false);
  });

  it("ET CE QUI TIENT LE COÛT EST AILLEURS, sur ce qui se paie vraiment", () => {
    // Le nombre de tours ne coûte rien par lui-même : ce sont les COPIES qui tiennent un tampon
    // audio, et leur plafond vaut pour toutes les boucles à la fois, imbrications comprises.
    expect(COPIES_MAX).toBeGreaterThan(0);
  });
});

describe("une boucle par passes dans un méta-composant", () => {
  // L'AUTRE COPIEUR, ET IL NE SE REFUSE PAS. Un méta-composant DOIT s'aplatir pour tourner : on ne
  // peut pas lui opposer un refus comme au dépliage. Son contenu prend alors des identifiants
  // préfixés, et c'est sous CET identifiant que le nœud s'annoncera à sa boucle (`ctx.noeud.id`).
  // Le plan se fait donc sur le graphe aplati, où les deux se rejoignent.
  const n = (id: string, ficheId: string): NoeudG =>
    ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } });
  const a = (id: string, source: string, target: string): AreteG =>
    ({ id, source, target, sourceHandle: "out:0", targetHandle: "in:0" });

  /** Un outil qui porte une boucle par créneau : son début, sa fin, et le câble entre eux. */
  const outil: MetaComposant = {
    id: "meta-boucle", nom: "Outil à créneaux",
    entrees: [], sorties: [{ nom: "Out 1", type: "sequence" }],
    mapEntrees: [], mapSorties: [{ noeudInterne: "cf", portIndex: 0 }],
    sousNoeuds: [n("cd", FICHE_CRENEAU_DEBUT), n("cf", FICHE_CRENEAU_FIN)],
    sousAretes: [a("i1", "cd", "cf")],
  };
  const visibles = [n("outil1", "meta-boucle"), n("rs", "rendu-sequence")];
  const aretesVisibles = [a("e1", "outil1", "rs")];
  const getMeta = (ficheId: string) => (ficheId === "meta-boucle" ? outil : undefined);
  const planSur = (noeuds: NoeudG[], aretes: AreteG[]) => planifierBoucles(
    noeuds, (id) => [...descendants(id, aretes)], (id) => [...ancetres(id, aretes)],
  );

  it("N'EST PAS VISIBLE SUR LE GRAPHE QU'ON VOIT, et c'était la faute", () => {
    // Ce cas dit le défaut plutôt que de le taire : sur les nœuds visibles, l'outil n'est qu'UN
    // nœud, aucun début de boucle ne s'y trouve, et le pilote ne menait donc aucune boucle. Mesuré
    // dans l'application : quatre notes sur quatorze secondes devenaient une note sur deux secondes.
    expect(planSur(visibles, aretesVisibles)).toBeNull();
  });

  it("MAIS SE PLANIFIE SUR LE GRAPHE APLATI, sous l'identifiant que l'exécution lui donnera", () => {
    const plat = aplatirGraphe(visibles, aretesVisibles, getMeta);
    const plan = planSur(plat.noeuds, plat.aretes);
    expect(plan).not.toBeNull();
    expect(plan!.boucles).toEqual([{ debutId: "outil1::cd", finsIds: ["outil1::cf"] }]);
    // ET C'EST BIEN L'IDENTIFIANT DU NŒUD EXÉCUTÉ : le même que l'aplatissement a posé.
    expect(plat.noeuds.map((x) => x.id)).toContain("outil1::cd");
  });

  it("SANS MÉTA, L'APLATISSEMENT NE CHANGE RIEN, et le plan est celui d'avant", () => {
    // La condition de sûreté : le cas courant n'a pas de méta, et le plan doit y être identique.
    const noeuds = [n("cd", FICHE_CRENEAU_DEBUT), n("cf", FICHE_CRENEAU_FIN)];
    const aretes = [a("e1", "cd", "cf")];
    const plat = aplatirGraphe(noeuds, aretes, () => undefined);
    expect(planSur(plat.noeuds, plat.aretes)).toEqual(planSur(noeuds, aretes));
    expect(planSur(plat.noeuds, plat.aretes)!.boucles).toEqual([{ debutId: "cd", finsIds: ["cf"] }]);
  });
});

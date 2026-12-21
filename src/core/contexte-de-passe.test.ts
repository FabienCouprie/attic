// core/contexte-de-passe.test.ts — Le contexte d'une passe lit les réglages comme le moteur les lisait.
//
// LE TÉMOIN EST L'ANCIEN OBJET, recopié depuis `useExecutionGraphe.ts` avec les mêmes prêts : la
// fiche, la canonisation d'un choix, la graine. Les cas sont ceux que les commentaires du moteur
// racontent : le repli sur le DÉFAUT DÉCLARÉ et non sur le littéral, la graine résolue au centre, le
// choix canonisé, la question des sorties retenue, et l'`onProgress` qui lève après annulation.
import { afterEach, describe, expect, it } from "vitest";

import { ErreurAnnulation, estAnnulation } from "./annulation";
import { annoterValeursInconnues, contexteDePasse, executerEtRecueillir } from "./contexte-de-passe";
import { configurerServicesDomaine, oublierServicesDomaine } from "./services-domaine";
import { empreinteSorties, resoudreEntree, valeursEntrantes } from "./graphe";
import type { AreteG } from "./meta";
import type { ParametreDef } from "./types";

const FICHE = { parametres: [
  { nom: "Niveau", defaut: 0.7, plage: [0, 1] },
  { nom: "Graine", defaut: 0, graine: true },
  { nom: "Couleur", type: "choix", options: ["Bleu", "Rouge"], optionIds: ["bleu", "rouge"], defaut: "Bleu" },
  { nom: "Mode", type: "texte", defaut: "doux" },
  { nom: "Carte", type: "choix", options: ["Automatique"], optionIds: ["auto"], prefixeMachine: "machine:", defaut: "Automatique" },
] as unknown as ParametreDef[] };
const trouverDef = (id: string) => (id === "f" ? FICHE : undefined);
/** Une canonisation de banc : un identifiant d'option devient son libellé français. */
const canoniser = (p: ParametreDef, v: string | number) => {
  const i = (p.optionIds ?? []).indexOf(String(v));
  return i >= 0 ? (p.options ?? [])[i] : v;
};
const graineDuNoeud = (_nodeId: string, _nom: string, brut: number) => (brut > 0 ? brut : 4242);
const ARETES: AreteG[] = [{ id: "e", source: "n", target: "s", sourceHandle: "out:1", targetHandle: "in:0" } as AreteG];
const RESULTATS = new Map<string, unknown[]>([["amont", [12, "x"]]]);

/** L'ancien objet, à l'identique, les prêts du moteur remplacés par ceux du banc. */
function ancienContexte(node: { id: string; data: Record<string, unknown> }, signal: AbortSignal, progressions: string[]) {
  const nodeId = node.id;
  let aConsulteSesSorties = false;
  const ctx = {
    noeud: node, runtime: null, repertoireTravail: "W",
    entree: (idx: number) => resoudreEntree<unknown>(nodeId, idx, ARETES, RESULTATS),
    entrees: () => valeursEntrantes<unknown>(nodeId, ARETES, RESULTATS),
    sortieBranchee: (idx: number) => { aConsulteSesSorties = true; return ARETES.some((a) => a.source === nodeId && a.sourceHandle === `out:${idx}`); },
    paramNombre: (nom: string, defaut: number) => {
      const p = (node.data.parametres as Record<string, number | string>)?.[nom];
      const pDef = trouverDef(node.data.ficheId as string)?.parametres.find((p) => p.nom === nom);
      const brut = typeof p === "number" ? p : typeof pDef?.defaut === "number" ? pDef.defaut : defaut;
      return pDef?.graine ? graineDuNoeud(nodeId, nom, brut) : brut;
    },
    paramTexte: (nom: string, defaut: string) => {
      const p = (node.data.parametres as Record<string, number | string>)?.[nom];
      const pDef = trouverDef(node.data.ficheId as string)?.parametres.find((p) => p.nom === nom);
      if (typeof p === "string" && pDef) return String(canoniser(pDef, p));
      return pDef ? String(canoniser(pDef, pDef.defaut as string | number)) : defaut;
    },
    onProgress: (msg: string) => { if (signal.aborted) throw new ErreurAnnulation(); progressions.push(msg); },
    signal,
  };
  return { ctx, aConsulteSesSorties: () => aConsulteSesSorties };
}

const noeud = (parametres: Record<string, number | string>) => ({ id: "n", data: { ficheId: "f", parametres } });
const neuf = (node: ReturnType<typeof noeud>, signal: AbortSignal, progressions: string[]) => contexteDePasse<unknown, null>({
  noeud: node, aretes: ARETES, resultats: RESULTATS, runtime: null, repertoireTravail: "W",
  trouverDef, canoniser, graineDuNoeud, signal, poserProgression: (m) => progressions.push(m),
});

describe("le contexte d'une passe", () => {
  it("lit les réglages comme l'ancien objet, cas par cas", () => {
    const node = noeud({ Niveau: 0.25, Couleur: "rouge", Autre: 3 });
    const a = ancienContexte(node, new AbortController().signal, []);
    const n = neuf(node, new AbortController().signal, []);
    const lectures = [
      ["Niveau", 0.1], ["Absent", 0.1], ["Graine", 0], ["Graine", 9], ["Autre", 0.1],
    ] as const;
    expect(lectures.map(([nom, d]) => n.ctx.paramNombre(nom, d))).toEqual(lectures.map(([nom, d]) => a.ctx.paramNombre(nom, d)));
    const textes = [["Couleur", "?"], ["Mode", "?"], ["Inconnu", "repli"]] as const;
    expect(textes.map(([nom, d]) => n.ctx.paramTexte(nom, d))).toEqual(textes.map(([nom, d]) => a.ctx.paramTexte(nom, d)));
  });

  it("REPLIE SUR LE DÉFAUT DÉCLARÉ, et sur le littéral seulement quand la fiche ne déclare rien", () => {
    const n = neuf(noeud({}), new AbortController().signal, []);
    expect(n.ctx.paramNombre("Niveau", 0.1)).toBe(0.7);
    expect(n.ctx.paramNombre("Absent", 0.1)).toBe(0.1);
    expect(n.ctx.paramNombre("Graine", 0)).toBe(4242);
    expect(n.ctx.paramTexte("Couleur", "?")).toBe("Bleu");
    expect(n.ctx.paramTexte("Inconnu", "repli")).toBe("repli");
  });

  it("canonise un choix reçu par son identifiant", () => {
    const n = neuf(noeud({ Couleur: "rouge" }), new AbortController().signal, []);
    expect(n.ctx.paramTexte("Couleur", "?")).toBe("Rouge");
    expect(n.valeursInconnues()).toEqual([]);
  });

  it("UNE VALEUR QU'AUCUNE OPTION NE RECONNAÎT DEVIENT LE DÉFAUT DÉCLARÉ, ET SE RETIENT POUR LE MESSAGE", () => {
    // Décision de Fabien du 2026-11-21, défaut H du contrôle des gammes : la valeur passait telle
    // quelle, et chaque nœud retombait en silence sur son propre repli.
    const n = neuf(noeud({ Couleur: "vert", Mode: "libre" }), new AbortController().signal, []);
    expect(n.ctx.paramTexte("Couleur", "?")).toBe("Bleu");
    expect(n.ctx.paramTexte("Couleur", "?")).toBe("Bleu");
    // Un texte libre n'est pas un choix : il passe tel quel.
    expect(n.ctx.paramTexte("Mode", "?")).toBe("libre");
    expect(n.valeursInconnues().map((x) => [x.parametre.nom, x.valeur, x.repli])).toEqual([["Couleur", "vert", "Bleu"]]);
    const dire = (i: readonly { valeur: string }[]) => `inconnues : ${i.map((x) => x.valeur).join(", ")}`;
    expect(annoterValeursInconnues({ message: "fait" }, n.valeursInconnues(), dire).message).toBe("fait\ninconnues : vert");
    expect(annoterValeursInconnues({ valeurs: [] }, n.valeursInconnues(), dire)).toEqual({ valeurs: [], message: "inconnues : vert" });
  });

  it("UNE VALEUR QUI PORTE LE PRÉFIXE DE LA MACHINE EST CONNUE : elle passe telle quelle, et le reste retombe comme avant", () => {
    // `prefixeMachine` : une carte graphique nommée ne peut pas figurer dans la liste de la fiche, et
    // c'est le nœud qui dira si la machine la porte. La remplacer par le défaut lui ferait prendre
    // une autre carte en silence.
    const machine = neuf(noeud({ Carte: "machine:Une carte" }), new AbortController().signal, []);
    expect(machine.ctx.paramTexte("Carte", "?")).toBe("machine:Une carte");
    expect(machine.valeursInconnues()).toEqual([]);
    // Sans le préfixe, une valeur inconnue retombe sur le défaut et se dit, comme avant.
    const autre = neuf(noeud({ Carte: "ailleurs" }), new AbortController().signal, []);
    expect(autre.ctx.paramTexte("Carte", "?")).toBe("Automatique");
    expect(autre.valeursInconnues().map((x) => [x.parametre.nom, x.valeur, x.repli])).toEqual([["Carte", "ailleurs", "Automatique"]]);
    // Et un choix qui ne déclare pas de préfixe ne l'accepte pas.
    const sansPrefixe = neuf(noeud({ Couleur: "machine:Une carte" }), new AbortController().signal, []);
    expect(sansPrefixe.ctx.paramTexte("Couleur", "?")).toBe("Bleu");
  });

  it("RETIENT QU'ON A POSÉ LA QUESTION DES SORTIES, et répond par les arêtes", () => {
    const n = neuf(noeud({}), new AbortController().signal, []);
    expect(n.aConsulteSesSorties()).toBe(false);
    expect(n.ctx.sortieBranchee!(0)).toBe(false);
    expect(n.ctx.sortieBranchee!(1)).toBe(true);
    expect(n.aConsulteSesSorties()).toBe(true);
  });

  it.each([["absente", undefined], ["nulle", null]] as const)(
    "UNE SORTIE À POIGNÉE %s EST LA SORTIE 0, pour la question des sorties, la clé et la valeur reçue",
    (_, poignee) => {
      // Relevé le 2026-12-20 par une sonde du moteur : `resoudreEntree` donnait à l'aval la sortie 0
      // d'un câble sans `sourceHandle`, et `sortieBranchee(0)` répondait non à la source, qui ne la
      // calculait pas : l'aval recevait `null`. Les trois lecteurs disent maintenant la même sortie.
      const aretes = [{ id: "e", source: "n", target: "s", sourceHandle: poignee, targetHandle: "in:0" } as AreteG];
      const n = contexteDePasse<unknown, null>({
        noeud: noeud({}), aretes, resultats: new Map(), runtime: null, repertoireTravail: "W",
        trouverDef, canoniser, graineDuNoeud, signal: new AbortController().signal, poserProgression: () => {},
      });
      expect([n.ctx.sortieBranchee!(0), n.ctx.sortieBranchee!(1)]).toEqual([true, false]);
      expect(empreinteSorties("n", aretes)).toBe(empreinteSorties("n", [{ ...aretes[0], sourceHandle: "out:0" }]));
      expect(resoudreEntree("s", 0, aretes, new Map([["n", [7, 8]]]))).toBe(7);
    },
  );

  it("un onProgress après annulation lève, avant il pose", () => {
    const controller = new AbortController();
    const progressions: string[] = [];
    const n = neuf(noeud({}), controller.signal, progressions);
    n.ctx.onProgress("à mi-chemin");
    expect(progressions).toEqual(["à mi-chemin"]);
    controller.abort();
    expect(() => n.ctx.onProgress("trop tard")).toThrow(ErreurAnnulation);
    expect(progressions).toEqual(["à mi-chemin"]);
  });

  it("CE QUE LE NŒUD MONTRE EN ROUTE passe au moteur, se tait après annulation, et manque sans prêt", () => {
    const controller = new AbortController(), montres: unknown[] = [];
    const { ctx } = contexteDePasse<unknown, null>({
      noeud: noeud({}), aretes: ARETES, resultats: RESULTATS, runtime: null, repertoireTravail: "W",
      trouverDef, canoniser, graineDuNoeud, signal: controller.signal, poserProgression: () => {}, montrer: (d) => montres.push(d),
    });
    ctx.montrer?.({ pas: 10 });
    controller.abort();
    ctx.montrer?.({ pas: 20 });
    expect(montres).toEqual([{ pas: 10 }]);
    expect("montrer" in neuf(noeud({}), new AbortController().signal, []).ctx).toBe(false);
  });

  it("sert les entrées par les arêtes et les résultats", () => {
    const n = contexteDePasse<unknown, null>({
      noeud: { id: "s", data: { ficheId: "f", parametres: {} } }, aretes: [{ id: "e", source: "amont", target: "s", sourceHandle: "out:1", targetHandle: "in:0" } as AreteG],
      resultats: RESULTATS, runtime: null, repertoireTravail: "W", trouverDef, canoniser, graineDuNoeud,
      signal: new AbortController().signal, poserProgression: () => {},
    });
    expect(n.ctx.entree(0)).toBe("x");
    expect(n.ctx.entrees()).toEqual(["x"]);
  });

  it("DIT QUELLE ENTRÉE VIENT D'UN NŒUD EN ERREUR, et aucune sans la liste des nœuds en erreur", () => {
    const aretes = [
      { id: "e0", source: "panne", target: "s", sourceHandle: "out:0", targetHandle: "in:0" },
      { id: "e1", source: "amont", target: "s", sourceHandle: "out:1", targetHandle: "in:1" },
    ] as AreteG[];
    const monter = (noeudsEnErreur?: ReadonlySet<string>) => contexteDePasse<unknown, null>({
      noeud: { id: "s", data: { ficheId: "f", parametres: {} } }, aretes, resultats: RESULTATS, noeudsEnErreur,
      runtime: null, repertoireTravail: "W", trouverDef, canoniser, graineDuNoeud,
      signal: new AbortController().signal, poserProgression: () => {},
    }).ctx;
    const ctx = monter(new Set(["panne"]));
    // L'entrée 0 vient du nœud en panne, l'entrée 1 d'un nœud sain, l'entrée 2 n'est pas branchée.
    expect([0, 1, 2].map((i) => ctx.entreeEnEchec?.(i))).toEqual([true, false, false]);
    expect(ctx.entree(0)).toBeNull();
    expect([0, 1].map((i) => monter().entreeEnEchec?.(i))).toEqual([false, false]);
  });
});

describe("le recueil du domaine autour d'un nœud (décision de Fabien du 2026-12-04)", () => {
  afterEach(() => oublierServicesDomaine());

  it("AJOUTE À SON MESSAGE CE QUE LE DOMAINE A NOTÉ, et le ferme même quand le nœud lève", async () => {
    const journal: string[] = [];
    let aDire: string | undefined = "noté";
    configurerServicesDomaine({ ouvrirRecueil: () => { journal.push("ouvert"); return () => { journal.push("fermé"); return aDire; }; } });
    expect(await executerEtRecueillir(async () => ({ message: "fait" }), undefined)).toEqual({ message: "fait\nnoté" });
    expect(await executerEtRecueillir(() => ({ valeurs: [1] }), undefined)).toEqual({ valeurs: [1], message: "noté" });
    expect(await executerEtRecueillir(async () => undefined, undefined)).toBeUndefined();
    aDire = undefined;
    expect(await executerEtRecueillir(async () => ({ message: "fait" }), undefined)).toEqual({ message: "fait" });
    await expect(executerEtRecueillir(async () => { throw new Error("boum"); }, undefined)).rejects.toThrow("boum");
    expect(journal).toEqual(Array.from({ length: 5 }, () => ["ouvert", "fermé"]).flat());
  });

  it("SANS DOMAINE, RIEN NE S'AJOUTE", async () => {
    expect(await executerEtRecueillir(async () => ({ message: "fait" }), undefined)).toEqual({ message: "fait" });
  });

  // LE DOMAINE SAIT À LA FERMETURE SI LE NŒUD A ÉCHOUÉ, et sur quel message : un modèle absent ne se dit
  // que d'un nœud qui n'a pas pu s'en passer (2026-12-21).
  describe("la fermeture dit l'échec", () => {
    const recus: ({ message: string } | undefined)[] = [];
    const poser = (ligne?: string) => {
      recus.length = 0;
      configurerServicesDomaine({ ouvrirRecueil: () => (echec) => { recus.push(echec); return echec ? ligne : undefined; } });
    };

    it("RENDU OU LEVÉ, avec le message que le nœud porte déjà ; et rien d'un nœud qui a réussi", async () => {
      poser("prenez-le ici");
      expect(await executerEtRecueillir(async () => ({ message: "fait" }), undefined)).toEqual({ message: "fait" });
      expect(await executerEtRecueillir(async () => ({ erreur: true, message: "absent" }), undefined))
        .toEqual({ erreur: true, message: "absent\nprenez-le ici" });
      await expect(executerEtRecueillir(async () => { throw new Error("404"); }, undefined)).rejects.toThrow("404\nprenez-le ici");
      expect(recus).toEqual([undefined, { message: "absent" }, { message: "404" }]);
    });

    it("LE MOTEUR EN SAIT PLUS QUE LE RETOUR : une sortie nulle est un échec pour une fiche qui a des sorties", async () => {
      poser("prenez-le ici");
      const toutNul = (r: { valeurs: unknown[] }) => r.valeurs.every((v) => v === null);
      expect(await executerEtRecueillir(async () => ({ valeurs: [null], message: "rien" }), undefined, toutNul))
        .toEqual({ valeurs: [null], message: "rien\nprenez-le ici" });
    });

    it("CE QUI A LEVÉ GARDE SA CAUSE, et repart tel quel quand le domaine n'ajoute rien", async () => {
      const origine = new Error("404");
      poser("prenez-le ici");
      expect((await executerEtRecueillir(async () => { throw origine; }, undefined).catch((e) => e)).cause).toBe(origine);
      // Une bibliothèque peut rejeter sans un mot : la ligne du domaine est alors tout le message.
      expect((await executerEtRecueillir(() => Promise.reject(), undefined).catch((e) => e)).message).toBe("prenez-le ici");
      poser();
      expect(await executerEtRecueillir(async () => { throw origine; }, undefined).catch((e) => e)).toBe(origine);
    });

    it("UN ARRÊT N'EST PAS UN ÉCHEC : l'annulation passe telle quelle, et le domaine n'en dit rien", async () => {
      poser("prenez-le ici");
      const arret = new ErreurAnnulation();
      expect(await executerEtRecueillir(async () => { throw arret; }, undefined).catch((e) => e)).toBe(arret);
      expect(recus).toEqual([undefined]);
    });
  });

  // L'ARRÊT N'ATTEND PAS LE NŒUD, relevé le 2026-12-12 : la passe attendait la promesse d'un
  // exécuteur qui ignore son signal, et « Arrêter » ne changeait rien pendant tout son calcul.
  it("L'ARRÊT LÈVE AUSSITÔT UNE ANNULATION, sans attendre un nœud qui ne rend jamais, et ferme le recueil", async () => {
    const journal: string[] = [];
    configurerServicesDomaine({ ouvrirRecueil: () => { journal.push("ouvert"); return () => { journal.push("fermé"); return "noté"; }; } });
    const arret = new AbortController();
    const enVol = executerEtRecueillir(() => new Promise<never>(() => {}), arret.signal);
    await new Promise((r) => setTimeout(r, 5));
    expect(journal).toEqual(["ouvert"]);
    arret.abort();
    const raison = await enVol.catch((e) => e);
    expect(estAnnulation(raison), `rejetée par ${raison}`).toBe(true);
    expect(journal).toEqual(["ouvert", "fermé"]);
  });

  it("UN NŒUD QUI REND AVANT L'ARRÊT RESTE RENDU, et celui qui lève après l'arrêt ne sort pas en erreur non rattrapée", async () => {
    const arret = new AbortController();
    expect(await executerEtRecueillir(async () => ({ message: "fait" }), arret.signal)).toEqual({ message: "fait" });
    let lever = (_e: Error) => {};
    const enVol = executerEtRecueillir(() => new Promise<never>((_r, rejeter) => { lever = rejeter; }), arret.signal);
    arret.abort();
    expect(estAnnulation(await enVol.catch((e) => e))).toBe(true);
    // Rejetée après l'arrêt : si personne ne la prenait, vitest la compterait en erreur non rattrapée.
    lever(new Error("trop tard"));
    await new Promise((r) => setTimeout(r, 5));
    // Un signal déjà abattu ne lance même pas le nœud.
    let lance = false;
    await expect(executerEtRecueillir(() => { lance = true; return 1; }, arret.signal)).rejects.toThrow("annulée");
    expect(lance).toBe(false);
  });
});

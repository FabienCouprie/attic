// electron/acestep-plan.test.ts — Ce qu'une tâche d'ACE-Step a le droit d'écrire dans un plan.
//
// LA FORME DU PIÈGE QUE CES CAS EMPÊCHENT : un moteur qui charge deux gigaoctets de modèle AVANT
// de s'apercevoir qu'il lui manque un fichier, et qui refuse alors en anglais. Mesuré en le
// provoquant : `cover` sans audio source répond « task 'cover' requires source audio or latents »,
// et une plage à l'envers répond « [Region] ERROR: end (2.0) <= start (6.0) ». Les deux arrivent
// après le chargement, donc après l'attente. Tout ce qui se sait avant de lancer doit se refuser
// avant de lancer.
//
// LA TABLE EST LUE, JAMAIS RECOPIÉE : les cas qui suivent parcourent `TACHES` et n'écrivent aucune
// liste de noms. Une tâche ajoutée sans ses exigences tombe donc d'elle-même.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

type Fiche = { source: boolean; base: boolean; piste: boolean; offerte: boolean };
type Resultat = { ok: boolean; plan?: Record<string, unknown>; erreur?: string };

const {
  TACHES, MODES, MODELE_RAPIDE, MODELE_BASE, MODELE_SFT, MODELES, GUIDAGE_DU_MODELE, DCW_OFFICIEL,
  appliquerTache, plageProlongement, requetePlanification,
} =
  createRequire(import.meta.url)("./acestep-plan.cjs") as {
    TACHES: Record<string, Fiche>;
    MODES: Record<string, boolean>;
    MODELE_RAPIDE: string;
    MODELE_BASE: string;
    MODELE_SFT: string;
    MODELES: Record<string, string>;
    GUIDAGE_DU_MODELE: Record<string, number>;
    DCW_OFFICIEL: Record<string, unknown>;
    appliquerTache: (plan: unknown, options?: Record<string, unknown>) => Resultat;
    plageProlongement: (cote: string, ajout: number, duree: number) => { debut: number; fin: number } | null;
    requetePlanification: (options?: Record<string, unknown>) => Record<string, unknown>;
  };

/** Tout champ de la requête dont le nom désigne une graine, cherché par sa FORME. */
const champsDeGraine = (requete: Record<string, unknown>) =>
  Object.keys(requete).filter((c) => /(^|_)seed$/.test(c)).sort();

/** Tout champ de la requête qui règle la correction DCW, cherché par sa FORME. */
const champsDcw = (requete: Record<string, unknown> = {}) =>
  Object.keys(requete).filter((c) => c.startsWith("dcw")).sort();

const PLAN = { caption: "une ballade", lyrics: "[Instrumental]", duration: 30 };
const SOURCE = new Uint8Array([1, 2, 3]);

/** De quoi contenter une tâche, quelles que soient ses exigences : on éprouve une à une. */
function optionsCompletes(tache: string) {
  return { tache, audioSource: SOURCE, debut: 2, fin: 6, piste: "drums", dosage: 1, bruit: 0 };
}

describe("les exigences de chaque tâche", () => {
  it("écrit le type de tâche dans le plan, pour chacune de celles que le moteur connaît", () => {
    for (const tache of Object.keys(TACHES)) {
      const r = appliquerTache(PLAN, optionsCompletes(tache));
      expect(r.ok, `${tache} devrait partir quand tout est fourni`).toBe(true);
      expect(r.plan?.task_type).toBe(tache);
    }
  });

  it("refuse une tâche que le moteur ne connaît pas", () => {
    const r = appliquerTache(PLAN, { tache: "demelage", audioSource: SOURCE });
    expect(r.ok).toBe(false);
    expect(r.erreur).toContain("demelage");
  });

  it("refuse, en français, toute tâche qui réclame un audio source quand il manque", () => {
    const reclamantes = Object.entries(TACHES).filter(([, f]) => f.source).map(([t]) => t);
    expect(reclamantes.length, "la table doit porter des tâches à audio source").toBeGreaterThan(0);
    for (const tache of reclamantes) {
      const r = appliquerTache(PLAN, { ...optionsCompletes(tache), audioSource: undefined });
      expect(r.ok, `${tache} devrait être refusée sans audio source`).toBe(false);
      expect(r.erreur).toMatch(/audio source/);
    }
  });

  it("refuse toute tâche qui réclame une piste quand elle manque", () => {
    const reclamantes = Object.entries(TACHES).filter(([, f]) => f.piste).map(([t]) => t);
    expect(reclamantes.length, "la table doit porter des tâches à piste").toBeGreaterThan(0);
    for (const tache of reclamantes) {
      const r = appliquerTache(PLAN, { ...optionsCompletes(tache), piste: undefined });
      expect(r.ok, `${tache} devrait être refusée sans piste`).toBe(false);
      expect(r.erreur).toMatch(/piste/);
    }
  });

  it("n'écrit un nom de piste que pour les tâches qui en réclament un", () => {
    for (const [tache, fiche] of Object.entries(TACHES)) {
      const r = appliquerTache(PLAN, optionsCompletes(tache));
      expect(Object.hasOwn(r.plan ?? {}, "track"), `track sur ${tache}`).toBe(fiche.piste);
    }
  });

  it("donne le modèle de base à TOUTE tâche qui le réclame, sans qu'un nœud ait à le nommer", () => {
    for (const [tache, fiche] of Object.entries(TACHES)) {
      const r = appliquerTache(PLAN, optionsCompletes(tache));
      expect(r.plan?.synth_model, `${tache}`).toBe(fiche.base ? MODELE_BASE : MODELE_RAPIDE);
    }
  });

  it("refuse de lancer sur le modèle rapide une tâche qui réclame le modèle de base", () => {
    // LE MOTEUR, LUI, PART QUAND MÊME : il avertit « turbo output incoherent » et rend un fichier
    // qui ne vaut rien. Mesuré sur `complete` : la sortie corrèle à 0,996 avec l'audio reçu, donc
    // le modèle rapide n'a rien fait. Mieux vaut refuser que rendre cela.
    const reclamantes = Object.entries(TACHES).filter(([, f]) => f.base).map(([t]) => t);
    expect(reclamantes.length, "la table doit porter des tâches à modèle de base").toBeGreaterThan(0);
    for (const tache of reclamantes) {
      const r = appliquerTache(PLAN, { ...optionsCompletes(tache), modele: "rapide" });
      expect(r.ok, `${tache} sur le modèle rapide`).toBe(false);
      expect(r.erreur).toMatch(/modèle de base ; le modèle rapide/);
    }
  });

  it("refuse aussi sur le SFT les tâches réservées à la base, dont le moteur ne l'avertit pas", () => {
    // LA CARTE OFFICIELLE D'ACE-STEP 1.5 lui refuse l'extraction, le lego et la complétion, et le
    // moteur ne regarde que le drapeau `is_turbo`, que le SFT ne porte pas : il lancerait sans un mot.
    const reclamantes = Object.entries(TACHES).filter(([, f]) => f.base).map(([t]) => t);
    for (const tache of reclamantes) {
      const r = appliquerTache(PLAN, { ...optionsCompletes(tache), modele: "sft" });
      expect(r.ok, `${tache} sur le SFT`).toBe(false);
      expect(r.erreur).toMatch(/modèle de base ; le modèle SFT/);
    }
    for (const tache of Object.keys(TACHES).filter((t) => !reclamantes.includes(t))) {
      const r = appliquerTache(PLAN, { ...optionsCompletes(tache), modele: "sft" });
      expect(r.ok, `${tache} sur le SFT`).toBe(true);
      expect(r.plan?.synth_model, tache).toBe(MODELE_SFT);
    }
  });
});

describe("le guidage", () => {
  // MESURÉ, ET C'EST POURQUOI CE RÉGLAGE EXISTE : sur une voix seule, le guidage décide de tout.
  // À 1,0 la sortie corrèle à 0,964 avec la voix et deux descriptions opposées rendent presque le
  // même son, 0,9935 ; à 7,5 la corrélation tombe à 0,598 et les deux descriptions se séparent.
  //
  // ET LE MOTEUR NE LE FAIT PAS SUIVRE LE MODÈLE : absent, il vaut 1,0 pour tous. Mesuré le
  // 2026-12-07 sur une voix seule, quatre plans : de 1 à 7,5, le rapport harmoniques sur bruit médian
  // du rapide baisse sur quatre plans sur quatre, de 1,8 dB en moyenne ; celui de la base passe de
  // 15,5 à 18,4 dB, une prise. Le guidage non demandé est donc celui du débruiteur retenu, par
  // décision du propriétaire, et ces cas sont là pour que la décision se VOIE.
  //
  // LE SFT PREND SEPT, la valeur de la documentation officielle pour la base et le SFT, par décision
  // du propriétaire du 2026-12-09 (« Oui, guidage 7,0 »).
  it("SUIT LE MODÈLE quand il n'est pas demandé : un sur le rapide, 7,5 sur la base, sept sur le SFT", () => {
    expect(appliquerTache(PLAN, {}).plan?.guidance_scale).toBe(1);
    expect(appliquerTache(PLAN, { modele: "rapide" }).plan?.guidance_scale).toBe(1);
    expect(appliquerTache(PLAN, { modele: "base" }).plan?.guidance_scale).toBe(7.5);
    expect(appliquerTache(PLAN, { modele: "sft" }).plan?.guidance_scale).toBe(7);
  });

  it("suit le débruiteur que la TÂCHE retient, et non celui que le nœud aurait nommé", () => {
    for (const [tache, fiche] of Object.entries(TACHES)) {
      const r = appliquerTache(PLAN, optionsCompletes(tache));
      expect(r.plan?.guidance_scale, tache).toBe(GUIDAGE_DU_MODELE[fiche.base ? MODELE_BASE : MODELE_RAPIDE]);
    }
  });

  it("la table porte chaque débruiteur qu'un nœud peut choisir, et aucun autre", () => {
    expect(Object.keys(GUIDAGE_DU_MODELE).sort()).toEqual(Object.values(MODELES).sort());
    for (const [fichier, guidage] of Object.entries(GUIDAGE_DU_MODELE)) {
      // AU MOINS UN : au-dessous, le moteur n'écoute plus la description du plan.
      expect(guidage, fichier).toBeGreaterThanOrEqual(1);
    }
  });

  it("est écrit tel quel quand il est demandé, sur chaque débruiteur", () => {
    for (const modele of Object.keys(MODELES)) {
      for (const guidage of [1, 4, 7.5, 10]) {
        expect(appliquerTache(PLAN, { modele, guidage }).plan?.guidance_scale, `${modele}, guidage ${guidage}`)
          .toBe(guidage);
      }
    }
  });

  it("tient zéro et ce qui n'est pas un nombre pour « non demandé », plutôt que d'écrire un champ illisible", () => {
    for (const guidage of [undefined, "fort", Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
      expect(appliquerTache(PLAN, { guidage }).plan?.guidance_scale, `guidage ${String(guidage)}`).toBe(1);
      expect(appliquerTache(PLAN, { modele: "base", guidage }).plan?.guidance_scale, `base, guidage ${String(guidage)}`)
        .toBe(7.5);
    }
  });

  it("laisse un plan qui porte déjà son guidage garder le sien, et le réglage du nœud passer devant", () => {
    const porteur = { ...PLAN, guidance_scale: 3 };
    expect(appliquerTache(porteur, {}).plan?.guidance_scale).toBe(3);
    expect(appliquerTache(porteur, { modele: "base" }).plan?.guidance_scale).toBe(3);
    expect(appliquerTache(porteur, { guidage: 5 }).plan?.guidance_scale).toBe(5);
    // UN ZÉRO DANS LE PLAN N'EST PAS UNE CONSIGNE : le moteur le lit comme « non posé », et le
    // rendrait par 1,0 sur la base aussi.
    expect(appliquerTache({ ...PLAN, guidance_scale: 0 }, { modele: "base" }).plan?.guidance_scale).toBe(7.5);
  });

  it("ne donne rien à un débruiteur que la table ne connaît pas", () => {
    const etranger = { ...PLAN, synth_model: "un-autre-debruiteur.gguf" };
    expect(Object.hasOwn(appliquerTache(etranger, {}).plan ?? {}, "guidance_scale")).toBe(false);
  });

  it("ne touche pas au plan reçu, qui se rend plusieurs fois sur des débruiteurs différents", () => {
    const plan = { ...PLAN };
    appliquerTache(plan, { modele: "base" });
    expect(Object.hasOwn(plan, "guidance_scale")).toBe(false);
    expect(appliquerTache(plan, { modele: "rapide" }).plan?.guidance_scale).toBe(1);
  });
});

describe("la correction DCW", () => {
  // LE MOTEUR LA LAISSE ÉTEINTE, ET UN RENDU NE L'ALLUME QUE SI SON NŒUD LA DEMANDE, par décision du
  // propriétaire du 2026-12-07. Mesuré ce jour-là sur le rapide, mêmes plans et mêmes graines : un
  // violon seul gagne 12 dB entre 5 et 8 kHz, et une voix seule perd 4,7 dB de rapport harmoniques
  // sur bruit, une prise. Ce qui la rend délicate tient en deux points que ces cas gardent : éteinte,
  // la requête doit rester celle d'avant, au champ près ; allumée, ses trois champs partent ensemble,
  // puisque le mode du moteur est `low` quand il n'est pas écrit et que la bande haute n'est lue
  // qu'en mode `double`.
  it("NON DEMANDÉE, n'écrit aucun champ, quels que soient la tâche et le débruiteur", () => {
    let eprouves = 0;
    for (const tache of Object.keys(TACHES)) {
      for (const modele of [undefined, ...Object.keys(MODELES)]) {
        const r = appliquerTache(PLAN, { ...optionsCompletes(tache), modele });
        if (!r.ok) continue;
        expect(champsDcw(r.plan), `${tache}, modèle ${String(modele)}`).toEqual([]);
        eprouves++;
      }
    }
    // Trois tâches refusent le rapide et le SFT : il reste vingt-deux requêtes écrites sur
    // vingt-huit (sept tâches, sans modèle puis sur chacun des trois).
    expect(eprouves, "requêtes réellement écrites").toBe(22);
  });

  it("ne s'allume que sur `true` : toute autre valeur laisse la requête d'avant, à l'octet", () => {
    for (const modele of Object.keys(MODELES)) {
      const sans = JSON.stringify(appliquerTache(PLAN, { modele }).plan);
      for (const dcw of [undefined, false, null, 0, 1, 0.05, "true", "double", {}]) {
        expect(JSON.stringify(appliquerTache(PLAN, { modele, dcw }).plan), `${modele}, dcw ${JSON.stringify(dcw)}`)
          .toBe(sans);
      }
    }
  });

  it("DEMANDÉE, écrit ses trois champs ensemble, pour chaque tâche et sur chaque débruiteur", () => {
    let eprouves = 0;
    for (const tache of Object.keys(TACHES)) {
      for (const modele of Object.keys(MODELES)) {
        const r = appliquerTache(PLAN, { ...optionsCompletes(tache), modele, dcw: true });
        if (!r.ok) continue;
        expect(champsDcw(r.plan), `${tache} sur « ${modele} »`).toEqual(["dcw_high_scaler", "dcw_mode", "dcw_scaler"]);
        expect(r.plan, `${tache} sur « ${modele} »`).toMatchObject(DCW_OFFICIEL);
        eprouves++;
      }
    }
    // SEPT TÂCHES SUR TROIS DÉBRUITEURS, moins les trois tâches de base refusées au rapide et au SFT.
    expect(eprouves, "requêtes réellement écrites").toBe(15);
  });

  it("porte les valeurs du pipeline d'origine, écrites en clair : mode double, 0,05 et 0,02", () => {
    // LES VALEURS MESURÉES, ET AUCUNE AUTRE : qui change la table voit ce cas tomber, et relit alors
    // la mesure écrite à côté d'elle, qui ne vaut que pour ces trois-là.
    expect(DCW_OFFICIEL).toEqual({ dcw_mode: "double", dcw_scaler: 0.05, dcw_high_scaler: 0.02 });
    expect(Object.isFrozen(DCW_OFFICIEL), "une table partagée entre les rendus ne se modifie pas").toBe(true);
  });

  it("ne change rien d'autre : la requête allumée est la requête éteinte, plus ses trois champs", () => {
    for (const modele of Object.keys(MODELES)) {
      const avec = appliquerTache(PLAN, { modele, dcw: true }).plan ?? {};
      const reste = Object.fromEntries(Object.entries(avec).filter(([champ]) => !champ.startsWith("dcw")));
      expect(reste, modele).toEqual(appliquerTache(PLAN, { modele }).plan);
    }
  });

  it("laisse un plan qui porte déjà sa correction la garder, et la demande du nœud passer devant", () => {
    const porteur = { ...PLAN, dcw_mode: "low", dcw_scaler: 0.1 };
    const garde = appliquerTache(porteur, {}).plan ?? {};
    expect([garde.dcw_mode, garde.dcw_scaler]).toEqual(["low", 0.1]);
    expect(champsDcw(garde)).toEqual(["dcw_mode", "dcw_scaler"]);
    expect(appliquerTache(porteur, { dcw: true }).plan).toMatchObject(DCW_OFFICIEL);
  });

  it("ne touche pas au plan reçu, qui se rend avec la correction puis sans elle", () => {
    const plan = { ...PLAN };
    appliquerTache(plan, { dcw: true });
    expect(champsDcw(plan)).toEqual([]);
    expect(champsDcw(appliquerTache(plan, {}).plan)).toEqual([]);
  });
});

describe("le modèle de rendu", () => {
  // LE DÉFAUT QUE CES CAS EMPÊCHENT, mesuré en posant un second débruiteur dans le dossier des
  // modèles : `ace-synth` les enregistre tous les deux, et sans `synth_model` il prend le premier
  // par ordre de nom. Le journal annonçait alors `acestep-v15-base-Q6_K.gguf -> DiT` pour un rendu
  // réglé sur huit pas, qui est la valeur du modèle rapide. Un fichier déposé à côté changeait le
  // son sans que rien ne le dise.
  it("est nommé dans TOUTE requête de rendu, quelle que soit la tâche", () => {
    for (const tache of Object.keys(TACHES)) {
      const r = appliquerTache(PLAN, optionsCompletes(tache));
      expect(r.plan?.synth_model, `${tache} ne nomme pas son modèle`).toBeTruthy();
    }
  });

  it("est le modèle rapide par défaut, celui sur lequel les réglages sont taillés", () => {
    expect(appliquerTache(PLAN, {}).plan?.synth_model).toBe(MODELE_RAPIDE);
  });

  it("laisse un plan qui nomme déjà son modèle garder le sien", () => {
    const choisi = { ...PLAN, synth_model: "acestep-v15-base-Q6_K.gguf" };
    expect(appliquerTache(choisi, {}).plan?.synth_model).toBe("acestep-v15-base-Q6_K.gguf");
  });

  it("se choisit par un identifiant, que le processus principal traduit en fichier", () => {
    expect(Object.keys(MODELES).length, "la table doit porter les trois débruiteurs").toBe(3);
    expect(Object.values(MODELES).sort()).toEqual([MODELE_BASE, MODELE_RAPIDE, MODELE_SFT].sort());
    for (const [id, fichier] of Object.entries(MODELES)) {
      const r = appliquerTache(PLAN, { tache: "text2music", modele: id });
      expect(r.ok, id).toBe(true);
      expect(r.plan?.synth_model, id).toBe(fichier);
    }
  });

  it("refuse un identifiant inconnu, et d'abord un nom de fichier venu de la page", () => {
    // LA PAGE NE NOMME AUCUN FICHIER : ce qui part dans `synth_model` est cherché parmi ceux du
    // dossier des modèles. `constructor` éprouve la lecture de la table par ses propres clés.
    for (const modele of [MODELE_BASE, MODELE_RAPIDE, MODELE_SFT, "../modele.gguf", "constructor", "Base", "SFT"]) {
      const r = appliquerTache(PLAN, { tache: "text2music", modele });
      expect(r.ok, `« ${modele} » devrait être refusé`).toBe(false);
      expect(r.erreur).toContain(modele);
    }
  });

  it("laisse la tâche décider quand aucun modèle n'est choisi", () => {
    for (const modele of [undefined, ""]) {
      for (const [tache, fiche] of Object.entries(TACHES)) {
        const r = appliquerTache(PLAN, { ...optionsCompletes(tache), modele });
        expect(r.plan?.synth_model, `${tache}, modèle ${String(modele)}`).toBe(fiche.base ? MODELE_BASE : MODELE_RAPIDE);
      }
    }
  });
});

describe("les pas et le glissement", () => {
  // ZÉRO VEUT DIRE « LA VALEUR DU MODÈLE », mesuré le 2026-10-31 : les deux champs absents, le
  // moteur résout `steps=8, shift=3.0` sur le rapide et `steps=50, shift=1.0` sur la base. Un zéro
  // écrit dans la requête serait au contraire une valeur, et ne suivrait plus le modèle.
  it("ne sont pas écrits à zéro, ni sur ce qui n'est pas un nombre positif", () => {
    for (const valeur of [0, -1, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      const plan = appliquerTache(PLAN, { pas: valeur, shift: valeur }).plan ?? {};
      expect(Object.hasOwn(plan, "inference_steps"), `pas ${String(valeur)}`).toBe(false);
      expect(Object.hasOwn(plan, "shift"), `glissement ${String(valeur)}`).toBe(false);
    }
  });

  it("sont écrits tels quels quand ils sont posés", () => {
    const plan = appliquerTache(PLAN, { pas: 50, shift: 1 }).plan ?? {};
    expect(plan.inference_steps).toBe(50);
    expect(plan.shift).toBe(1);
  });
});

describe("la plage de retouche", () => {
  it("écrit début et fin dans le plan", () => {
    const r = appliquerTache(PLAN, { tache: "repaint", audioSource: SOURCE, debut: 3, fin: 9 });
    expect(r.ok).toBe(true);
    expect(r.plan?.repainting_start).toBe(3);
    expect(r.plan?.repainting_end).toBe(9);
  });

  it("refuse une plage dont la fin n'est pas après le début, comme le moteur le ferait", () => {
    for (const [debut, fin] of [[6, 2], [4, 4]]) {
      const r = appliquerTache(PLAN, { tache: "repaint", audioSource: SOURCE, debut, fin });
      expect(r.ok, `[${debut}, ${fin}] devrait être refusée`).toBe(false);
      expect(r.erreur).toMatch(/fin/);
    }
  });

  it("refuse une retouche sans plage", () => {
    const r = appliquerTache(PLAN, { tache: "repaint", audioSource: SOURCE });
    expect(r.ok).toBe(false);
  });
});

describe("le prolongement", () => {
  it("ajoute avant le début par une plage négative", () => {
    // MESURÉ : sur une source de 11,84 s, la plage [-8, 0] rend 19,84 s.
    expect(plageProlongement("avant", 8, 11.84)).toEqual({ debut: -8, fin: 0 });
  });

  it("ajoute après la fin en partant de la durée de la source", () => {
    expect(plageProlongement("apres", 8, 11.84)).toEqual({ debut: 11.84, fin: 19.84 });
  });

  it("ne produit JAMAIS une plage que le moteur refuserait", () => {
    // C'est la propriété que ce calcul doit garantir, et elle est éprouvée sur les deux côtés,
    // des ajouts minuscules aux durées de source nulles.
    for (const cote of ["avant", "apres"]) {
      for (const ajout of [0.001, 0.5, 8, 600]) {
        for (const duree of [0, 0.1, 11.84, 3600]) {
          const p = plageProlongement(cote, ajout, duree);
          expect(p, `${cote} ${ajout} ${duree}`).not.toBeNull();
          expect(p!.fin, `${cote} ${ajout} ${duree}`).toBeGreaterThan(p!.debut);
        }
      }
    }
  });

  it("rend néant pour un ajout nul ou absurde, plutôt qu'une plage vide", () => {
    for (const ajout of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(plageProlongement("apres", ajout, 11.84), `ajout ${ajout}`).toBeNull();
    }
  });

  it("passe par la retouche, et le plan sort avec sa plage", () => {
    const r = appliquerTache(PLAN, {
      tache: "repaint", audioSource: SOURCE,
      prolongement: { cote: "avant", ajout: 8 }, dureeSource: 11.84,
    });
    expect(r.ok).toBe(true);
    expect(r.plan?.repainting_start).toBe(-8);
    expect(r.plan?.repainting_end).toBe(0);
  });

  it("refuse un prolongement nul plutôt que d'écrire une plage vide", () => {
    const r = appliquerTache(PLAN, {
      tache: "repaint", audioSource: SOURCE,
      prolongement: { cote: "apres", ajout: 0 }, dureeSource: 11.84,
    });
    expect(r.ok).toBe(false);
  });
});

describe("les dosages de reprise", () => {
  it("n'écrit les deux dosages que pour les reprises", () => {
    for (const tache of Object.keys(TACHES)) {
      const r = appliquerTache(PLAN, optionsCompletes(tache));
      const attendu = tache === "cover" || tache === "cover-nofsq";
      expect(Object.hasOwn(r.plan ?? {}, "audio_cover_strength"), `dosage sur ${tache}`).toBe(attendu);
      expect(Object.hasOwn(r.plan ?? {}, "cover_noise_strength"), `bruit sur ${tache}`).toBe(attendu);
    }
  });
});

describe("la graine de planification", () => {
  // LE DÉFAUT QUE CES CAS EMPÊCHENT, mesuré sur la vraie chaîne : la requête portait `seed` et
  // non `lm_seed`, donc le modèle de langue tirait sa propre graine au hasard. Deux planifications
  // de même graine rendaient 79 s à 111 BPM, puis 200 s à 158 BPM. Le réglage « Graine » promettait
  // un plan reproductible et ne le donnait pas.
  //
  // LA FORME DU PIÈGE, et c'est elle qu'on garde : DEUX champs de graine, un seul renseigné. Les
  // cas ci-dessous cherchent donc tout champ dont le nom se termine par `seed`, sans en nommer
  // aucun : un troisième champ de graine qui apparaîtrait dans le moteur tomberait ici.
  it("ne laisse JAMAIS un champ de graine partir sans les autres", () => {
    for (const graine of [0, 1, 7, 999999]) {
      const requete = requetePlanification({ description: "test", graine });
      const champs = champsDeGraine(requete);
      expect(champs.length, `graine ${graine} : aucun champ de graine`).toBeGreaterThan(1);
      for (const champ of champs) {
        expect(requete[champ], `${champ} pour la graine ${graine}`).toBe(graine);
      }
    }
  });

  it("n'écrit aucun champ de graine quand aucune graine n'est posée", () => {
    for (const graine of [-1, undefined, Number.NaN]) {
      const requete = requetePlanification({ description: "test", graine });
      expect(champsDeGraine(requete), `graine ${graine}`).toEqual([]);
    }
  });

  it("porte les deux champs que le moteur honore", () => {
    // Mesuré : `lm_seed` posé, deux appels rendent un plan identique à l'octet.
    expect(champsDeGraine(requetePlanification({ graine: 3 }))).toEqual(["lm_seed", "seed"]);
  });
});

describe("le mode de planification", () => {
  it("écrit chacun des modes que le moteur connaît", () => {
    for (const mode of Object.keys(MODES)) {
      expect(requetePlanification({ mode }).lm_mode, mode).toBe(mode);
    }
  });

  it("n'écrit aucun mode quand il est absent ou inconnu", () => {
    for (const mode of [undefined, "", "reecrire", "GENERATE"]) {
      expect(Object.hasOwn(requetePlanification({ mode }), "lm_mode"), `mode ${mode}`).toBe(false);
    }
  });
});

describe("le tempo du plan", () => {
  // LE DÉFAUT QUE CE RÉGLAGE RÉPARE, relevé sur onze plans le 2026-12-07 : le planificateur écrit un
  // tempo sans rapport avec la description, 188 battements par minute pour un violon « slow », et
  // rien ne permettait de l'imposer. Le moteur garde un `bpm` posé dans la requête, de 30 à 300.
  const { TEMPO_DU_PLAN } = createRequire(import.meta.url)("./acestep-plan.cjs") as {
    TEMPO_DU_PLAN: { min: number; max: number };
  };
  const DEMANDE = { description: "test", paroles: "[Instrumental]", dureeSec: 30, graine: 3 };

  it("la table porte les bornes de l'arbre du moteur", () => {
    expect(TEMPO_DU_PLAN).toEqual({ min: 30, max: 300 });
    expect(Object.isFrozen(TEMPO_DU_PLAN)).toBe(true);
  });

  it("N'ÉCRIT RIEN QUAND IL N'EST PAS DEMANDÉ : la requête est celle d'avant le réglage", () => {
    const sans = requetePlanification(DEMANDE);
    expect(Object.hasOwn(sans, "bpm")).toBe(false);
    for (const tempo of [0, -1, -120, undefined, null, Number.NaN, Number.POSITIVE_INFINITY, "90", "", true]) {
      const requete = requetePlanification({ ...DEMANDE, tempo });
      expect(Object.hasOwn(requete, "bpm"), `tempo ${String(tempo)}`).toBe(false);
      expect(requete, `tempo ${String(tempo)}`).toEqual(sans);
    }
  });

  it("écrit un tempo demandé, d'une borne à l'autre, sans toucher au reste de la requête", () => {
    const sans = requetePlanification(DEMANDE);
    for (const tempo of [TEMPO_DU_PLAN.min, 60, 120, 188, TEMPO_DU_PLAN.max]) {
      expect(requetePlanification({ ...DEMANDE, tempo }), `tempo ${tempo}`).toEqual({ ...sans, bpm: tempo });
    }
  });

  it("ramène à la borne un tempo que le modèle n'a jamais vu", () => {
    expect(requetePlanification({ ...DEMANDE, tempo: 12 }).bpm).toBe(TEMPO_DU_PLAN.min);
    expect(requetePlanification({ ...DEMANDE, tempo: 0.4 }).bpm).toBe(TEMPO_DU_PLAN.min);
    expect(requetePlanification({ ...DEMANDE, tempo: 400 }).bpm).toBe(TEMPO_DU_PLAN.max);
  });

  it("ARRONDIT, car le moteur lit un entier et tronquerait 72,6 en 72", () => {
    expect(requetePlanification({ ...DEMANDE, tempo: 72.6 }).bpm).toBe(73);
    expect(requetePlanification({ ...DEMANDE, tempo: 72.4 }).bpm).toBe(72);
    expect(Number.isInteger(requetePlanification({ ...DEMANDE, tempo: 299.7 }).bpm)).toBe(true);
  });

  it("ne touche pas aux options reçues", () => {
    const options = { ...DEMANDE, tempo: 72.6 };
    requetePlanification(options);
    expect(options).toEqual({ ...DEMANDE, tempo: 72.6 });
  });
});

describe("le plan reçu", () => {
  it("n'est jamais modifié, car le même plan se rend plusieurs fois", () => {
    const original = { ...PLAN };
    appliquerTache(PLAN, optionsCompletes("repaint"));
    appliquerTache(PLAN, optionsCompletes("cover"));
    expect(PLAN).toEqual(original);
  });

  it("garde ce que le planificateur a décidé", () => {
    const r = appliquerTache(PLAN, optionsCompletes("cover"));
    expect(r.plan?.caption).toBe(PLAN.caption);
    expect(r.plan?.duration).toBe(PLAN.duration);
  });
});

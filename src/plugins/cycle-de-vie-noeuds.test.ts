// plugins/cycle-de-vie-noeuds.test.ts — Les transitions d'un nœud, éprouvées sur les 448 d'un coup.
//
// POURQUOI CE BANC EXISTE, demandé par Fabien : « si une petite chose est modifiée, on doit revoir
// les 448 composants dans le détail, un à un. Ce n'est pas tenable. » C'est ce banc qui remplace
// cette revue : une passe mécanique sur toutes les fiches, pour chaque transition qu'un nœud subit.
//
// IL N'EXÉCUTE AUCUN COMPOSANT, ET C'EST VOULU. Faire tourner quatre cent quarante-huit exécuteurs
// demanderait des entrées, des modèles, du réseau et des minutes ; et ce n'est pas ce qui casse. Ce
// qui casse, ce sont les TRANSITIONS : ce qu'un nœud garde et oublie quand on le remet à zéro, quand
// on bouge un réglage, quand on le copie. Le banc fabrique donc l'état qu'un run laisse, à partir de
// ce que la fiche déclare, et éprouve les transitions dessus.
//
// CE QUI L'A RENDU POSSIBLE. Deux choses, et aucune n'existait il y a peu. Les règles ont quitté le
// crochet React pour `core/cycle-de-vie.ts`, où elles s'appellent sans monter React. Et un exécuteur
// peut déclarer ce qu'il montre, par `affichage` et `designe` : avant ce canal, un test générique ne
// pouvait pas savoir ce qu'il devait vérifier, puisque chaque composant écrivait où il voulait dans
// un sac anonyme.
//
// CE QU'IL NE VOIT PAS, et il faut le dire. Il éprouve les règles, pas leur câblage : un appelant
// qui n'emploierait pas ces fonctions lui échapperait. C'est exactement le défaut du 2026-09-28, où
// le même geste avait deux implémentations ; le dernier cas de ce fichier garde cette porte-là.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { apresCopie, apresEffacement, champsAReporter, CANAUX_DECLARES, urlsARevoquer, urlsDUnResultat, urlsLachees } from "../core/cycle-de-vie";
import { CHAMPS_GARDES_AU_REGLAGE, CLASSES } from "../core/classes-de-champs";
import { toutesLesFiches } from "./catalogue-pret";
import "../audio/adaptateur";

const fiches = toutesLesFiches;

/**
 * L'état qu'un run laisse sur un nœud de cette fiche.
 *
 * Il porte les trois natures à la fois : la saisie de la personne, ce que le run a produit, ce que
 * le run a désigné de ses entrées. C'est le seul état où les trois transitions se distinguent.
 */
function etatApresUnRun(fiche: { parametres?: { nom: string; defaut?: unknown }[] }) {
  const parametres: Record<string, unknown> = {};
  for (const p of fiche.parametres ?? []) parametres[p.nom] = p.defaut ?? 0;
  return {
    ficheId: "peu-importe",
    parametres,
    // Saisie : un fichier chargé à la main, et son nom.
    audioFichier: { nom: "charge-a-la-main.wav" },
    audioNom: "charge-a-la-main.wav",
    // Produit par le run, dont une URL d'objet qu'il faudra révoquer.
    audioResultatUrl: "blob:http://localhost/abcdef",
    audioResultatMessage: "fait",
    tempsExecution: 42,
    _affichage: { dessin: [1, 2, 3] },
    // Désigné des entrées.
    _designe: { sons: { 0: "tampon-d-amont" } },
  };
}

describe("les transitions d'un nœud, sur toutes les fiches", () => {
  it("il y a bien des fiches à éprouver", () => {
    // Sans ce plancher, un registre vide ferait passer tout le fichier au vert.
    expect(fiches.length).toBeGreaterThan(400);
  });

  it("UNE REMISE À ZÉRO N'ÉPARGNE RIEN DE CE QU'UN RUN A PRODUIT", () => {
    const fautives: string[] = [];
    for (const f of fiches) {
      const { etat } = apresEffacement(etatApresUnRun(f as never), CLASSES);
      const restes = [...CLASSES.resultat].filter((c) => etat[c] !== undefined);
      if (restes.length) fautives.push(`${f.id} : ${restes.join(", ")}`);
    }
    expect(fautives, "un résultat survivant décrit une exécution qui n'a plus lieu").toEqual([]);
  });

  it("ET ELLE NE TOUCHE JAMAIS À CE QUE LA PERSONNE A SAISI", () => {
    const fautives: string[] = [];
    for (const f of fiches) {
      const avant = etatApresUnRun(f as never);
      const { etat, saisiesSauvees } = apresEffacement(avant, CLASSES);
      if (saisiesSauvees.length) fautives.push(`${f.id} : ${saisiesSauvees.join(", ")}`);
      if (etat.audioFichier === undefined) fautives.push(`${f.id} : le fichier chargé a disparu`);
      if (etat.parametres !== avant.parametres) fautives.push(`${f.id} : les réglages ont bougé`);
    }
    expect(fautives, "un champ de saisie effacé fait perdre le travail de la personne").toEqual([]);
  });

  it("UN RÉGLAGE PÉRIME CE QUE LE NŒUD A CALCULÉ, ET GARDE CE QU'IL A REÇU", () => {
    // La transition qui a coûté le plus cher : effacer ici ce que le run avait désigné de ses
    // entrées arrête l'écoute vivante d'un montage au premier gain bougé.
    const fautives: string[] = [];
    for (const f of fiches) {
      const { etat } = apresEffacement(etatApresUnRun(f as never), CLASSES, CHAMPS_GARDES_AU_REGLAGE);
      if (etat._designe === undefined) fautives.push(`${f.id} : le désigné a été effacé`);
      if (etat._affichage !== undefined) fautives.push(`${f.id} : l'affichage a survécu`);
      if (etat.audioResultatUrl !== undefined) fautives.push(`${f.id} : la sortie périmée a survécu`);
      if (etat.audioFichier === undefined) fautives.push(`${f.id} : le fichier chargé a disparu`);
    }
    expect(fautives).toEqual([]);
  });

  it("UN COPIER-COLLER N'EMPORTE AUCUN RÉSULTAT, ni le média local", () => {
    const fautives: string[] = [];
    for (const f of fiches) {
      const copie = apresCopie(etatApresUnRun(f as never), CLASSES);
      const resultats = Object.keys(copie).filter((c) => CLASSES.resultat.has(c));
      if (resultats.length) fautives.push(`${f.id} : ${resultats.join(", ")}`);
      if (copie.audioFichier !== undefined) fautives.push(`${f.id} : le média local est dupliqué`);
      if (copie.parametres === undefined) fautives.push(`${f.id} : les réglages ne suivent pas`);
    }
    expect(fautives, "un nœud collé afficherait le son de l'original sans avoir tourné").toEqual([]);
  });

  it("TOUTE URL D'OBJET PRODUITE PAR UN RUN EST RÉVOQUÉE", () => {
    const fautives: string[] = [];
    for (const f of fiches) {
      const urls = urlsARevoquer(etatApresUnRun(f as never), CLASSES);
      if (!urls.includes("blob:http://localhost/abcdef")) fautives.push(f.id);
    }
    expect(fautives, "une URL non révoquée tient un blob en mémoire par nœud et par run").toEqual([]);
  });

  // ═══ ET L'ON REGARDE DEDANS, CE QUI MANQUAIT ═══
  //
  // Relevé le 2026-10-26 : le nettoyage ne lisait que le PREMIER NIVEAU, or le canal d'affichage
  // est un OBJET. Cinq composants y déposent une URL de film — « Incruster les sous-titres »,
  // « Extraire une vidéo », « Montage vidéo », « Séparer image et son », « Démonstration » — et
  // aucune n'était révoquée.
  describe("une URL posée DANS le canal d'affichage", () => {
    const resultat = (affichage: unknown) => ({ _affichage: affichage });

    it("EST RÉCOLTÉE, là où le premier niveau seul ne la voyait pas", () => {
      expect(urlsARevoquer(resultat({ url: "blob:http://localhost/film", octets: 12 }), CLASSES))
        .toEqual(["blob:http://localhost/film"]);
    });

    it("QUEL QUE SOIT LE NOM DE SA CLÉ, et c'est ce qui condamne l'autre réparation", () => {
      // Quatre composants écrivent `url`, le cinquième `videoUrl`. Une liste de noms aurait oublié
      // le cinquième, exactement comme les quatre noms énumérés à la main en avaient oublié quatre.
      expect(urlsARevoquer(resultat({ videoUrl: "blob:http://localhost/demo" }), CLASSES))
        .toEqual(["blob:http://localhost/demo"]);
    });

    it("et une liste d'objets est parcourue", () => {
      expect(urlsARevoquer(resultat([{ url: "blob:a" }, { url: "blob:b" }]), CLASSES))
        .toEqual(["blob:a", "blob:b"]);
    });

    it("MAIS UN TAMPON N'EST PAS PARCOURU : ce serait payer le contenu du son qu'on efface", () => {
      // `Object.values` sur un `Float32Array` rend ses millions de nombres un par un. Le cas le
      // mesure : un million d'échantillons doit se traverser en un clin d'œil, et ne rien rendre.
      const debut = Date.now();
      const urls = urlsARevoquer(resultat({ son: new Float32Array(1_000_000), url: "blob:c" }), CLASSES);
      expect(urls).toEqual(["blob:c"]);
      expect(Date.now() - debut, "parcourir le tampon se verrait ici").toBeLessThan(200);
    });

    it("et la descente est BORNÉE à trois objets traversés, ce qui se dit plutôt que de se découvrir", () => {
      // Le canal d'affichage demande UN niveau, une liste d'objets plats en demande DEUX ; trois
      // laissent donc une marge. Au-delà, on ne récolte plus — une borne vaut mieux qu'un parcours
      // qui suivrait un cycle sans fin dans un état qu'on n'a pas écrit.
      expect(urlsARevoquer(resultat({ a: { b: "blob:atteint" } }), CLASSES)).toEqual(["blob:atteint"]);
      expect(urlsARevoquer(resultat({ a: { b: { c: "blob:limite" } } }), CLASSES)).toEqual(["blob:limite"]);
      expect(urlsARevoquer(resultat({ a: { b: { c: { d: "blob:trop" } } } }), CLASSES)).toEqual([]);
    });

    it("ET CE QU'UN RÉGLAGE GARDE RESTE GARDÉ, jusque dans ce que le canal contient", () => {
      const etat = { _designe: { url: "blob:http://localhost/garde" } };
      expect(urlsARevoquer(etat, CLASSES, CHAMPS_GARDES_AU_REGLAGE)).toEqual([]);
    });
  });

  // UN AFFICHAGE REMPLACÉ PAR UN RUN, et un résultat oublié : point A6 de la revue du 2026-10-31.
  describe("ce qu'un affichage remplacé lâche, et ce qu'un résultat oublié porte", () => {
    it("L'AFFICHAGE D'AVANT LÂCHE CE QUE LE NOUVEAU NE TIENT PLUS, et rien d'autre", () => {
      expect(urlsLachees({ url: "blob:1", nom: "a" }, { url: "blob:2", nom: "a" })).toEqual(["blob:1"]);
      expect(urlsLachees({ url: "blob:1" }, { url: "blob:1" }), "le cache rend la même adresse").toEqual([]);
      expect(urlsLachees({ url: "blob:1" }, undefined), "un run qui ne montre plus rien").toEqual(["blob:1"]);
      expect(urlsLachees(undefined, { url: "blob:2" }), "un premier run").toEqual([]);
      expect(urlsLachees([{ url: "blob:a" }, { url: "blob:b" }], [{ url: "blob:b" }])).toEqual(["blob:a"]);
    });

    it("UN RÉSULTAT OUBLIÉ REND TOUTES SES ADRESSES, du premier niveau comme du canal", () => {
      expect(urlsDUnResultat({
        audioResultatUrl: "blob:son", audioResultatNom: "a.wav",
        _affichage: { url: "blob:film", octets: 3 },
      })).toEqual(["blob:son", "blob:film"]);
    });
  });

  it("UN RÉGLAGE NE RÉVOQUE PAS CE QU'IL GARDE", () => {
    // Une URL gardée puis révoquée serait pire qu'une fuite : la vue montrerait une source morte.
    const etat = { ...etatApresUnRun(fiches[0] as never), _designe: "blob:http://localhost/garde" };
    expect(urlsARevoquer(etat, CLASSES, CHAMPS_GARDES_AU_REGLAGE)).not.toContain("blob:http://localhost/garde");
  });

  it("CHAQUE TRANSITION N'A QU'UNE IMPLÉMENTATION, et c'est ce qui manquait le plus", () => {
    // LE DÉFAUT QUE CE CAS GARDE FERMÉ. « Changer un réglage » avait deux points d'appel, celui du
    // nœud et celui de l'inspecteur, et ils avaient divergé : régler depuis le nœud marchait, régler
    // depuis l'inspecteur arrêtait l'écoute. Un commentaire disait déjà « il y en a deux dans ce
    // fichier » ; le dire n'a rien empêché. Le banc ci-dessus éprouve les règles, pas leur câblage :
    // sans ce cas, une seconde copie du geste lui échapperait entièrement.
    // LE GESTE VIT DANS `useRelanceApresReglage.ts` depuis le 2026-11-01 ; ses deux appelants, le
    // nœud et l'inspecteur, sont restés dans `App.tsx`. Les deux fichiers sont lus, et `App.tsx` ne
    // doit plus appeler la remise à zéro pour réglage lui-même.
    const app = readFileSync(join("src", "ui", "App.tsx"), "utf8");
    const relance = readFileSync(join("src", "ui", "hooks", "useRelanceApresReglage.ts"), "utf8");
    const appels = (source: string, motif: RegExp) => (source.match(motif) ?? []).length;
    expect(appels(relance, /reinitialiserPourReglage\(/g), "un seul appelant pour « changer un réglage »").toBe(1);
    expect(appels(app, /reinitialiserPourReglage\(/g), "et aucun hors du crochet").toBe(0);
    expect(appels(app, /changerReglage\(/g), "un seul point d'entrée, appelé par le nœud et l'inspecteur")
      .toBeLessThanOrEqual(3);
    // `App.tsx` N'ÉCRIT AUCUNE RÈGLE DU CYCLE D'UN NŒUD, depuis le 2026-11-19. Le point 3 du diagnostic
    // d'`ARCHITECTURE.md` lui reprochait d'en concentrer : la suppression y révoquait elle-même les URL
    // de résultats, par une seconde règle qui ne voyait que le premier niveau, et le geste des zones y
    // oubliait le nœud et remettait son aval à zéro en ligne. Les deux passent par `useRemiseAZero.ts`.
    // Les formes sont cherchées, et non un nom de variable : une révocation, une remise à zéro de
    // l'aval, une commande du moteur qui oublie ou remet à zéro.
    expect(appels(app, /\brevokeObjectURL\s*\(/g), "aucune révocation d'URL écrite dans App.tsx").toBe(0);
    expect(appels(app, /\breinitialiserAval\s*\(/g), "aucune remise à zéro de l'aval écrite dans App.tsx").toBe(0);
    expect(appels(app, /genre\s*:\s*["'](?:oublier|remettreAZero)["']/g),
      "aucune commande d'oubli ou de remise à zéro écrite dans App.tsx").toBe(0);
  });
});

// ── D'OÙ VIENT CE QU'UN NŒUD MONTRE, ET D'OÙ IL NE VIENT JAMAIS ──
//
// LE DÉFAUT QUE CES CAS GARDENT FERMÉ, relevé par Fabien : « run, le cercle apparait, reset puis
// run, le cercle a disparu ainsi que le lecteur ». Le moteur reporte sur le nœud vivant les champs
// préfixés d'un blanc souligné qu'il trouve dans l'INSTANTANÉ pris au début du run. Une remise à
// zéro pose `_affichage` à `undefined` : la clé EXISTE, `Object.keys` la voit, et ce report
// remplaçait donc par `undefined` l'affichage que le run venait de produire. Sans remise à zéro, la
// clé porte la valeur du run PRÉCÉDENT, et l'écran montre alors une exécution qui n'est plus la
// bonne, sans que rien ne le dise.
//
// ET DEUX FAUTES SE MASQUAIENT L'UNE L'AUTRE. Le cache ne portait pas ces deux canaux : un nœud
// sauté ne repassait donc rien, et le moteur posait `undefined`. Cela ne se voyait pas, parce que le
// report remettait par-dessus la valeur de l'instantané. Corriger le report seul aurait vidé l'écran
// à chaque succès de cache ; corriger le cache seul n'aurait rien changé. Les deux ensemble, donc,
// et ces cas tiennent les deux.
describe("les deux canaux déclarés ne viennent que de l'exécuteur ou du cache", () => {
  it("LE REPORT DE L'INSTANTANÉ NE TOUCHE JAMAIS UN CANAL DÉCLARÉ", () => {
    const rapporte = champsAReporter({
      _carteHtmlUrl: "file:///carte/index.html",
      _affichage: { dessin: "celui d'avant" },
      _designe: { sons: "ceux d'avant" },
      parametres: {},
    });
    expect(rapporte, "un champ autonome doit continuer de passer").toEqual({
      _carteHtmlUrl: "file:///carte/index.html",
    });
  });

  it("ET IL NE LE TOUCHE PAS DAVANTAGE QUAND LA REMISE À ZÉRO L'A LAISSÉ À `undefined`", () => {
    // C'est le cas exact du défaut : la clé existe, sa valeur est `undefined`, et `Object.keys` la
    // voit. Un report naïf écrasait donc l'affichage neuf par ce vide-là.
    const efface = apresEffacement(etatApresUnRun(fiches[0] as never), CLASSES).etat;
    expect(Object.prototype.hasOwnProperty.call(efface, "_affichage"),
      "la remise à zéro pose bien la clé, et c'est ce qui rendait le défaut possible").toBe(true);
    expect(efface._affichage).toBeUndefined();
    const rapporte = champsAReporter(efface);
    expect(rapporte === null || !("_affichage" in rapporte), "le vide ne doit pas être reporté").toBe(true);
    expect(rapporte === null || !("_designe" in rapporte)).toBe(true);
  });

  it("un nœud sans aucun champ autonome ne fait rien reporter", () => {
    expect(champsAReporter({ parametres: {}, _affichage: { x: 1 } })).toBeNull();
  });

  // ET UN EXÉCUTEUR NE LES RELIT PAS DANS `ctx.noeud.data`, où ils ne sont jamais : le run y trouve
  // l'instantané du graphe, et ce que le run d'avant a montré vit dans `ui/resultats.ts`. Relevé le
  // 2026-11-16 : cinq exécuteurs de film y cherchaient leur film précédent pour le révoquer, et ne
  // le trouvaient jamais ; c'est `lacherAffichage` de `ui/correctif-resultat.ts` qui révoque. Une
  // lecture morte fait croire qu'une révocation a lieu là où elle n'a pas lieu.
  it("AUCUN EXÉCUTEUR NE RELIT UN CANAL DÉCLARÉ DANS LES DONNÉES DE SON NŒUD", () => {
    const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, " ").split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");
    const lectures = readdirSync("src/plugins")
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .flatMap((f) => [...code(readFileSync(join("src", "plugins", f), "utf8")).matchAll(/noeud\.data\b[^;]*?\._(affichage|designe)\b/g)]
        .map((m) => `${f} : _${m[1]}`));
    expect(lectures, "un canal déclaré se lit dans le magasin des résultats, jamais sur le nœud").toEqual([]);
  });

  it("les deux canaux déclarés sont bien ceux que le moteur efface à la remise à zéro", () => {
    // Si l'un des deux quittait `CHAMPS_RESULTAT`, il ne serait plus effacé et l'écran décrirait un
    // run qui n'a plus lieu ; s'il n'était pas dans `CANAUX_DECLARES`, le report le ressusciterait.
    for (const canal of CANAUX_DECLARES) {
      expect(CLASSES.resultat.has(canal), `${canal} doit être effacé par une remise à zéro`).toBe(true);
    }
  });

  it("LE CÂBLAGE SUIT : le moteur range les canaux au cache, les en ressort, et passe par la règle", () => {
    // Le banc ci-dessus éprouve la règle, pas son câblage. Ces trois lectures gardent les trois
    // endroits du moteur où le défaut se tenait.
    // LA PASSE A QUITTÉ LE CROCHET À LA PIÈCE P5A (`ui/moteur/passe.ts`) : les deux se lisent.
    const moteur = readFileSync(join("src", "ui", "hooks", "useExecutionGraphe.ts"), "utf8")
      + readFileSync(join("src", "ui", "moteur", "passe.ts"), "utf8");
    // L'ENTRÉE DE CACHE S'ÉCRIT DANS LE CŒUR depuis le 2026-11-11 (`core/execution.ts`, pièce 2 du
    // plan du runtime), par l'écriture que le crochet lui prête : c'est là qu'on la cherche.
    const retour = readFileSync(join("src", "core", "execution.ts"), "utf8");
    expect(retour, "le cache doit ranger les deux canaux, sans quoi un nœud sauté vide son écran")
      .toMatch(/ecrireCache\([^)]*affichage:\s*res\.affichage[^)]*designe:\s*res\.designe/s);
    // LE SUCCÈS DE CACHE S'APPLIQUE DANS LE CŒUR depuis la pièce 3 du plan du runtime, avec la boucle :
    // c'est là qu'on en cherche les deux formes.
    expect(retour, "et les en ressortir au succès de cache")
      .toMatch(/entreeCache\.affichage\)\s*affichageParNoeud\.set/);
    expect(retour, "et les en ressortir aussi pour le désigné")
      .toMatch(/entreeCache\.designe\)\s*designeParNoeud\.set/);
    // LE REPORT EST FAIT PAR LE MÉNAGE D'APRÈS PASSE depuis le 2026-11-02 (`ui/moteur/menage-apres-passe.ts`,
    // sortie 7 du plan du moteur) : c'est là qu'on le cherche, et le balayage à la main reste
    // interdit des deux côtés, pour qu'il ne revienne pas par le moteur.
    const menage = readFileSync(join("src", "ui", "moteur", "menage-apres-passe.ts"), "utf8");
    expect(menage, "le report doit passer par `champsAReporter`, et non relire `Object.keys` sur place")
      .toMatch(/champsAReporter\(/);
    // Et la boucle de report ne doit plus balayer les clés elle-même : c'est cette boucle-là qui
    // ramassait les canaux déclarés.
    expect((moteur + menage + retour).match(/for \(const cle of Object\.keys\(d\)\)/g) ?? [],
      "plus aucun balayage des champs `_` à la main dans le moteur").toEqual([]);
  });

  // ═══ ET LE CACHE EST PURGÉ PAR LES DEUX GESTES QUI FONT DISPARAÎTRE UN RÉSULTAT ═══
  //
  // POURQUOI CES DEUX CAS EXISTENT, ET C'EST UNE AFFIRMATION À TENIR. Une revue critique du dépôt
  // proposait de poser un plafond en octets sur le cache d'exécution. Mesuré le 2026-10-26 : il ne
  // libérerait RIEN, le cache gardant les MÊMES objets que le magasin des résultats — deux
  // détenteurs, un seul tampon. L'en-tête de `core/cache-execution.ts` porte le relevé.
  //
  // MAIS CE RELEVÉ REPOSE SUR UNE PROPRIÉTÉ, et une affirmation sans garde devient fausse en
  // silence : le cache ne contient que les résultats COURANTS des nœuds PRÉSENTS. Si la remise à
  // zéro ou la suppression cessaient de le purger, il retiendrait les tampons de nœuds qui
  // n'existent plus — une fuite vraie, celle-là, et invisible.
  it("UNE REMISE À ZÉRO PURGE L'ENTRÉE DE CACHE, sans quoi le cache survivrait au résultat", () => {
    // LA REMISE À ZÉRO VIT DANS `useRemiseAZero.ts` depuis le 2026-11-02 (sortie 2 du plan du moteur) :
    // c'est là que ce cas lit la purge. Depuis la pièce P3a du plan des messages, le cache est un
    // objet du moteur (`ui/moteur/cache.ts`) ; depuis la pièce P3b, l'interface ne le tient plus et la
    // purge part en commande `remettreAZero` (`ui/moteur/commandes.ts`).
    const moteur = readFileSync(join("src", "ui", "hooks", "useRemiseAZero.ts"), "utf8");
    const debut = moteur.indexOf("const reinitialiserIds");
    expect(debut, "`reinitialiserIds` a disparu de la remise à zéro").toBeGreaterThan(-1);
    const corps = moteur.slice(debut, moteur.indexOf("const reinitialiser", debut + 30));
    expect(corps, "la remise à zéro doit supprimer l'entrée de cache des nœuds visés")
      .toMatch(/envoyer\(\{ genre: "remettreAZero", ids:/);
  });

  it("ET SUPPRIMER UN NŒUD AUSSI, en passant par la remise à zéro", () => {
    // La suppression ne touche pas au cache elle-même : elle appelle `reinitialiserNoeud`, qui y
    // mène. C'est ce chemin-là que ce cas garde — le couper laisserait le tampon d'un nœud effacé
    // du canevas retenu par le cache jusqu'à la fin de la session.
    const app = readFileSync(join("src", "ui", "App.tsx"), "utf8");
    const debut = app.indexOf("const supprimerNoeud = useCallback");
    expect(debut, "`supprimerNoeud` a disparu").toBeGreaterThan(-1);
    const corps = app.slice(debut, app.indexOf("}, [", debut));
    expect(corps, "supprimer un nœud doit passer par la remise à zéro, qui purge le cache")
      .toMatch(/reinitialiserNoeud\(/);
  });
});

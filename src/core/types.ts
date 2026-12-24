// core/types.ts — Types du moteur et du registre de plugins

import type { ModeMemoire } from "./memoire";

// LA VALEUR TRANSPORTÉE SUR LES ARÊTES N'EST PLUS NOMMÉE ICI, et c'est la dernière chose que le cœur
// savait du domaine audio. Elle l'était sous le nom `TypeValeur`, une union de six types dont
// `AudioBuffer` : le cœur ne manipule les valeurs que de façon opaque, mais il les énumérait.
//
// POURQUOI ELLE A PU PARTIR. Son propre commentaire disait la raison de sa présence : « elle vit
// encore dans le cœur uniquement parce que `core/metastore.ts` et `core/nodes-installes.ts` sont
// mono-domaine ». Ces deux modules fabriquent des fiches dérivées — un méta-composant, un node
// installé à chaud — dont les valeurs ne font que passer ; ils déclarent désormais
// `Registre<unknown, unknown>`, et la raison est tombée.
//
// Chaque domaine déclare donc son union et la passe en paramètre générique : `ValeurAudio` dans
// `audio/types-domaine.ts`, `number | string` dans `core/domaine-nombre.test.ts`. Les contrats
// ci-dessous n'ont aucun défaut, si bien que le compilateur l'exige.

// Contexte d'exécution passé à chaque plugin. Générique sur :
//  - `TValeur`  : le type des valeurs sur les arêtes, propre au domaine ;
//  - `TRuntime` : l'environnement d'exécution opaque du domaine (AudioContext
//    côté audio, `null` côté domaine nombre). Le cœur ne l'utilise jamais, il
//    le transmet tel quel au plugin.
//
// `aretes` et `resultats` ne sont PAS dans le contrat : ce sont des détails
// internes du moteur. Les plugins accèdent aux valeurs via `entree()` et
// `entrees()`. Le cœur garantit que `entree(idx)` est non-null pour les ports
// obligatoires (validation avant exécution — cf. validerGraphe).
//
// `TNom` EST L'UNION DES NOMS DE RÉGLAGE QUE LA FICHE DÉCLARE, et c'est ce qui fait vérifier une
// lecture par le compilateur. Un réglage se lit par son libellé, une chaîne ; sans ce paramètre, un
// nom mal écrit ou un réglage renommé dans sa fiche retombait sans un mot sur le défaut de l'appel.
// La fiche d'un domaine le déduit de ses `parametres` (`plugins/fiche.ts` pour l'audio). Par défaut
// `string` : un contexte qui ne connaît pas sa fiche, celui d'un essai ou d'une fonction d'aide,
// accepte tout nom, comme avant.
export interface ContexteExecution<TValeur, TRuntime, TNom extends string = string> {
  noeud: { id: string; data: Record<string, unknown> };
  runtime: TRuntime;
  repertoireTravail: string;
  // Valeur sur l'entrée `index`. Le cœur garantit qu'elle est non-null pour les
  // ports obligatoires (requis !== false), sauf sur une fiche qui porte
  // `recoitLesEchecs`. Pour les ports optionnels, utiliser `entrees()` qui peut
  // contenir des null.
  entree: (index: number) => TValeur;
  // Toutes les valeurs branchées en entrée (dans l'ordre des arêtes), null pour
  // les entrées non connectées/non calculées. Le filtrage par type (ex. n'en
  // garder que les AudioBuffer) relève du domaine, pas du cœur.
  entrees: () => (TValeur | null)[];
  // Une SORTIE de ce nœud est-elle branchée ? Le cœur connaît les arêtes ; sans cela un plugin ne
  // peut pas savoir si ce qu'il s'apprête à calculer sera lu, et doit le calculer à tout hasard.
  //
  // POURQUOI C'EST DANS LE CONTRAT ET NON DANS UN DOMAINE. Le fait « un câble part-il d'ici » est
  // de la topologie, comme les entrées, et rien de ce qui le décide n'appartient à l'audio ou à
  // aucun autre domaine. C'est ce qui permet à une sortie chère d'être rendue seulement quand elle
  // sert : une sortie audio calculée sur chaque nœud à séquence coûtait 8,6 ms par seconde de son,
  // soit une seconde et demie par nœud sur une pièce de trois minutes, écoutée ou non.
  //
  // FACULTATIF : un appelant qui ne le fournit pas laisse le plugin faire comme avant.
  sortieBranchee?: (index: number) => boolean;
  // L'ENTRÉE `index` VIENT-ELLE D'UN NŒUD EN ERREUR ? La question n'a de réponse vraie que pour une
  // fiche qui porte `recoitLesEchecs` : le moteur ne lance pas les autres quand une entrée a échoué.
  // FACULTATIF, comme la précédente.
  entreeEnEchec?: (index: number) => boolean;
  // LES DEUX LECTEURS SONT DES MÉTHODES, et non des propriétés fléchées, pour qu'une fonction d'aide
  // qui prend le contexte de n'importe quelle fiche (`ContexteAudio`, aux noms libres) reçoive celui
  // d'une fiche aux noms connus. Une propriété le refuserait : son paramètre `TNom` est plus étroit
  // que `string`. Dans l'exécuteur, l'appel reste vérifié.
  paramNombre(nom: TNom, defaut: number): number;
  paramTexte(nom: TNom, defaut: string): string;
  onProgress: (msg: string) => void;
  // CE QUE LE CALCUL VOIT EN CHEMIN, pour la vue de ce nœud : les courbes d'un apprentissage. Des données
  // simples, qui traversent un `postMessage`. La vue les lit par `useEnDirect` (`ui/en-direct.ts`) jusqu'à
  // ce que le nœud rende son `affichage`. Sans effet une fois le run arrêté.
  //
  // FACULTATIF : un banc qui ne le fournit pas laisse le calcul se faire sans rien montrer.
  montrer?: (donnees: Readonly<Record<string, unknown>>) => void;
  // Signal d'annulation du run courant (posé par le moteur si l'utilisateur
  // réinitialise un nœud pendant qu'il tourne — cf. useExecutionGraphe.ts).
  // Optionnel : la plupart des plugins sont assez rapides pour l'ignorer sans
  // conséquence. Un plugin avec une boucle longue (des dizaines de secondes ou
  // plus, ex. traitement piste par piste d'une grande collection) devrait
  // vérifier `signal?.aborted` entre deux itérations pour s'arrêter au plus
  // vite plutôt que de continuer en pure perte après un reset.
  signal?: AbortSignal;
}

// CONTRAT D'ÉCHEC (résumé — détail dans PORTING-A-DOMAIN.md §4) :
//  - un plugin qui échoue DOIT poser `erreur: true` (seul porteur d'un message
//    exploitable) ;
//  - filet du moteur : une sortie entièrement nulle sur un nœud qui a des ports
//    de sortie est traitée comme un échec, SAUF si la fiche déclare
//    `sortieNullePermise` (cf. PluginDef) ;
//  - l'erreur se propage transitivement à toute la descendance, jusqu'au premier nœud qui porte
//    `recoitLesEchecs` (cf. IndicesMoteur), lancé avec l'entrée fautive vide.
export type FonctionPlugin<TValeur, TRuntime, TNom extends string = string> = (ctx: ContexteExecution<TValeur, TRuntime, TNom>) => Promise<{
  valeurs: TValeur[];
  message?: string;
  // Échec déclaré. Ne pas compter sur le filet « tout-null » : lui seul ne
  // fournit aucun message, et un nœud sans port de sortie n'est pas couvert.
  erreur?: boolean;

  // ── Ce que le composant MONTRE, et c'est un canal déclaré ──
  //
  // POURQUOI CES DEUX CHAMPS EXISTENT. Un exécuteur ne pouvait rendre que des valeurs et un
  // message : tout ce qu'une vue de nœud doit afficher passait donc par un contournement,
  // `(ctx.noeud.data as any)._quelqueChose = …`, dans le sac non typé que l'interface partage
  // entre le moteur, les vues, la persistance, le copier-coller et la remise à zéro. Vingt-neuf
  // champs y étaient écrits par douze composants, et comme ce sac n'a ni type ni propriétaire, le
  // sens de chacun devait être redit ailleurs, dans sept ensembles globaux et une douzaine de
  // fichiers réénumérant les mêmes clés. Un contrat global est un contrat que le composant ne peut
  // ni déclarer ni vérifier : c'est ainsi qu'un champ nouveau survivait à une remise à zéro, et
  // qu'une liste modifiée pour un composant changeait le comportement des quatre cent quarante-huit.
  //
  // LES DEUX SE DISTINGUENT PAR CE QU'UN RÉGLAGE PÉRIME, et cela suffit à les classer sans liste.

  /**
   * Ce que ce run a PRODUIT, et que la vue montre.
   *
   * Une remise à zéro l'efface, et un changement de réglage aussi : le réglage vient de rendre
   * faux ce que le run avait calculé.
   */
  affichage?: Record<string, unknown>;

  /**
   * Ce que ce run a DÉSIGNÉ DE SES ENTRÉES, et que la vue montre.
   *
   * Une remise à zéro l'efface, un changement de réglage le garde : régler ce composant ne touche
   * pas à ce qu'il a reçu. C'est ce qui permet d'entendre un montage pendant qu'on le règle.
   *
   * On y DÉSIGNE, on n'y recopie pas : les tampons nommés là vivent déjà dans le cache
   * d'exécution des composants d'amont, et les nommer ne coûte rien de plus.
   */
  designe?: Record<string, unknown>;

  /**
   * Ce que le composant demande AU MOTEUR, et non à une vue.
   *
   * POURQUOI CE TROISIÈME CANAL EXISTE. Quatre composants parlaient déjà au moteur, et aucun n'avait
   * d'endroit pour le faire : ils écrivaient un champ convenu sur le nœud, que le moteur relisait
   * puis remettait à `undefined`. Cela portait un nom, `CHAMPS_SIGNAL_UNIQUE`, et c'était une
   * quatrième liste de noms de champs tenue à la main — la chose même que les deux autres canaux
   * ont supprimée. Un cinquième composant, l'export, écrivait le sien sans figurer dans cette liste.
   *
   * RIEN DE CECI NE SE POSE SUR LE NŒUD. Le moteur le lit dans le retour du run, agit, et n'en
   * garde rien : il n'y a donc ni classe à décider, ni remise à zéro à prévoir, ni champ à oublier.
   * C'est ce qui ramène les classes de trois à deux, la troisième n'ayant jamais décrit que des
   * champs qui n'avaient pas à être là.
   */
  moteur?: DemandeAuMoteur;
}>;

/** Ce qu'un composant peut demander au moteur. Voir `moteur` dans le retour d'un exécuteur. */
export interface DemandeAuMoteur {
  /** Des nœuds et des arêtes à poser sur le canevas, décrits par leur fiche. */
  grapheACreer?: GrapheACreer;
  /** Un composant vient d'être installé : la palette doit se relire. */
  paletteARelire?: boolean;
}

/**
 * Un graphe à poser sur le canevas, décrit par ses fiches.
 *
 * Une arête désigne ses deux bouts par leur RANG dans `nodes`, et non par un identifiant : le
 * composant qui décrit un graphe ne connaît pas les identifiants que le canevas donnera.
 *
 * TOUT CE QUI S'AJOUTE À `ficheId`, `label`, `source` ET `target` EST FACULTATIF, depuis le
 * 2026-11-28 : un composant qui bâtit un graphe RÉGLÉ doit pouvoir dire ses réglages, ses ports et sa
 * disposition, que la pose jetait. Une demande qui n'en porte rien se pose comme avant : en rangée à
 * droite du demandeur, réglages par défaut, premier couple de ports compatible, identifiants neufs.
 */
export interface GrapheACreer {
  nodes: {
    ficheId: string;
    label: string;
    /** Des réglages par leur nom français. Ceux qui manquent gardent leur défaut ; une clé que la fiche n'a pas est écartée et nommée. */
    parametres?: Record<string, number | string>;
    /** La place du nœud, RELATIVE à celle du demandeur. */
    position?: { x: number; y: number };
    /** Le nom donné au nœud, dans les deux langues. */
    nom?: string;
    nomEn?: string;
  }[];
  edges: {
    source: number;
    target: number;
    /** Les rangs des deux ports, quand le demandeur les sait : ils sont alors vérifiés, et non cherchés. */
    sortie?: number;
    entree?: number;
  }[];
  /**
   * Les câbles du demandeur à recopier : celui qui nourrit son entrée `in:entreeDuDemandeur` part
   * aussi vers le nœud de rang `target`, sur son entrée `in:entree`. Le graphe posé se passe ainsi
   * du demandeur, qu'on peut supprimer sans rien débrancher.
   */
  reprises?: { entreeDuDemandeur: number; target: number; entree: number }[];
  /**
   * Ce qui distingue ce graphe des autres que le demandeur peut bâtir. Donnée, elle rend les
   * identifiants déterministes, et un graphe de même signature déjà posé par le même demandeur
   * n'est pas reposé.
   */
  signature?: string;
}

/** Ce qu'un nœud posé par une demande signée retient d'elle : qui l'a demandé, et sous quelle signature. */
export interface EngendrePar {
  demandeur: string;
  signature: string;
}

export interface PortDef {
  // `type` = id d'un type de flux enregistré dans le domaine (voir
  // core/typesFlux). Le domaine audio déclare audio|midi|controle|texte|fichier
  // (spec §3.2) ; un autre domaine peut en déclarer d'autres. La couleur et la
  // compatibilité de connexion sont portées par le registre, plus par le cœur.
  nom: string;
  nomEn?: string;
  type: string;
  /**
   * Une précision sur le type, propre au domaine.
   *
   * ELLE ÉNUMÉRAIT `"stereo" | "mono"`, et c'était du vocabulaire audio dans le cœur — la dernière
   * fuite, trouvée en vérifiant plutôt qu'en la cherchant : mon garde interrogeait les noms de types
   * du domaine, pas son vocabulaire. Le cœur ne lit jamais ce champ ; seules les fiches le déclarent
   * et la documentation générée l'affiche. Il reste donc une chaîne, que chaque domaine remplit des
   * précisions qui ont un sens chez lui.
   */
  sousType?: string;
  dynamique?: boolean;
  // Port obligatoire ? Défaut: true. Le cœur valide (validerGraphe) que tout
  // port requis est connecté avant d'exécuter le nœud. Un port optionnel
  // (requis: false) peut être non connecté — le plugin gère le null via entrees().
  requis?: boolean;
  /**
   * Ce port de modulation pilote CE paramètre-là.
   *
   * POURQUOI SUR LE PORT ET NON AILLEURS. Un nœud doit pouvoir voir plusieurs de ses réglages
   * bouger à la fois — un vrai wah déplace sa coupure ET sa résonance, et mettre deux filtres en
   * série ne reproduit pas un filtre dont deux réglages bougent. Un port unique ne le permet pas,
   * et un port qui accepterait plusieurs courbes ne dirait pas laquelle va où : l'ordre des arêtes
   * déciderait du son, et réordonner un câble le changerait en silence. Un port par paramètre
   * modulable, nommant sa cible, enlève toute ambiguïté — et l'inspecteur en tire directement la
   * liste des réglages effectivement pilotés.
   */
  module?: string;
  /**
   * Un port retiré de l'intérieur d'un outil : il garde son rang, que nomment les câbles des autres, et ne se montre plus.
   * Seul `redériverMeta` en pose : voir `core/meta.ts`.
   */
  ferme?: boolean;
}

/**
 * Les genres de paramètre que le cœur connaît, parce que leur saisie ne suppose aucun domaine.
 *
 * `couleurs` EN FAIT PARTIE, ET CE N'EST PAS UNE EXCEPTION : une liste de couleurs se saisit par un
 * composant qui n'importe que React. N'importe quel domaine peut en vouloir une, comme il peut
 * vouloir un champ de texte ou un chemin de fichier.
 *
 * `case` EST UNE CASE À COCHER, ET SA VALEUR EST UN NOMBRE : 0 décochée, 1 cochée. Un booléen
 * n'aurait pas de place dans `parametres`, qui ne range que des nombres et des textes, et un nombre
 * s'y relit, se compare au défaut et se remet à zéro par les mêmes chemins qu'un curseur. Une fiche
 * la déclare avec `defaut: 0` quand l'option est nouvelle : un graphe enregistré sans elle la relit
 * décochée, donc tel qu'il était.
 */
export type GenreParametreGenerique =
  | "choix" | "curseur" | "texte" | "fichier" | "dossier" | "nombre" | "couleurs" | "case";

/**
 * Le genre d'un paramètre : l'un de ceux du cœur, ou un genre propre au domaine.
 *
 * POURQUOI L'UNION EST OUVERTE. Elle nommait `"sf2instrument"`, c'est-à-dire un préréglage de
 * banque SoundFont : le cœur énumérait un genre de saisie que seul l'audio connaît, et l'inspecteur
 * portait la branche qui le rend. Un domaine d'images aurait hérité d'un genre de paramètre parlant
 * d'instruments. Le domaine déclare donc les siens, et les fait rendre par le registre de
 * `ui/widgets-parametre.ts`.
 *
 * `string & {}` garde l'autocomplétion des genres du cœur tout en acceptant les autres : sans cette
 * intersection, TypeScript réduirait l'union entière à `string` et plus rien ne serait suggéré.
 */
export type GenreParametre = GenreParametreGenerique | (string & {});

export interface ParametreDef {
  nom: string;
  nomEn?: string;
  type?: GenreParametre;
  options?: string[];
  optionsEn?: string[];
  optionIds?: string[];
  /**
   * Les libellés que ce choix a portés autrefois, et l'identifiant que chacun désignait.
   *
   * POURQUOI CE CHAMP EXISTE. Un projet enregistré garde la valeur d'un choix, et cette valeur se
   * résout par le RANG du libellé dans `options` ou `optionsEn`. Renommer un libellé, ou en insérer
   * un, rend donc injoignable une valeur ancienne : le projet rouvert retombe en silence sur le
   * défaut, ce qui change la musique sans rien dire. Ce champ nomme les anciens libellés, et rien
   * d'autre ne peut le faire à sa place : deux composants ont pu porter des libellés différents
   * pour la même option.
   */
  optionsHeritees?: Record<string, string>;
  /**
   * Le préfixe des valeurs que LA MACHINE ajoute à ce choix, au-delà de ses options.
   *
   * POURQUOI CE CHAMP EXISTE. Une liste écrite dans une fiche ne peut pas nommer ce que seule la
   * machine connaît, ses cartes graphiques par exemple. Une valeur qui commence par ce préfixe est
   * donc CONNUE : l'exécution la passe telle quelle au nœud au lieu de la remplacer par le défaut, et
   * c'est le nœud qui dit si la machine la porte. Toute autre valeur inconnue retombe sur le défaut,
   * comme avant. L'inspecteur ajoute ces valeurs à la liste par la source que le domaine déclare pour
   * le préfixe (`ui/options-machine.ts`), et en montre une absente de la machine pour ce qu'elle est.
   */
  prefixeMachine?: string;
  /**
   * Les noms que CE RÉGLAGE a portés autrefois, sous lesquels un projet enregistré le cherche.
   *
   * ═══ POURQUOI IL FAUT CE CHAMP, ET POURQUOI IL N'Y EN A PAS D'AUTRE MOYEN ═══
   *
   * Un projet n'enregistre pas les réglages par un identifiant stable mais par leur LIBELLÉ.
   * Renommer un réglage rend donc injoignable la valeur d'un fichier déjà écrit : le projet
   * rouvert retombe en silence sur le défaut. Le chargement le SIGNALE depuis le 2026-10-25, ce
   * qui était déjà mieux que rien — mais il ne le récupérait pas.
   *
   * LA SEULE AUTRE RÉPARATION A ÉTÉ MESURÉE ET ÉCARTÉE : re-clé-er le catalogue sur des
   * identifiants stables toucherait 1983 réglages et invaliderait tout projet enregistré sur le
   * disque de quelqu'un, qui ne porte que des libellés. Ce champ ne demande, lui, aucun
   * changement de clé : il traduit l'ancien nom au chargement, et ne coûte que la ligne du
   * renommage qui l'a rendu nécessaire. Voir `ui/pertes-chargement.ts`.
   *
   * UN NOM HÉRITÉ NE PEUT PAS ÊTRE CELUI D'UN RÉGLAGE VIVANT de la même fiche : il volerait sa
   * valeur. `src/plugins/noms-herites.test.ts` le refuse.
   */
  nomsHerites?: string[];
  /**
   * Ce par quoi se multiplie, au chargement, une valeur trouvée sous l'un des `nomsHerites`.
   *
   * POUR UN RÉGLAGE QUI CHANGE D'UNITÉ, et c'est pourquoi il change aussi de nom. Un projet
   * n'enregistre que le nombre, jamais l'unité dans laquelle il a été écrit : sous le même nom, une
   * seconde enregistrée se relirait une milliseconde, et rien ne permettrait de distinguer l'ancien
   * nombre du nouveau. Le nom neuf dit l'unité neuve, le nom hérité dit l'ancienne, et ce facteur
   * passe de l'une à l'autre : 1000 pour des secondes devenues des millisecondes.
   *
   * IL NE S'APPLIQUE QU'À UNE VALEUR NUMÉRIQUE, et qu'au passage du nom hérité au nom vivant. Une
   * valeur déjà écrite sous le nom vivant est dans l'unité d'aujourd'hui, et ne se touche pas.
   */
  facteurHerite?: number;
  plage?: [number, number];
  pas?: number;
  defaut: string | number;
  defautEn?: string;
  unite?: string;
  // Unité affichée quand l'interface est en anglais. Sans elle, `unite` est
  // rendue telle quelle dans les deux langues — d'où des « 2 temps » et des
  // « 3 demi-tons » dans une interface anglaise, et dans COMPONENTS.md.
  // À laisser vide pour une unité qui ne se traduit pas (Hz, dB, ms, %…).
  uniteEn?: string;
  doc?: string;
  docEn?: string;
  placeholder?: string;
  placeholderEn?: string;
  /**
   * Les extensions proposées par le sélecteur d'un paramètre `"fichier"`, sans le point.
   *
   * UN CHEMIN NE S'ÉCRIT PAS À LA MAIN. Un paramètre qui désigne un fichier ou un dossier porte le
   * type `"fichier"` ou `"dossier"`, jamais `"texte"` : le champ reste saisissable, mais un bouton
   * ouvre le dialogue du système, qui seul donne un chemin exact. Sans extensions déclarées, le
   * dialogue accepte tout. La règle est vérifiée par `plugins/coherence-chemins.test.ts`.
   */
  extensions?: string[];
  hidden?: boolean;
  /**
   * Ce réglage ne s'affiche que dans certains états du nœud, et sa raison est la même que celle
   * d'`inerte` : un panneau qui montre un réglage sans effet fait croire qu'il agit. Un mode qui
   * isole ses réglages propres le déclare ici, l'inspecteur masque le reste. La signature reçoit
   * les `data` du nœud, comme `inerte`.
   */
  visible?: (data: Record<string, unknown>) => boolean;
  /**
   * Ce réglage est une borne de modulation, et nomme le paramètre qu'il encadre.
   *
   * POURQUOI LE DIRE AU LIEU DE LE LAISSER DEVINER. Un effet qui accepte une courbe porte trois
   * réglages dont DEUX sont toujours inertes : quand une courbe est branchée, le réglage d'origine
   * ne sert plus ; quand elle ne l'est pas, les deux bornes ne servent pas. L'interface les
   * affichait tous les trois de la même façon, et seule la documentation disait lequel comptait.
   * Cette déclaration lui permet de les réunir en une seule commande, à la place du paramètre
   * qu'elles pilotent et dans ses unités — un hertz n'étant pas un Q, une borne détachée de ce
   * qu'elle borne ne veut rien dire.
   */
  modulationDe?: string;
  /**
   * Le défaut de ce réglage dépend de la valeur d'un AUTRE réglage de la même fiche.
   *
   * POURQUOI LE DÉCLARER. Un réglage peut avoir deux sens selon un autre : la « Fréquence » d'une
   * courbe compte des cycles pour un oscillateur et des pas pour une suite. Un seul défaut ne sert
   * pas les deux, et la création d'un nœud recopie les défauts dans ses données : il faut agir quand
   * le réglage nommé change. `core/reglages-lies.ts` lit cette déclaration, et le cœur n'a ainsi à
   * connaître aucun composant.
   *
   * LA RÈGLE : quand `reglage` change, une valeur restée au défaut naturel de l'ancienne valeur prend
   * celui de la nouvelle, et une valeur choisie n'est jamais réécrite. `valeurs` donne ce défaut pour
   * certaines valeurs du réglage nommé, ses `optionIds` ; toute autre valeur garde `defaut`.
   * `plugins/defaut-selon.test.ts` tient que chaque clé est un `optionId` de ce réglage, et que chaque
   * valeur est du type du défaut.
   *
   * UN TEXTE AUSSI, depuis le 2026-11-21 : la progression en chiffres romains d'une grille d'accords a
   * un défaut écrit pour le majeur, « I V vi IV », et un autre pour le mineur, décision de Fabien.
   */
  defautSelon?: { reglage: string; valeurs: Readonly<Record<string, number | string>> };
  /**
   * Le rang de l'entrée à laquelle ce réglage appartient. Il n'est affiché que si elle est branchée :
   * un nœud à huit pistes porte trente-deux réglages, dont ceux des pistes vides ne servent à rien.
   */
  port?: number;
  /**
   * Ce réglage a-t-il CESSÉ D'AGIR, dans l'état où le nœud se trouve ?
   *
   * ═══ POURQUOI CECI EXISTE, ET LE CONTRAT DE COMPOSANT L'EXIGEAIT DÉJÀ ═══
   *
   * « Un réglage légitimement inerte porte sa raison écrite à côté de lui. » Les quatre réglages
   * d'une piste de montage la portaient — derrière un bouton « ? », que personne n'ouvre en tirant
   * une glissière qui ne fait rien. Il a fallu quatre relevés de Fabien pour que la cause remonte,
   * et le dernier était « cela ne fonctionne donc pas ».
   *
   * LA QUESTION EST POSÉE AU DOMAINE, et le shell n'en sait rien : il reçoit une réponse et grise.
   * Une liste déclarée dans l'inspecteur aurait nommé un composant du domaine dans le shell, ce que
   * la frontière interdit, et aurait vieilli au premier composant ajouté.
   */
  inerte?: (data: Record<string, unknown>) => boolean;
  /** Pourquoi il a cessé d'agir, et ce qui le remplace. Lisible SANS CLIQUER. */
  inerteRaison?: string;
  inerteRaisonEn?: string;
  /**
   * Ce réglage est une GRAINE d'aléa, et le moteur la résout avant que le composant ne la lise.
   *
   * POURQUOI LE DÉCLARER AU LIEU DE LE DEVINER — relevé par Fabien : « il y a un excès de
   * décentralisation, il faut le corriger partout où c'est possible, le fonctionnement sur les
   * graines doit être homogène ». Soixante-seize réglages de graine vivaient dans soixante-cinq
   * fichiers, et la convention du projet — zéro ou moins veut dire « tire au sort », et la graine
   * tirée se rend pour qu'un résultat réussi soit rejouable — n'était appliquée que par treize
   * d'entre eux. Ailleurs, une graine à zéro était une graine FIXE valant zéro, qui rendait toujours
   * la même chose, alors que la documentation de plusieurs annonçait le contraire.
   *
   * ET LE RÔLE SE DÉCLARE, IL NE SE CHERCHE PAS DANS LE NOM. Un garde qui reconnaîtrait une graine
   * à son libellé serait le même garde que celui qui a laissé passer cinq tables de gammes : il
   * marcherait jusqu'au premier composant qui l'appelle autrement. La déclaration est ici, et un cas
   * permanent refuse qu'un réglage nommé comme une graine ne la porte pas.
   *
   * CE QUE LE MOTEUR EN FAIT : il résout la valeur une fois par nœud et par run, la mélange au
   * numéro du tour quand une boucle le demande explicitement, et la rend telle quelle au composant.
   * Aucun composant n'a à changer : `hasardDuNoeud` est idempotente sur une graine déjà résolue.
   */
  graine?: true;
  /**
   * Ce réglage est un BUDGET DE CALCUL, et zéro y veut dire « automatique ».
   *
   * SEUL LE BANC MULTICANAL LE LIT (`plugins/multicanal-traversee.test.ts`), pour borner ce qui
   * coûte sans rien éprouver de plus. Depuis le 2026-10-27, le budget automatique des continuations
   * spectrales est une quantité de travail fixe, pour que la graine tienne : sur l'entrée du banc, les
   * deux y prenaient 1 195 s des 1 242. Le moteur n'en fait rien.
   *
   * LA FORME NE SUFFISAIT PAS À LE RECONNAÎTRE, d'où la déclaration, comme pour `graine`. L'unité
   * « ms », un défaut nul et une plage partant de zéro désignent neuf réglages du catalogue ; pour six
   * d'entre eux, fondus, profondeurs et pauses, zéro veut dire « rien » et non « automatique ».
   */
  budget?: true;
}

/**
 * Un ancien réglage que le chargement partage entre des réglages d'aujourd'hui : chaque nom de `vers`
 * reçoit l'ancienne valeur multipliée par son facteur. Voir `reglagesScindes` sur la fiche.
 */
export interface ReglageScinde {
  ancien: string;
  vers: { readonly [nom: string]: number | undefined };
}

/**
 * Les indices qu'une fiche donne au moteur : sa passe, son cache, son ménage, son récepteur, le
 * correctif de ses résultats et la relance après un réglage les lisent. Un seul n'a pas encore de
 * lecteur, `memoire`, qui annonce un travail par blocs à venir ; la table du garde le dit.
 *
 * Agnostiques du domaine : ils décrivent un COMPORTEMENT du nœud, pas son identité. Ils existent pour
 * que le moteur n'ait jamais à tester un id de plugin en dur (cf. PORTING-A-DOMAIN.md : « sans
 * modifier `src/core/` »).
 *
 * ILS SONT À PART POUR QU'UN GARDE LES TIENNE TOUS. Ni le moteur ni la remise à zéro ne lisent
 * l'univers ou la famille d'une fiche : une faute de cache ou de reset ne frappe différemment qu'un
 * nœud qui porte l'un de ces indices. `docs/indices-moteur.test.ts` exige, pour chacun, une vraie
 * fiche qui le porte dans un exemple que jouent le journal de passe et la base du son, ou une raison
 * écrite. Sa table est typée sur cette interface : un indice ajouté ici sans y entrer ne compile pas.
 */
export interface IndicesMoteur {
  // Ne jamais réutiliser un résultat mis en cache. Pour les nœuds à effet de
  // bord dont le résultat dépend d'un état externe (disque, réseau) que les
  // empreintes de paramètres et d'entrées ne capturent pas. Défaut : false.
  jamaisCache?: boolean;

  // Le nœud gère lui-même son affichage à partir de son `data` (typiquement une
  // source qui montre le média chargé). Le moteur ne matérialise alors pas ses
  // valeurs de sortie dans les champs d'affichage, pour ne pas écraser cet état.
  // Défaut : false.
  affichageAutonome?: boolean;

  // AUCUN LECTEUR AUDIO GENERIQUE SUR CE NŒUD : ses sorties audio sont des pairs, et aucune ne
  // représente à elle seule ce que le nœud produit — les six pistes d'un séparateur, les deux
  // canaux d'un dédoubleur. Ailleurs, l'aperçu joue la PREMIÈRE sortie audio, qui est le résultat
  // du nœud ; ses autres sorties audio, quand il en a, en sont des sous-produits — la réponse
  // impulsionnelle d'une réverbération, le résidu d'une analyse. La règle se lisait auparavant sur
  // le seul NOMBRE de sorties audio, ce qui privait de lecteur des nœuds dont la première sortie
  // est bel et bien le son traité. Défaut : false.
  sansApercuAudio?: boolean;

  // Ce que le nœud exige de la mémoire PENDANT son calcul (cf. core/memoire.ts).
  // « totale » : il ne peut pas commencer avant d'avoir le signal entier — un
  // étirement lit la fin pour écrire le début. « flux » : il avance échantillon
  // par échantillon et pourra, au-delà de DUREE_LONGUE_S, travailler par blocs.
  // Défaut : « totale », le comportement d'aujourd'hui — un nœud non typé ne
  // change donc pas de régime tant que personne n'a lu son algorithme.
  memoire?: ModeMemoire;

  // Une sortie entièrement nulle est un RÉSULTAT VALIDE pour ce nœud (ex. un
  // transcripteur qui n'a rien détecté, un nœud-frontière). Sans ce drapeau, le
  // filet du moteur traite « tout-null sur un nœud à sorties » comme un échec
  // (cf. FonctionPlugin). Défaut : false.
  sortieNullePermise?: boolean;

  // Le nœud passe après tous les autres nœuds du run, et un run lancé depuis lui porte sur le
  // graphe entier. Pour un nœud qui rend compte du travail de tout le graphe (cf.
  // plugins/grapheGlobal.ts) sans en recevoir de valeur par une arête. Défaut : false.
  executerEnDernier?: boolean;

  // CHANGER UN RÉGLAGE RELANCE LE NŒUD, au lieu d'effacer son résultat et d'attendre qu'on relance.
  //
  // POURQUOI CE N'EST PAS LE COMPORTEMENT DE TOUS. Un changement de réglage périme le résultat : le
  // moteur l'efface, et l'on relance quand on veut. C'est ce qu'il faut pour un nœud dont le calcul
  // coûte des secondes, sinon régler un curseur lancerait dix rendus.
  //
  // Mais un nœud dont le calcul PROPRE est négligeable, et dont l'amont est en cache, se relance pour
  // presque rien — et son résultat effacé coûte, lui, très cher : le Montage porte une ligne de temps
  // qu'on règle EN ÉCOUTANT, et déplacer une piste faisait disparaître le son qu'on écoutait. Un
  // réglage qu'on ne peut pas juger à l'oreille ne se règle pas.
  //
  // La relance est temporisée par l'interface : le champ numérique de l'inspecteur écrit à chaque
  // frappe, et « 12,5 » lancerait trois fois. Défaut : false.
  relanceAutomatique?: boolean;

  // L'APERÇU DE CE NŒUD EST LE FICHIER QU'IL LIVRE, et non un résultat intermédiaire. L'interface
  // peut donc y attacher ce qu'un fichier livré doit porter : dans le domaine audio, un bloc de
  // métadonnées décrivant d'où vient le son.
  //
  // POURQUOI UNE PROPRIÉTÉ ET NON UNE LISTE D'IDENTIFIANTS. Le fait était écrit dans le shell, sous
  // la forme d'un tableau d'identifiants de composants du domaine, sur le chemin d'exécution de tous
  // les domaines. Deux défauts : ajouter un nœud d'export demandait de modifier un fichier d'UI, et
  // un autre domaine héritait d'une liste qui ne parlait pas de lui. Le nœud déclare donc le fait,
  // et le moteur le lui demande.
  //
  // CE N'EST PAS VRAI DE TOUS, et c'est pourquoi la propriété existe : calculer ces métadonnées
  // parcourt le son entier, et un aperçu qui n'est jamais livré ne vaut pas ce parcours.
  // Défaut : false.
  apercuEstLeFichier?: boolean;

  // LA SORTIE DE CE NŒUD PEUT TOMBER HORS DE LA PLAGE VALIDE DU DOMAINE, et doit donc passer par
  // son recadrage avant d'être livrée. C'est le cas des nœuds qui calculent leurs valeurs à partir
  // d'une expression ou d'un script fournis par l'utilisateur : rien ne les borne.
  //
  // POURQUOI UNE PROPRIÉTÉ ET NON UNE LISTE D'IDENTIFIANTS. Le fait était écrit dans le shell, sous
  // la forme de cinq identifiants de composants du domaine, sur le chemin d'exécution de tous les
  // domaines. Écrire un sixième nœud à formule demandait de modifier un fichier d'UI, et l'oubli ne
  // se voyait pas : la sortie partait simplement sans recadrage.
  //
  // LE RECADRAGE LUI-MÊME APPARTIENT AU DOMAINE. Le cœur ne dit que le fait ; ce qu'est une plage
  // valide et comment on y ramène une valeur, c'est au domaine de le savoir. Défaut : false.
  sortieHorsPlagePossible?: boolean;

  // CE NŒUD OUVRE UNE BOUCLE DE GRAPHE, et dit comment ses tours s'enchaînent. Avec « reboucle »,
  // chaque tour part du résultat du précédent : une chaîne qui transpose d'un demi-ton en monte de n
  // au n-ième tour. Avec « repete », chaque tour repart de ce qui entre dans le début : n tours
  // indépendants du même descriptif. Le dépliage (`core/boucle-graphe.ts`) le lit, retire ce nœud du
  // graphe exécuté et recopie la chaîne jusqu'à la fin ; il lit aussi les réglages `REGLAGE_TOURS` et
  // `REGLAGE_GRAINES` de ce module, que le nœud doit donc déclarer.
  //
  // POURQUOI UNE PROPRIÉTÉ ET NON UNE LISTE D'IDENTIFIANTS. Le dépliage nommait les débuts et les fins
  // par leurs identifiants audio : un second domaine ne pouvait avoir de boucle qu'en empruntant ces
  // noms, et un nœud enregistré sous un ancien identifiant, que le registre ouvre pourtant, ne
  // refermait rien. Le rôle se lit sur la fiche par `trouverDef`, alias compris. Défaut : aucun rôle.
  debutDeBoucle?: "reboucle" | "repete";

  // CE NŒUD REFERME UNE BOUCLE DE GRAPHE : le dépliage y dépose le résultat de chaque tour, dans
  // l'ordre, et le nœud en fait ce que sa fiche annonce. Défaut : false.
  finDeBoucle?: boolean;

  // CE NŒUD MÈNE UNE BOUCLE PAR PASSES, qui rejoue le graphe entier une fois par morceau et apparie
  // ses nœuds par leur identifiant. Le dépliage refuse d'en recopier un dans le ventre d'une boucle de
  // graphe : ses copies, sous des identifiants engendrés, ne boucleraient plus, et le graphe
  // aboutirait sans rien dire. Défaut : false.
  boucleParPasses?: boolean;

  // CE NŒUD TOURNE MÊME QUAND UNE DE SES ENTRÉES VIENT D'UN NŒUD EN ERREUR. Ailleurs, le moteur le
  // marque en erreur sans l'exécuter, et toute sa descendance avec lui. Ici, l'entrée fautive lui
  // arrive vide, même sur un port requis ; `entreeEnEchec` du contexte lui dit laquelle, et c'est
  // à lui de rendre compte de l'échec, ou de le déclarer.
  //
  // POUR UN NŒUD QUI REND COMPTE D'UNE SUITE DE PASSES : les fins d'un lot (`plugins/lot-un-fichier.ts`).
  // Sans cet indice, une passe en échec n'atteignait pas la fin : rien ne la nommait au journal, et
  // quand c'était la dernière, le journal entier quittait l'écran, la fin n'ayant plus de résultat.
  // Demande de Fabien du 2026-12-12. Défaut : false.
  recoitLesEchecs?: boolean;
}

// PAS de paramètre par défaut : un domaine DOIT expliciter son type de valeur et
// son runtime. C'est ce qui empêche un nouveau domaine de se lier silencieusement
// à l'union d'un autre — celle de l'audio est `ValeurAudio`, dans
// `audio/types-domaine.ts`, et le cœur ne la nomme nulle part.
export interface PluginDef<TValeur, TRuntime> extends IndicesMoteur {
  id: string;
  nom: string;
  nomEn?: string;
  /**
   * Le nom sous lequel ce composant se DIT, quand le sien ne se prononce pas.
   *
   * ═══ POURQUOI UN SECOND NOM, ET POURQUOI IL NE PEUT PAS SE DÉDUIRE ═══
   *
   * Le moteur de reconnaissance a un lexique fermé, et 142 des 504 composants portent un mot qu'il
   * n'a pas : un sigle, une marque, un terme technique. Leur nom n'est pas refusé par la grammaire,
   * il y est AMPUTÉ du mot manquant, et le reste concurrence un vrai nom — « réverbération à »
   * contre « réverbération ». Ils sont donc écartés de la dictée, et deviennent indicibles.
   *
   * ET L'AMPUTATION NE PEUT PAS SERVIR D'ALIAS, c'est mesuré : « Réverbération à convolution (IR) »
   * donnerait « réverbération à ir », « Arpégiateur MIDI » et « Transposeur/Quantiseur MIDI »
   * donneraient tous deux « midi », et « Centroïde spectral » et « Rolloff spectral » tous deux
   * « spectral ». Un nom parlé est une décision de nomenclature, pas un calcul.
   *
   * IL NE S'AJOUTE PAS AU NOM, IL LE REMPLACE quand celui-ci ne se dit pas. La grammaire se paie :
   * porter la liste de 472 à 864 entrées fait passer la reconnaissance de 1,8 à 5,0 secondes.
   */
  nomDicte?: string;
  nomDicteEn?: string;
  univers: string;
  famille: string;
  resume: string;
  resumeEn?: string;
  notice?: string;
  noticeEn?: string;
  entrees: PortDef[];
  sorties: PortDef[];
  parametres: ParametreDef[];
  /**
   * Les réglages que cette fiche ne déclare plus et que son exécuteur lit encore, pour les projets
   * enregistrés avant qu'ils disparaissent.
   *
   * UNE LECTURE DE MIGRATION EST UN FAIT DÉCLARÉ, et non l'absence d'une déclaration. Lire un nom
   * que `parametres` ne porte pas retombe sur le défaut de l'appel ; c'est voulu pour un réglage
   * remplacé (l'ancienne case « Instrument » de la boîte à groove, devenue une case par partie), et
   * c'est une faute partout ailleurs. Nommé ici, le réglage entre dans les noms que l'exécuteur peut
   * lire, sans paraître dans l'inspecteur ni dans aucune liste de réglages.
   *
   * UNE VALEUR HÉRITÉE NE SE PASSE PAS EN REPLI D'UN RÉGLAGE DÉCLARÉ. Depuis le 2026-10-11, un
   * réglage déclaré et absent du nœud rend son défaut déclaré, jamais le littéral de l'appel : la
   * valeur héritée n'y serait jamais prise. Elle se convertit au chargement, par `reglagesScindes`.
   */
  anciensReglages?: readonly string[];
  /**
   * Les anciens réglages que le chargement d'un projet partage entre plusieurs réglages d'aujourd'hui,
   * chacun recevant l'ancienne valeur multipliée par son facteur.
   *
   * POURQUOI CE CHAMP, ET NON `nomsHerites`. Un nom hérité traduit une clé en une autre, à
   * l'identique, et ne désigne qu'un réglage : `plugins/noms-herites.test.ts` refuse que deux
   * réglages le réclament. Le « Fondu » unique du masque de zones posait une rampe de la moitié de
   * sa valeur de chaque côté ; devenu deux fondus, il se partage en deux moitiés.
   *
   * POURQUOI AU CHARGEMENT, ET NON DANS L'EXÉCUTEUR, décision de Fabien du 2026-12-05. Lue dans
   * l'exécuteur, la moitié passait en repli d'un réglage déclaré, que le moteur ne prend jamais :
   * un projet à « Fondu: 40 » rendait 10 ms au lieu de 20. Convertie au chargement, elle s'affiche
   * dans l'inspecteur, se réenregistre sous les noms d'aujourd'hui, et le rapport de chargement
   * cesse de déclarer perdue une valeur retrouvée. Voir `ui/pertes-chargement.ts`.
   */
  reglagesScindes?: readonly ReglageScinde[];
  /**
   * Les valeurs que le chargement pose quand un nœud porte encore l'ancien identifiant d'un composant
   * fusionné dans celui-ci, par la table `ALIAS`. La clé est l'ancien identifiant, et une valeur n'est
   * posée que si le réglage est absent du fichier : une valeur choisie par la personne n'est jamais
   * écrasée. Sert à donner à un ancien composant le mode qui le remplace, sans changer le défaut des
   * nœuds neufs.
   */
  reglagesHerites?: Readonly<Record<string, Readonly<Record<string, number | string>>>>;
  executer: FonctionPlugin<TValeur, TRuntime>;
  etiquettes?: string[];

  // ── Faits d'affichage et de registre ──
  // Comme les indices du moteur, ils décrivent un comportement et non une identité ; mais le moteur
  // ne les lit pas. Un indice que lit le moteur, sa passe, son cache ou sa remise à zéro se déclare
  // dans `IndicesMoteur`, plus haut, et non ici : c'est là que son garde le voit.

  // HORS CATALOGUE : cette fiche existe pour qu'un nœud se dessine et se câble, jamais pour être
  // choisie. `trouverDef` la rend, `tousLesPlugins` ne la rend pas.
  //
  // POURQUOI UNE PROPRIÉTÉ ET NON DES FILTRES. Ce qui énumère le registre est la palette, mais aussi
  // le quiz, le vocabulaire de génération de graphe, la documentation et le gestionnaire de nodes.
  // Filtrer à chacun de ces endroits, c'est autant d'occasions d'en oublier un, et un oubli ne se
  // voit pas : une fiche qui n'a rien à faire là passe pour un composant. Le fait se déclare donc une
  // fois, et un seul endroit l'honore. C'est le cas des bulles, dont la fiche est dérivée des membres
  // et n'existe que dans le projet qui les porte. Défaut : false.
  horsCatalogue?: boolean;

  // Les entrées de ce nœud s'affichent À LA DEMANDE : la fiche les déclare toutes, et chaque nœud
  // n'en dessine que ce qu'il utilise, avec deux boutons pour s'allonger et se raccourcir. Le
  // moteur, lui, les voit toutes — c'est un fait d'affichage (cf. ui/ports-extensibles.ts).
  entreesExtensibles?: { min: number; defaut: number };

  // Les SORTIES de ce nœud s'affichent de même, et pour la même raison. Un séparateur de canaux
  // déclare les seize que la plus grande disposition de ce dépôt compte ; un stéréo n'en emploie
  // deux. Sans cela le nœud naîtrait haut de quatre cent quarante-huit pixels pour en montrer
  // quatorze vides. Même règle du bas : le compte ne descend jamais sous la dernière sortie
  // branchée, un câble ne devant pas disparaître parce qu'on a raccourci le nœud.
  sortiesExtensibles?: { min: number; defaut: number };
}

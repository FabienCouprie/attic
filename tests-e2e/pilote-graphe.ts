// tests-e2e/pilote-graphe.ts — Semer un graphe, le lancer, attendre qu'il ait fini, lire ce qu'il rend.
//
// POURQUOI CE FICHIER EXISTE. Le garde du son des exemples a dû apprendre à piloter l'application
// de bout en bout : poser un graphe, presser Lancer, savoir quand c'est fini, relire les aperçus.
// Le verbe `exécuter` demande exactement la même chose. Recopier ces quarante lignes aurait recopié
// leurs corrections — et il y en a six, chacune payée d'une mesure fausse.
//
// LES SIX CORRECTIONS QUI VOYAGENT AVEC, et qu'un second exemplaire perdrait :
//
//   1. LE CLIC EST UN VRAI CLIC. Un `b.click()` écrit dans la page n'est pas un geste utilisateur :
//      un contexte audio peut rester suspendu, et l'on mesure alors le silence d'un graphe qui n'a
//      jamais eu le droit de sonner.
//   2. UN RUN EST FINI QUAND L'ÉTAT LE DIT, non après une durée fixe. Trente-huit secondes
//      mesuraient un graphe à moitié calculé sur les exemples longs, et perdaient du temps sur les
//      courts.
//   3. LES APERÇUS SE POSENT APRÈS LE STATUT, ET PAS TOUS ENSEMBLE. Une attente fixe d'une seconde
//      et demie relevait six lecteurs sur `canon-de-proportions` à une passe et huit à la suivante.
//      On attend que leur nombre CESSE DE BOUGER, ce qui s'arrête tout seul quand il n'y en a aucun.
//   4. UN RUN DE BOUCLES PAR PASSES N'EST FINI QU'À SA DERNIÈRE PASSE, et les pastilles ne le disent
//      pas : chaque passe est une exécution entière, et entre deux passes plus rien n'est en cours ni
//      en attente. Relevé le 2026-11-16 sur `gestion_graphe_complexite`, douze passes en 4,4 s :
//      onze trous de 40 à 90 ms où toutes les pastilles sont au repos, et le pilote rendait la main
//      au premier, avec `tourner` encore en cours au relevé. LE BOUTON, LUI, LE DIT : il reste
//      « Arrêter » de la première passe à la dernière, sans un retour à « Lancer » sur ces onze
//      trous. On attend donc aussi qu'il ne le dise plus.
//   5. LE SOUNDFONT EST ARRIVÉ AVANT QUE `semer` NE RENDE LA MAIN. Il se charge en fond au démarrage,
//      cent quarante-huit mégaoctets, et son arrivée fait oublier tout le cache au moteur, ou le fait
//      à la fin du run si elle tombe pendant l'un d'eux (`ui/hooks/useSoundFont.ts`) : les deux
//      secondes et demie d'après le rechargement ne l'attendaient pas. Relevé le 2026-11-17 par le
//      journal de passe, pendant une passe complète de vitest : arrivé après le ▶ d'un nœud, il a
//      vidé le cache, et Lancer a recalculé `forme` sur `cercle-des-gammes` et `pulsion` sur
//      `compositeur-sur-une-pulsion` au lieu de les servir ;
//      arrivé pendant Lancer, il a laissé le MIDI se rendre sans lui, et l'écart de niveau de `mix`
//      a valu 30,791 dB au lieu de 15,361 sur ce second exemple.
//      RETARDÉ DE HUIT SECONDES dans `useSoundFont.ts`, le 2026-11-17, il fait tomber la base du son
//      sur cet exemple sans cette correction : `accords`, `ampli` et `mix` s'écartent de 82 à 84 %
//      d'efficace, `mix` passant de 0,093028 à 0,512742. Avec elle, l'exemple reste identique.
//      On attend donc `__attic_sf2__`, quel que soit le SoundFont qui l'a posé : il est posé, puis
//      le cache vidé, sans entrée-sortie entre les deux, et quand la page le montre, le vidage a eu
//      lieu. L'APPLICATION N'EXIGE PAS FLUIDR3 : elle prend aussi celui qu'on charge par la barre,
//      le dernier retenu sous `attic-sf2-nom`, ou, sous Electron, un `.sf2` du dossier de travail.
//      CE SONT LES RÉFÉRENCES QUI L'EXIGENT : celles de la base du son et du journal de passe ont
//      été mesurées avec `FluidR3_GM.sf2`. Et une spec qui sème sur un profil neuf n'en trouve en
//      général pas d'autre, `attic-sf2-nom` y étant vide : sans `public/sf2/FluidR3_GM.sf2`, rien
//      n'arrive, et `semer` échoue en le disant plutôt que de laisser mesurer un autre son.
//   6. UNE PASSE EST FINIE QUAND L'ORDONNANCEUR NE LA COMPTE PLUS. Les pastilles au repos disent que
//      les nœuds sont statués, non que le ménage d'après passe a fini d'écrire : il fait encore la
//      pose finale, qui écrit les temps et les résultats des nœuds qu'on ne regarde pas, puis les
//      lecteurs. Le ▶ d'un nœud n'a pas de bouton qui le dise. Relevé à l'établissement du journal
//      de passe le 2026-11-17, sur `une-chanson-prete-a-diffuser`, une machine chargée : une passe
//      sur trois a écrit le geste suivant avant le `tempsExecution` de `planifier`. UN RETARD DE SIX
//      SECONDES PLANTÉ avant `menageApresPasse`, dans `ui/moteur/passe.ts` le 2026-11-19 comme dans
//      `useExecutionGraphe.ts` avant le moteur par messages, fait tomber le journal de passe, ses
//      deux attentes à lui retirées, sur cet exemple sans cette correction : le ↺ s'écrit
//      au rang 5 de `gestes`, avant le message de `planifier` que le ménage pose. `lancer` y reste
//      identique, le bouton tenant le run global jusqu'au bout. Avec elle, les deux scénarios
//      restent identiques. On attend donc que `__attic_runs_simultanes__` revienne à zéro
//      (`ui/moteur/ordonnanceur-runs.ts`) : il ne le fait qu'au bout de la tâche, ménage et lecteurs
//      compris, et il passe à un dans le gestionnaire même du clic, Lancer comme ▶, avant qu'aucun
//      état n'ait été rendu. C'EST AUSSI CE QUI LA REND VÉRIFIABLE : juste après le clic, le compte
//      doit être un nombre, et `passesPubliees` lève sinon. Une globale renommée se lirait
//      `undefined`, et une attente qui la prendrait pour zéro rendrait la main aussi tôt qu'avant.
//
// CE QU'IL NE FAIT PAS : juger. Il rend l'état de chaque nœud et ce que chacun fait entendre ;
// c'est à l'appelant de décider si cela lui convient.
import { constants } from "node:buffer";
import type { Page } from "@playwright/test";

/** Au-delà, on considère que le graphe ne finira pas : un graphe bloqué ne bloque pas la passe. */
export const DELAI_RUN_MS = 180_000;

/**
 * Au-delà, on considère que le SoundFont ne viendra pas. Voir la cinquième correction de l'en-tête.
 *
 * MESURÉ LE 2026-11-17 sur six rechargements, la machine au repos : il arrive entre 1,4 et 2,2 s
 * après le début de la navigation, sous les deux secondes et demie d'avant, ce qui explique qu'il
 * ne les dépasse que sous charge. Ce délai en laisse cinquante fois le plus lent.
 */
export const DELAI_SOUNDFONT_MS = 120_000;

export interface EtatNoeud {
  id: string;
  statut: "termine" | "erreur" | "en-cours" | "attente";
  /** Ce que le nœud a PRODUIT et affiche : « Metal C3 — 3.00s ». Rien à voir avec une erreur. */
  message: string | null;
  /**
   * POURQUOI le nœud est en erreur, et ce champ manquait.
   *
   * L'application met la cause d'une erreur DANS L'INFOBULLE du libellé de statut, et non dans le
   * message du nœud — décision écrite dans `AtelierNode.tsx` : « le message va dans l'infobulle
   * plutôt que dans le libellé, qui doit rester court ». Un premier jet de ce pilote ne lisait que
   * `.attic-node-message`, qui porte le RÉSULTAT d'un run réussi : il annonçait donc « sans
   * message » sur un nœud dont la cause était là, à côté, lisible.
   *
   * CE QUE CELA COÛTAIT, relevé dans la base du son des exemples : HUIT ENTRÉES SUR DIX étaient des
   * identifiants nus — `clavier`, `ecoute`, `extrait`, `jouer`, `phase`, `selecteur`, `stretch`,
   * `noeud-2` — alors que chacun portait « Entrée en erreur : … ». Un instrument qui tait la cause
   * fait diagnostiquer autre chose : j'ai failli réparer un message vide qui ne l'était pas.
   */
  cause: string | null;
}

export interface OptionsPilote {
  /**
   * La profondeur d'export à épingler, en bits.
   *
   * C'EST UNE PRÉFÉRENCE UTILISATEUR, et on ne peut pas la laisser décider d'une mesure : le même
   * aperçu écrit en seize et en vingt-quatre bits donne deux chiffres. Trente-deux bits flottants
   * n'arrondit rien — l'aperçu porte alors le tampon rendu et non sa quantification.
   */
  profondeurExport?: 16 | 24 | 32;
  delaiRunMs?: number;
  /**
   * Ce qu'il y a à faire une fois le graphe POSÉ et AVANT qu'on lance.
   *
   * POURQUOI CE CRÉNEAU EXISTE. Un graphe ne se sème pas toujours entier : un nœud d'entrée audio
   * attend un `File`, qui ne traverse pas le JSON de l'en-cours. Il faut donc le poser par le
   * bouton du nœud, entre le rechargement et le clic sur Lancer — et c'est le seul instant où ce
   * n'est possible ni avant ni après.
   *
   * ET IL N'Y EN A QU'UN, plutôt qu'un pilotage de plus dans le spec qui en a besoin. Le contrat
   * `docs/contrat-pilote-de-graphe.test.ts` l'exige : un appelant qui garde son propre pilotage est
   * la façon dont la divergence revient — une correction posée dans l'un, l'autre garde le défaut.
   */
  avantDeLancer?: (page: Page) => Promise<void>;
  /**
   * Les nœuds qu'on admet « en attente » à la fin d'un run, par leur identifiant.
   *
   * LE DÉBUT D'UNE BOUCLE DE GRAPHE Y RESTE, par décision écrite dans `ui/hooks/useExecutionGraphe.ts` :
   * il est retiré du graphe exécuté, et son statut dit ce que le dépliage a décidé, non le compte
   * rendu d'un calcul. Sans cette liste, aucun graphe à boucle ne pouvait se mener : le pilote
   * attendait jusqu'à son délai un nœud qui ne quittera jamais l'attente.
   */
  attentesAdmises?: readonly string[];
  /**
   * Ajoute à `attentesAdmises` les débuts de boucle de graphe du graphe semé, par `debutsDeBoucle`.
   *
   * POUR LES VERBES QUI MÈNENT N'IMPORTE QUEL GRAPHE sans savoir s'il en porte : `executer`, la base
   * du son et le journal de passe. Le rôle se lit dans la page, et il faut donc le serveur de
   * développement : une spec qui mène une application construite ne passe pas cette option.
   */
  admettreLesDebutsDeBoucle?: boolean;
}

/**
 * Les débuts de boucle de graphe d'un graphe semé, qu'un run laisse « en attente » : de quoi remplir
 * `attentesAdmises` pour un verbe qui mène N'IMPORTE QUEL graphe sans savoir s'il en porte.
 *
 * POURQUOI CETTE FONCTION, relevé le 2026-11-20. `executer`, la base du son et le journal de passe
 * ne passaient pas `attentesAdmises` : semé par eux, un graphe à boucle attendait jusqu'au délai du
 * run un début qui ne quittera jamais l'attente. Aucun exemple livré n'en portait, et rien ne le
 * disait.
 *
 * LA RÈGLE EST CELLE DU DÉPLIAGE : le rôle `debutDeBoucle` que la fiche déclare, lu sur le registre
 * que l'application a monté, alias compris. Depuis la pièce P2 du 2026-11-21, le cœur ne nomme plus
 * les identifiants des débuts, et un second exemplaire de leur liste vieillirait sans que rien ne le
 * dise. La page doit donc servir `/src`, ce que fait le serveur de développement et non une
 * application construite : là, l'import lève. Les sous-nœuds des métas ne sont pas lus : aucun
 * exemple livré n'en a besoin, et ce que montre un méta qui enferme un début n'a pas été relevé.
 */
export async function debutsDeBoucle(page: Page, grapheJson: string): Promise<string[]> {
  const g = JSON.parse(grapheJson) as { nodes?: { id: string; data?: { ficheId?: string } }[] };
  const noeuds = (g.nodes ?? []).map((n) => ({ id: n.id, ficheId: n.data?.ficheId ?? "" }));
  return page.evaluate(async (ns) => {
    const { registreUI } = await import("/src/ui/registre-actif.ts") as
      { registreUI: () => { trouverDef(id: string): { debutDeBoucle?: string } | undefined } };
    return ns.filter((n) => registreUI().trouverDef(n.ficheId)?.debutDeBoucle !== undefined).map((n) => n.id);
  }, noeuds);
}

/**
 * Sème un graphe dans l'application, le lance, et rend la main quand tout est calculé et affiché.
 */
export async function semerEtLancer(
  page: Page, url: string, grapheJson: string, o: OptionsPilote = {},
): Promise<void> {
  await semer(page, url, grapheJson, o);
  const attentesAdmises = o.admettreLesDebutsDeBoucle
    ? [...(o.attentesAdmises ?? []), ...await debutsDeBoucle(page, grapheJson)]
    : o.attentesAdmises;
  if (o.avantDeLancer) await o.avantDeLancer(page);
  await relancerEtAttendre(page, { ...o, attentesAdmises });
}

/**
 * Sème un graphe dans l'application SANS le lancer.
 *
 * POURQUOI CE VERBE EXISTE À PART. Le ▶ d'un nœud ne s'éprouve que sur un graphe dont rien n'a encore
 * tourné : semer puis presser Lancer aurait déjà tout calculé. Voir `lancerLeNoeudEtAttendre`.
 *
 * IL REND LA MAIN LE SOUNDFONT ARRIVÉ, qui est la cinquième correction de l'en-tête : ce qu'on fait
 * ensuite, ▶, Lancer ou `avantDeLancer`, trouve un cache que son arrivée ne videra plus.
 */
export async function semer(
  page: Page, url: string, grapheJson: string, o: OptionsPilote = {},
): Promise<void> {
  await page.goto(url);
  await page.waitForSelector(".attic-app", { timeout: 15000 });
  await page.evaluate(([g, bits]) => {
    localStorage.setItem("attic-encours", g as string);
    localStorage.setItem("attic-profondeur-export", String(bits));
  }, [grapheJson, o.profondeurExport ?? 32] as const);
  await recharger(page);
}

/**
 * Recharge la page, et rend la main le SoundFont arrivé, comme `semer` : un graphe rouvert et relancé
 * avant lui rendrait son MIDI sans lui. Le 2026-11-29, le tango de `compositeur-dans-application.spec.ts`,
 * relancé ainsi, sautait d'une crête de 0,177 à 1,145 d'une langue à l'autre.
 */
export async function recharger(page: Page): Promise<void> {
  await page.reload();
  await page.waitForSelector(".attic-app", { timeout: 15000 });
  await page.waitForTimeout(2500);
  // La cinquième correction de l'en-tête : le SoundFont arrivé, son vidage du cache a eu lieu.
  await page.waitForFunction(() => !!(window as unknown as { __attic_sf2__?: unknown }).__attic_sf2__,
    undefined, { timeout: DELAI_SOUNDFONT_MS, polling: 100 })
    .catch((e: unknown) => {
      throw new Error(`aucun SoundFont ne s'est chargé en ${DELAI_SOUNDFONT_MS / 1000} s. L'application `
        + "n'exige pas FluidR3, mais un profil neuf n'en retient aucun autre (`attic-sf2-nom` y est vide), "
        + "et les références de la base du son et du journal de passe ont été mesurées avec "
        + "`public/sf2/FluidR3_GM.sf2` : posez-le. Sans lui, les exemples MIDI rendent un autre son, et "
        + "un SoundFont arrivé tard viderait le cache en pleine mesure. Ou bien `plugins/soundfontGlobal.ts` "
        + `ne le pose plus sous \`__attic_sf2__\`. ${e instanceof Error ? e.message : String(e)}`);
    });
}

/**
 * Presser Lancer sur le graphe DÉJÀ POSÉ, et rendre la main quand tout est calculé et affiché.
 *
 * POURQUOI CE VERBE EXISTE À PART. `semerEtLancer` resème avant de lancer, et un cas qui veut
 * éprouver l'effet d'un RÉGLAGE doit relancer SANS resemer — sans quoi il mesure un graphe neuf et
 * non l'effet du réglage. C'est aussi le seul chemin par lequel le CACHE est en jeu : un réglage
 * dont la valeur n'entre pas dans la clé de cache paraît agir au premier run et plus au second, ce
 * qui est la pire espèce de panne. Voir `frequence-de-travail-dans-application.spec.ts`, qui le
 * garde — il a d'ailleurs trouvé ce défaut en naissant.
 *
 * ET LES CORRECTIONS DE L'EN-TÊTE VOYAGENT AVEC, puisque c'est le même corps : le clic est un vrai
 * clic, un run est fini quand l'état le dit, le bouton et l'ordonnanceur compris, et les aperçus se
 * posent après le statut.
 */
export async function relancerEtAttendre(page: Page, o: OptionsPilote = {}): Promise<void> {
  // LES NŒUDS POSÉS PENDANT LE RUN N'Y ONT PAS PRIS PART. Un composant peut demander au moteur de
  // poser un graphe (« Composer à la SoundHelix », « Prompt → graphe ») : ses nœuds arrivent au bilan
  // du run et restent « en attente » jusqu'au lancer suivant. Seuls comptent donc les nœuds présents
  // avant le clic. Relevé le 2026-11-28 sur « Composer une valse » : dix-sept nœuds posés en attente,
  // et un pilote qui attendait jusqu'à son délai un run déjà fini.
  const presents = await page.evaluate(() => [...document.querySelectorAll("[data-id]")].map((n) => n.getAttribute("data-id") ?? ""));
  // LE BOUTON SE TROUVE PAR SA CLASSE, et non par son infobulle, qui se traduit : l'interface anglaise
  // dit « Run the graph », et un pilote qui cherchait « Lancer » n'y trouvait rien.
  await page.locator("button.attic-btn-lancer").first().click({ timeout: 15000 });
  await passesPubliees(page);

  await page.waitForFunction(([admis, avant]) => {
    const puces = document.querySelectorAll(".attic-node-statut-puce");
    if (puces.length === 0) return false;
    const enAttente = [...document.querySelectorAll(".attic-node-statut-puce.attente")]
      .map((p) => p.closest("[data-id]")?.getAttribute("data-id") ?? "")
      .filter((id) => avant.includes(id) && !admis.includes(id));
    // La quatrième correction de l'en-tête : le run entier, et non la passe, tient le bouton.
    const runEnCours = document.querySelector(".attic-btn-lancer.attic-btn-arreter") !== null;
    // La sixième : le ménage d'après passe a fini d'écrire.
    const passes = (window as unknown as { __attic_runs_simultanes__?: number }).__attic_runs_simultanes__;
    return passes === 0 && !runEnCours && document.querySelectorAll(".attic-node-statut-puce.en-cours").length === 0
      && enAttente.length === 0;
  }, [[...(o.attentesAdmises ?? [])], presents] as const, { timeout: o.delaiRunMs ?? DELAI_RUN_MS });

  await apercusPoses(page);
}

/**
 * Presser le ▶ d'UN nœud sur le graphe déjà posé, et rendre la main quand ce run-là est fini.
 *
 * POURQUOI CE VERBE EXISTE À PART. Le ▶ d'un nœud ne calcule que ce dont il dépend : ce qui est hors
 * de ce périmètre reste « en attente », et la fin d'un run global, plus rien en attente, ne viendrait
 * jamais. La fin se lit donc sur le nœud visé : plus rien ne tourne, lui a quitté l'attente, et
 * l'ordonnanceur ne compte plus la passe, qui est la sixième correction de l'en-tête. Les autres
 * voyagent avec : le clic est un vrai clic, et les aperçus se posent après le statut.
 *
 * LE NŒUD VISÉ DOIT ÊTRE EN ATTENTE AVANT LE CLIC, ce qu'est tout nœud d'un graphe qu'on vient de
 * `semer` : un nœud déjà terminé l'est encore avant que son run ne parte, et l'attente rendrait la
 * main trop tôt. UN ▶ QUI NE LANCE RIEN laisse le nœud en attente, et c'est le délai qui le dit.
 */
export async function lancerLeNoeudEtAttendre(page: Page, id: string, o: OptionsPilote = {}): Promise<void> {
  await page.locator(`[data-id="${id}"] .attic-node-btn-prio`).click({ timeout: 15000 });
  await passesPubliees(page);

  await page.waitForFunction((cible) => {
    const puce = document.querySelector(`[data-id="${cible}"] .attic-node-statut-puce`);
    // La sixième correction de l'en-tête : le ménage d'après passe a fini d'écrire.
    const passes = (window as unknown as { __attic_runs_simultanes__?: number }).__attic_runs_simultanes__;
    return passes === 0 && !!puce && !puce.classList.contains("attente")
      && document.querySelectorAll(".attic-node-statut-puce.en-cours").length === 0;
  }, id, { timeout: o.delaiRunMs ?? DELAI_RUN_MS });

  await apercusPoses(page);
}

/** Un réglage qu'un geste de l'inspecteur peut changer : le nœud, le rang de sa rangée, son nom. */
export interface ReglageDuNoeud {
  id: string;
  rang: number;
  nom: string;
}

/** Sélectionne un nœud par un clic, et rend son inspecteur une fois qu'il montre CE nœud-là. */
async function inspecter(page: Page, id: string) {
  await page.locator(`.react-flow__node[data-id="${id}"]`).dispatchEvent("click", undefined, { timeout: 15000 });
  const inspecteur = page.locator(`.inspecteur[data-noeud="${id}"]`);
  await inspecteur.waitFor({ timeout: 15000 });
  return inspecteur;
}

/**
 * Le réglage d'un nœud que `reglerEtAttendre` changera, ou `null` s'il n'en a aucun : la première
 * glissière de son inspecteur qui agit. Le nœud est sélectionné au passage.
 *
 * LE CLIC EST REMIS AU NŒUD LUI-MÊME, comme le ↺ du journal de passe, et non donné à la souris : sur
 * `canon-de-proportions`, la palette recouvre le coin de `maquette`. Sélectionner n'ouvre aucun
 * contexte audio. ET LES RÉGLAGES LUS SONT CEUX DE CE NŒUD : juste après le clic, l'inspecteur peut
 * montrer encore le nœud d'avant, et c'est sous l'identifiant qu'il porte (`data-noeud`) qu'on lit.
 *
 * UNE GLISSIÈRE GRISÉE A CESSÉ D'AGIR, et elle est passée : voir `inerte` dans `Inspector.tsx`. Un
 * réglage sans glissière, une liste ou un texte, l'est aussi.
 */
export async function reglageDuNoeud(page: Page, id: string): Promise<ReglageDuNoeud | null> {
  const trouve = await (await inspecter(page, id)).evaluate((el) => {
    const rangees = [...el.querySelectorAll(".inspecteur-param")];
    const rang = rangees.findIndex((r) => {
      const g = r.querySelector<HTMLElement>(".inspecteur-range");
      return !!g && g.style.pointerEvents !== "none" && !!g.querySelector('input[type="range"]');
    });
    return rang < 0 ? null : { rang, nom: rangees[rang].querySelector("label")?.textContent ?? "" };
  });
  return trouve && { id, ...trouve };
}

/**
 * Ouvrir une bulle repliée par son menu du clic droit, comme la personne, et rendre la main quand ses
 * membres sont rendus. Un nœud replié dans une bulle n'est pas sur le canevas : pour le régler, on
 * l'ouvre, et c'est l'entrée « Ouvrir », la première du menu d'une bulle repliée
 * (`ui/hooks/useMenuContextuel.ts`).
 *
 * LE CLIC DROIT EST REMIS À LA BULLE, comme le clic qui sélectionne : elle peut être hors du cadre.
 * Le menu, lui, se place dans la fenêtre, et son entrée reçoit un vrai clic.
 */
export async function ouvrirLaBulle(page: Page, id: string, membres: readonly string[]): Promise<void> {
  await page.locator(`.react-flow__node[data-id="${id}"]`).dispatchEvent("contextmenu", { button: 2 }, { timeout: 15000 });
  await page.locator(".attic-menu-contextuel-item").first().click({ timeout: 15000 });
  await page.waitForFunction((ids) => ids.every((m) => document.querySelector(`.react-flow__node[data-id="${m}"]`) !== null),
    [...membres], { timeout: 15000 });
}

/**
 * Changer un réglage par l'inspecteur, comme la personne, et rendre la main quand ce qu'il déclenche
 * est fini : la relance d'une fiche qui la demande, ou rien.
 *
 * LA GLISSIÈRE BOUGE D'UN CRAN AU CLAVIER, flèche droite, ou gauche si elle est en butée. Un cran fait
 * un seul changement de valeur. Une glissière qu'on traîne en fait cent, et le champ numérique deux,
 * à la frappe puis à la sortie du champ : si la seconde vient après le délai de la relance, celle-ci
 * part deux fois, et la suite des écritures dépendrait de la vitesse de la machine.
 *
 * LA FIN SE LIT SUR DEUX COMPTES, SANS HORLOGE. `__attic_relances_en_attente__` dit qu'une relance est
 * due (`ui/hooks/useRelanceApresReglage.ts`), `__attic_runs_simultanes__` qu'une passe tourne, qui
 * est la sixième correction de l'en-tête ; le premier ne retombe qu'après que le second est monté.
 * Une relance qui n'est pas programmée laisse le premier à zéro, et le pilote rend la main aussitôt :
 * c'est à l'appelant de voir qu'elle manque, ce que fait le journal de passe. Attendre un délai à la
 * place serait un seuil sur la charge de la machine : trop court, il rend la main avant la relance.
 */
export async function reglerEtAttendre(page: Page, r: ReglageDuNoeud, o: OptionsPilote = {}): Promise<void> {
  const glissiere = (await inspecter(page, r.id)).locator(".inspecteur-param").nth(r.rang)
    .locator('.inspecteur-range input[type="range"]');
  const avant = await glissiere.inputValue();
  await glissiere.press("ArrowRight");
  if (await glissiere.inputValue() === avant) await glissiere.press("ArrowLeft");
  const apres = await glissiere.inputValue();
  if (apres === avant) throw new Error(`la glissière « ${r.nom} » de ${r.id} n'a pas bougé d'un cran`);

  const due = await page.evaluate(() =>
    (window as unknown as { __attic_relances_en_attente__?: unknown }).__attic_relances_en_attente__);
  if (typeof due !== "number") {
    throw new Error("`__attic_relances_en_attente__` n'est pas publié : `ui/hooks/useRelanceApresReglage.ts` ne le "
      + "pose plus sous ce nom, et le pilote ne saurait plus si une relance est due");
  }
  await page.waitForFunction(() => {
    const w = window as unknown as { __attic_relances_en_attente__?: number; __attic_runs_simultanes__?: number };
    return w.__attic_relances_en_attente__ === 0 && (w.__attic_runs_simultanes__ ?? 0) === 0
      && document.querySelectorAll(".attic-node-statut-puce.en-cours").length === 0;
  }, undefined, { timeout: o.delaiRunMs ?? DELAI_RUN_MS });
  // UNE RELANCE DUE A FAIT PUBLIER LE COMPTE DES PASSES : lu `undefined`, il aurait été renommé, et
  // l'attente l'aurait pris pour zéro.
  if (due > 0) await passesPubliees(page);
  await apercusPoses(page);
}

/**
 * Lève si l'ordonnanceur ne publie plus son compte de passes, ce qui se lit juste après le clic.
 *
 * SANS ELLE, LA SIXIÈME CORRECTION DE L'EN-TÊTE SE DÉSARMERAIT EN SILENCE. Le compte vit sous un nom
 * qu'aucun compilateur ne vérifie : renommé dans `ui/moteur/ordonnanceur-runs.ts`, il se lirait `undefined`,
 * et l'attente expirerait sans dire pourquoi, ou rendrait la main trop tôt si elle le prenait pour zéro.
 * Le clic vient de l'écrire, le compteur passant à un dans son gestionnaire même.
 */
async function passesPubliees(page: Page): Promise<void> {
  const publie = await page.evaluate(() =>
    typeof (window as unknown as { __attic_runs_simultanes__?: unknown }).__attic_runs_simultanes__ === "number");
  if (!publie) {
    throw new Error("`__attic_runs_simultanes__` n'est pas publié après le clic : `ui/moteur/ordonnanceur-runs.ts` ne le "
      + "pose plus sous ce nom, et le pilote ne saurait plus quand le ménage d'après passe a fini d'écrire");
  }
}

/**
 * Attendre que le nombre de lecteurs posés CESSE DE BOUGER, ce qui s'arrête tout seul quand il n'y en
 * a aucun. Voir la troisième correction de l'en-tête.
 *
 * LE COMPTE REPART DE ZÉRO À CHAQUE APPEL. Il vit sur `window`, et un second run sur la même page le
 * trouverait déjà à six : le premier relevé rendrait la main, avant que le moindre aperçu ait bougé.
 *
 * EXPORTÉ POUR UN PAQUET `.attic` ROUVERT, dont les lecteurs se posent sans que Lancer soit pressé :
 * la passe de repose les écrit seule. Voir `paquet-attic-dans-application.spec.ts`.
 */
export async function apercusPoses(page: Page): Promise<void> {
  await page.evaluate(() => { (window as unknown as { __stable?: number }).__stable = 0; });
  await page.waitForFunction(() => {
    const n = document.querySelectorAll("[data-id] audio[src]").length;
    const w = window as unknown as { __nb?: number; __stable?: number };
    if (w.__nb === n) w.__stable = (w.__stable ?? 0) + 1;
    else { w.__nb = n; w.__stable = 0; }
    return (w.__stable ?? 0) >= 6;
  }, undefined, { timeout: 120_000, polling: 500 });
}

/**
 * Commence à relever les nœuds qui passent « en cours », pour savoir ce qu'un run a VRAIMENT refait.
 *
 * L'ÉTAT FINAL NE LE DIT PAS : un nœud repris du cache et un nœud recalculé finissent tous deux
 * « terminés ». Seul le passage par « en cours » distingue les deux — le moteur ne le pose qu'après
 * avoir écarté le cache —, et il faut donc le guetter pendant le run.
 */
export async function observerLesRelances(page: Page): Promise<void> {
  await page.evaluate(() => {
    const vus = new Set<string>();
    (window as unknown as { __relances__: Set<string> }).__relances__ = vus;
    new MutationObserver(() => {
      for (const p of document.querySelectorAll(".attic-node-statut-puce.en-cours")) {
        const id = p.closest("[data-id]")?.getAttribute("data-id");
        if (id) vus.add(id);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
}

/** Les nœuds visibles passés « en cours » depuis `observerLesRelances`, triés. */
export async function lireLesRelances(page: Page): Promise<string[]> {
  return await page.evaluate(() => [...(window as unknown as { __relances__: Set<string> }).__relances__].sort());
}

/**
 * L'état de chaque nœud après un run : son statut, ce qu'il a produit, et pourquoi il a échoué.
 *
 * LES TROIS SONT NÉCESSAIRES, et le statut seul ne suffit pas : un relevé qui dirait « six nœuds en
 * erreur » obligerait à rejouer le graphe pour savoir lesquels et pourquoi. LE RÉSULTAT ET LA CAUSE
 * SONT DEUX CHOSES, posées par l'application à deux endroits différents — voir `EtatNoeud.cause`.
 */
export async function etatDesNoeuds(page: Page): Promise<EtatNoeud[]> {
  return await page.evaluate(() => {
    const out: { id: string; statut: string; message: string | null; cause: string | null }[] = [];
    for (const n of Array.from(document.querySelectorAll("[data-id]")) as HTMLElement[]) {
      const id = n.dataset.id;
      const puce = n.querySelector(".attic-node-statut-puce");
      if (!id || !puce) continue;
      const statut = ["termine", "erreur", "en-cours", "attente"].find((c) => puce.classList.contains(c)) ?? "attente";
      const message = n.querySelector(".attic-node-message")?.textContent?.replace(/^⧉/, "").trim() ?? null;
      const cause = n.querySelector(".attic-node-statut-label")?.getAttribute("title")?.trim() ?? null;
      out.push({ id, statut, message: message || null, cause: cause || null });
    }
    return out;
  }) as EtatNoeud[];
}

/**
 * Le plus long base64 qu'un aperçu peut porter, en caractères : la plus longue chaîne que Node sache
 * faire, moins un mégaoctet pour l'enveloppe du message qui le rapporte. Voir `apercusEnWav`.
 *
 * C'EST UN WAV DE 401 Mo ENVIRON, dix-neuf minutes de stéréo en trente-deux bits flottants à
 * 44,1 kHz. Au-delà, l'aperçu ne tient dans aucune chaîne de Node, et `apercusEnWav` lève en le
 * nommant au lieu de le rapporter.
 */
export const PLAFOND_BASE64_APERCU = constants.MAX_STRING_LENGTH - 1_000_000;

/**
 * Ce que chaque nœud fait ENTENDRE, en WAV encodé en base64.
 *
 * TOUT NŒUD QUI PRODUIT DE L'AUDIO EXPOSE SON APERÇU, et pas seulement « Sortie audio » : relevé en
 * ouvrant l'exemple microtonal, cinq lecteurs là où l'on en attendait deux. C'est donc la liste des
 * lecteurs qui dit ce qui s'entend, et non la liste des nœuds de sortie.
 *
 * LE BASE64 SE FAIT PAR TRANCHES de trente-deux kilo-octets : `String.fromCharCode(...octets)` fait
 * déborder la pile dès le mégaoctet, et trois secondes en seize bits stéréo en pèsent 1,15.
 *
 * UN RETOUR PAR LECTEUR, ET NON UN POUR TOUS. Le message du protocole qui rapporte un `evaluate` se
 * lit côté Node en UNE chaîne (`PipeTransport` de Playwright, `Buffer.concat(…).toString()`), et Node
 * n'en fait pas de plus longue que `MAX_STRING_LENGTH`, 536 870 888 caractères. Au-delà, l'exception
 * part dans le gestionnaire du tube, hors de toute promesse, et le tampon n'est pas vidé : chaque
 * message suivant du navigateur la relève, l'`evaluate` ne rend jamais la main, la fermeture de la
 * page non plus, et rien ne calcule. RELEVÉ LE 2026-12-03 sur la techno de « Composer à la
 * SoundHelix », graine 7, voix au synthé : dix aperçus, 544 043 432 caractères de base64 en un seul
 * retour, sept millions de trop, et le pilote figé à 0 % jusqu'à ce qu'on le tue, après quatre
 * « Cannot create a string longer than 0x1fffffe8 characters » côté Node. Le seuil a été vu sans
 * Attic, deux chaînes rendues par une page vide : 10 000 caractères sous la limite, le retour arrive
 * en 7 s ; 10 000 au-dessus, la même exception, et plus rien.
 *
 * UN SEUL APERÇU PLUS LONG QUE `plafondBase64` LÈVE, en nommant son nœud et son poids : son base64
 * ne tiendrait dans aucune chaîne de Node, et le rapporter figerait le pilote comme ci-dessus. Le
 * contrôle se fait dans la page, avant l'encodage. `plafondBase64` n'est à changer que pour éprouver
 * ce refus sans quatre cents mégaoctets : voir `docs/contrat-pilote-de-graphe.test.ts`.
 */
export async function apercusEnWav(
  page: Page, plafondBase64: number = PLAFOND_BASE64_APERCU,
): Promise<{ id: string; base64: string; octets: number }[]> {
  const lecteurs = await page.evaluate(() => {
    const out: { id: string; src: string }[] = [];
    for (const a of Array.from(document.querySelectorAll("[data-id] audio")) as HTMLAudioElement[]) {
      const id = (a.closest("[data-id]") as HTMLElement | null)?.dataset.id;
      if (id && a.src) out.push({ id, src: a.src });
    }
    return out;
  });
  const out: { id: string; base64: string; octets: number }[] = [];
  for (const { id, src } of lecteurs) {
    const lu = await page.evaluate(async ([source, plafond]) => {
      const octets = new Uint8Array(await (await fetch(source)).arrayBuffer());
      if (4 * Math.ceil(octets.length / 3) > plafond) return { base64: null, octets: octets.length };
      let s = "";
      for (let i = 0; i < octets.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000) as unknown as number[]);
      }
      return { base64: btoa(s), octets: octets.length };
    }, [src, plafondBase64] as const);
    if (lu.base64 === null) {
      throw new Error(`l'aperçu de ${id} pèse ${lu.octets} octets, soit ${4 * Math.ceil(lu.octets / 3)} caractères `
        + `de base64, au-delà des ${plafondBase64} qu'un retour de \`page.evaluate\` peut porter : Node ne lit pas `
        + "de chaîne plus longue, et le rapporter figerait le pilote sans erreur. Un graphe aussi long se découpe.");
    }
    out.push({ id, base64: lu.base64, octets: lu.octets });
  }
  return out;
}

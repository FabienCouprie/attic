// src/docs/contrat-pilote-de-graphe.test.ts — Un seul endroit pilote un graphe, et il lit l'interface d'aujourd'hui.
//
// POURQUOI CE TEST, ET IL GARDE DEUX CHOSES DIFFÉRENTES.
//
// 1. LE PILOTAGE NE SE RECOPIE PAS. Semer un graphe, presser Lancer, savoir quand le run est fini et
//    quand les aperçus se sont posés : `tests-e2e/pilote-graphe.ts` porte TROIS corrections, chacune
//    payée d'une mesure fausse — un clic qui n'était pas un geste utilisateur et laissait le contexte
//    audio suspendu, une attente de trente-huit secondes qui mesurait un graphe à moitié calculé, et
//    une attente fixe qui relevait six aperçus à une passe et huit à la suivante. C'est exactement
//    la forme du défaut que le dépôt a payé le plus cher : `serveur-de-developpement.ts` a été
//    extrait de TRENTE-TROIS specs qui l'avaient recopié en sept formes divergentes.
//
// 2. ET IL LIT L'INTERFACE PAR DES NOMS, qui ne sont vérifiés par aucun compilateur. Un sélecteur
//    de classe dans une chaîne de caractères ne lève pas quand la classe est renommée : il ne
//    trouve plus rien. Les conséquences ne sont pas de même gravité, et c'est ce qui décide du
//    contenu de ce test :
//
//      · LA PASTILLE DE STATUT RENOMMÉE se voit tout de suite — plus aucune pastille, donc le run
//        n'est jamais « fini », donc une attente qui expire bruyamment au bout de trois minutes.
//      · LE MESSAGE RENOMMÉ NE SE VOIT PAS. Chaque nœud rend alors `message: null`, le rapport
//        d'`exécuter` perd ses explications et la liste des nœuds en erreur du garde du son devient
//        une liste d'identifiants nus. Tout reste VERT.
//      · LA CLÉ DE PROFONDEUR D'EXPORT RENOMMÉE NE SE VOIT PAS NON PLUS : les empreintes porteraient
//        soudain sur de l'audio quantifié selon la préférence du poste, sans que rien ne le dise.
//
// LE BOUTON SE TROUVE PAR SA CLASSE, `attic-btn-lancer`, que le premier cas ci-dessous garde avec les
// autres. Il se trouvait d'abord par `button[title*="Lancer"]`, donc par une traduction : l'interface
// anglaise dit « Run the graph », et le pilote n'y trouvait rien. Relevé le 2026-11-28, en menant
// « Composer à la SoundHelix » dans les deux langues.
//
// ET IL NE DEMANDE PAS QU'UN SPEC CESSE DE PRESSER LANCER. Relevé avant d'écrire la règle : onze
// specs le pressent et cinq lisent la pastille de statut, pour leurs propres raisons — la barre
// d'outils, l'arrêt d'une exécution, un nœud précis dans l'application. La règle ne porte donc que
// sur CE QUI APPELLE LE PILOTE : un appelant n'a pas le droit de garder son pilotage à côté.
//
// 3. ET CE QU'IL RAPPORTE D'UNE PAGE TIENT DANS UN MESSAGE. Un retour de `page.evaluate` se lit côté
//    Node en une seule chaîne, et Node n'en fait pas de plus longue que 536 870 888 caractères :
//    au-delà, le pilote se fige sans une erreur. Le second bloc de ce fichier le tient, sur une page
//    factice dont le transport lève là où le vrai fige.
import { constants } from "node:buffer";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const RACINE = resolve(__dirname, "../..");
const DOSSIER = resolve(RACINE, "tests-e2e");
const PILOTE = resolve(DOSSIER, "pilote-graphe.ts");
const NOEUD = resolve(RACINE, "src/ui/AtelierNode.tsx");

const source = (p: string) => readFileSync(p, "utf8");

/**
 * Le code seul, commentaires retirés.
 *
 * SANS CELA LE GARDE SERAIT UN VERT QUI NE PROUVE RIEN, et le dépôt l'a déjà payé : la première
 * version de `contrat-serveur-de-specs.test.ts` cherchait `--strictPort` dans le TEXTE du fichier,
 * où l'en-tête le mentionnait — elle restait verte après qu'on eut retiré le drapeau de l'appel.
 * Les en-têtes d'ici nomment `statut-puce` et `waitForFunction` en toutes lettres.
 */
const codeSeul = (s: string) => s
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .split("\n").map((l) => l.replace(/\/\/.*$/, "")).join("\n");

/** Tout ce que `src/ui/` contient, lu une fois : les classes y vivent entre le composant et le CSS. */
function interfaceEntiere(): string {
  const dossier = resolve(RACINE, "src/ui");
  const lire = (d: string): string[] => readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? lire(resolve(d, e.name)) : [resolve(d, e.name)]));
  return lire(dossier).map((f) => source(f)).join("\n");
}

describe("le pilote de graphe", () => {
  // CELLES DE L'INSPECTEUR Y SONT DEPUIS QU'IL CHANGE UN RÉGLAGE, le 2026-11-20 : renommées, le
  // pilote ne trouverait plus de glissière sur aucun nœud, et dirait qu'il n'y en a pas.
  it("LES CLASSES QU'IL LIT EXISTENT DANS L'INTERFACE", () => {
    const ui = interfaceEntiere();
    const classes = [...new Set([...codeSeul(source(PILOTE)).matchAll(/\.((?:attic|inspecteur)-[a-z0-9-]+)/g)]
      .map((m) => m[1]))].sort();
    expect(classes.length, "le pilote doit lire l'interface par des classes `attic-…`")
      .toBeGreaterThanOrEqual(3);
    const fantomes = classes.filter((c) => !ui.includes(c));
    expect(fantomes, [
      "Ces classes sont lues par `tests-e2e/pilote-graphe.ts` et n'existent plus dans `src/ui/`.",
      "Un sélecteur de classe est une CHAÎNE : il ne lève pas, il ne trouve rien. Pour",
      "`attic-node-message` cela ne se voit même pas — chaque nœud rend alors `message: null`, le",
      "rapport d'`exécuter` perd ses explications, et tout reste vert.",
    ].join("\n")).toEqual([]);
  });

  it("LES CLÉS QU'IL ÉCRIT SONT CELLES QUE L'APPLICATION LIT", () => {
    const cles = [...new Set([...codeSeul(source(PILOTE)).matchAll(/setItem\("([^"]+)"/g)]
      .map((m) => m[1]))].sort();
    expect(cles, "le pilote sème le graphe et épingle la profondeur d'export")
      .toEqual(["attic-encours", "attic-profondeur-export"]);
    // ET CE RELEVÉ EXCLUT LES TESTS ET LE CSS, parce que sans cela il se lit LUI-MÊME. Ce cas vit
    // dans `src/docs/`, et la clé qu'il attend y figure en toutes lettres : une première version
    // parcourait tout `src/` et déclarait donc connue n'importe quelle clé, y compris une clé que
    // l'application n'a jamais lue. Un faux vert parfait, trouvé en plantant le défaut. Une classe
    // CSS homonyme ferait la même chose : une clé se déclare dans du TypeScript.
    const dansSrc = readdirSync(resolve(RACINE, "src"), { recursive: true })
      .filter((f): f is string => typeof f === "string" && /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => source(resolve(RACINE, "src", f))).join("\n");
    const fantomes = cles.filter((c) => !dansSrc.includes(c));
    expect(fantomes, [
      "Ces clés de localStorage sont écrites par le pilote et personne ne les lit plus dans `src/`.",
      "Un graphe semé sous une clé oubliée lance un canevas VIDE ; une profondeur d'export semée",
      "sous une clé oubliée laisse les empreintes porter sur de l'audio quantifié selon la",
      "préférence du poste, sans que rien ne le dise.",
    ].join("\n")).toEqual([]);
  });

  // ET CE CAS-CI A ÉTÉ ÉCRIT TROIS FOIS, parce que deux fois il est resté VERT sur le défaut planté.
  // C'est le même piège que `--strictPort` avant lui, en plus retors :
  //
  //   PREMIER JET — chaque statut cherché dans le TEXTE de `AtelierNode.tsx`. Resté vert quand la
  //   classe `termine` est devenue `fini`, parce que le fichier contient aussi `etatExec.statut ===
  //   "termine"` : l'ÉTAT D'EXÉCUTION, qui s'écrit comme la classe sans être elle.
  //   DEUXIÈME JET — cherché dans l'EXPRESSION qui calcule la classe. Resté vert : l'homonyme est
  //   DANS cette expression, en position de CONDITION du même ternaire.
  //
  // LA RÈGLE PORTE DONC SUR LES POSITIONS DE RÉSULTAT du ternaire — ce qui atterrit dans
  // `statutClasse` — et non sur les mots qu'il contient. Si quelqu'un réécrit ce calcul autrement
  // qu'en ternaire, ce cas tombe en demandant qu'on le réécrive : c'est voulu, et c'est la forme
  // qu'emploie déjà `contrat-serveur-de-specs.test.ts` sur la ligne qui passe le port.
  it("LES STATUTS QU'IL CONNAÎT SONT LES CLASSES QUE LA PASTILLE PEUT PORTER", () => {
    // Le pilote décide de la fin d'un run sur `en-cours` et `attente`, et déclare une erreur sur
    // `erreur`. Un cinquième statut posé par le nœud sans être ici serait lu comme « attente », et
    // le run ne serait jamais fini : trois minutes d'attente pour un échec qui n'explique rien.
    const code = codeSeul(source(PILOTE));
    const statuts = new Set([...code.matchAll(/"(termine|erreur|en-cours|attente)"/g)].map((m) => m[1]));
    expect([...statuts].sort(), "les quatre statuts du nœud")
      .toEqual(["attente", "en-cours", "erreur", "termine"]);

    const calcul = /statutClasse\s*=([^;]*);/.exec(codeSeul(source(NOEUD)))?.[1];
    expect(calcul, [
      "`AtelierNode.tsx` ne calcule plus `statutClasse` en une seule expression terminée par `;`.",
      "Relisez ce cas : il extrait les classes des positions de RÉSULTAT d'un ternaire chaîné.",
    ].join("\n")).toBeTruthy();
    const resultats = new Set([
      ...[...calcul!.matchAll(/\?\s*"([^"]*)"/g)].map((m) => m[1]),
      ...[...calcul!.matchAll(/:\s*"([^"]*)"\s*$/g)].map((m) => m[1]),
    ]);
    expect([...resultats].sort(), [
      "Les classes que la pastille peut porter ne sont plus celles que le pilote sait lire.",
      "Un statut que le pilote ne connaît pas est lu comme « attente » : le run n'est jamais fini,",
      "et l'attente expire au bout de trois minutes sans rien expliquer.",
    ].join("\n")).toEqual([...statuts].sort());
  });

  // ET CE CAS-CI VIENT D'UNE CÉCITÉ QUI M'A COÛTÉ UN FAUX DIAGNOSTIC.
  //
  // L'application pose la cause d'une erreur dans l'INFOBULLE du libellé de statut, et non dans le
  // message du nœud — décision écrite dans `AtelierNode.tsx` : « le message va dans l'infobulle
  // plutôt que dans le libellé, qui doit rester court ». Le pilote ne lisait que
  // `.attic-node-message`, qui porte le RÉSULTAT d'un run réussi.
  //
  // CE QUE CELA A PRODUIT : un rapport annonçant « sans message » sur un nœud dont la cause était
  // lisible à côté, et huit entrées sur dix réduites à des identifiants nus dans la base du son.
  // Parti réparer un message vide, j'ai mesuré qu'il ne l'était pas : il valait « error ».
  //
  // LES DEUX MOITIÉS DOIVENT DONC SE TENIR : l'application met la cause là, et le pilote la lit là.
  // Déplacer l'une sans l'autre rend le pilote muet SANS RIEN CASSER, ce qui est la pire espèce.
  it("LA CAUSE D'UNE ERREUR SE LIT LÀ OÙ L'APPLICATION LA MET", () => {
    const noeud = codeSeul(source(NOEUD));
    // L'élément qui porte le libellé de statut, et son infobulle.
    const libelle = /<span className="attic-node-statut-label"([^>]*)>/.exec(noeud)?.[1];
    expect(libelle, [
      "`AtelierNode.tsx` ne porte plus un `<span className=\"attic-node-statut-label\">`.",
      "C'est l'élément dont l'infobulle dit POURQUOI un nœud est en erreur ; le pilote l'y lit.",
    ].join("\n")).toBeTruthy();
    expect(libelle, "son infobulle doit porter la cause, et seulement quand le nœud est en erreur")
      .toMatch(/title=\{[^}]*"erreur"/);

    const pilote = codeSeul(source(PILOTE));
    expect(pilote, [
      "Le pilote ne lit plus l'infobulle du libellé de statut.",
      "Il annoncerait « sans cause déclarée » sur chaque nœud en erreur, sans qu'une ligne ne casse.",
    ].join("\n")).toContain(".attic-node-statut-label");
    expect(pilote, "et il la lit par `getAttribute(\"title\")`").toMatch(/getAttribute\("title"\)/);
  });

  it("ET SES APPELANTS PASSENT PAR LUI : aucun ne garde son propre pilotage", () => {
    const appelants = readdirSync(DOSSIER)
      .filter((f) => f.endsWith(".spec.ts"))
      .filter((f) => /from "\.\/pilote-graphe"/.test(source(resolve(DOSSIER, f))));
    // LA LISTE EST FIGÉE, et c'est ce qui force un appelant neuf à se déclarer. Cinq aujourd'hui :
    // les deux verbes qui lancent un graphe entier, le garde des gains de piste du montage, celui
    // des types aux ports, et celui du mélange de deux fréquences. Les trois derniers ont besoin du
    // même pilotage — semer, lancer, attendre la fin, relire ce que la page dit — pour mesurer par
    // le chemin de l'interface, là où le banc appelle l'exécuteur directement.
    //
    // ET LE DERNIER A FAIT NAÎTRE `avantDeLancer` PLUTÔT QU'UN PILOTAGE À LUI : il doit poser deux
    // fichiers par le bouton du nœud, ce qui ne peut se faire qu'entre le rechargement et le clic.
    // C'est exactement le cas que ce garde-ci existe pour empêcher de résoudre à part.
    //
    // LE GARDE DES CONTENEURS A FAIT NAÎTRE `semer` ET `lancerLeNoeudEtAttendre` de la même façon : le
    // ▶ d'un nœud ne se mène pas comme Lancer, et il fallait l'apprendre au pilote plutôt qu'au spec.
    //
    // LA RESTAURATION D'UN COMPRESSÉ Y EST ENTRÉE POUR UN MORCEAU DE 194 S, qui ne passe que par
    // « Entrée audio » et donc par `avantDeLancer` : le métronome plafonne à soixante secondes, et
    // c'est la durée qui faisait tomber le moteur en mémoire.
    //
    // LE COPIER-COLLER DES NOTES ET DES CADRES N'Y PREND QUE `semer` : il ne lance rien, il sème un
    // graphe puis le travaille au clavier.
    //
    // L'ÉCHANTILLON DE L'INSPECTEUR Y PREND `semer` deux fois, `relancerEtAttendre`, `etatDesNoeuds` et
    // `apercusEnWav` : il charge deux échantillons de même nom et compare au son calculé de zéro.
    //
    // LE MENU DU CLIC DROIT N'Y PREND QUE `semer` lui aussi : il sème un graphe, puis y tire un cadre
    // de sélection et clique du bouton droit.
    //
    // LA PISTE BRANCHÉE DU MONTAGE Y PREND `semerEtLancer` PUIS `relancerEtAttendre` entre ses
    // gestes : elle retire une barre au clavier, tire un câble à la souris, et relance après chacun
    // pour mesurer ce que la ligne de temps dessine et ce que le montage fait entendre.
    //
    // LES ZONES DANS UNE BOUCLE Y PRENNENT `semerEtLancer` deux fois, puis `relancerEtAttendre` après le
    // retrait d'une zone, et relisent ce que la fin fait entendre par `apercusEnWav`.
    //
    // LE LECTEUR DONT L'APERÇU EST PERDU Y PREND `semerEtLancer` : il sème un métronome et le lance,
    // puis fait perdre à son aperçu ses octets et presse le ▶ ; ses attentes passent par `expect.poll`.
    //
    // LE PAQUET `.attic` N'Y SÈME RIEN : il ouvre par le dialogue d'Electron, deux fois, dans deux
    // applications. Il y prend `relancerEtAttendre`, le relevé des relances et des aperçus, et
    // `apercusPoses`, exporté pour lui : un paquet rouvert pose ses lecteurs sans que Lancer soit pressé.
    // Il avait d'abord gardé son attente à lui, et c'est ce cas qui l'a vu.
    //
    // LA PRISE MIDI DE L'INSPECTEUR Y PREND `semer`, `relancerEtAttendre` et `etatDesNoeuds` : elle
    // enregistre deux prises par un clavier simulé, et lit le statut du nœud et de son aval entre les deux.
    //
    // LE GRAPHE DE COMPLEXITÉ Y PREND `semer` PUIS `relancerEtAttendre` à chaque étape : bulles
    // ouvertes, bulles repliées, après « Grouper en outil », puis dans un navigateur neuf où le
    // projet exporté est rouvert par le bouton d'import.
    //
    // LE JOURNAL DE PASSE Y PREND `semerEtLancer`, comme la base du son dont il rejoue les exemples,
    // `avantDeLancer` pour remettre son journal à zéro au clic, et pour ses gestes `semer`,
    // `lancerLeNoeudEtAttendre` puis `relancerEtAttendre`, le ↺ entre les deux. Il ne relève que ce
    // que la passe écrit dans les magasins. Il attendait d'abord pour son compte le SoundFont et la
    // fin du ménage d'après passe, par `expect.poll` : ce sont devenues la cinquième et la sixième
    // correction du pilote, parce que la base du son restait exposée au même défaut. Son troisième
    // scénario y prend `semerEtLancer`, puis `reglageDuNoeud`, `reglerEtAttendre` et `ouvrirLaBulle`,
    // nés pour lui : un réglage changé par l'inspecteur, la relance qu'il déclenche attendue sur son
    // compte publié, sans horloge, et une bulle ouverte par son menu quand rien ne se règle hors d'elle.
    //
    // LES COPIES REMISES À ZÉRO Y PRENNENT `semerEtLancer`, puis `relancerEtAttendre` après chaque ↺,
    // et relisent ce que la fin fait entendre par `apercusEnWav` : le son seul dit si les copies d'une
    // boucle ou d'un instrument ont été refaites.
    //
    // L'HARMONISATION PAR COCONET Y PREND `semer` puis `relancerEtAttendre`, deux pages neuves de suite
    // à la même graine, et relit dans l'exécution gardée les notes reçues et rendues : la graine ne se
    // juge que sur deux lancements qui ne partagent aucun cache.
    //
    // « SVG VERS PDF » Y PREND `semerEtLancer` deux fois et `etatDesNoeuds` : une partition gravée puis
    // imprimée, dans l'application construite, et le PDF écrit relu hors de la page.
    //
    // « COMPOSER À LA SOUNDHELIX » Y PREND `semer`, `relancerEtAttendre` deux fois, `etatDesNoeuds` et
    // `apercusEnWav` : la pose d'un premier lancer, Ctrl+Z, l'enregistrement, la réouverture, puis le
    // graphe posé qui joue. Il a appris au pilote deux choses : le bouton se trouve par sa classe, et
    // un nœud posé pendant le run n'y a pas pris part. Et une troisième le 2026-11-29, `recharger` : une
    // page rouverte attend son SoundFont avant d'être relancée, comme une page semée.
    //
    // LE RECÂBLAGE Y PREND `semerEtLancer`, puis `observerLesRelances`, `relancerEtAttendre` et
    // `lireLesRelances` après avoir interverti deux câbles à la souris, et relit par `apercusEnWav` ce
    // que la sortie fait entendre. Le câblage posé s'attend par `expect.poll`, sur l'en-cours.
    //
    // LE SÉLECTEUR MULTI-ZONES MIDI Y PREND `semerEtLancer` deux fois, pour l'attendu puis pour le
    // graphe sans zone, `relancerEtAttendre` après les glissés et après `recharger`, `etatDesNoeuds`
    // et `apercusEnWav` : des zones tracées à la souris doivent rendre le son des mêmes zones écrites.
    // L'en-cours que le journal écrit avant le rechargement s'attend par `expect.poll`. Sa seconde
    // épreuve, du lot 4, reprend `semerEtLancer` trois fois et `relancerEtAttendre` une : un rectangle
    // de hauteurs tracé doit rendre l'extrait de la même zone écrite avec sa plage.
    //
    // « ÉCRIRE LES MÉTADONNÉES » Y PREND `semerEtLancer` et `etatDesNoeuds` : le fichier se charge
    // entre la pose et le clic par `avantDeLancer`, et le graphe branche sa sortie audio à « Sortie
    // audio ».
    //
    // « ROUE DE CAMELOT » Y PREND `semerEtLancer` ET `etatDesNoeuds` : l'image du nœud est mesurée
    // dans l'application, son File venant après celui du MIDI.
    //
    // « MÉLANGE SOUNDFONT » Y PREND `semerEtLancer`, `relancerEtAttendre` ET `etatDesNoeuds` : un MIDI
    // engendré en amont, trois couches rendues au SoundFont, puis le point rouge déplacé pendant que le
    // lecteur vivant joue. Le journal des nœuds Web Audio est posé par `addInitScript`, hors du pilote.
    //
    // « REBOND SONORE » Y PREND `semerEtLancer`, `relancerEtAttendre` ET `etatDesNoeuds` : le nœud se
    // lance seul, son animation et son lecteur se posent, puis un changement de vitesse par l'inspecteur
    // et une relance changent le tracé affiché.
    //
    // « BILLARD SONORE » Y PREND `semerEtLancer`, `relancerEtAttendre` ET `etatDesNoeuds` : le nœud se
    // lance seul avec ses billes colorées, puis un changement du nombre de billes par l'inspecteur et
    // une relance changent le nombre de billes affichées.
    //
    // LES BOUCLES IMBRIQUÉES Y PRENNENT `semerEtLancer` à chaque cas et `etatDesNoeuds` pour le message
    // de chaque fin ; le début MIDI refermé par une fin de son, dont deux nœuds restent en erreur, y
    // prend `semer` puis `relancerEtAttendre`. Les notes se relisent dans la partition affichée.
    //
    // LES BOUCLES DE COLLECTION Y PRENNENT `semerEtLancer` ET `etatDesNoeuds`, dans l'application
    // construite : le lot écrit sur un vrai disque, et ce sont ses fichiers qui se relisent.
    //
    // LES DOSSIERS MAL LUS Y PRENNENT LES DEUX MÊMES : un début rangé dans un outil et un corpus écrivent
    // sur un vrai disque, et un AIFF posé sur « Entrée audio » se calcule puis s'entend.
    expect(appelants.sort(), "les appelants déclarés du pilote")
      .toEqual(["billard-sonore-dans-application.spec.ts",
        "boucle-dans-lot-dans-application.spec.ts",
        "boucle-reprise-dans-application.spec.ts",
        "boucles-de-collection-dans-application.spec.ts",
        "boucles-imbriquees-dans-application.spec.ts", "camelot-image.spec.ts",
        "compositeur-dans-application.spec.ts", "conteneurs-dans-application.spec.ts",
        "copier-coller-annotations-dans-application.spec.ts",
        "copies-remises-a-zero-dans-application.spec.ts",
        "dossiers-mal-lus-dans-application.spec.ts",
        "ecrire-metadonnees-audio.spec.ts", "effacer-metadonnees-audio.spec.ts",
        "empreintes-exemples.spec.ts", "executer.spec.ts",
        "frequence-de-travail-dans-application.spec.ts", "gel-de-conversion-dans-application.spec.ts",
        "graphe-complexite-dans-application.spec.ts", "harmoniser-coconet-dans-application.spec.ts",
        "inspecteur-echantillon-dans-application.spec.ts",
        "journal-de-passe.spec.ts",
        "lecteur-apercu-perdu-dans-application.spec.ts",
        "melange-frequences-dans-application.spec.ts", "melange-soundfont-dans-application.spec.ts",
        "menu-contextuel-dans-application.spec.ts", "modele-midi-dans-application.spec.ts",
        "montage-gains-pistes.spec.ts", "montage-piste-branchee.spec.ts",
        "paquet-attic-dans-application.spec.ts", "partition-guitare-dans-application.spec.ts",
        "partition-piano-dans-application.spec.ts", "prise-midi-dans-application.spec.ts",
        "profondeur-dans-application.spec.ts", "rebond-sonore-dans-application.spec.ts",
        "recablage-dans-application.spec.ts",
        "rendu-image-taille-dans-application.spec.ts",
        "restaurer-dans-application.spec.ts",
        "sorties-extensibles-dans-application.spec.ts", "svg-vers-pdf-dans-application.spec.ts",
        "types-au-port.spec.ts",
        "zones-dans-une-boucle-dans-application.spec.ts", "zones-midi-dans-application.spec.ts"]);
    const coupables = appelants.filter((f) => {
      const code = codeSeul(source(resolve(DOSSIER, f)));
      return code.includes("statut-puce") || code.includes("waitForFunction");
    });
    expect(coupables, [
      "Ces specs appellent le pilote ET gardent un pilotage à eux.",
      "C'est par là que la divergence revient : une correction posée dans l'un, et l'autre garde le",
      "défaut. `serveur-de-developpement.ts` a été extrait de trente-trois specs pour cette raison,",
      "dont une portait seule le délai de crochet que les trente-deux autres auraient dû avoir.",
    ].join("\n")).toEqual([]);
  });
});

/** Des octets connus et propres à chaque aperçu, pour qu'un échange entre deux se voie. */
const octetsDe = (graine: number, n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + graine * 97) & 0xff);

/**
 * Une page de Playwright réduite à `evaluate`, sur un faux document : chaque lecteur est un `<audio>`
 * dans un nœud `[data-id]`, et son `src` rend des octets connus.
 *
 * LA FONCTION PASSE PAR SON TEXTE, comme Playwright la passe à la page : une fonction de page qui
 * lirait une variable du pilote marcherait si on l'appelait ici, et lèverait dans le navigateur.
 *
 * ET LE RETOUR PASSE PAR UN TRANSPORT BORNÉ À `limite` CARACTÈRES, comme celui de Node l'est à
 * `MAX_STRING_LENGTH`. Le vrai, franchi, fige le pilote sans erreur ; celui-ci lève, et le cas tombe
 * au lieu de pendre. La borne est réduite à un million pour que la preuve ne coûte pas un demi-
 * gigaoctet : c'est le rapport entre un aperçu, leur cumul et la borne qui est éprouvé.
 */
function pageFactice(lecteurs: { id: string; src: string; octets?: Uint8Array }[], limite: number) {
  const messages: number[] = [];
  vi.stubGlobal("document", {
    querySelectorAll: () => lecteurs.map((l) => ({ src: l.src, closest: () => ({ dataset: { id: l.id } }) })),
  });
  vi.stubGlobal("fetch", async (src: string) => {
    const l = lecteurs.find((x) => x.src === src && x.octets);
    if (!l) throw new TypeError(`Failed to fetch ${src}`);
    return { arrayBuffer: async () => l.octets!.slice().buffer };
  });
  const page = {
    async evaluate(fn: (arg: unknown) => unknown, arg?: unknown) {
      const dansLaPage = new Function("arg", `return (${fn.toString()})(arg);`) as (a: unknown) => unknown;
      const valeur = await dansLaPage(arg === undefined ? undefined : JSON.parse(JSON.stringify(arg)));
      const message = JSON.stringify(valeur === undefined ? null : valeur);
      messages.push(message.length);
      if (message.length > limite) {
        throw new Error(`transport factice : un retour de ${message.length} caractères, plus long que les ${limite} `
          + "qu'il porte. Le vrai, à `MAX_STRING_LENGTH`, ne lève pas : il fige le pilote.");
      }
      return JSON.parse(message);
    },
  };
  return { page, messages };
}

/**
 * Ce que ce bloc prend du pilote, chargé par un import DYNAMIQUE.
 *
 * UN IMPORT STATIQUE FERAIT VÉRIFIER LE PILOTE PAR `tsc -b` sous la configuration de l'application,
 * qui n'est pas la sienne : il y tombe sur l'import de `/src/…` qu'il fait dans la page, et les types
 * de Playwright y tirent ceux d'Electron, dont la surcharge de `createElement("webview")` fait tomber
 * `ui/ecriture-projet.test.ts`. Relevé à l'écriture de ce bloc, le 2026-12-03.
 */
interface CeQueLePiloteRapporte {
  apercusEnWav(page: unknown, plafondBase64?: number): Promise<{ id: string; base64: string; octets: number }[]>;
  PLAFOND_BASE64_APERCU: number;
}

describe("ce que le pilote rapporte d'une page", () => {
  let apercusEnWav: CeQueLePiloteRapporte["apercusEnWav"];
  let PLAFOND_BASE64_APERCU: number;
  beforeAll(async () => {
    ({ apercusEnWav, PLAFOND_BASE64_APERCU } = await import(/* @vite-ignore */ pathToFileURL(PILOTE).href) as CeQueLePiloteRapporte);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const LIMITE = 1_000_000;

  // LA FAUTE QUE CE CAS TIENT, relevée le 2026-12-03 : `apercusEnWav` rendait tous les aperçus en un
  // seul retour. Sur la techno de « Composer à la SoundHelix », graine 7, voix au synthé, dix aperçus
  // et 544 043 432 caractères de base64, sept millions de plus que la plus longue chaîne de Node :
  // le pilote figé à 0 % de calcul, sans une erreur, jusqu'à ce qu'on le tue. Ici, dix aperçus de
  // 400 000 caractères de base64 chacun, quatre fois la borne en tout, chacun loin sous elle.
  it("LES APERÇUS SE RAPPORTENT UN PAR RETOUR, et leur cumul peut dépasser ce qu'un retour porte", async () => {
    const sons = Array.from({ length: 10 }, (_, k) => ({ id: `voix-${k}`, src: `blob:voix-${k}`, octets: octetsDe(k, 300_000) }));
    const { page, messages } = pageFactice([...sons, { id: "sans-source", src: "" }], LIMITE);
    const rendus = await apercusEnWav(page, LIMITE - 1000);

    expect(rendus.map((r) => r.id), "chaque lecteur qui a une source, dans l'ordre du document")
      .toEqual(sons.map((s) => s.id));
    rendus.forEach((r, k) => {
      expect(r.octets).toBe(300_000);
      expect(Buffer.from(r.base64, "base64").equals(Buffer.from(sons[k].octets)), `les octets de ${r.id}`).toBe(true);
    });
    // LE CAS NE PROUVE QUELQUE CHOSE QUE SI UN RETOUR UNIQUE N'Y AURAIT PAS TENU.
    expect(rendus.reduce((s, r) => s + r.base64.length, 0)).toBeGreaterThan(LIMITE);
    expect(Math.max(...messages)).toBeLessThanOrEqual(LIMITE);
  });

  // ET UN SEUL APERÇU PLUS LONG QU'UN RETOUR NE SE RAPPORTE PAS : il figerait le pilote comme leur
  // cumul le faisait. Le refus doit venir de la page, avant l'encodage, et nommer le nœud.
  it("UN APERÇU PLUS LONG QU'UN RETOUR LÈVE EN NOMMANT SON NŒUD, sans avoir été rapporté", async () => {
    const { page, messages } = pageFactice([
      { id: "court", src: "blob:court", octets: octetsDe(1, 1000) },
      { id: "fleuve", src: "blob:fleuve", octets: octetsDe(2, 900_000) },
    ], LIMITE);
    await expect(apercusEnWav(page, LIMITE - 1000)).rejects.toThrow(/l'aperçu de fleuve pèse 900000 octets/);
    expect(Math.max(...messages)).toBeLessThanOrEqual(LIMITE);
  });

  // LE PLAFOND PAR DÉFAUT EST CELUI DE NODE, moins l'enveloppe : au-dessus, un aperçu seul figerait
  // le pilote ; très en dessous, des aperçus que Node sait lire seraient refusés.
  it("LE PLAFOND PAR DÉFAUT EST SOUS LA PLUS LONGUE CHAÎNE DE NODE, et tout près d'elle", () => {
    expect(PLAFOND_BASE64_APERCU).toBeLessThan(constants.MAX_STRING_LENGTH);
    expect(PLAFOND_BASE64_APERCU).toBeGreaterThan(constants.MAX_STRING_LENGTH - 10_000_000);
  });
});

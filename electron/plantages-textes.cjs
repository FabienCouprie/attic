// electron/plantages-textes.cjs — Les mots des dialogues de plantage et de la fenêtre du journal,
// en français et en anglais.
//
// ILS VIVENT DANS LE PROCESSUS PRINCIPAL, et c'est obligé : quand la page est morte, il n'y a plus
// de rendu pour traduire. La langue est celle de l'interface, que la barre d'outils annonce par
// `journal:suivre` ; avant qu'elle l'ait fait, celle du système, comme `exemples-proteges.cjs`.
//
// CHAQUE PHRASE DIT CE QUI A ÉTÉ MESURÉ, et rien de plus. « Sauf les gestes des toutes dernières
// secondes » : le journal de session écrit 1,5 s après le dernier geste, et un geste fait 0,2 s avant
// la mort du rendu a été perdu (mesuré le 2026-12-12). « Trois arrêts rapprochés », « au sixième » :
// le rendu logiciel et la fermeture forcée ont été mesurés deux fois, par rafales de moins de deux
// minutes ; ce que Chromium pardonne sur une plus longue durée ne l'a pas été. « Les gestes de ses
// dernières secondes » : depuis D7-B, le principal écrit le stockage toutes les deux secondes, et le
// journal de session l'alimente 1,5 s après le dernier geste ; une mort brutale perd donc au plus
// 3,5 s (voir `plantages.cjs`). Sans D7-B, c'était environ une minute, mesuré le même jour.

/** Une table par langue, une phrase par clé. @type {Readonly<Record<string, Record<string, string>>>} */
const TEXTES = {
  fr: {
    "demarrage": "Attic {version} démarre (Electron {electron}, {plateforme}).",
    "rendu.arrete": "Page arrêtée : {raison} (code {code}).",
    "rendu.recharge": "Page rechargée après son arrêt.",
    "gel.debut": "La page ne répond plus.",
    "gel.fin": "La page répond de nouveau ; elle ne répondait plus depuis {duree} s.",
    "principal.exception": "Exception non attrapée dans le processus principal : {message}",
    "principal.occupe": "Le processus principal a été occupé au moins {duree} s : la fenêtre ne répondait plus aux clics.",
    "principal.fige": "Le processus principal est occupé depuis {depuis}, et le blocage dure encore : la fenêtre ne répond plus aux clics.",
    "principal.cause": "Cause du blocage : {noms}.",
    "principal.encours": "Fonctions en cours pendant le blocage, dont l'une peut en être la cause : {noms}.",
    "principal.sanscause": "Aucune fonction suivie n'était en cours pendant le blocage : sa cause reste inconnue.",
    "principal.suspendu": "Attic n'a pas tourné depuis {depuis} : l'ordinateur était en veille, ou le programme suspendu.",
    "principal.rejet": "Promesse rejetée sans gestionnaire dans le processus principal : {message}",
    "processus.gpu": "Processus graphique arrêté : {raison} (code {code}), {n} fois depuis le lancement.",
    "processus.autre": "Processus {type}{service} arrêté : {raison} (code {code}).",
    "calcul.echec": "{moteur} : le calcul a échoué (canal {canal}) : {message}",
    "calcul.mort": "{moteur} : le processus de calcul s'est arrêté en plein calcul (canal {canal}, code {code}). Le prochain calcul le relance.",
    "calcul.mort.repos": "{moteur} : le processus de calcul s'est arrêté entre deux calculs (code {code}). Le prochain calcul le relance.",
    "calcul.arret": "{moteur} : calcul arrêté à la demande (canal {canal}). Son processus est terminé, et le prochain calcul rouvrira le modèle.",
    "calcul.arret.repos": "{moteur} : fermé à la demande entre deux calculs. Sa mémoire est rendue, et le prochain calcul rouvrira le modèle.",
    "calcul.repos": "{moteur} : fermé après {duree} s sans calcul. Sa mémoire est rendue, et le prochain calcul rouvrira le modèle.",
    "moteur.instruction": "{moteur} s'est arrêté : il demande une instruction que ce processeur n'a pas. Si le composant a un réglage « Calcul », y choisir une carte graphique peut l'éviter.",
    "page.exception": "Erreur non attrapée dans la page : {message}",
    "page.rejet": "Promesse rejetée sans gestionnaire dans la page : {message}",
    "page.frontiere": "Erreur attrapée dans la page : {message}",
    "stockage.ecrit": "Stockage de la page écrit sur le disque.",
    "stockage.echec": "Le stockage de la page n'a pas pu être écrit sur le disque : {message}",
    "stockage.copie.echec": "La copie du stockage de la page n'a pas pu s'écrire : {message}. La copie d'avant est gardée ; Attic réessaie.",
    "stockage.copie.rendue": "Le stockage de la page est revenu vide : Attic y a remis sa copie ({date}).",
    "stockage.copie.illisible": "Le stockage de la page est revenu vide, et sa copie ne se lit pas : {message}. Elle est gardée sous le nom {fichier}.",
    "ecriture.interrompue.ancien": "L'écriture de {fichier} n'avait pas fini quand Attic s'est arrêtée : le fichier garde son contenu d'avant. Le fichier temporaire laissé à côté, {temporaire}, a été effacé.",
    "ecriture.interrompue.absent": "L'écriture de {fichier} n'avait pas fini quand Attic s'est arrêtée : le fichier n'a pas été créé. Le fichier temporaire laissé à sa place, {temporaire}, a été effacé.",
    "ecriture.interrompue.incertain": "L'écriture de {fichier} n'avait pas fini quand Attic s'est arrêtée : le fichier peut garder son contenu d'avant, n'être écrit qu'en partie, ou manquer.",
    "ecriture.interrompue.tenu": "L'écriture de {fichier} n'avait pas fini quand Attic s'est arrêtée. Le fichier temporaire laissé à côté, {temporaire}, n'a pas pu être effacé : Attic réessaiera au prochain lancement.",
    "lot.interrompu.ancien": "Le lot qui écrivait {fichier} s'est arrêté en route (passes faites : {passes} sur {total}). {nom} garde son contenu d'avant ; ce que le lot a écrit est dans {travail}, à côté.",
    "lot.interrompu.absent": "Le lot qui écrivait {fichier} s'est arrêté en route (passes faites : {passes} sur {total}). {nom} n'a pas été créé ; ce que le lot a écrit est dans {travail}, à côté.",
    "lot.interrompu.rien": "Le lot qui écrivait {fichier} s'est arrêté en route (passes faites : {passes} sur {total}), sans laisser de fichier de travail : {nom} n'a pas été touché.",
    "lot.nom.tenu": "Le lot qui écrivait {fichier} a fini, mais son résultat n'a pas pu prendre le nom {nom}, peut-être ouvert dans un autre programme : il reste dans {travail}, à côté.",
    "lot.arrete": "Le lot qui écrivait {fichier} n'a pas fini le fichier (passes faites : {passes} sur {total}). Ce qu'il a écrit est dans {travail}, à côté ; {nom} n'a pas été touché.",
    "journal.vide": "Journal vidé.",
    "journal.vider.refus": "Le journal n'a pas été vidé : {fichier} n'a pas pu être effacé ({code}). Il est peut-être ouvert dans un autre programme.",
    "seance.fin": "Attic se ferme.",
    "seance.fin.systeme": "Attic se ferme avec la session Windows.",
    "seance.interrompue": "La séance précédente s'est arrêtée sans se fermer ; sa dernière ligne date de {derniere}. Les gestes de ses dernières secondes peuvent manquer au graphe.",
    "seance.interrompue.figee": "La séance précédente s'est arrêtée pendant que le processus principal était occupé, depuis {depuis}. Ce qui avait été fait dans les secondes d'avant peut manquer au graphe.",

    "raison.crashed": "plantage",
    "raison.oom": "mémoire épuisée",
    "raison.killed": "processus tué",
    "raison.abnormal-exit": "sortie anormale",
    "raison.launch-failed": "lancement impossible",
    "raison.integrity-failure": "intégrité du code refusée",
    "raison.memory-eviction": "évincé pour libérer la mémoire",

    "dialogue.rendu.message": "La page d'Attic s'est arrêtée ({raison}).",
    "dialogue.rendu.detail": "Le graphe est gardé, sauf les gestes des toutes dernières secondes ; les résultats calculés sont perdus. Recharger rouvre la page sur ce graphe.",
    "dialogue.rendu.recharger": "Recharger",
    "dialogue.rendu.fermer": "Fermer la fenêtre",
    "dialogue.ecriture.message": "L'écriture de {nom} n'avait pas fini quand Attic s'est arrêtée.",
    "dialogue.ecritures.message": "{nombre} écritures de fichiers n'avaient pas fini quand Attic s'est arrêtée.",
    "dialogue.ecritures.suite": "Et {nombre} de plus : le journal les nomme toutes.",
    "dialogue.lot.message": "Le lot qui écrivait {nom} s'est arrêté en route.",
    "dialogue.lots.message": "{nombre} lots se sont arrêtés en route.",
    "dialogue.principal.message": "Une erreur interne s'est produite dans Attic.",
    "dialogue.principal.detail": "L'application continue. Le détail est dans le journal de l'application, ouvert par son icône dans la barre du haut. Ce message ne reviendra pas avant le prochain lancement.",
    "dialogue.gpu.message": "Le processus graphique d'Attic s'est arrêté ({n} fois depuis le lancement).",
    "dialogue.gpu.detail": "Il a été relancé. Après trois arrêts rapprochés, l'affichage passe en rendu logiciel et WebGL se coupe ; au sixième, l'application se ferme. Il en reste {reste} avant cette fermeture : enregistrez votre travail.",
    "dialogue.figee.message": "Attic s'est arrêtée pendant qu'elle était occupée, depuis {depuis}.",
    "dialogue.figee.detail": "Ce que vous aviez fait dans les secondes d'avant peut manquer au graphe. Une Attic occupée reprend d'elle-même à la fin de son travail : si Windows propose de fermer le programme, mieux vaut attendre.",
    "dialogue.vider.message": "Vider le journal ?",
    "dialogue.vider.detail": "Toutes ses lignes seront effacées, dans cette fenêtre et sur le disque, celles des séances précédentes comprises. Rien ne les rendra.",
    "dialogue.vider.vider": "Vider",
    "dialogue.vider.annuler": "Annuler",
    "dialogue.ouvrirJournal": "Ouvrir le journal",
    "dialogue.ok": "OK",

    "page.titre": "Journal d'Attic",
    "page.mode": "Niveau de détail",
    "page.mode.erreur": "Erreurs",
    "page.mode.avertissement": "Avertissements",
    "page.mode.info": "Infos",
    "page.mode.detail": "Détails",
    "page.copier": "Copier",
    "page.copie": "Copié",
    "page.dossier": "Ouvrir le dossier",
    "page.vider": "Vider",
    "page.vide": "Rien à ce niveau pour l'instant.",
    "page.anterieure": "séance précédente",
    "page.compte": "{n} sur {total}",
    "page.pile": "Cliquer pour voir ou cacher la pile",
    "page.source.page": "page",
    "page.source.principal": "principal",
    "page.source.processus": "processus",
    "page.source.console": "console",
    "page.source.console-page": "console de la page",
  },
  en: {
    "demarrage": "Attic {version} starting (Electron {electron}, {plateforme}).",
    "rendu.arrete": "Page stopped: {raison} (code {code}).",
    "rendu.recharge": "Page reloaded after it stopped.",
    "gel.debut": "The page is not responding.",
    "gel.fin": "The page responds again; it had not responded for {duree} s.",
    "principal.exception": "Uncaught exception in the main process: {message}",
    "principal.occupe": "The main process was busy for at least {duree} s: the window no longer responded to clicks.",
    "principal.fige": "The main process has been busy since {depuis}, and it still is: the window no longer responds to clicks.",
    "principal.cause": "Cause of the block: {noms}.",
    "principal.encours": "Functions running during the block, one of which may be its cause: {noms}.",
    "principal.sanscause": "No tracked function was running during the block: its cause remains unknown.",
    "principal.suspendu": "Attic has not run since {depuis}: the computer was asleep, or the program suspended.",
    "principal.rejet": "Unhandled promise rejection in the main process: {message}",
    "processus.gpu": "Graphics process stopped: {raison} (code {code}), {n} times since launch.",
    "processus.autre": "{type}{service} process stopped: {raison} (code {code}).",
    "calcul.echec": "{moteur}: the computation failed (channel {canal}): {message}",
    "calcul.mort": "{moteur}: the computation process stopped in the middle of a computation (channel {canal}, code {code}). The next computation starts it again.",
    "calcul.mort.repos": "{moteur}: the computation process stopped between two computations (code {code}). The next computation starts it again.",
    "calcul.arret": "{moteur}: computation stopped on request (channel {canal}). Its process has ended, and the next computation will open the model again.",
    "calcul.arret.repos": "{moteur}: closed on request between two computations. Its memory is released, and the next computation will open the model again.",
    "calcul.repos": "{moteur}: closed after {duree} s without computing. Its memory is released, and the next computation will open the model again.",
    "moteur.instruction": "{moteur} stopped: it needs an instruction this processor does not have. If the component has a « Compute » setting, choosing a graphics card there can avoid it.",
    "page.exception": "Uncaught error in the page: {message}",
    "page.rejet": "Unhandled promise rejection in the page: {message}",
    "page.frontiere": "Error caught in the page: {message}",
    "stockage.ecrit": "Page storage written to disk.",
    "stockage.echec": "Page storage could not be written to disk: {message}",
    "stockage.copie.echec": "The copy of the page storage could not be written: {message}. The previous copy is kept; Attic will keep trying.",
    "stockage.copie.rendue": "The page storage came back empty: Attic put its copy back ({date}).",
    "stockage.copie.illisible": "The page storage came back empty, and its copy cannot be read: {message}. It is kept under the name {fichier}.",
    "ecriture.interrompue.ancien": "Writing {fichier} had not finished when Attic stopped: the file keeps its previous content. The temporary file left beside it, {temporaire}, has been deleted.",
    "ecriture.interrompue.absent": "Writing {fichier} had not finished when Attic stopped: the file was not created. The temporary file left in its place, {temporaire}, has been deleted.",
    "ecriture.interrompue.incertain": "Writing {fichier} had not finished when Attic stopped: the file may keep its previous content, be only partly written, or be missing.",
    "ecriture.interrompue.tenu": "Writing {fichier} had not finished when Attic stopped. The temporary file left beside it, {temporaire}, could not be deleted: Attic will try again at the next launch.",
    "lot.interrompu.ancien": "The batch writing {fichier} stopped partway (passes done: {passes} of {total}). {nom} keeps its previous content; what the batch wrote is in {travail}, beside it.",
    "lot.interrompu.absent": "The batch writing {fichier} stopped partway (passes done: {passes} of {total}). {nom} was not created; what the batch wrote is in {travail}, beside it.",
    "lot.interrompu.rien": "The batch writing {fichier} stopped partway (passes done: {passes} of {total}), leaving no working file: {nom} was not touched.",
    "lot.nom.tenu": "The batch writing {fichier} finished, but its result could not take the name {nom}, perhaps open in another program: it stays in {travail}, beside it.",
    "lot.arrete": "The batch writing {fichier} did not finish the file (passes done: {passes} of {total}). What it wrote is in {travail}, beside it; {nom} was not touched.",
    "journal.vide": "Log cleared.",
    "journal.vider.refus": "The log was not cleared: {fichier} could not be erased ({code}). It may be open in another program.",
    "seance.fin": "Attic is closing.",
    "seance.fin.systeme": "Attic is closing with the Windows session.",
    "seance.interrompue": "The previous session stopped without closing; its last line dates from {derniere}. Edits from its last few seconds may be missing from the graph.",
    "seance.interrompue.figee": "The previous session stopped while the main process was busy, since {depuis}. What was done in the seconds before may be missing from the graph.",

    "raison.crashed": "crash",
    "raison.oom": "out of memory",
    "raison.killed": "process killed",
    "raison.abnormal-exit": "abnormal exit",
    "raison.launch-failed": "launch failed",
    "raison.integrity-failure": "code integrity failure",
    "raison.memory-eviction": "evicted to free memory",

    "dialogue.rendu.message": "Attic's page stopped ({raison}).",
    "dialogue.rendu.detail": "The graph is kept, except for edits made in the last few seconds; computed results are lost. Reload reopens the page on this graph.",
    "dialogue.rendu.recharger": "Reload",
    "dialogue.rendu.fermer": "Close the window",
    "dialogue.ecriture.message": "Writing {nom} had not finished when Attic stopped.",
    "dialogue.ecritures.message": "{nombre} file writes had not finished when Attic stopped.",
    "dialogue.ecritures.suite": "And {nombre} more: the log names them all.",
    "dialogue.lot.message": "The batch writing {nom} stopped partway.",
    "dialogue.lots.message": "{nombre} batches stopped partway.",
    "dialogue.principal.message": "An internal error occurred in Attic.",
    "dialogue.principal.detail": "The application keeps running. The details are in the application log, opened from its icon in the top bar. This message won't appear again until the next launch.",
    "dialogue.gpu.message": "Attic's graphics process stopped ({n} times since launch).",
    "dialogue.gpu.detail": "It was restarted. After three stops in quick succession, display falls back to software rendering and WebGL is turned off; at the sixth, the application closes. {reste} left before that: save your work.",
    "dialogue.figee.message": "Attic stopped while it was busy, since {depuis}.",
    "dialogue.figee.detail": "What you did in the seconds before may be missing from the graph. A busy Attic resumes on its own when its work is done: if Windows offers to close the program, it is better to wait.",
    "dialogue.vider.message": "Clear the log?",
    "dialogue.vider.detail": "All its lines will be erased, in this window and on disk, including those of previous sessions. Nothing will bring them back.",
    "dialogue.vider.vider": "Clear",
    "dialogue.vider.annuler": "Cancel",
    "dialogue.ouvrirJournal": "Open the log",
    "dialogue.ok": "OK",

    "page.titre": "Attic log",
    "page.mode": "Level of detail",
    "page.mode.erreur": "Errors",
    "page.mode.avertissement": "Warnings",
    "page.mode.info": "Info",
    "page.mode.detail": "Details",
    "page.copier": "Copy",
    "page.copie": "Copied",
    "page.dossier": "Open folder",
    "page.vider": "Clear",
    "page.vide": "Nothing at this level yet.",
    "page.anterieure": "previous session",
    "page.compte": "{n} of {total}",
    "page.pile": "Click to show or hide the stack",
    "page.source.page": "page",
    "page.source.principal": "main",
    "page.source.processus": "process",
    "page.source.console": "console",
    "page.source.console-page": "page console",
  },
};

/**
 * Le français pour une locale française, l'anglais sinon.
 *
 * @param {unknown} locale
 */
function langueDe(locale) {
  return /^fr\b/i.test(String(locale ?? "")) ? "fr" : "en";
}

/**
 * Une phrase, ses `{valeurs}` remplacées. Une clé inconnue se rend telle quelle, et se voit.
 *
 * @param {string} langue
 * @param {string} cle
 * @param {Record<string, unknown>} [valeurs]
 * @returns {string}
 */
function formuler(langue, cle, valeurs = {}) {
  const table = TEXTES[langue] ?? TEXTES.en;
  const modele = table[cle] ?? TEXTES.fr[cle] ?? cle;
  return modele.replace(/\{(\w+)\}/g, (tout, nom) => (nom in valeurs ? String(valeurs[nom]) : tout));
}

/**
 * Le nom d'une raison de mort, ou la raison brute quand Electron en invente une.
 *
 * @param {string} langue
 * @param {unknown} raison
 */
function nommerRaison(langue, raison) {
  const cle = `raison.${raison}`;
  const nom = formuler(langue, cle);
  return nom === cle ? String(raison) : nom;
}

/**
 * Une heure locale lisible dans les deux langues : « 13:02:48 » le jour même, précédée de la date
 * sinon. Elle est écrite dans les valeurs de l'entrée, que la fenêtre redit telles quelles.
 *
 * @param {string | number | Date} iso
 */
function heureLisible(iso, maintenant = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "?";
  const p = (/** @type {number} */ n) => String(n).padStart(2, "0");
  const heure = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  if (d.toDateString() === maintenant.toDateString()) return heure;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${heure}`;
}

/**
 * Ce dont la fenêtre du journal a besoin : ses libellés, et les phrases des entrées.
 *
 * @param {string} langue
 */
function textesDeLaPage(langue) {
  return { ...(TEXTES[langue] ?? TEXTES.en) };
}

module.exports = { TEXTES, langueDe, formuler, nommerRaison, heureLisible, textesDeLaPage };

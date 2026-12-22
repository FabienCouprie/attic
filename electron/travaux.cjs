// electron/travaux.cjs — Les travaux confies au processus principal, et de quoi les arreter.
//
// ═══ LE DEFAUT, RELEVE PAR UNE REVUE LE 2026-10-26 ═══
//
// « Les travaux confies au processus principal ne s arretent pas. Douze canaux de progression, un
// seul canal d annulation -- celui des telechargements de modeles --, et aucun `.kill(` dans
// electron/. Arreter ne stoppe pas une generation de plusieurs minutes : l ordonnanceur attend sa
// fin avant de lancer la demande suivante, et la carte graphique reste occupee. »
//
// VERIFIE, ET VRAI. `onProgress` leve depuis le 2026-10-26 apres un arret demande, ce qui arrete
// l EXECUTEUR ; mais le travail, lui, continuait dans son processus enfant, faute de quiconque
// pour le tuer.
//
// ═══ QUATRE SITES D ENGENDREMENT, ET NON DOUZE ═══
//
// Releve avant d ecrire, et recompte apres : les sept modules de la famille audio.cpp -- apollo,
// ced, chatterbox, parakeet, parole, qwen3-asr, roformer -- passaient tous par le MEME lanceur,
// recopie dans `muscriptor.cjs` et dans `acestep.cjs`. Fondu ici, il ne fait plus qu UN site, et
// avec songsee et les deux interpretes cela porte le total a QUATRE. Les trois `execSync` qui
// restent sont des sondes de version, bornees a trois secondes et synchrones : personne ne peut
// les tuer pendant qu elles tournent, puisqu elles tiennent le fil qui les appelle.
//
// ET LES DEUX PRINCIPAUX ETAIENT IDENTIQUES, recopies d un fichier a l autre : meme spawn, meme
// avalement de lignes, meme resolution. Les fondre ici n est pas une coquetterie -- c est ce qui
// empeche l inscription au registre de diverger entre deux copies, ce que ce depot a deja paye
// plusieurs fois.
//
// ═══ L ANNULATION VISE LA FENETRE QUI LA DEMANDE, ET NON TOUT CE QUI TOURNE ═══
//
// ELLE TUAIT TOUT, ET C ETAIT FAUX DES QU IL Y A DEUX FENETRES. Releve par une revue le
// 2026-10-27 : l ordonnanceur serialise les runs D UNE fenetre, mais le canal `nouvelle-fenetre`
// en ouvre une seconde, et toutes partagent ce processus principal. « Arreter » dans l une tuait
// la separation en cours dans l autre.
//
// LE PROPRIETAIRE EST LA FENETRE, ET C EST EXACTEMENT LE RUN. Dans une fenetre, l ordonnanceur ne
// fait tourner qu un run a la fois : viser la fenetre, c est viser le run qui tourne. Porter un
// identifiant de run depuis le noeud jusqu au binaire aurait traverse onze composants pour une
// distinction que la fenetre fait deja.
//
// IL VOYAGE SANS QU ON LE PASSE, par `AsyncLocalStorage`. `main.cjs` emballe `ipcMain.handle` une
// fois, avant tout gestionnaire, et chaque traitement s execute sous l identifiant de la fenetre
// qui l a appele (`event.sender.id`). Le contexte suit les promesses et les rappels jusqu au
// `spawn`, de sorte que ni `acestep.cjs`, ni `muscriptor.cjs`, ni les interpretes n ont a le
// connaitre. Un enfant engendre hors de tout gestionnaire n a pas de proprietaire, et seule une
// annulation sans proprietaire l atteint.
//
// ═══ ET L ARBRE ENTIER TOMBE, PAS SEULEMENT L ENFANT ═══
//
// Sous Windows, `kill()` termine le processus direct et lui seul : un script Python qui lance ses
// propres sous-processus les laissait vivre, la carte graphique avec. `taskkill /T /F` emporte
// l arbre.
//
// AILLEURS AUSSI, ET CE FICHIER DISAIT LE CONTRAIRE (releve par une revue le 2026-12-22). Il ecrivait
// que « `kill()` suffit, aucun lanceur ne passant par un shell » : la raison vaut pour les moteurs, et
// non pour un script Python ou Julia, qui lance ce qu il veut. Sous Linux et sous macOS, un signal
// n atteint que le processus qu il nomme : « Arreter », le delai depasse et la sortie laissaient donc
// vivre les sous-processus d un script, que rien ne rattachait plus a Attic. L arbre se lit dans
// `ps`, comme `taskkill /T` le lit sous Windows : voir `descendantsDe`.
//
// LE TELECHARGEMENT LANCE DU PANNEAU DES MODELES GARDE LE SIEN, `modeles:annuler`. Celui qu un
// moteur lance pour prendre son modele s inscrit ici, sans processus a tuer : son `kill` coupe la
// requete. Voir `prendrePourUnMoteur`, dans `ipc-modeles.cjs`.
//
// ═══ QUI DEMANDE L ARRET, ET PAR OU ═══
//
// Le canal est `travail:annuler`, et c est `src/plugins/arret-des-travaux.ts` qui l emprunte,
// abonne au SIGNAL du noeud et non a son avancement : un travail muet pendant deux minutes
// n apprendrait jamais autrement qu on l arrete. Treize noeuds y viennent par le relais commun,
// trois -- songsee et les deux interpretes -- s y abonnent eux-memes, n ayant pas de canal
// d avancement. Deux gardes tiennent la chaine : `travaux-inscrits.test.ts` du cote du principal,
// `src/plugins/arret-des-travaux.test.ts` du cote du rendu.
const { spawn, execFile } = require("child_process");
const { AsyncLocalStorage } = require("async_hooks");
const { journalDeFin } = require("./instruction-absente.cjs");

/**
 * Un enfant qu'on peut tuer. Un calcul des moteurs ONNX n'a pas de `pid` à lui : son `kill` décide s'il faut
 * terminer le processus du moteur, que d'autres fenêtres emploient. Voir `moteurs-a-part.cjs`.
 *
 * @typedef {{ pid?: number, kill: () => unknown }} Enfant
 */

/**
 * Les enfants vivants. Un `Set` et non une liste : on n en retire jamais que par identite.
 *
 * @type {Set<Enfant>}
 */
const enCours = new Set();

/**
 * A quelle fenetre appartient chaque enfant vivant. Absent : engendre hors de tout gestionnaire.
 *
 * @type {WeakMap<Enfant, unknown>}
 */
const proprietaires = new WeakMap();

/**
 * La fenetre sous laquelle le code courant s execute, voir l en-tete, et le nombre de fois ou sa page etait
 * partie quand il a commence, voir `pagePartie`.
 *
 * @type {AsyncLocalStorage<{ proprietaire: unknown, departs: number }>}
 */
const contexte = new AsyncLocalStorage();

/**
 * Les pages fermees, dont Electron ne redonne jamais le numero.
 *
 * @type {Set<unknown>}
 */
const fermees = new Set();

/**
 * Combien de fois chaque page ouverte s est rechargee ou est tombee. ELLE GARDE SON NUMERO, et lui seul ne
 * dit pas que celle qui a demande n est plus la.
 *
 * @type {Map<unknown, number>}
 */
const departs = new Map();

/**
 * Execute `fn` au nom de `proprietaire` : tout enfant qu elle engendre lui appartiendra.
 *
 * @template Rendu
 * @param {unknown} proprietaire
 * @param {() => Rendu} fn
 * @returns {Rendu}
 */
function avecProprietaire(proprietaire, fn) {
  return contexte.run({ proprietaire, departs: departs.get(proprietaire) ?? 0 }, fn);
}

/** L'identifiant de la page au nom de laquelle on travaille, ou `undefined` hors de tout canal. */
const proprietaireCourant = () => contexte.getStore()?.proprietaire;

/**
 * La page au nom de laquelle on travaille s est-elle fermee, rechargee, ou est-elle tombee depuis sa demande ?
 *
 * UN MOTEUR PEUT PARTIR APRES : le canal prend d abord son modele, ou enchaine deux executables. MESURE LE
 * 2026-12-20 dans Electron, la page rechargee pendant que FLUX.2 [klein] prenait ses modeles : le moteur
 * partait ensuite pour personne, et le meme noeud relance en faisait tourner un second a cote.
 */
function pagePartie() {
  const c = contexte.getStore();
  return c !== undefined && (fermees.has(c.proprietaire) || (departs.get(c.proprietaire) ?? 0) !== c.departs);
}

/** @param {Enfant} enfant */
function inscrire(enfant) {
  enCours.add(enfant);
  const p = proprietaireCourant();
  if (p !== undefined) proprietaires.set(enfant, p);
}

/**
 * Cet enfant est-il vise par une annulation demandee au nom de `proprietaire` ?
 *
 * @param {Enfant} enfant
 * @param {unknown} [proprietaire]
 */
function vise(enfant, proprietaire) {
  return proprietaire === undefined || proprietaires.get(enfant) === proprietaire;
}

/**
 * Les descendants de `racine` dans la table que rend `ps -A -o pid= -o ppid=`, les plus proches d abord.
 *
 * LA TABLE EST CELLE DE `ps`, MESUREE LE 2026-12-22 sous Ubuntu (procps-ng 4.0.4) : une ligne par processus,
 * son numero puis celui de son parent, cadres a droite par des espaces, sans entete. Les DEUX `-o` sont la
 * forme de POSIX : apres « = », le texte d entete court jusqu a la fin de l argument, et `-o pid=,ppid=`
 * ne rendrait qu une colonne sous macOS (ce dernier point est lu dans la norme, non mesure).
 *
 * NI LE NUMERO 0, NI LE 1, NI CELUI D ATTIC NE SONT JAMAIS RENDUS, quoi que dise la table : un signal envoye
 * au numero 0 atteint tout le groupe de celui qui l envoie, Attic compris.
 *
 * @param {string} table
 * @param {number} racine
 * @returns {number[]}
 */
function descendantsDe(table, racine) {
  /** @type {Map<number, number[]>} */
  const enfantsDe = new Map();
  for (const ligne of String(table).split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(ligne);
    if (!m) continue;
    const pid = Number(m[1]);
    const parent = Number(m[2]);
    if (pid <= 1 || pid === process.pid) continue;
    const freres = enfantsDe.get(parent);
    if (freres) freres.push(pid); else enfantsDe.set(parent, [pid]);
  }
  /** @type {number[]} */
  const trouves = [];
  // `vus` ARRETE UNE TABLE QUI BOUCLE : un numero repris entre deux lignes ne fait pas tourner sans fin.
  const vus = new Set([racine]);
  const aLire = [racine];
  for (let i = 0; i < aLire.length; i++) {
    for (const pid of enfantsDe.get(aLire[i]) ?? []) {
      if (vus.has(pid)) continue;
      vus.add(pid);
      trouves.push(pid);
      aLire.push(pid);
    }
  }
  return trouves;
}

/**
 * Tue l enfant et tout ce qu il a engendre. La promesse est tenue quand `taskkill`, ou `ps` hors de
 * Windows, a fini : la sortie l attend (voir `arreterALaSortie`). Elle n est jamais rompue.
 *
 * HORS DE WINDOWS, LA TABLE SE LIT AVANT DE TUER : un processus dont le parent est mort est rattache
 * au numero 1, et plus rien ne dit de qui il descendait. L enfant recoit ensuite le signal qu il
 * recevait deja, puis chacun de ses descendants le meme, `SIGTERM`.
 *
 * @param {Enfant} enfant
 * @returns {Promise<void>}
 */
function tuerArbre(enfant) {
  return new Promise((fini) => {
    try {
      if (process.platform === "win32" && enfant.pid) {
        execFile("taskkill", ["/pid", String(enfant.pid), "/T", "/F"], { windowsHide: true }, (err) => {
          // UN REFUS DE TASKKILL NE LAISSE PAS L ENFANT VIVANT : on retombe sur `kill`, qui atteint au
          // moins le processus direct.
          if (err) { try { enfant.kill(); } catch { /* deja mort */ } }
          fini();
        });
        return;
      }
      if (enfant.pid) {
        const racine = enfant.pid;
        execFile("ps", ["-A", "-o", "pid=", "-o", "ppid="], { timeout: 2000 }, (err, table) => {
          // UN `ps` ABSENT OU MUET NE LAISSE PAS L ENFANT VIVANT : il meurt comme avant, seul.
          try { enfant.kill(); } catch { /* deja mort */ }
          for (const pid of err ? [] : descendantsDe(String(table), racine)) {
            try { process.kill(pid, "SIGTERM"); } catch { /* deja mort */ }
          }
          fini();
        });
        return;
      }
      enfant.kill();
    } catch { /* deja mort */ }
    fini();
  });
}

// ═══ UN MOTEUR NE SURVIT PAS A LA PAGE QUI L A LANCE ═══
//
// MESURE LE 2026-12-19 dans Electron, la fenetre qui calcule fermee et une autre ouverte : le moteur
// allait au bout pour personne, 65 s pour OpenUtau, 174 s pour FLUX.2 [klein], 280 s pour MOSS-Image, la
// carte graphique prise. Une page rechargee ou dont le rendu tombe perd son calcul de la meme facon.
//
// SEULS LES MOTEURS QUE LANCE `lancerTravail`, ET CE QUI S INSCRIT `avecLaPage`, comme une demande a Ollama :
// ils ne rendent qu une reponse, et plus personne ne la lira. Un script de l utilisateur peut ecrire des
// fichiers, et va au bout. Le modele qu un moteur est en train de prendre aussi : il sert a la fenetre qui
// reste.

/**
 * Les travaux qui finissent avec leur page.
 *
 * @type {WeakSet<Enfant>}
 */
const moteurs = new WeakSet();

/**
 * Tue les moteurs d une page quand elle se ferme, se recharge ou tombe. A poser avant toute fenetre.
 *
 * @param {Pick<import("electron").App, "on">} app
 */
function arreterAvecLaPage(app) {
  app.on("web-contents-created", (_evenement, contenu) => {
    const { id } = contenu;
    const arreter = () => {
      for (const enfant of [...enCours]) if (moteurs.has(enfant) && vise(enfant, id)) tuerArbre(enfant);
    };
    const partir = () => { departs.set(id, (departs.get(id) ?? 0) + 1); arreter(); };
    contenu.on("destroyed", () => { fermees.add(id); departs.delete(id); arreter(); });
    contenu.on("render-process-gone", partir);
    contenu.on("did-navigate", partir);
  });
}

/**
 * Lance un executable et rend sa sortie, en versant l avancement au fur et a mesure.
 *
 * L ENFANT EST INSCRIT TANT QU IL VIT, et retire a sa fin quelle qu elle soit -- fermeture,
 * erreur, ou mise a mort. Un registre qui garderait un mort ferait croire a un travail en cours.
 *
 * AU NOM D UNE PAGE QUI N EST PLUS LA, RIEN NE PART. Voir `pagePartie`.
 *
 * `separateur` coupe le flot en lignes. Par defaut la fin de ligne ; stable-diffusion.cpp fait
 * avancer sa barre d etapes par retour chariot seul, et ses etapes n arriveraient qu a la fin.
 *
 * @param {string} binaire
 * @param {string[]} args
 * @param {(ligne: string) => void} [surLigne]
 * @param {{ separateur?: RegExp }} [reglages]
 * @returns {Promise<{ code: number | null, journal: string }>}
 */
function lancerTravail(binaire, args, surLigne, { separateur = /\r?\n/ } = {}) {
  if (pagePartie()) return Promise.resolve({ code: -1, journal: "La fenetre qui a demande ce calcul est fermee ou rechargee." });
  return new Promise((resoudre) => {
    const enfant = spawn(binaire, args, { windowsHide: true });
    inscrire(enfant);
    moteurs.add(enfant);
    let journal = "";
    let reste = "";
    const avaler = (/** @type {string} */ donnees) => {
      journal += donnees;
      reste += donnees;
      const lignes = reste.split(separateur);
      reste = lignes.pop() ?? "";
      for (const l of lignes) if (l.trim() && surLigne) surLigne(l.trim());
    };
    enfant.stdout.setEncoding("utf8");
    enfant.stderr.setEncoding("utf8");
    enfant.stdout.on("data", avaler);
    enfant.stderr.on("data", avaler);
    enfant.on("error", (e) => {
      enCours.delete(enfant);
      resoudre({ code: -1, journal: `${journal}\n${e.message}` });
    });
    // LE SIGNAL COMPTE AUTANT QUE LE CODE : sous Linux, une instruction absente du processeur tue par
    // `SIGILL`, et le code est `null`. Voir `instruction-absente.cjs`.
    enfant.on("close", (code, signal) => {
      enCours.delete(enfant);
      resoudre({ code, journal: journalDeFin(binaire, { code, signal, journal }) });
    });
  });
}

/**
 * Inscrit un enfant engendre ailleurs -- `execFile` en rend un aussi. Rend de quoi le retirer.
 *
 * `avecLaPage` : il finit avec la page qui l a demande, comme un moteur. Voir `arreterAvecLaPage`.
 *
 * @param {Enfant | null | undefined} enfant
 * @param {{ avecLaPage?: boolean }} [reglages]
 */
function inscrireTravail(enfant, { avecLaPage = false } = {}) {
  if (!enfant) return () => {};
  inscrire(enfant);
  if (avecLaPage) moteurs.add(enfant);
  return () => { enCours.delete(enfant); };
}

/**
 * Ceux qui tiennent de la memoire sans calculer, et qu une annulation concerne aussi.
 *
 * UN MOTEUR ONNX ENTRE DEUX PAS N A RIEN AU REGISTRE : sa demande est finie, la suivante n est pas arrivee.
 * « Arreter » n y trouvait rien a tuer, et le modele restait en memoire. Voir `moteurs-a-part.cjs`.
 *
 * @type {Set<(proprietaire: unknown) => void>}
 */
const prevenus = new Set();

/** Previent `faire` de chaque annulation, les travaux tues, avec la fenetre qui la demande. @param {(proprietaire: unknown) => void} faire */
function aChaqueAnnulation(faire) { prevenus.add(faire); }

/**
 * Tue ce qui tourne au nom de `proprietaire`, et rend combien. Sans proprietaire, tue tout.
 *
 * ON NE SE FIE PAS AU RETOUR DE `kill` : il dit qu un signal a ete POSTE, non que le processus est
 * mort. C est l evenement `close` qui retire l enfant du registre, et lui seul.
 *
 * @param {unknown} [proprietaire]
 */
function annulerLesTravaux(proprietaire) {
  let n = 0;
  for (const enfant of [...enCours]) {
    if (!vise(enfant, proprietaire)) continue;
    try { tuerArbre(enfant); n += 1; } catch { /* deja mort : rien a faire */ }
  }
  for (const faire of prevenus) faire(proprietaire);
  return n;
}

/**
 * Combien de travaux tournent, au nom de `proprietaire` s il est donne.
 *
 * @param {unknown} [proprietaire]
 */
function travauxEnCours(proprietaire) {
  let n = 0;
  for (const enfant of enCours) if (vise(enfant, proprietaire)) n += 1;
  return n;
}

// ═══ A LA SORTIE, ET AU DELAI D UN SCRIPT (D19-A, decision de Fabien du 2026-12-13) ═══
//
// MESURE LA NUIT DU 2026-12-12 AU 13, un script Python qui lance un sous-processus : a la sortie
// propre comme au delai depasse, l enfant direct mourait et le PETIT-ENFANT SURVIVAIT, orphelin.
// L enfant direct meurt avec le principal parce que libuv range ses enfants dans un objet de
// travail qui meurt avec lui ; un sous-processus lance par Python en sort d office. Le `timeout`
// d `execFile` ne tue, lui aussi, que l enfant direct. Seul « Arreter », par `taskkill /T`,
// emportait l arbre.
//
// LA SORTIE ATTEND `taskkill`, ET NE PEUT PAS FAIRE AUTREMENT. Mesure le 2026-12-13 dans
// l application : une sortie qui lance `taskkill` sans l attendre laisse vivre le petit-enfant.
// Python meurt avec le principal, par l objet de travail, et `taskkill /T` ne trouve plus l arbre
// a parcourir (cette raison est lue, non mesuree). La meme course perd le sous-processus quand le `timeout` d `execFile` tue Python
// avant la borne. La mort brutale du principal (D19-B, non retenue) laisse toujours vivre le
// petit-enfant.

/** Tue l arbre de chaque travail, toutes fenetres comprises, et attend `taskkill`, au plus `delaiMs`. */
async function arreterTousLesTravaux(delaiMs = 3000) {
  const enfants = [...enCours];
  if (enfants.length === 0) return 0;
  let minuteur = /** @type {NodeJS.Timeout | null} */ (null);
  await Promise.race([
    Promise.all(enfants.map((e) => tuerArbre(e))),
    new Promise((r) => { minuteur = setTimeout(r, delaiMs); }),
  ]);
  // L'exécuteur d'une promesse tourne aussitôt : `minuteur` est posé avant l'attente.
  clearTimeout(/** @type {NodeJS.Timeout} */ (minuteur));
  return enfants.length;
}

/**
 * La sortie propre retient `will-quit` le temps de tuer les arbres, puis reprend. `will-quit` passe
 * alors deux fois : ses autres ecouteurs, ceux de `plantages.cjs`, sont gardes contre la seconde.
 *
 * @param {Pick<import("electron").App, "on" | "quit">} app
 * @param {number} [delaiMs]
 */
function arreterALaSortie(app, delaiMs = 3000) {
  let fait = false;
  app.on("will-quit", (e) => {
    if (fait || enCours.size === 0) return;
    fait = true;
    e.preventDefault();
    arreterTousLesTravaux(delaiMs).finally(() => app.quit());
  });
}

/**
 * Un delai tenu par Attic et non par `execFile` : a l expiration, l arbre entier tombe. Rend
 * `{ expire, annuler }` ; `expire` passe a vrai quand le delai a tue.
 *
 * @param {Enfant | null | undefined} enfant
 * @param {number} delaiMs
 */
function borneParDelai(enfant, delaiMs) {
  const etat = { expire: false, annuler: () => {} };
  if (!enfant) return etat;
  const minuteur = setTimeout(() => { etat.expire = true; tuerArbre(enfant); }, delaiMs);
  etat.annuler = () => clearTimeout(minuteur);
  return etat;
}

module.exports = {
  lancerTravail, inscrireTravail, aChaqueAnnulation, annulerLesTravaux, travauxEnCours, avecProprietaire,
  proprietaireCourant, pagePartie,
  arreterTousLesTravaux, arreterALaSortie, arreterAvecLaPage, borneParDelai, descendantsDe,
};

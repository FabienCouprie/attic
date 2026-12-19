// electron/releve-des-fonctions.cjs — Ce que le processus principal faisait pendant un blocage (D77-A).
//
// ═══ CE QUI MANQUAIT ═══
//
// Le journal disait qu'Attic avait été bloquée, jamais par quoi. Dans celui de Fabien, les blocages du
// 16 et du 18 décembre 2026, jusqu'à 18 s, sont restés sans cause connue.
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU 2026-12-19 (D77-A) ═══
//
// Chaque fonction que la page demande au principal passe par `suivre`, posé une fois dans `main.cjs` sur
// `ipcMain.handle` ; les deux protocoles d'Attic et l'écriture périodique du stockage aussi. Le nom écrit
// est celui du canal. Deux lecteurs :
//   · LE TÉMOIN (`principal-occupe.cjs`), à la fin du blocage, par `relever` ;
//   · LE FIL VEILLEUR (`veilleur-principal.cjs`), pendant qu'il dure, par la mémoire partagée `vue` : une
//     Attic tuée pendant un blocage laisse ainsi le nom au journal.
//
// DEUX DEGRÉS DE CERTITUDE, ET LE JOURNAL LES DISTINGUE. Ce qu'une fonction fait d'une traite, de son appel
// à sa première attente, tient le principal et se mesure : c'est la cause. Ce qu'elle fait après une attente
// ne se mesure pas d'ici : elle est dite « en cours », et peut n'avoir fait qu'attendre, comme un dialogue
// ouvert ou un programme qui calcule à côté.
//
// CE QUI N'EST PAS SUIVI : les messages sans réponse (`ipcMain.on`), les menus, les minuteries des modules
// et Electron lui-même. Un blocage venu de là s'écrit « cause inconnue », ce qui écarte déjà tout le reste.
"use strict";

/** En dessous, une fonction n'a pas pu tenir un blocage, qui commence à 2 s. */
const DUREE_NOTABLE_MS = 500;

/** Les noms que la mémoire partagée peut porter ; Attic en a une centaine. Au-delà, rien n'est suivi. */
const CAPACITE = 512;

/**
 * Ce qui s'est passé entre deux tours du témoin.
 * @typedef {{ tenus: { nom: string, ms: number }[], enCours: string[] }} Bilan
 */

/**
 * Le relevé. `vue` est lue par le fil veilleur : sa première case porte le rang, plus un, de la fonction
 * qui s'exécute d'une traite, zéro sinon ; la case `rang + 1`, le nombre de ses appels en cours.
 *
 * @param {{ horloge?: () => number, capacite?: number }} [options]
 */
function creerReleve({ horloge = () => Date.now(), capacite = CAPACITE } = {}) {
  /** @type {string[]} */
  const noms = [];
  const vue = new Int32Array(new SharedArrayBuffer(4 * (capacite + 1)));
  /** @typedef {{ nom: string, debut: number, fin?: number }} Appel */
  /** @type {Set<Appel>} */
  const enVol = new Set();
  /** @type {Appel[]} */
  let finis = [];
  /** @type {Map<string, number>} */
  let tenus = new Map();

  /**
   * Rend `f` suivie sous `nom`. Elle reçoit et rend exactement la même chose, promesse comprise.
   *
   * @template {(...args: any[]) => any} F
   * @param {string} nom
   * @param {F} f
   * @returns {F}
   */
  function suivre(nom, f) {
    let rang = noms.indexOf(nom);
    if (rang < 0) {
      if (noms.length >= capacite) return f;
      rang = noms.push(nom) - 1;
    }
    const place = rang + 1;
    const suivie = (/** @type {any[]} */ ...args) => {
      /** @type {Appel} */
      const appel = { nom, debut: horloge() };
      enVol.add(appel);
      Atomics.add(vue, place, 1);
      const exterieure = Atomics.exchange(vue, 0, place);
      const finir = () => {
        enVol.delete(appel);
        Atomics.sub(vue, place, 1);
        appel.fin = horloge();
        if (appel.fin - appel.debut >= DUREE_NOTABLE_MS) finis.push(appel);
      };
      let attendue = false;
      try {
        const rendu = f(...args);
        if (rendu && typeof rendu.then === "function") {
          attendue = true;
          rendu.then(finir, finir);
        }
        return rendu;
      } finally {
        Atomics.store(vue, 0, exterieure);
        tenus.set(nom, (tenus.get(nom) ?? 0) + horloge() - appel.debut);
        if (!attendue) finir();
      }
    };
    return /** @type {F} */ (suivie);
  }

  /**
   * Le bilan de l'intervalle, puis un relevé neuf. À appeler à chaque tour du témoin. Une fonction arrivée
   * pendant le blocage et servie à sa fin, comme le pouls de la page, n'y a pas sa place : elle n'a pas
   * duré dans l'intervalle.
   *
   * @param {number} depuis
   * @param {number} maintenant
   * @returns {Bilan}
   */
  function relever(depuis, maintenant) {
    const duTour = [...tenus].filter(([, ms]) => ms >= DUREE_NOTABLE_MS).sort((a, b) => b[1] - a[1])
      .map(([nom, ms]) => ({ nom, ms }));
    // LA PLUS RÉCENTE D'ABORD : un travail lancé il y a dix minutes est moins suspect que le dernier geste.
    const presents = [...enVol, ...finis]
      .filter((a) => Math.min(a.fin ?? maintenant, maintenant) - Math.max(a.debut, depuis) >= DUREE_NOTABLE_MS)
      .sort((a, b) => b.debut - a.debut).map((a) => a.nom);
    finis = [];
    tenus = new Map();
    return { tenus: duTour, enCours: [...new Set(presents)] };
  }

  return { suivre, relever, noms, vue };
}

/**
 * Une ligne du journal : sa clé et ses valeurs.
 * @typedef {{ cle: string, valeurs: Record<string, string> }} Ligne
 */

/** @type {(noms: string[]) => Ligne}  les fonctions en cours, sans certitude. */
const sansCertitude = (noms) => (noms.length
  ? { cle: "principal.encours", valeurs: { noms: noms.join(", ") } }
  : { cle: "principal.sanscause", valeurs: {} });

/**
 * La ligne du témoin, à la fin d'un blocage de `ms` : la cause, quand ce qui s'est fait d'une traite en
 * couvre au moins la moitié ; sinon tout ce qui était en cours.
 *
 * @param {Bilan} bilan
 * @param {number} ms
 * @returns {Ligne}
 */
function causeDuBlocage({ tenus, enCours }, ms) {
  if (tenus.reduce((somme, t) => somme + t.ms, 0) * 2 >= ms && tenus.length) {
    return { cle: "principal.cause", valeurs: { noms: tenus.map((t) => `${t.nom} (${Math.floor(Math.min(t.ms, ms) / 1000)} s)`).join(", ") } };
  }
  return sansCertitude(enCours);
}

/**
 * La ligne du fil veilleur, lue de la mémoire partagée pendant que le blocage dure.
 *
 * @param {Int32Array} vue
 * @param {string[]} noms
 * @returns {Ligne}
 */
function causeVueDuFil(vue, noms) {
  const tient = noms[Atomics.load(vue, 0) - 1];
  if (tient) return { cle: "principal.cause", valeurs: { noms: tient } };
  return sansCertitude(noms.filter((_, rang) => Atomics.load(vue, rang + 1) > 0));
}

module.exports = { DUREE_NOTABLE_MS, CAPACITE, creerReleve, causeDuBlocage, causeVueDuFil };

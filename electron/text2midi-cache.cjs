// electron/text2midi-cache.cjs — Les clés et valeurs gardées du décodeur de text2midi, et ce qu'un pas en lit.
//
// LE DÉCODEUR TOURNE DANS LA DISPOSITION DE SON ENTRAÎNEMENT : une suite de 2047 positions, dont
// l'auto-attention découpe les têtes sans transposition (voir `scripts/export-text2midi.py`). Les 8
// tranches de 96 valeurs de la position t deviennent les lignes 8t à 8t + 7, rangées par paquets de 2047
// en pseudo-têtes ; une ligne ne voit que les lignes de sa pseudo-tête qui la précèdent. Dans cette
// disposition, l'état d'une position ne dépend que des jetons qui la précèdent : ses clés et ses valeurs,
// une fois calculées, restent justes quand la suite grandit, et un pas ne calcule plus que la sienne.
//
// CE FICHIER NE TOUCHE À AUCUN GRAPHE : il range ce que le pas rend et taille ce qu'il lit, pour que
// ces calculs s'éprouvent sans onnxruntime.
"use strict";

/** La longueur que le décodeur a toujours vue à l'entraînement : une suite compte au plus 2047 jetons. */
const N = 2047;
const COUCHES = 18;
const D = 768;

/** @typedef {{ capacite: number, longueur: number, jetons: number[], K: Float32Array, V: Float32Array }} Cache */

/**
 * La première position que la position t peut voir : celle où commence la pseudo-tête de sa première
 * ligne, 8t. Ses lignes suivantes, quand elles passent dans la pseudo-tête d'après, en voient moins.
 *
 * @param {number} t
 */
const debutDe = (t) =>Math.floor((Math.floor((8 * t) / N) * N) / 8);

/**
 * Un cache vide. Les clés et les valeurs sont rangées couche par couche : [18, capacité, 768].
 *
 * @returns {Cache}
 */
const creerCache = () => ({ capacite: 0, longueur: 0, jetons: [], K: new Float32Array(0), V: new Float32Array(0) });

/**
 * Agrandit le cache pour `voulue` positions, en doublant, sans dépasser N.
 *
 * DOUBLER ET NON RÉSERVER LES 2047 POSITIONS : réservé d'emblée, un cache pèserait 226 Mo, quand une
 * composition de 500 jetons n'en emploie que 55.
 *
 * @param {Cache} cache
 * @param {number} voulue
 */
function agrandir(cache, voulue) {
  if (voulue <= cache.capacite) return;
  const capacite = Math.min(N, Math.max(voulue, 2 * cache.capacite, 64));
  for (const nom of /** @type {const} */ (["K", "V"])) {
    const neuf = new Float32Array(COUCHES * capacite * D);
    for (let l = 0; l < COUCHES; l++) {
      const depuis = l * cache.capacite * D;
      neuf.set(cache[nom].subarray(depuis, depuis + cache.longueur * D), l * capacite * D);
    }
    cache[nom] = neuf;
  }
  cache.capacite = capacite;
}

/**
 * Les clés (`nom` = "K") ou les valeurs ("V") des positions `debut` à `t - 1`, en [18, t - debut, 768].
 *
 * @param {Cache} cache
 * @param {"K" | "V"} nom
 * @param {number} debut
 * @param {number} t
 */
function fenetre(cache, nom, debut, t) {
  const W = t - debut;
  const f = new Float32Array(COUCHES * W * D);
  for (let l = 0; l < COUCHES; l++) {
    const depuis = (l * cache.capacite + debut) * D;
    f.set(cache[nom].subarray(depuis, depuis + W * D), l * W * D);
  }
  return f;
}

/**
 * Range les clés ou les valeurs [18, 768] que le pas a rendues pour la position t.
 *
 * @param {Cache} cache
 * @param {"K" | "V"} nom
 * @param {Float32Array} kv
 * @param {number} t
 */
function ranger(cache, nom, kv, t) {
  for (let l = 0; l < COUCHES; l++) cache[nom].set(kv.subarray(l * D, (l + 1) * D), (l * cache.capacite + t) * D);
}

/**
 * La première position que le pas doit calculer pour `jetons`, et le cache ramené à ce qui reste juste.
 *
 * LA BOUCLE DE LA PAGE ENVOIE LA SUITE ENTIÈRE à chaque pas, comme au décodeur d'avant : le cache en
 * garde le préfixe commun, et ne calcule que le reste. La dernière position est toujours recalculée,
 * puisque ses logits sont la réponse.
 *
 * @param {Cache} cache
 * @param {readonly number[]} jetons
 */
function preparer(cache, jetons) {
  if (!jetons.length) throw new Error("text2midi : une suite vide n'a pas de jeton suivant.");
  if (jetons.length > N) {
    throw new Error(`text2midi compose au plus ${N} jetons, celui du début compris : c'est la longueur sur laquelle il a appris.`);
  }
  let commun = 0;
  while (commun < cache.longueur && commun < jetons.length && cache.jetons[commun] === jetons[commun]) commun++;
  const depart = Math.min(commun, jetons.length - 1);
  cache.longueur = depart;
  cache.jetons.length = depart;
  agrandir(cache, jetons.length);
  return depart;
}

/**
 * Note la position t comme calculée, une fois ses clés et ses valeurs rangées.
 *
 * @param {Cache} cache
 * @param {number} t
 * @param {number} jeton
 */
function noter(cache, t, jeton) {
  cache.jetons[t] = jeton;
  cache.longueur = t + 1;
}

module.exports = { N, COUCHES, D, debutDe, creerCache, agrandir, fenetre, ranger, preparer, noter };

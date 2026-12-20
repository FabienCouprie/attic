// Séparation Demucs exécutée en NATIF via onnxruntime-node, dans son processus
// de calcul (`moteurs-a-part.cjs`). onnxruntime-web (WASM 32 bits) ne peut pas charger le
// modèle htdemucs (166 Mo, poids fp16, ~25000 nœuds) : dépassement mémoire.
// Le runtime natif n'a pas cette limite et couvre tous les opérateurs.
//
// Module volontairement sans dépendance à Electron : il peut être testé seul
// en Node pur (voir la vérification dans l'historique de développement).

const ort = require("onnxruntime-node");

// Le modèle htdemucs impose une entrée FIXE [1, 2, 343980] (float32, stéréo).
const CHUNK = 343980;
const CHEVAUCHEMENT = 4410;

const cacheSessions = new Map();

/** @param {string} modelePath */
async function obtenirSession(modelePath) {
  const existante = cacheSessions.get(modelePath);
  if (existante) return existante;
  // LE PROCESSEUR N'EST PAS UN OUBLI, ET CE N'EST PAS FAUTE DE CARTE. `onnxruntime-node` livre
  // `DirectML.dll` sur Windows, et `stable-audio-3.cjs` s'en sert pour de bon (ses temps y sont
  // relevés carte par carte). Ce graphe-ci ne rend AUCUNE tranche sous DirectML, sur aucune des
  // deux cartes de la machine de développement, et pas pour la même raison :
  //
  //   — Sur l'Intel UHD, l'adaptateur que DirectML prend quand on ne lui donne pas de numéro,
  //     mesuré le 2026-10-26 : le graphe S'OUVRE en 6,2 s (six stems) et 6,3 s (fp16), puis la
  //     première tranche RETIRE LE PÉRIPHÉRIQUE — `887A0005`, DXGI_ERROR_DEVICE_REMOVED, depuis
  //     `DmlCommandRecorder.cpp`. Les deux graphes tombent de la même façon, chacun mesuré dans un
  //     PROCESSUS NEUF : un périphérique retiré empoisonne le processus, et un premier jet qui les
  //     enchaînait accusait le second à tort.
  //   — Sur la RTX 2060 (6 Go), mesuré le 2026-12-05 : LA MÉMOIRE MANQUE. Six stems : `8007000E`
  //     dans `DmlFusedNode_0_0`, DirectML ayant compilé tout le graphe en un seul nœud ; le
  //     processus reste sain. fp16 : aucune erreur, mais 4,6 Go dédiés et 29 Go de mémoire
  //     PARTAGÉE, prise dans la RAM, plus de dix minutes sans rendre la tranche — un repli sur
  //     erreur ne le rattrape pas. Optimisation coupée, six stems : 18 Go en 37 s, sans tranche.
  //
  // ET LA TRANCHE NE PEUT PAS ÊTRE RÉDUITE pour soulager la carte : la longueur d'entrée est
  // FIXE. À 44 100 comme à 10 000 échantillons, les deux fournisseurs refusent — « Got invalid
  // dimensions for input: mix ». Il n'y a donc pas de découpage qui rendrait la carte utilisable ;
  // il faudrait un autre export du modèle.
  //
  // OFFRIR UN RÉGLAGE « CALCUL » ICI DONNERAIT UNE OPTION QUI CASSE L'EXÉCUTION, ou qui prend la
  // RAM du reste de la machine, ce qui est pire qu'un curseur inerte. Le processeur tient la
  // tranche en 3,45 s (six stems) et 3,40 s (fp16).
  const session = await ort.InferenceSession.create(modelePath, {
    executionProviders: ["cpu"],
    graphOptimizationLevel: "all",
  });
  cacheSessions.set(modelePath, session);
  return session;
}

// L'ORDRE DES PISTES EST CELUI DE DEMUCS (`model.sources`) : batterie, basse, AUTRE, VOIX, puis guitare
// et piano pour htdemucs_6s. Les deux modèles embarqués le suivent ; mesuré le 2026-12-20, une voix
// chantée seule sort au rang 3 (−17 dB, les autres rangs sous −65 dB), un funk instrumental au rang 2
// (fp16) ou à la guitare (6s), le rang 3 sous −77 dB. La v2.4.2 avait échangé voix et autre : les
// sorties « Voix » et « Autre » du séparateur étaient inversées pour les deux modèles Demucs.
const PISTES_4 = ["batterie", "basse", "autre", "voix"];
const PISTES_6 = [...PISTES_4, "guitare", "piano"];

// canaux : tableau de Float32Array (1 pour mono, 2 pour stéréo), même longueur.
// nbStems : 4 (htdemucs classique) ou 6 (htdemucs_6s avec guitare + piano).
// Retourne { batterie, basse, voix, autre, guitare?, piano? }, chacun = [Float32Array G, Float32Array D]
// (stems stéréo) ou null si le stem est silencieux.
/**
 * @param {string} modelePath
 * @param {Float32Array[]} canaux
 * @param {((pourcent: number) => void) | undefined} surProgres
 * @param {number | undefined} chevauchement  en échantillons ; `CHEVAUCHEMENT` sans lui.
 * @param {number} [nbStems]
 */
async function separerDemucs(modelePath, canaux, surProgres, chevauchement, nbStems = 4) {
  const session = await obtenirSession(modelePath);
  const nomEntree = session.inputNames[0];
  const nomSortie = session.outputNames[0];
  const chev = chevauchement ?? CHEVAUCHEMENT;

  const longueur = canaux[0].length;
  const chGauche = canaux[0];
  const chDroite = canaux.length > 1 ? canaux[1] : canaux[0]; // mono -> dupliqué
  const pas = CHUNK - chev;
  const nbTranches = Math.max(1, Math.ceil((longueur - chev) / pas));

  const noms = nbStems === 6 ? PISTES_6 : PISTES_4;

  // Accumulateurs par stem ET par canal (vraie sortie stéréo), enveloppe commune.
  const acc = [];
  for (let s = 0; s < nbStems; s++) {
    acc.push([new Float64Array(longueur), new Float64Array(longueur)]);
  }
  const env = new Float64Array(longueur);

  for (let t = 0; t < nbTranches; t++) {
    const debut = t * pas;
    const fin = Math.min(debut + CHUNK, longueur);
    const tailleTranche = fin - debut;

    // Entrée [1, 2, CHUNK] : canal 0 puis canal 1, complété de zéros si besoin.
    const donnees = new Float32Array(2 * CHUNK);
    for (let i = 0; i < tailleTranche; i++) {
      donnees[i] = chGauche[debut + i];
      donnees[CHUNK + i] = chDroite[debut + i];
    }

    const tenseur = new ort.Tensor("float32", donnees, [1, 2, CHUNK]);
    const sorties = await session.run({ [nomEntree]: tenseur });
    const sortie = sorties[nomSortie];
    const data = sortie.data; // Float32Array, forme [1, nbStems, 2, CHUNK]

    for (let i = 0; i < tailleTranche; i++) {
      const pos = debut + i;
      if (pos >= longueur) break;
      const poids =
        i < chev ? 0.5 * (1 - Math.cos((Math.PI * i) / chev)) : 1;
      for (let s = 0; s < nbStems; s++) {
        const base = s * 2 * CHUNK;
        acc[s][0][pos] += data[base + i] * poids;
        acc[s][1][pos] += data[base + CHUNK + i] * poids;
      }
      env[pos] += poids;
    }

    if (surProgres) surProgres(Math.round(((t + 1) / nbTranches) * 100));
  }

  /** @type {Record<string, [Float32Array, Float32Array] | null>} */
  const resultat = {};
  for (let s = 0; s < nbStems; s++) {
    const g = new Float32Array(longueur);
    const d = new Float32Array(longueur);
    let aSignal = false;
    for (let i = 0; i < longueur; i++) {
      const e = env[i];
      g[i] = e > 1e-6 ? acc[s][0][i] / e : 0;
      d[i] = e > 1e-6 ? acc[s][1][i] / e : 0;
      if (Math.abs(g[i]) > 1e-6 || Math.abs(d[i]) > 1e-6) aSignal = true;
    }
    resultat[noms[s]] = aSignal ? [g, d] : null;
  }
  return resultat;
}

module.exports = { separerDemucs, CHUNK };

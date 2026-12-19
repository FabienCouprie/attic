"use strict";

// electron/telechargement-modeles.cjs — Les modèles ONNX, téléchargés à la demande.
//
// POURQUOI CE MODULE. L'installeur ne contient aucun modèle, et c'est le seul qu'on publie depuis
// le 2026-10-08 : tout se récupère depuis l'application, sur demande — pas au premier usage d'un
// nœud, où l'attente arriverait au plus mauvais moment, mais quand l'utilisateur le décide.
//
// CETTE RÈGLE A UNE EXCEPTION DEPUIS LE 25 SEPTEMBRE 2026, à la demande de Fabien : un composant
// qui vient d'être lancé et dont le paquet manque le prend lui-même, au lieu de renvoyer vers le
// bouton de la barre d'outils. La raison du partage : le bouton prend TOUT, et engager 1,9 Go sans
// qu'on l'ait voulu serait abusif ; un composant lancé, lui, porte une intention explicite et ne
// concerne qu'un paquet. Voir `stable-audio-3:generer` dans main.cjs, qui passe par
// `telechargerModeles`, le même chemin que le bouton.
//
// CE QUI EST SÉPARÉ, ET POURQUOI. L'inventaire — qu'est-ce qui est là, qu'est-ce qui manque, quel
// poids reste à prendre — est une fonction PURE, qui reçoit un manifeste et deux sondes. Elle est
// éprouvable sans réseau ni disque, et c'est elle qui porte les décisions : ce qui compte comme
// présent, ce qu'on redemande, ce qu'on annonce. Le téléchargement lui-même n'est qu'un tuyau.
//
// CE QUI COMPTE COMME PRÉSENT : un fichier qui existe ET dont la taille est exactement celle du
// manifeste. L'empreinte n'est PAS vérifiée à l'inventaire — il faudrait relire 1,5 Go à chaque
// ouverture de la fenêtre —, elle l'est à l'arrivée de chaque téléchargement, là où un octet de
// travers doit être refusé. Une taille qui diffère suffit à rattraper un fichier tronqué, qui est
// le cas réel : une connexion coupée en cours de route.

const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const https = require("https");
const path = require("path");
const { refusHorsLigne } = require("./hors-ligne.cjs");

/**
 * Un modèle de `scripts/modeles-manifest.json`.
 *
 * @typedef {object} ModeleDuManifeste
 * @property {string} id
 * @property {string} nom
 * @property {string} [nomEn]
 * @property {string[]} [noeuds]
 * @property {number} octets
 * @property {{ type?: string, url?: string, octets?: number, sha256?: string } | null} [source]
 * @property {{ chemin: string, octets: number, sha256?: string }[]} fichiers
 */
/** @typedef {{ existe: (chemin: string) => boolean, taille: (chemin: string) => number | null | undefined }} Sondes */

/**
 * Un fichier est présent s'il existe et fait exactement la taille annoncée.
 *
 * @param {{ chemin: string, octets: number }} f
 * @param {Sondes} sondes
 */
function fichierPresent(f, { existe, taille }) {
  if (!existe(f.chemin)) return false;
  const t = taille(f.chemin);
  return typeof t === "number" && t === f.octets;
}

/**
 * L'inventaire : pour chaque modèle, ce qui est là et ce qui manque.
 *
 * `existe` et `taille` reçoivent le chemin RELATIF du manifeste (`oonx/x.onnx`) : c'est à
 * l'appelant de savoir où il regarde, ce qui permet d'interroger le dossier livré et celui de
 * l'utilisateur avec la même fonction.
 *
 * @param {{ modeles?: ModeleDuManifeste[] }} manifeste
 * @param {Sondes} sondes
 */
function inventaire(manifeste, sondes) {
  const modeles = (manifeste?.modeles ?? []).map((m) => {
    const manquants = m.fichiers.filter((f) => !fichierPresent(f, sondes));
    const octetsManquants = manquants.reduce((s, f) => s + f.octets, 0);
    return {
      id: m.id, nom: m.nom, nomEn: m.nomEn, noeuds: m.noeuds ?? [],
      octets: m.octets,
      complet: manquants.length === 0,
      // Un modèle à moitié là n'est pas exploitable : il se retélécharge en entier. Le dire
      // évite la question « pourquoi reprend-il ce que j'ai déjà ? ».
      partiel: manquants.length > 0 && manquants.length < m.fichiers.length,
      octetsManquants,
      // Sans adresse, il n'est pas téléchargeable : l'interface doit le montrer autrement qu'en
      // promettant un bouton qui ne ferait rien.
      telechargeable: Boolean(m.source?.url),
    };
  });
  const aPrendre = modeles.filter((m) => !m.complet && m.telechargeable);
  return {
    modeles,
    complets: modeles.filter((m) => m.complet).length,
    total: modeles.length,
    // Un modèle partiel se reprend en ENTIER : ce qui reste à télécharger est son poids complet.
    octetsAPrendre: aPrendre.reduce((s, m) => s + m.octets, 0),
    manquants: aPrendre.map((m) => m.id),
    sansAdresse: modeles.filter((m) => !m.complet && !m.telechargeable).map((m) => m.id),
  };
}

/**
 * L'avancement d'une file, en une seule fraction.
 *
 * Le poids déjà acquis compte les modèles terminés ET la portion reçue du modèle courant : une
 * barre qui repart de zéro à chaque modèle ne dit rien de l'attente qui reste, et c'est elle qu'on
 * regarde quand on télécharge un gigaoctet et demi.
 *
 * @param {{ faits?: { octets: number }[], courant?: { octets: number } | null, octetsRecus?: number,
 *   file?: { octets: number }[] }} etat  des modèles du manifeste, dont seul le poids est lu.
 */
function avancement({ faits = [], courant = null, octetsRecus = 0, file = [] }) {
  const poids = (/** @type {{ octets: number }[]} */ ids) => ids.reduce((s, m) => s + m.octets, 0);
  const total = poids(file);
  const acquis = poids(faits) + (courant ? Math.min(octetsRecus, courant.octets) : 0);
  return {
    octets: acquis,
    total,
    fraction: total > 0 ? Math.min(1, acquis / total) : 1,
    fait: faits.length,
    nombre: file.length,
  };
}

// ── Le tuyau ────────────────────────────────────────────────────────────────────

// ═══ UN SERVEUR QUI SE TAIT N'EST PAS UNE ERREUR, POUR NODE ═══
//
// MESURÉ LE 2026-12-19, sur un serveur local : il envoie quarante mille octets puis se tait, ou ne répond
// pas du tout. Aucune des deux promesses n'était tenue après quatre-vingt-dix secondes, et rien dans Node
// ne l'aurait jamais fait : une connexion ouverte n'a pas d'échéance. La barre restait où elle était, et
// tout autre modèle répondait « Un téléchargement est déjà en cours ».

/** Combien de temps un serveur peut se taire, connexion comprise. */
const SILENCE_MS = 60_000;
const TOURS = 6;

/**
 * Appelle `seTait` quand rien n'a été entendu pendant `ms`.
 *
 * COMPTÉ EN TOURS, ET NON À L'HEURE : une machine qui a dormi une heure n'a vu passer qu'un tour, et le
 * serveur a encore les suivants pour reprendre.
 *
 * @param {number} ms
 * @param {() => void} seTait
 */
function guetterLeSilence(ms, seTait) {
  let muets = 0;
  const tour = setInterval(() => {
    muets += 1;
    if (muets >= TOURS) { clearInterval(tour); seTait(); }
  }, ms / TOURS);
  return { entendu: () => { muets = 0; }, finir: () => clearInterval(tour) };
}

/** @param {number} ms */
const messageDeSilence = (ms) => `Le serveur n'envoie plus rien depuis ${Math.round(ms / 1000)} s. Relancez : ce qui est arrivé est gardé.`;

/**
 * Les codes de Node qui disent que le réseau a lâché, et lui seul. Relevés le 2026-12-19 : une connexion
 * rompue, close trop tôt ou refusée, un nom introuvable. Un certificat refusé (`EPROTO`, `CERT_…`) ou un
 * disque plein (`ENOSPC`) n'y sont pas : réessayer n'y changerait rien.
 */
const COUPURES = new Set(["ECONNRESET", "ECONNABORTED", "ECONNREFUSED", "EPIPE", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN",
  "ENETDOWN", "ENETRESET", "ENETUNREACH", "EHOSTDOWN", "EHOSTUNREACH"]);

/**
 * L'échec que porte une erreur de Node. Son message peut être vide : c'est le cas quand une adresse a
 * plusieurs routes et qu'aucune ne répond (`AggregateError`).
 *
 * @param {NodeJS.ErrnoException} err
 */
const echecDe = (err) => ({ erreur: err.message || String(err.code), coupure: COUPURES.has(String(err.code)) });

/**
 * Télécharge une URL vers un fichier, en flux.
 *
 * EN FLUX, ET NON EN MÉMOIRE : `telecharger:url` de main.cjs accumule tout dans un tableau de
 * morceaux avant de répondre, ce qui va très bien pour une image et pas du tout pour un modèle de
 * sept cents mégaoctets. Le fichier s'écrit sous un nom temporaire et n'est renommé qu'une fois
 * vérifié : l'inventaire ne peut donc jamais prendre un modèle à moitié écrit pour un bon.
 *
 * ET UNE COUPURE NE JETTE PLUS CE QUI ÉTAIT LÀ. Relevé par Fabien : cliquer sur l'icône pendant un
 * téléchargement le relançait depuis le début. Le clic interrompt — c'est voulu — mais le
 * `.partiel` était effacé à l'abandon et aucune requête ne portait de `Range` : sur un modèle de
 * 1,7 Go, une seconde d'inattention coûtait tout. Le partiel reste désormais, la requête suivante
 * demande la suite, et c'est l'appelant qui l'efface si l'empreinte ne tombe pas juste.
 *
 * MESURÉ AVANT D'ÊTRE ÉCRIT, sur un asset de release le 2026-10-19 : GitHub rend `206` et
 * `accept-ranges: bytes`, et un fichier pris en deux morceaux par plages est octet pour octet
 * celui du manifeste. Deux pièges en sont sortis, tenus par `telechargement-reprise.test.ts` :
 * c'est l'hôte final qui honore la plage, jamais `github.com`, donc l'en-tête doit traverser la
 * redirection ; et une plage demandée qui revient en `200` n'a pas été honorée, auquel cas on
 * tronque au lieu d'ajouter.
 *
 * ET UN PARTIEL COMPLET N'EST PAS UNE IMPASSE. Il l'était : Attic arrêtée pendant l'extraction, ou le
 * disque plein à ce moment, laisse une archive entière sous son nom de partiel. La requête suivante
 * demandait alors la plage qui commence à la fin, le serveur rendait `416`, et le modèle ne pouvait plus
 * être pris tant qu'on n'effaçait pas le fichier à la main. Mesuré sur un serveur local et sur GitHub le
 * 2026-12-19 : le `416` porte la taille totale, qui dit si tout est là ou s'il faut repartir de zéro.
 */
/**
 * L'empreinte d'un fichier, lue sur le disque plutôt que calculée au vol.
 *
 * @param {string} chemin
 * @returns {Promise<string | null>}
 */
function empreinteDuFichier(chemin) {
  return new Promise((resolve) => {
    const hash = crypto.createHash("sha256");
    const lect = fs.createReadStream(chemin);
    lect.on("data", (bloc) => hash.update(bloc));
    lect.on("error", () => resolve(null));
    lect.on("end", () => resolve(hash.digest("hex")));
  });
}

/**
 * `plage` : l'octet de départ, décidé à la première requête et porté par les redirections. `temporaire` : ce
 * qui a été reçu, qu'on pose ou qu'on reprend.
 *
 * @param {string} url
 * @param {string} destination
 * @param {{ onProgress?: (recus: number) => void, onReponse?: () => void, signal?: AbortSignal, profondeur?: number, deja?: number, plage?: number, silenceMs?: number }} [o]
 *   `onReponse` est appelé dès qu'un serveur répond, quoi qu'il réponde.
 * @returns {Promise<{ ok: true, temporaire: string, destination: string, sha256: string | null, octets: number }
 *   | { ok: false, annule: true, erreur?: string, temporaire?: string }
 *   | { ok: false, annule?: false, erreur: string, temporaire?: string, coupure?: boolean }>}
 *   `coupure` : le réseau a lâché ou le serveur s'est tu, et reprendre a un sens (D78-A).
 */
function telechargerFichier(url, destination, o = {}) {
  const { onProgress = () => {}, signal, profondeur = 0, deja = 0, silenceMs = SILENCE_MS } = o;
  return new Promise((resoudre) => {
    /** @type {typeof resoudre} */
    const resolve = (rendu) => {
      guet?.finir();
      signal?.removeEventListener("abort", surAnnulation);
      resoudre(rendu);
    };
    /** @type {ReturnType<typeof guetterLeSilence> | undefined} */
    let guet;
    // AVANT LA RÉPONSE, SEULE LA REQUÊTE EST À FERMER ; après elle, il y a aussi un fichier, et
    // `abandonner` change. L'arrêt n'était écouté qu'à partir de la réponse : demandé pendant la
    // connexion, il laissait descendre le modèle entier avant de répondre « Annulé ».
    let abandonner = (/** @type {{ erreur: string, coupure?: boolean } | { erreur: string, annule: true }} */ echec) => {
      req.destroy();
      resolve({ ok: false, annule: false, ...echec, temporaire });
    };
    const surAnnulation = () => abandonner({ erreur: "Annulé", annule: true });

    if (profondeur > 5) return resolve({ ok: false, erreur: "Trop de redirections" });
    if (signal?.aborted) return resolve({ ok: false, annule: true });

    let cible;
    try { cible = new URL(url); } catch { return resolve({ ok: false, erreur: `URL invalide : ${url}` }); }
    // HORS LIGNE STRICT (pièce C7) : refusé avant toute connexion, redirections comprises.
    const refus = refusHorsLigne(cible, "téléchargement");
    if (refus) return resolve({ ok: false, erreur: refus });
    const mod = cible.protocol === "https:" ? https : http;
    const temporaire = `${destination}.partiel`;
    fs.mkdirSync(path.dirname(destination), { recursive: true });

    // CE QUI EST DÉJÀ LÀ SE REPREND. `o.plage` est posé par la redirection : l'octet de départ se
    // décide une seule fois, sur la première requête, sinon une redirection qui arrive après le
    // début de l'écriture relirait une taille entre-temps changée.
    const debut = o.plage ?? (fs.existsSync(temporaire) ? fs.statSync(temporaire).size : 0);
    const entetes = { "User-Agent": "Attic", ...(debut > 0 ? { Range: `bytes=${debut}-` } : {}) };

    const achever = async () => {
      guet?.finir();
      // L'EMPREINTE SE LIT SUR LE DISQUE, et non au fil de l'eau. Une reprise devrait sinon
      // réamorcer le calcul sur ce qui était déjà écrit, ce qui ferait deux chemins au lieu
      // d'un ; et lire le fichier achevé vérifie ce qui est VRAIMENT là, non ce qu'on croit y
      // avoir mis. Le prix est une relecture, quelques secondes sur le plus gros modèle.
      const sha256 = await empreinteDuFichier(temporaire);
      const octets = fs.existsSync(temporaire) ? fs.statSync(temporaire).size : 0;
      resolve({ ok: true, temporaire, destination, sha256, octets: deja + octets });
    };

    const req = mod.get(cible, { headers: entetes }, (res) => {
      guet?.entendu();
      o.onReponse?.();
      // Une réponse obtenue par `get` porte toujours son statut, que TypeScript dit facultatif : il
      // ne manque qu'à une requête reçue par un serveur. D'où les transtypages.
      if (/** @type {number} */ (res.statusCode) >= 300 && /** @type {number} */ (res.statusCode) < 400 && res.headers.location) {
        res.resume();
        // LA PLAGE TRAVERSE LA REDIRECTION, et c'est le point qui décide de tout. Mesuré sur un
        // asset de release le 2026-10-19 : `github.com` rend un 302 sans regarder la plage, et
        // c'est l'hôte final qui l'honore. Un en-tête perdu en route rendrait un 200 avec le
        // fichier entier, qu'on ajouterait à la suite du partiel — fichier du double, empreinte
        // fausse, et découverte après coup seulement.
        return resolve(telechargerFichier(new URL(res.headers.location, cible).href, destination,
          { ...o, profondeur: profondeur + 1, plage: debut }));
      }
      // RIEN APRÈS CE QU'ON A DÉJÀ : ou bien tout est là, ou bien ce n'est pas le même fichier.
      if (res.statusCode === 416 && debut > 0) {
        res.resume();
        const total = Number(/\/(\d+)$/.exec(res.headers["content-range"] ?? "")?.[1]);
        if (total === debut) return void achever();
        return resolve(telechargerFichier(url, destination, { ...o, plage: 0 }));
      }
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.resume();
        return resolve({ ok: false, erreur: `HTTP ${res.statusCode} sur ${cible.hostname}` });
      }

      // UNE PLAGE DEMANDÉE QUI REVIENT EN 200 N'A PAS ÉTÉ HONORÉE : le corps est le fichier
      // entier. On repart donc de zéro en tronquant, au lieu d'ajouter — un miroir mal configuré
      // ne doit pas pouvoir fabriquer un fichier du double.
      const reprise = debut > 0 && res.statusCode === 206;
      const sortie = fs.createWriteStream(temporaire, reprise ? { flags: "a" } : {});
      let recus = deja + (reprise ? debut : 0);
      let fini = false;
      abandonner = (echec) => {
        if (fini) return;
        fini = true;
        res.destroy();
        // LE PARTIEL RESTE, et c'est tout l'objet de ce lot : il est la reprise. Un partiel
        // corrompu ne survit pas pour autant, l'appelant l'effaçant dès que l'empreinte ne tombe
        // pas juste.
        const rendre = () => resolve({ ok: false, annule: false, ...echec, temporaire });
        // ET LA RÉPONSE ATTEND QUE LE FICHIER SOIT FERMÉ. `destroy` n'arrête pas une écriture déjà
        // partie dans le pool de libuv : le flux la laisse s'achever avant de fermer, et le
        // partiel grandit pendant ce temps sur un fil de travail. Rendre la main plus tôt laissait
        // l'appelant mesurer un partiel inachevé, et une reprise lancée aussitôt demandait une
        // plage fausse : 16 000 octets mesurés au retour, 24 000 relus par la reprise, sur la CI
        // de la PR 295 le 2026-11-06. Un flux déjà fermé n'émettra plus `close`, d'où le test.
        if (sortie.closed) rendre();
        else sortie.once("close", rendre);
        sortie.destroy();
      };

      res.on("data", (bloc) => { guet?.entendu(); recus += bloc.length; onProgress(recus); });
      res.on("error", (err) => abandonner(echecDe(err)));
      sortie.on("error", (err) => abandonner(echecDe(err)));
      res.pipe(sortie);
      sortie.on("finish", () => {
        if (fini) return;
        fini = true;
        void achever();
      });
    });
    req.on("error", (err) => resolve({ ok: false, ...echecDe(err), temporaire }));
    signal?.addEventListener("abort", surAnnulation, { once: true });
    guet = guetterLeSilence(silenceMs, () => abandonner({ erreur: messageDeSilence(silenceMs), coupure: true }));
  });
}

/**
 * Renomme le fichier temporaire sur sa destination, en écrasant ce qui s'y trouvait.
 *
 * @param {string} temporaire
 * @param {string} destination
 */
function poser(temporaire, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.rmSync(destination, { force: true });
  fs.renameSync(temporaire, destination);
}

module.exports = { inventaire, avancement, fichierPresent, telechargerFichier, poser, guetterLeSilence, messageDeSilence, SILENCE_MS };

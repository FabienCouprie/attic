"use strict";

// electron/dossier-des-modeles.cjs — Le dossier des modèles servi, ceux d'avant, et le bouton « Déplacer ».
//
// ═══ LE DÉFAUT, RELEVÉ LE 2026-12-21 ═══
//
// `migrerRessources` (`dossier-ressources.cjs`) ne connaît qu'un ancien dossier, celui du profil. Passer
// `dossierModeles` d'un dossier choisi à un autre, y revenir au défaut, ou quitter le défaut de Linux ne
// déplaçait rien et n'écrivait rien : Attic ne trouvait plus ses modèles et proposait de reprendre des
// dizaines de gigaoctets, qui étaient sur le disque. Décision de Fabien : un bouton « Déplacer ».
//
// CE QUI PERMET DE LE SAVOIR : le dossier servi est retenu dans le profil, `dossier-des-modeles.json`. Un
// changement se voit donc à partir du deuxième lancement de la version qui l'écrit.
//
// ═══ CE QUI SE DÉPLACE ═══
//
// LES SEULS SOUS-DOSSIERS QUE LE MANIFESTE NOMME (`oonx/`, `magenta/`…), avec tout ce qu'ils portent : un
// dossier choisi peut contenir autre chose, qui n'est pas à Attic. RIEN N'EST ÉCRASÉ : un fichier que le
// dossier servi a déjà reste où il est, et il ne compte pas dans ce qui manque. Un lien n'est pas suivi.
//
// DEUX SITUATIONS, ET DEUX FAÇONS :
//   — LES RESTES. Le nouveau dossier sert, l'ancien garde des modèles. Chaque fichier est renommé, ou copié
//     puis effacé d'un disque à l'autre. Interrompu, ce qui est déplacé le reste et le bouton propose la suite ;
//   — L'ANCIEN SERT ENCORE, le nouveau étant sur un autre disque où rien ne se renomme (`conserve`). La copie
//     se fait à côté, sous un nom d'attente, et ne prend son nom qu'entière : interrompue, elle s'efface et
//     rien n'a changé. L'ancien n'est vidé qu'après.
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { pipeline } = require("stream/promises");
const { migrerRessources } = require("./dossier-ressources.cjs");

/** Le nom d'attente d'une copie, fichier ou dossier. */
const ATTENTE = ".deplacement";
const MORCEAU = 4 * 1024 * 1024;
/** Entre deux annonces d'avancement, en millisecondes. */
const PAS_MS = 100;

/** @typedef {{ relatif: string, octets: number }} Fichier */
/** @typedef {import("../types/canaux-des-modeles").AncienDossier} AncienDossier */
/** @typedef {import("../types/canaux-des-modeles").AvancementDeLaFile} AvancementDeLaFile */
/** @typedef {import("../types/canaux-des-modeles").ReponseDuDeplacement} ReponseDuDeplacement */
/** @typedef {(etat: AvancementDeLaFile & { nom: string }) => void} Dire */

/** @param {string} dossier */
const cle = (dossier) => (process.platform === "win32" ? path.resolve(dossier).toLowerCase() : path.resolve(dossier));

/** @param {unknown} e */
const codeDe = (e) => /** @type {{ code?: string } | null} */ (e)?.code;

/**
 * Les fichiers de `de`, sous ces sous-dossiers, que `sauf` n'a pas.
 *
 * @param {string} de
 * @param {readonly string[]} racines
 * @param {string | null} sauf  `null` pour les prendre tous.
 * @returns {Fichier[]}
 */
function fichiersDe(de, racines, sauf) {
  /** @type {Fichier[]} */
  const fichiers = [];
  const visiter = (/** @type {string} */ relatif) => {
    const ici = path.join(de, relatif);
    // LE NOUVEAU DOSSIER PEUT ÊTRE DANS L'ANCIEN : ses propres modèles ne sont pas des restes.
    if (sauf !== null && cle(ici) === cle(sauf)) return;
    let entrees;
    try { entrees = fs.readdirSync(ici, { withFileTypes: true }); } catch { return; }
    for (const e of entrees) {
      const r = path.join(relatif, e.name);
      if (e.isDirectory()) visiter(r);
      else if (e.isFile() && (sauf === null || !fs.existsSync(path.join(sauf, r)))) {
        try { fichiers.push({ relatif: r, octets: fs.statSync(path.join(de, r)).size }); } catch { /* parti entre-temps */ }
      }
    }
  };
  for (const r of racines) {
    try { if (fs.lstatSync(path.join(de, r)).isDirectory()) visiter(r); } catch { /* ce sous-dossier n'y est pas */ }
  }
  return fichiers;
}

/** @param {string} dossier */
const sousDossiers = (dossier) => { try { return fs.readdirSync(dossier); } catch { return []; } };

/** @param {readonly { octets: number }[]} fichiers */
const poids = (fichiers) => fichiers.reduce((s, f) => s + f.octets, 0);

/**
 * Efface les dossiers que le déplacement a vidés, du plus profond au moins profond. `rmdir` refuse un
 * dossier qui porte encore quelque chose : rien d'autre ne peut partir.
 *
 * @param {string} de
 * @param {readonly Fichier[]} fichiers
 */
async function elaguer(de, fichiers) {
  const dossiers = new Set();
  for (const { relatif } of fichiers) {
    for (let d = path.dirname(relatif); d !== "."; d = path.dirname(d)) dossiers.add(d);
  }
  for (const d of [...dossiers].sort((a, b) => b.length - a.length)) await fsp.rmdir(path.join(de, d)).catch(() => {});
}

/** Une place insuffisante, avec les deux poids que l'interface écrit dans sa langue. */
class PlaceInsuffisante extends Error {
  /** @param {number} besoin @param {number} libre */
  constructor(besoin, libre) {
    super(`place insuffisante : ${besoin} octets à écrire, ${libre} libres`);
    this.besoin = besoin;
    this.libre = libre;
  }
}

/**
 * Refuse une copie qui ne tiendrait pas, avant de l'avoir commencée.
 *
 * @param {string} dossier  un dossier qui existe, sur le disque visé.
 * @param {number} besoin
 */
async function verifierLaPlace(dossier, besoin) {
  const { bavail, bsize } = await fsp.statfs(dossier);
  if (bavail * bsize < besoin) throw new PlaceInsuffisante(besoin, bavail * bsize);
}

/**
 * Copie un fichier sous un nom d'attente, vérifie sa taille, puis lui donne son nom : une copie coupée ne
 * peut pas passer pour un modèle.
 *
 * @param {string} source
 * @param {string} cible
 * @param {{ octets: number, signal: AbortSignal, surOctets: (n: number) => void }} options
 */
async function copier(source, cible, { octets, signal, surOctets }) {
  const attente = `${cible}${ATTENTE}`;
  try {
    await pipeline(
      fs.createReadStream(source, { highWaterMark: MORCEAU }),
      async function* (/** @type {AsyncIterable<Buffer>} */ morceaux) {
        for await (const m of morceaux) { surOctets(m.length); yield m; }
      },
      fs.createWriteStream(attente),
      { signal },
    );
    const { size } = await fsp.stat(attente);
    if (size !== octets) throw new Error(`${path.basename(cible)} : ${size} octets copiés sur ${octets}`);
    await fsp.rename(attente, cible);
  } catch (e) {
    await fsp.rm(attente, { force: true }).catch(() => {});
    throw e;
  }
}

/**
 * Le compteur d'une file : ce qui est fait, annoncé au plus dix fois par seconde.
 *
 * @param {readonly Fichier[]} fichiers
 * @param {Dire} dire
 */
function compteur(fichiers, dire) {
  const total = poids(fichiers);
  let octets = 0, fait = 0, dernier = 0;
  const annoncer = (/** @type {string} */ nom) => {
    if (Date.now() - dernier < PAS_MS) return;
    dernier = Date.now();
    dire({ nom, octets, total, fraction: total > 0 ? octets / total : 1, fait, nombre: fichiers.length });
  };
  return {
    ajouter: (/** @type {string} */ nom, /** @type {number} */ n) => { octets += n; annoncer(nom); },
    suivant: () => { fait++; },
    reste: () => total - octets,
  };
}

/**
 * Déplace des fichiers un par un vers un dossier qui sert déjà.
 *
 * @param {string} de
 * @param {string} vers
 * @param {readonly Fichier[]} fichiers
 * @param {{ signal: AbortSignal, dire: Dire, renommer: typeof fsp.rename }} options
 */
async function deplacerUnParUn(de, vers, fichiers, { signal, dire, renommer }) {
  const compte = compteur(fichiers, dire);
  let place = false;
  try {
    for (const f of fichiers) {
      signal.throwIfAborted();
      const source = path.join(de, f.relatif), cible = path.join(vers, f.relatif);
      await fsp.mkdir(path.dirname(cible), { recursive: true });
      try {
        await renommer(source, cible);
        compte.ajouter(f.relatif, f.octets);
      } catch (e) {
        if (codeDe(e) !== "EXDEV") throw e;
        if (!place) { await verifierLaPlace(vers, compte.reste()); place = true; }
        await copier(source, cible, { octets: f.octets, signal, surOctets: (n) => compte.ajouter(f.relatif, n) });
        await effacerLaSource(source);
      }
      compte.suivant();
    }
  } finally {
    await elaguer(de, fichiers);
  }
}

/**
 * Efface un fichier dont la copie est faite. Un fichier tenu ouvert reste, et le journal le nomme : sa copie
 * sert déjà.
 *
 * @param {string} source
 */
async function effacerLaSource(source) {
  await fsp.unlink(source).catch((e) => console.warn(`[attic] modèles : ${source} est copié, mais n'a pas pu être effacé (${codeDe(e) ?? e})`));
}

/**
 * Amène un dossier entier là où il n'existe pas encore : par renommage, sinon par une copie qui ne prend son
 * nom qu'entière. L'ancien n'est pas vidé ici : l'appelant le fait après avoir changé de dossier.
 *
 * @param {string} de
 * @param {string} vers
 * @param {readonly Fichier[]} fichiers
 * @param {{ signal: AbortSignal, dire: Dire, renommer: typeof fsp.rename, lireAttente: () => unknown,
 *   retenirAttente: (dossier: string | null) => void }} options  de quoi retenir le dossier d'attente d'une
 *   séance à l'autre.
 * @returns {Promise<boolean>}  vrai si l'ancien reste à vider.
 */
async function amenerEntier(de, vers, fichiers, { signal, dire, renommer, lireAttente, retenirAttente }) {
  await fsp.mkdir(path.dirname(vers), { recursive: true });
  try { await renommer(de, vers); return false; } catch (e) { if (codeDe(e) !== "EXDEV") throw e; }
  const attente = `${vers}${ATTENTE}`;
  // LA COPIE D'UNE SÉANCE MORTE S'EFFACE, parce qu'elle a été retenue ; un dossier du même nom qui ne l'a pas
  // été n'est pas à nous, et `mkdir` refuse alors.
  if (lireAttente() === attente) await fsp.rm(attente, { recursive: true, force: true });
  await verifierLaPlace(path.dirname(vers), poids(fichiers));
  await fsp.mkdir(attente);
  retenirAttente(attente);
  try {
    const compte = compteur(fichiers, dire);
    for (const f of fichiers) {
      signal.throwIfAborted();
      const cible = path.join(attente, f.relatif);
      await fsp.mkdir(path.dirname(cible), { recursive: true });
      await copier(path.join(de, f.relatif), cible, { octets: f.octets, signal, surOctets: (n) => compte.ajouter(f.relatif, n) });
      compte.suivant();
    }
    await fsp.rename(attente, vers);
    return true;
  } catch (e) {
    await fsp.rm(attente, { recursive: true, force: true }).catch(() => {});
    throw e;
  } finally {
    if (!fs.existsSync(attente)) retenirAttente(null);
  }
}

/**
 * Le dossier servi, et ceux d'avant. L'appel fait la migration du lancement, retient le dossier servi, et
 * écrit au journal ce qui est resté ailleurs.
 *
 * @param {object} options
 * @param {string} options.profil  le dossier `ressources` du profil ;
 * @param {string} options.voulu  celui de `config.json`, ou le défaut ;
 * @param {string} options.defaut  le défaut de la machine, où des modèles ont pu descendre ;
 * @param {string} options.memoire  le fichier où retenir le dossier servi ;
 * @param {() => { modeles: { fichiers: { chemin: string }[] }[] }} options.lireManifeste
 * @param {readonly string[]} [options.jamais]  des dossiers qu'on ne propose pas de vider : en développement,
 *   celui de l'application installée ;
 * @param {(dossier: string) => void} [options.surChangement]  appelé quand le dossier servi change ;
 * @param {typeof migrerRessources} [options.migrer]  remplaçables par les cas, comme `renommer` : deux
 *   disques ne se trouvent pas sur toutes les machines.
 * @param {typeof fsp.rename} [options.renommer]
 */
function servirLeDossierDesModeles({
  profil, voulu, defaut, memoire, lireManifeste, jamais = [], surChangement = () => {},
  migrer = migrerRessources, renommer = fsp.rename,
}) {
  const migration = migrer(profil, voulu);
  if (migration.action !== "aucune") {
    console.log(`[attic] ressources : ${migration.action} ${profil} → ${migration.dossier}${migration.erreur ? ` (${migration.erreur})` : ""}`);
  }
  let servi = migration.dossier;
  /** Le dossier voulu, que l'ancien remplace tant que rien n'y est : l'autre disque de `conserve`. */
  let attendu = migration.action === "conserve" ? voulu : null;
  const ecartes = new Set(jamais.map(cle));
  /** @type {string[]} */
  let avant = [];
  /** @type {string | null} */
  let attente = null;

  /** @returns {{ servi?: unknown, avant?: unknown, attente?: unknown }} */
  const lireLaMemoire = () => {
    try { return JSON.parse(fs.readFileSync(memoire, "utf8")) ?? {}; } catch { return {}; /* premier lancement, ou illisible */ }
  };

  const retenir = () => {
    const retenu = lireLaMemoire();
    const candidats = [retenu.servi, ...(Array.isArray(retenu.avant) ? retenu.avant : []), profil, defaut]
      .filter((d) => typeof d === "string" && path.isAbsolute(d) && cle(d) !== cle(servi) && !ecartes.has(cle(d)));
    avant = [...new Map(candidats.map((d) => [cle(d), d])).values()];
    const texte = `${JSON.stringify(attente ? { servi, avant, attente } : { servi, avant }, null, 2)}\n`;
    try {
      if (!fs.existsSync(memoire) || fs.readFileSync(memoire, "utf8") !== texte) fs.writeFileSync(memoire, texte);
    } catch (e) {
      console.warn(`[attic] modèles : le dossier servi n'a pas pu être retenu (${codeDe(e) ?? e})`);
    }
  };

  const racines = () => [...new Set(lireManifeste().modeles.flatMap((m) => m.fichiers.map((f) => f.chemin.split("/")[0])))];

  /** @returns {{ de: string, vers: string, fichiers: Fichier[] } | null} */
  const aDeplacer = () => {
    if (attendu) return { de: servi, vers: attendu, fichiers: fichiersDe(servi, sousDossiers(servi), null) };
    for (const de of avant) {
      const fichiers = fichiersDe(de, racines(), servi);
      if (fichiers.length > 0) return { de, vers: servi, fichiers };
    }
    return null;
  };

  /** @returns {AncienDossier | null} */
  const ancien = () => {
    const a = aDeplacer();
    return a && { dossier: a.de, vers: a.vers, octets: poids(a.fichiers), nombre: a.fichiers.length, sert: attendu !== null };
  };

  // UN ANCIEN DOSSIER VIDE NE RETIENT RIEN : le nouveau sert tout de suite, et reçoit les téléchargements.
  if (attendu && ancien()?.nombre === 0) { servi = attendu; attendu = null; }
  // LA COPIE D'UNE SÉANCE MORTE reste retenue tant qu'elle est là : « Déplacer » l'efface avant de recommencer.
  const laissee = lireLaMemoire().attente;
  if (typeof laissee === "string" && fs.existsSync(laissee)) attente = laissee;
  retenir();
  const reste = ancien();
  if (reste) {
    console.warn(`[attic] modèles : ${reste.nombre} fichiers (${(reste.octets / 1e9).toFixed(1)} Go) sont dans ${reste.dossier}, `
      + `${reste.sert ? `qui sert encore : il n'a pas pu être renommé en ${reste.vers}` : `alors que ${reste.vers} sert`}. `
      + "« Déplacer », en tête du panneau des modèles, les y amène.");
  }

  return {
    dossier: () => servi,
    ancien,
    /**
     * Amène au dossier voulu ce qui est resté dans l'ancien.
     *
     * @param {{ signal: AbortSignal, dire: Dire }} options
     * @returns {Promise<ReponseDuDeplacement>}
     */
    async deplacer({ signal, dire }) {
      const a = aDeplacer();
      if (!a) return { ok: true, nombre: 0, octets: 0 };
      try {
        if (attendu) {
          const aVider = await amenerEntier(a.de, a.vers, a.fichiers, {
            signal, dire, renommer, lireAttente: () => attente, retenirAttente: (d) => { attente = d; retenir(); },
          });
          servi = a.vers;
          attendu = null;
          surChangement(servi);
          retenir();
          if (aVider) {
            for (const f of a.fichiers) await effacerLaSource(path.join(a.de, f.relatif));
            await elaguer(a.de, a.fichiers);
          }
        } else {
          await deplacerUnParUn(a.de, a.vers, a.fichiers, { signal, dire, renommer });
        }
        // CELUI DU PROFIL S'EFFACE QUAND IL EST VIDE, comme après un renommage : au lancement suivant,
        // `migrerRessources` le lirait sinon comme un second dossier. Un dossier choisi reste, même vide.
        if (cle(a.de) === cle(profil)) await fsp.rmdir(profil).catch(() => {});
      } catch (e) {
        if (signal.aborted) return { ok: false, annule: true };
        console.error(`[attic] modèles : déplacement de ${a.de} vers ${a.vers} interrompu (${e instanceof Error ? e.message : e})`);
        return e instanceof PlaceInsuffisante
          ? { ok: false, erreur: e.message, place: { besoin: e.besoin, libre: e.libre } }
          : { ok: false, erreur: e instanceof Error ? e.message : String(e) };
      }
      console.log(`[attic] modèles : ${a.fichiers.length} fichiers déplacés de ${a.de} vers ${a.vers}`);
      return { ok: true, nombre: a.fichiers.length, octets: poids(a.fichiers) };
    },
  };
}

module.exports = { servirLeDossierDesModeles };

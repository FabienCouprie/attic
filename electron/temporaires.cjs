// electron/temporaires.cjs — Où Attic pose ses fichiers temporaires, et ce que deviennent ceux qu'une
// séance morte a laissés (D80-C, décidée par Fabien le 2026-12-20).
//
// MESURÉ LE 2026-12-20 (faux moteur, profil jetable, Electron 43). Chaque moteur d'inférence a son dossier
// temporaire, effacé à la fin du calcul ; « Quitter » pendant un calcul l'efface aussi. Attic tuée net le
// laisse, et rien ne l'effaçait jamais : vingt sur le disque de Fabien en deux mois, 74 Mo, dont 68 pour
// une seule chanson.
//
// DEUX CLÉS DE `config.json` (voir `CONFIGURATION.md`) :
//  · `dossierTemporaire` : où ils se posent. Le défaut est le dossier temporaire du système ;
//  · `temporairesLaisses` : « garder », le défaut, les laisse où ils sont ; « effacer » les efface au
//    lancement suivant.
//
// JAMAIS PAR MOTIF. Chaque temporaire s'inscrit au registre du profil (`temporaires-en-cours/`, un petit
// fichier chacun), et s'en efface avec lui. Au lancement, ce qui y reste vient d'une séance morte : un seul
// processus par profil (D13-A). Un dossier que le registre ne nomme pas n'est pas touché, serait-il au nom
// d'Attic : l'installée et le développement partagent le dossier du système.
//
// SOUS « GARDER », LE REGISTRE SE TIENT QUAND MÊME : passer plus tard à « effacer » emporte aussi les
// temporaires des séances d'avant.
//
// UN DOSSIER CHOISI QUI REFUSE L'ÉCRITURE NE FAIT PAS ÉCHOUER LE CALCUL : celui du système sert à sa place,
// et le journal le dit une fois.
//
// AUCUN AUTRE MODULE D'`electron/` NE CRÉE DE TEMPORAIRE DANS LE SYSTÈME : `temporaires.test.ts` le refuse.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const DOSSIER_DU_REGISTRE = "temporaires-en-cours";
/** En tête du nom de chaque temporaire : le registre n'en croit aucun qui ne le porte pas. */
const PREFIXE = "attic-";

/**
 * Le dossier écrit dans `config.json`, ou `null` : celui du système.
 *
 * @type {string | null}
 */
let choisi = null;
/**
 * Le registre du profil ; `null` avant `installerTemporaires`, et rien ne s'inscrit alors.
 *
 * @type {string | null}
 */
let registre = null;
let numero = 0;
let repliDit = false;
/**
 * L'inscription de chaque temporaire de cette séance.
 *
 * @type {Map<string, string>}
 */
const inscriptions = new Map();

/**
 * Pose un temporaire dans le dossier choisi, ou dans celui du système s'il le refuse.
 *
 * @param {(dossier: string) => string} poser  rend le chemin posé.
 */
function poserDans(poser) {
  if (choisi) {
    try {
      fs.mkdirSync(choisi, { recursive: true });
      return poser(choisi);
    } catch (e) {
      if (!repliDit) console.warn(`[attic] temporaires : « ${choisi} » refuse l'écriture (${e?.code ?? e}) ; le dossier temporaire du système sert à sa place`);
      repliDit = true;
    }
  }
  return poser(os.tmpdir());
}

/**
 * Inscrit ce temporaire au registre. Un registre qui refuse d'écrire ne retient pas le calcul.
 *
 * @param {string} chemin
 */
function inscrire(chemin) {
  if (!registre) return;
  const inscription = path.join(registre, `${process.pid}-${Date.now().toString(36)}-${++numero}.json`);
  try {
    fs.mkdirSync(registre, { recursive: true });
    fs.writeFileSync(inscription, JSON.stringify({ t: new Date().toISOString(), chemin }));
    inscriptions.set(chemin, inscription);
  } catch { /* sans inscription, une mort laissera ce temporaire, comme avant D80-C */ }
}

/**
 * Un dossier temporaire neuf, `attic-<nom>-XXXXXX`. Le rendre par `effacerTemporaire`.
 *
 * @param {string} nom
 */
function creerDossierTemporaire(nom) {
  const chemin = poserDans((d) => fs.mkdtempSync(path.join(d, `${PREFIXE}${nom}-`)));
  inscrire(chemin);
  return chemin;
}

/**
 * Un script à exécuter, seul dans un dossier neuf : `attic-script-XXXXXX/<nom>`. Rend le dossier, à rendre
 * par `effacerTemporaire`, et le chemin du script.
 *
 * UN DOSSIER NEUF, ET NON UN NOM DANS LE DOSSIER COMMUN (revue du 2026-12-24). Le script s'écrivait sous
 * `attic-script-<millisecondes>.py`. Deux fenêtres qui en lançaient un dans la même milliseconde écrivaient le
 * même fichier, et l'une exécutait le code de l'autre. Sur un poste partagé, un autre compte pouvait préparer
 * ce nom, par un lien ou un fichier à lui, et changer le code après l'autorisation. Et Python met le dossier
 * du script en tête de ceux où il cherche ses modules : un `numpy.py` posé là par un autre passait avant le
 * vrai. `mkdtemp` crée le dossier sous un nom tiré au hasard, et pour ce compte seul.
 *
 * @param {string} nom
 * @param {string} texte
 */
function ecrireScriptTemporaire(nom, texte) {
  const dossier = creerDossierTemporaire("script");
  const chemin = path.join(dossier, nom);
  try {
    fs.writeFileSync(chemin, texte, { encoding: "utf-8", flag: "wx" });
  } catch (e) {
    effacerTemporaire(dossier);
    throw e;
  }
  return { dossier, chemin };
}

/**
 * Efface un temporaire et son inscription. UN TEMPORAIRE QU'ON NE PEUT PAS EFFACER GARDE LA SIENNE : le
 * lancement suivant en décidera.
 *
 * @param {string} chemin
 */
function effacerTemporaire(chemin) {
  try {
    fs.rmSync(chemin, { recursive: true, force: true });
  } catch {
    return;
  }
  const inscription = inscriptions.get(chemin);
  if (!inscription) return;
  inscriptions.delete(chemin);
  try { fs.rmSync(inscription, { force: true }); } catch { /* relue au lancement suivant, et oubliée */ }
}

/**
 * Ce qu'une inscription nomme est-il un temporaire d'Attic : un chemin absolu, à son nom ? Le registre est un
 * fichier du disque, et l'on efface ce qu'il dit.
 *
 * @param {unknown} chemin
 * @returns {chemin is string}
 */
const estANous = (chemin) => typeof chemin === "string" && path.isAbsolute(chemin) && path.basename(chemin).startsWith(PREFIXE);

/** @typedef {{ inscription: string, chemin: string }} Reste */

/**
 * Au lancement : les temporaires que le registre nomme encore et qui sont sur le disque. Une inscription
 * illisible, ou dont le temporaire n'est plus, s'oublie ; celle d'un disque débranché reste.
 *
 * @param {string} dossier
 * @returns {Reste[]}
 */
function releverLesRestes(dossier) {
  let noms;
  try {
    noms = fs.readdirSync(dossier).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return [];
  }
  /** @type {Reste[]} */
  const restes = [];
  for (const nom of noms) {
    const inscription = path.join(dossier, nom);
    let chemin = null;
    try { chemin = JSON.parse(fs.readFileSync(inscription, "utf8"))?.chemin; } catch { /* coupée par la mort même */ }
    if (estANous(chemin) && fs.existsSync(chemin)) restes.push({ inscription, chemin });
    else if (!estANous(chemin) || fs.existsSync(path.dirname(chemin))) {
      try { fs.rmSync(inscription, { force: true }); } catch { /* relue au lancement suivant */ }
    }
  }
  return restes;
}

/**
 * Efface ces restes un à un, sans bloquer le processus principal. Rend combien, et ceux qu'un autre
 * programme tient : leur inscription reste pour le lancement suivant.
 *
 * @param {Reste[]} restes
 */
async function effacerLesRestes(restes) {
  let effaces = 0;
  /** @type {string[]} */
  const tenus = [];
  for (const { inscription, chemin } of restes) {
    try {
      await fs.promises.rm(chemin, { recursive: true, force: true });
      await fs.promises.rm(inscription, { force: true });
      effaces++;
    } catch {
      tenus.push(chemin);
    }
  }
  return { effaces, tenus };
}

/**
 * Pose les deux réglages, et efface ce que les séances mortes ont laissé si la personne l'a demandé. À
 * appeler une fois, avant le premier moteur : ce qui est au registre à cet instant n'est à personne.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "getPath" | "whenReady">} options.app
 * @param {Readonly<Record<string, any>>} options.valeurs  celles de `config.json`.
 */
function installerTemporaires({ app, valeurs }) {
  registre = path.join(app.getPath("userData"), DOSSIER_DU_REGISTRE);
  choisi = valeurs.dossierTemporaire === os.tmpdir() ? null : valeurs.dossierTemporaire ?? null;
  const restes = releverLesRestes(registre);
  if (valeurs.temporairesLaisses !== "effacer" || restes.length === 0) return Promise.resolve();
  return app.whenReady().then(() => effacerLesRestes(restes)).then(({ effaces, tenus }) => {
    if (effaces) console.log(`[attic] temporaires : ${effaces} laissé(s) par une séance morte, effacé(s)`);
    if (tenus.length) console.warn(`[attic] temporaires : encore tenu(s) par un autre programme, au prochain lancement : ${tenus.join(", ")}`);
  });
}

module.exports = {
  creerDossierTemporaire, ecrireScriptTemporaire, effacerTemporaire, estANous, installerTemporaires,
};

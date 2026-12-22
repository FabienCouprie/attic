// electron/instruction-absente.cjs — Dire qu'un moteur est mort d'une instruction que le processeur n'a pas.
//
// LE DÉFAUT, RELEVÉ LE 2026-12-21 : l'`audiocpp_cli.exe` livré employait l'AVX-512, qu'un i7-10875H n'a pas.
// Windows l'arrêtait sans qu'il écrive un mot, et le nœud montrait la fin de ce qu'il avait écrit avant,
// la liste des cartes graphiques. Rien n'y parlait du processeur.
//
// LES DEUX SYSTÈMES NE LE DISENT PAS DE LA MÊME FAÇON. Windows rend un code de sortie, 0xC000001D
// (STATUS_ILLEGAL_INSTRUCTION). Linux tue par le signal SIGILL, et Node rend alors un code `null`.
const path = require("path");
const { formuler } = require("./plantages-textes.cjs");

const CODE_DE_WINDOWS = 0xC000001D;

/** Ce que la console garde de la sortie du moteur, en caractères. */
const SORTIE_GARDEE = 2000;

/** La langue de l'interface. Le français tant que `main.cjs` ne l'a pas branchée. @type {() => string} */
let langue = () => "fr";

/** Branche la langue de l'interface, relue à chaque message. @param {() => string} lire */
function poserLangueDesMoteurs(lire) { langue = lire; }

/**
 * Vrai quand un processus est mort d'une instruction que le processeur n'a pas.
 *
 * @param {number | null} code
 * @param {string | null} [signal]
 */
function instructionAbsente(code, signal) {
  return code === CODE_DE_WINDOWS || signal === "SIGILL";
}

/**
 * Le journal à rendre au nœud : la phrase qui dit la panne, ou ce que le moteur a écrit.
 *
 * LA PHRASE REMPLACE LA SORTIE, ET NE S'Y AJOUTE PAS : les nœuds montrent les 240 derniers caractères, et
 * la liste des cartes y serait revenue devant. La sortie part à la console, que le journal d'Attic garde.
 *
 * @param {string} binaire
 * @param {{ code: number | null, signal?: string | null, journal: string }} fin
 */
function journalDeFin(binaire, { code, signal, journal }) {
  if (!instructionAbsente(code, signal)) return journal;
  const phrase = formuler(langue(), "moteur.instruction", { moteur: path.basename(binaire) });
  console.warn(`[attic] ${phrase}\n${journal.slice(-SORTIE_GARDEE)}`);
  return phrase;
}

module.exports = { instructionAbsente, journalDeFin, poserLangueDesMoteurs };

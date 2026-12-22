// ui/ecriture-projet.ts — Où un projet s'écrit : la cascade des dialogues et des écritures par le pont,
// et le téléchargement du mode web.
//
// SORTI DE `ui/hooks/usePersistance.ts` le 2026-11-09, quatrième et dernière pièce de son découpage
// (lot 2 de la revue d'architecture du 2026-10-31). C'est le corps de `sauvegarder` qui choisit où
// écrire, recopié ligne pour ligne : le dialogue sans fichier courant ou pour « enregistrer sous »,
// l'écriture directe, le dialogue prérempli quand le pont la refuse, l'alerte si on l'annule, le
// repli sans écriture directe, et le téléchargement sans pont. Deux retouches, et seulement deux :
// le dossier de travail arrive en argument au lieu d'`o.repertoire`, et la sortie anticipée d'un
// refus annulé rend l'abandon au lieu de sortir de `sauvegarder`.
//
// CE QUI RESTE AU CROCHET, et pourquoi : la construction du projet, la pose du fichier courant, sa
// référence, l'en-cours et le dernier contenu écrit. Ce sont des effets sur l'atelier ; ce module
// n'en a aucun. Il parle au pont qu'on lui prête, à la console et, sur un refus annulé ou une
// écriture qui échoue, à la boîte d'Attic (`alerter` de `ui/boite-attic.ts`, D41-A).
//
// UNE ÉCRITURE QUI ÉCHOUE SE DIT (D29-C, 2026-12-13). Le pont LÈVE quand le dialogue a choisi un
// fichier qu'il ne peut pas écrire : `ecrireSurement` d'`electron/ecriture-sure.cjs` rejette sur un
// fichier en lecture seule, un dossier protégé, un disque plein. Personne n'attendait ce rejet :
// mesuré dans l'application, Ctrl+S sur un projet en lecture seule, puis le dialogue prérempli
// confirmé, n'écrivait rien et ne disait rien. L'échec se dit désormais, et rend ce que rend un
// dialogue fermé : rien n'est tenu pour écrit, et l'en-cours garde le graphe.
//
// LE PONT EST PRÊTÉ : `sauvegarder` lui passe `window.api`. Un test lui passe un pont témoin, à qui
// peuvent manquer les fonctions facultatives de `PontDEcriture`, et parcourt ainsi chacun de
// ses chemins sans Electron.
import { cheminDans, messageDuRefus, SANS_CREER_DOSSIER } from "./dossier-du-projet";

import { messageDuRejet } from "./rejets-non-tenus";
import { alerter } from "./boite-attic";
import type { PontDesFichiers } from "../../types/canaux-des-fichiers";

/**
 * Ce que la cascade rend : le chemin retenu, vide si le dialogue a été fermé ou si l'écriture a
 * échoué (l'alerte l'a dit), ou l'abandon d'un refus.
 */
export type IssueEcriture = { abandon: false; chemin: string | null | undefined } | { abandon: true };

/** Ce que la cascade demande au pont. */
export type PontDEcriture = Pick<PontDesFichiers, "sauvegarderFichier">
  & Partial<Pick<PontDesFichiers, "ecrireFichier" | "exempleProtege" | "obtenirRepertoireTravail" | "natureDuChemin">>;

/** Ce que la cascade lit de la sauvegarde qui l'appelle. */
export interface DemandeEcriture {
  json: string;
  currentFilePath: string | null;
  forceDialog: boolean;
  defaultName: string | undefined;
  /** Le dossier de travail réglé ; vide, le pont est interrogé. */
  repertoire: string;
  t: (cle: string) => string;
}

/**
 * Écrit le projet par le pont d'Electron, `api` : directement dans le fichier courant quand il y en
 * a un et qu'on n'a pas demandé « enregistrer sous », par le dialogue d'enregistrement sinon.
 */
export async function ecrireParLePont(api: PontDEcriture, demande: DemandeEcriture): Promise<IssueEcriture> {
  try {
    return await cascade(api, demande);
  } catch (e) {
    console.error("[attic] projet non enregistré", e);
    void alerter(demande.t("persistance.ecritureEchouee").replace("{message}", messageDuRejet(e)));
    return { abandon: false, chemin: null };
  }
}

async function cascade(api: PontDEcriture, demande: DemandeEcriture): Promise<IssueEcriture> {
  const { json, currentFilePath, forceDialog, defaultName, repertoire, t } = demande;
  console.log("[persistance] api available, ecrireFichier=", !!api.ecrireFichier);
  let filePath = currentFilePath;
  // LE MESSAGE DU DIALOGUE, si l'on y désigne le dossier des exemples : il est traduit ici, où l'on
  // connaît la langue de l'interface, et le processus principal le montre avant de rouvrir le
  // dialogue. Voir `electron/exemples-proteges.cjs`.
  const messageExemple = t("persistance.exemplesDossierProtege");
  // UN EXEMPLE LIVRÉ NE S'ÉCRASE PAS, décidé par Fabien le 2026-12-01 : l'édition reste libre, et
  // l'enregistrer passe par « Enregistrer sous », vers le dossier de travail, sous le même nom. Le
  // message dit pourquoi, sauf à qui a déjà demandé « Exporter le projet ». LE REFUS NE DÉPEND PAS
  // DE CETTE QUESTION : le pont refuse d'écrire sous le dossier des exemples quoi qu'on lui passe.
  const exemple = !!filePath && !!(await api.exempleProtege?.(filePath));
  // ATTENDU, et non lancé : le dialogue d'enregistrement s'ouvre une fois le message lu, comme
  // quand la boîte du système arrêtait la page (D41-A).
  if (exemple && !forceDialog) await alerter(t("persistance.exempleProtege").replace("{nom}", nomDuFichier(filePath!)));
  // Si pas de fichier courant, "Save as" demandé ou un exemple, on ouvre le dialogue.
  if (!filePath || forceDialog || exemple) {
    let dossier: string | null | undefined = repertoire;
    if (!dossier) dossier = await api.obtenirRepertoireTravail?.();
    const nom = exemple ? nomDuFichier(filePath!) : defaultName;
    // LE SÉPARATEUR EST CELUI DU DOSSIER, et non « \ » écrit en dur : sous Linux et sous macOS, le
    // dialogue recevait « /home/moi/Attic\projet.json », un nom de fichier d'un seul tenant, et
    // s'ouvrait ailleurs que dans le dossier de travail (revue du 2026-12-22).
    const defaultPath = (!exemple && filePath) || (dossier ? cheminDans(dossier, nom ?? "") : nom);
    filePath = await api.sauvegarderFichier({
      defaultPath,
      filters: [{ name: "Workflow Attic", extensions: ["json"] }],
      data: json,
      messageExemple,
      dossierTravail: dossier || undefined,
    });
  } else if (api?.ecrireFichier) {
    // Écriture directe dans le fichier courant sans dialogue.
    //
    // UN REFUS SE DIT, ET LE CONTENU N'EST PAS TENU POUR ÉCRIT. Le retour était ignoré : un
    // disque plein, un fichier verrouillé ou un dossier hors des racines du pont laissaient
    // croire le projet enregistré, et la sauvegarde automatique, voyant le contenu marqué
    // comme écrit, ne réessayait plus. Relevé le 2026-10-27.
    //
    // ET UN REFUS OUVRE LE DIALOGUE D'ENREGISTREMENT, prérempli avec le même chemin. C'est le cas
    // d'un projet ouvert par dépôt ou par le sélecteur : son chemin ne vient d'aucun dialogue du
    // processus principal, donc d'aucune racine, et le pont refuse d'y écrire. Un appui sur
    // Entrée confirme l'emplacement ; le dialogue accorde alors la racine, et écrit. Aucun chemin
    // nommé par le rendu ne fonde de racine — c'est la règle de `electron/capacites-chemins.cjs`.
    //
    // SANS RECRÉER SON DOSSIER (D26-A) : un dossier déplacé ou supprimé refuse l'écriture, et le
    // dialogue s'ouvre comme pour tout refus. Voir `ui/dossier-du-projet.ts`.
    const ecrit = await api.ecrireFichier(filePath, json, SANS_CREER_DOSSIER);
    if (!ecrit) {
      filePath = await api.sauvegarderFichier({
        defaultPath: filePath,
        filters: [{ name: "Workflow Attic", extensions: ["json"] }],
        data: json,
        messageExemple,
        dossierTravail: repertoire || undefined,
      });
      if (!filePath) {
        // LA VRAIE CAUSE quand c'est le dossier (D27-A), les trois causes générales sinon.
        const cles = { general: "persistance.ecritureRefusee", sansDossier: "persistance.ecritureSansDossier" };
        void alerter(await messageDuRefus(api, String(currentFilePath), cles, t));
        return { abandon: true };
      }
    }
  } else {
    // Fallback : dialogue pré-rempli avec le fichier courant.
    filePath = await api.sauvegarderFichier({
      defaultPath: filePath,
      filters: [{ name: "Workflow Attic", extensions: ["json"] }],
      data: json,
      messageExemple,
      dossierTravail: repertoire || undefined,
    });
  }
  return { abandon: false, chemin: filePath };
}

/** Le nom d'un fichier, sans son dossier : « …\exemples\un-tango.json » donne « un-tango.json ». */
export const nomDuFichier = (chemin: string): string => chemin.split(/[\\/]/).pop() || chemin;

/**
 * Le temps laissé au navigateur pour prendre le fichier avant que son adresse soit révoquée : celui
 * que `vues-domaine/vues-collections.tsx` laisse déjà à un WAV téléchargé.
 */
export const DELAI_AVANT_REVOCATION_MS = 1000;

/**
 * Le mode web, sans pont : le projet part en téléchargement, et aucun fichier courant n'existe.
 *
 * L'ADRESSE EST RÉVOQUÉE APRÈS LE CLIC, et non au clic : certains navigateurs ne prennent le fichier
 * qu'au tour suivant. MESURÉ AVANT : elle n'était jamais révoquée, et chaque export laissait son
 * projet au navigateur jusqu'à la fermeture.
 */
export function telechargerProjet(json: string, defaultName: string | undefined): void {
  telechargerContenu(json, defaultName || "attic.json", "application/json");
}

/** Le téléchargement du mode web, pour un projet comme pour un paquet `.attic`. */
export function telechargerContenu(contenu: BlobPart, nom: string, type: string): void {
  const blob = new Blob([contenu], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url;
  a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(url), DELAI_AVANT_REVOCATION_MS);
}

// types/pont-principal.ts — `window.api`, tel que `electron/preload.cjs` l'expose à l'interface.
//
// POURQUOI. L'interface atteignait ce pont par `(window as any).api`, en cent dix-sept endroits : ni le nom
// d'une fonction, ni ce qu'elle prend, ni ce qu'elle rend n'y étaient vérifiés. Le préchargement et
// l'interface lisent maintenant la même déclaration, et `tsc -b` voit un nom qui manque d'un côté.
//
// `api` EST FACULTATIVE : hors d'Electron, dans un navigateur ou un cas de test, il n'y a pas de pont.
//
// DEUX PARTS. Les fichiers ont leur forme, que le principal respecte aussi (`canaux-des-fichiers.ts`). Les
// autres fonctions n'ont encore que leur nom : quand une famille de canaux reçoit sa forme, ses noms quittent
// `SansForme`, et l'interface en profite sans être retouchée.
import type { PontDesFichiers } from "./canaux-des-fichiers";

/** Les fonctions dont seul le nom est tenu, famille par famille. */
export type SansForme =
  // Les moteurs.
  | "separerDemucs" | "genererStableAudio3" | "genererImageSdxs" | "noterTrancheEsthetique" | "genererSongsee" | "cartesDirectML"
  | "text2midiOuvrir" | "text2midiEncoder" | "text2midiPas" | "text2midiLiberer"
  | "skytntOuvrir" | "skytntDemarrer" | "skytntBasePas" | "skytntTokenPas" | "skytntLiberer"
  | "ollamaGenerer" | "ollamaModeles"
  | "acestepPlanifier" | "acestepRendre" | "acestepProgression" | "openutauRendre"
  | "muscriptorTranscrire" | "muscriptorProgression"
  | "sdcppMoss" | "sdcppProgression" | "sdcppKlein" | "sdcppKleinProgression"
  | "chatterboxConvertir" | "chatterboxConversionProgression" | "chatterboxCloner" | "chatterboxProgression"
  | "qwen3AsrTranscrire" | "qwen3AsrProgression" | "parakeetTranscrire" | "parakeetProgression"
  | "apolloRestaurer" | "apolloProgression" | "cedEtiqueter" | "cedProgression" | "roformerSeparer" | "roformerProgression"
  | "paroleDiariser" | "paroleDiarisationProgression" | "paroleAligner" | "paroleAlignementProgression"
  | "travauxAnnuler"
  // Les modèles et les téléchargements.
  | "modelesEtat" | "modelesTelecharger" | "modelesAnnuler" | "modelesProgression" | "telechargerUrl"
  // Les lots en un fichier, et le PDF.
  | "ouvrirLot" | "avancerLot" | "cloreLot" | "svgVersPdf"
  // Les nœuds installés.
  | "exporterNodeZip" | "importerNodeZip" | "deplierNodeZip" | "oublierNodeZip" | "sauvegarderNodeZip"
  | "cheminAssetsNode" | "supprimerNode" | "selectionnerNodeZip"
  // Python, Julia et leurs scripts.
  | "pythonInfo" | "pythonExecuter" | "pythonChoisirExecutable" | "scriptsEcritIci"
  | "juliaInfo" | "juliaExecuter" | "juliaChoisirExecutable"
  // L'application, ses fenêtres et sa fermeture.
  | "quitter" | "nouvelleFenetre" | "ouvrirDoc" | "configuration" | "captureSources" | "captureMaFenetre"
  | "fermetureDemandeSauvegarde" | "fermeturePrete" | "fermetureRetenue" | "fermetureAnnulee"
  | "noterFichierCourant" | "ramenerFenetreDuFichier" | "mesurerMemoire" | "pouls"
  | "journalOuvrir" | "journalSuivre" | "surJournalNonVues"
  // Les mises à jour.
  | "majVerifier" | "majInfo" | "majInstallerRelancer" | "majTelecharger" | "majEvenement"
  | "majSauvegarderBackup" | "majRestaurerBackupSync" | "majBackupDemande";

export type PontDuPrincipal = PontDesFichiers & { platform: string } & Record<SansForme, any>;

declare global {
  interface Window {
    api?: PontDuPrincipal;
  }
}

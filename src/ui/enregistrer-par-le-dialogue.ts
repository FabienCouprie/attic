// ui/enregistrer-par-le-dialogue.ts — Un 💾 qui échoue le dit (D29-C).
//
// LE DÉFAUT, relevé le 2026-12-13. Sept boutons 💾 (films, vidéos, sons exportés, démonstration) et
// l'export du paquet écrivent leurs octets par `sauvegarderBinaire`, dont le gestionnaire écrit sans
// rien attraper (`electron/ipc-fichiers.cjs`) : un fichier ouvert dans un lecteur, un dossier
// protégé, un disque plein, et le pont rejette. Personne n'attendait ce rejet : le dialogue s'était
// fermé, rien n'était écrit, et rien ne le disait. Lire les octets peut aussi échouer avant lui,
// quand l'adresse du résultat a été révoquée.
//
// CE MODULE EST LE SEUL CHEMIN : il lit les octets, ouvre le dialogue, et dit l'échec, d'où qu'il
// vienne, par une alerte, comme le fait déjà l'export du paquet pour un paquet qu'il ne peut pas
// construire. Il rend le chemin écrit, ou `null` : dialogue fermé, ou échec déjà dit.
import { traduire } from "../i18n";
import { messageDuRejet } from "./rejets-non-tenus";
import { alerter } from "./boite-attic";

export interface OptionsDuDialogue {
  defaultPath: string;
  filters: { name: string; extensions: string[] }[];
}

/** Ce que le pont offre ici : `window.api` dans Electron, un témoin dans les cas. */
export interface PontBinaire {
  sauvegarderBinaire: (o: OptionsDuDialogue & { buffer: ArrayBuffer | Uint8Array }) => Promise<string | null | undefined>;
}

/** Les octets d'une adresse : celle d'un résultat (`blob:`) ou d'un fichier servi. */
export const octetsDe = (url: string) => async (): Promise<ArrayBuffer> => (await fetch(url)).arrayBuffer();

export async function enregistrerParLeDialogue(
  api: PontBinaire, options: OptionsDuDialogue, octets: () => Promise<ArrayBuffer | Uint8Array> | ArrayBuffer | Uint8Array,
): Promise<string | null> {
  try {
    const buffer = await octets();
    return (await api.sauvegarderBinaire({ ...options, buffer })) ?? null;
  } catch (e) {
    console.error("[attic] fichier non enregistré", e);
    void alerter(traduire("fichier.nonEnregistre").replace("{message}", messageDuRejet(e)));
    return null;
  }
}

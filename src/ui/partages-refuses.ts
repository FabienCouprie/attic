// ui/partages-refuses.ts — Un dossier réseau qu'Attic n'a pas joint se dit, avec le geste qui l'ouvre (D18-A).
//
// POURQUOI UN AVIS EN PLUS DU MESSAGE DU NŒUD. Un fichier d'un dossier réseau jamais choisi sur cette
// machine revient à la page comme un fichier absent, et chaque lecteur le dit à sa façon : « replacez-le à
// ce chemin ». Le fichier y est peut-être ; ce qui manque est le choix du dossier. Le principal annonce donc
// chaque refus (`electron/ipc-partages.cjs`), et l'avis nomme le dossier et le geste, d'où que vienne la
// lecture : l'ouverture d'un projet, une vue, un run.
//
// UN SEUL AVIS PAR DOSSIER TANT QU'IL EST AFFICHÉ, sans le compte « ×3 » : un film demande sa taille, puis
// ses plages, et un instrument cent échantillons. Fermé, il revient à la lecture suivante.
import { traduire } from "../i18n";
import { lireLesAvis, poserUnAvis } from "./rejets-non-tenus";

/** Écoute les refus du principal et rend ce qui s'en désabonne ; hors d'Electron, rien à écouter. */
export function direLesPartagesRefuses(): () => void {
  const surRefus = (refus: { dossier: string }) => {
    const message = traduire("partage.refuse").replace("{dossier}", () => refus.dossier);
    if (!lireLesAvis().some((a) => a.message === message)) poserUnAvis(message);
  };
  return window.api?.surPartageRefuse?.(surRefus) ?? (() => {});
}

// types/ipc-du-principal.ts — `ipcMain` et `ipcRenderer`, où chaque canal porte sa forme.
//
// UNE ANNOTATION SUFFIT DE CHAQUE CÔTÉ. Un module qui reçoit `ipcMain` sous le type `Recepteur` voit
// chacun de ses `handle` vérifié : le nom du canal, les paramètres, la réponse. Le préchargement, qui
// prend `ipcRenderer` sous le type `Appelant`, voit vérifié ce qu'il envoie.
//
// ET DANS L'AUTRE SENS, les annonces : ce que le principal envoie à la page par `evenement.sender.send`, et
// ce que le préchargement écoute par `on`, lisent `AnnoncesDuPrincipal`.
//
// LES FAMILLES DE CANAUX SE DÉCLARENT UNE À UNE, dans `CanauxDuPrincipal`. Un canal qui n'y est pas
// encore garde ce qu'Electron en dit : tout, sans type.
import type { IpcMainInvokeEvent, IpcRenderer, IpcRendererEvent, WebContents } from "electron";
import type { AnnoncesDesFichiers, CanauxDesFichiers } from "./canaux-des-fichiers";
import type { AnnoncesDesMoteurs, CanauxDesMoteurs } from "./canaux-des-moteurs";

/** Les canaux dont la forme est déclarée. */
export type CanauxDuPrincipal = CanauxDesFichiers & CanauxDesMoteurs;

/** Les annonces dont la forme est déclarée. */
export type AnnoncesDuPrincipal = AnnoncesDesFichiers & AnnoncesDesMoteurs;

type Demande<T> = T extends (...demande: infer D) => unknown ? D : never;
type Reponse<T> = T extends (...demande: never[]) => infer R ? R : never;
type Annonce<C extends string> = C extends keyof AnnoncesDuPrincipal ? [etat: AnnoncesDuPrincipal[C]] : any[];

/** La page qui a appelé, où chaque annonce porte sa forme. */
export interface Page extends Omit<WebContents, "send"> {
  send<C extends string>(canal: C, ...etat: Annonce<C>): void;
}

/** `ipcMain`, pour un module qui répond aux canaux de `Canaux` et à aucun autre. */
export interface Recepteur<Canaux> {
  handle<C extends keyof Canaux & string>(
    canal: C,
    traitement: (
      evenement: Omit<IpcMainInvokeEvent, "sender"> & { sender: Page },
      ...demande: Demande<Canaux[C]>
    ) => Reponse<Canaux[C]> | Promise<Reponse<Canaux[C]>>,
  ): void;
}

/** `ipcRenderer`, pour le préchargement de l'application. */
export interface Appelant extends Omit<IpcRenderer, "invoke" | "on"> {
  invoke<C extends string>(
    canal: C,
    ...demande: C extends keyof CanauxDuPrincipal ? Demande<CanauxDuPrincipal[C]> : unknown[]
  ): Promise<C extends keyof CanauxDuPrincipal ? Reponse<CanauxDuPrincipal[C]> : any>;
  on<C extends string>(canal: C, ecouteur: (evenement: IpcRendererEvent, ...etat: Annonce<C>) => void): this;
}

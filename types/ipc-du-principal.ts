// types/ipc-du-principal.ts — `ipcMain` et `ipcRenderer`, où chaque canal porte sa forme.
//
// UNE ANNOTATION SUFFIT DE CHAQUE CÔTÉ. Un module qui reçoit `ipcMain` sous le type `Recepteur` voit
// chacun de ses `handle` vérifié : le nom du canal, les paramètres, la réponse. Le préchargement, qui
// prend `ipcRenderer` sous le type `Appelant`, voit vérifié ce qu'il envoie.
//
// LES FAMILLES DE CANAUX SE DÉCLARENT UNE À UNE, dans `CanauxDuPrincipal`. Un canal qui n'y est pas
// encore garde ce qu'Electron en dit : tout, sans type.
import type { IpcMainInvokeEvent, IpcRenderer } from "electron";
import type { CanauxDesFichiers } from "./canaux-des-fichiers";

/** Les canaux dont la forme est déclarée. */
export type CanauxDuPrincipal = CanauxDesFichiers;

type Demande<T> = T extends (...demande: infer D) => unknown ? D : never;
type Reponse<T> = T extends (...demande: never[]) => infer R ? R : never;

/** `ipcMain`, pour un module qui répond aux canaux de `Canaux` et à aucun autre. */
export interface Recepteur<Canaux> {
  handle<C extends keyof Canaux & string>(
    canal: C,
    traitement: (evenement: IpcMainInvokeEvent, ...demande: Demande<Canaux[C]>) => Reponse<Canaux[C]> | Promise<Reponse<Canaux[C]>>,
  ): void;
}

/** `ipcRenderer`, pour le préchargement de l'application. */
export interface Appelant extends Omit<IpcRenderer, "invoke"> {
  invoke<C extends string>(
    canal: C,
    ...demande: C extends keyof CanauxDuPrincipal ? Demande<CanauxDuPrincipal[C]> : unknown[]
  ): Promise<C extends keyof CanauxDuPrincipal ? Reponse<CanauxDuPrincipal[C]> : any>;
}

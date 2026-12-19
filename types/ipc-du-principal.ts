// types/ipc-du-principal.ts — `ipcMain` et `ipcRenderer`, où chaque canal porte sa forme.
//
// UNE ANNOTATION SUFFIT DE CHAQUE CÔTÉ. Un module qui reçoit `ipcMain` sous le type `Recepteur` voit
// chacun de ses `handle` vérifié : le nom du canal, les paramètres, la réponse. Le préchargement, qui
// prend `ipcRenderer` sous le type `Appelant`, voit vérifié ce qu'il envoie.
//
// ET DANS L'AUTRE SENS, les annonces : ce que le principal envoie à la page par `evenement.sender.send`, et
// ce que le préchargement écoute par `on`, lisent `AnnoncesDuPrincipal`.
//
// UN CANAL QUI N'EST PAS DÉCLARÉ NE COMPILE PLUS, depuis que toutes les familles le sont (T12-A) : un canal
// neuf se déclare dans celle qui lui revient, et le préchargement et l'interface lisent la même forme.
import type { IpcMain, IpcMainEvent, IpcMainInvokeEvent, IpcRenderer, IpcRendererEvent, WebContents } from "electron";
import type { AnnoncesDeLApplication, CanauxDeLApplication, DemandesSynchrones, MessagesDeLApplication } from "./canaux-de-l-application";
import type { AnnoncesDesFichiers, CanauxDesFichiers, MessagesDesFichiers } from "./canaux-des-fichiers";
import type { AnnoncesDesModeles, CanauxDesModeles } from "./canaux-des-modeles";
import type { AnnoncesDesMoteurs, CanauxDesMoteurs } from "./canaux-des-moteurs";
import type { CanauxDesScripts } from "./canaux-des-scripts";

/** Les canaux : la page appelle, le principal répond. */
export type CanauxDuPrincipal = CanauxDesFichiers & CanauxDesMoteurs & CanauxDesModeles & CanauxDesScripts & CanauxDeLApplication;

/** Les messages : la page envoie, sans attendre de réponse. */
export type MessagesDeLaPage = MessagesDesFichiers & MessagesDeLApplication;

/** Les annonces : le principal envoie, la page écoute. */
export type AnnoncesDuPrincipal = AnnoncesDesFichiers & AnnoncesDesMoteurs & AnnoncesDesModeles & AnnoncesDeLApplication;

type Demande<T> = T extends (...demande: infer D) => unknown ? D : never;
type Reponse<T> = T extends (...demande: never[]) => infer R ? R : never;
type Annonce<C extends keyof AnnoncesDuPrincipal> =
  [AnnoncesDuPrincipal[C]] extends [void] ? [] : [etat: AnnoncesDuPrincipal[C]];

/** Une page de l'application, où chaque annonce porte sa forme. */
export interface Page extends Omit<WebContents, "send"> {
  send<C extends keyof AnnoncesDuPrincipal>(canal: C, ...etat: Annonce<C>): void;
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

/** `ipcMain`, pour un module qui écoute les messages de `Messages` ; une demande synchrone se répond par `returnValue`. */
export interface Ecouteur<Messages> {
  on<C extends keyof Messages & string>(
    canal: C,
    traitement: (
      evenement: Omit<IpcMainEvent, "returnValue"> & { returnValue: Reponse<Messages[C]> },
      ...demande: Demande<Messages[C]>
    ) => void,
  ): unknown;
}

/** Le module `electron`, tel que `main.cjs` le prend : son `ipcMain` ne répond qu'aux canaux déclarés. */
export type ElectronDuPrincipal = Omit<typeof import("electron"), "ipcMain"> & {
  ipcMain: Omit<IpcMain, "handle"> & Recepteur<CanauxDuPrincipal>;
};

/** `ipcRenderer`, pour le préchargement de l'application. */
export interface Appelant extends Omit<IpcRenderer, "invoke" | "on" | "send" | "sendSync"> {
  invoke<C extends keyof CanauxDuPrincipal>(canal: C, ...demande: Demande<CanauxDuPrincipal[C]>): Promise<Reponse<CanauxDuPrincipal[C]>>;
  on<C extends keyof AnnoncesDuPrincipal>(canal: C, ecouteur: (evenement: IpcRendererEvent, ...etat: Annonce<C>) => void): this;
  send<C extends keyof MessagesDeLaPage>(canal: C, ...message: Demande<MessagesDeLaPage[C]>): void;
  sendSync<C extends keyof DemandesSynchrones>(canal: C, ...demande: Demande<DemandesSynchrones[C]>): Reponse<DemandesSynchrones[C]>;
}

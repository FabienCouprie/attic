// ui/prise-au-fil.ts — Une prise s'écrit sur le disque pendant qu'elle se fait, et non plus à son arrêt.
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION LE 2026-12-13, avec un faux micro de Chromium. L'enregistreur
// gardait tout le son en mémoire jusqu'au clic sur « Arrêter » : la page tuée pendant la prise, la
// fenêtre fermée ou l'application quittée, aucun octet n'était écrit, et rien ne le disait.
//
// CE QUE FABIEN A DÉCIDÉ (D21-C) : la prise s'écrit au fil. L'enregistreur du navigateur rend un
// morceau par seconde (`TRANCHE_MS` de `ui/captures-en-cours.ts`) ; le premier fait naître le fichier
// sous `prises/`, chacun des suivants s'y ajoute par `fichier:ajouter`. MESURÉ le même jour : les N
// premiers morceaux d'une prise jamais arrêtée, recollés, se décodent (3 morceaux font 3,00 s, à
// 524 Hz pour un ton de 523,25), mais un morceau sans le premier ne se décode pas. Le fichier naît donc
// du premier, et un morceau refusé arrête l'écriture au fil : la suite n'aurait plus de sens.
//
// UNE PERFORMANCE MIDI SE RÉÉCRIT ENTIÈRE (`remplacer`) : un fichier .mid se clôt par sa longueur, il
// ne s'allonge pas. `fichier:ecrire` écrit à côté puis renomme (`electron/ecriture-sure.cjs`) : une
// mort pendant la réécriture laisse la version d'avant.
//
// LA NOTE DE LA PRISE (`ui/prises-notees.ts`) se pose au premier morceau écrit, se dit complète quand
// tout est écrit, et s'efface si le disque refuse : c'est par elle que la séance reprise retrouve une
// prise coupée. Sans pont, en mode web, rien ne s'écrit au fil, et l'arrêt écrit comme avant.
import { traduire } from "../i18n";
import { cheminDeLaPrise, instantNeuf, nomDeLaPrise, type PontDesPrises } from "./prises";
import { noterLaPrise, oublierLaPrise, priseComplete, type PriseNotee, type PriseReprise } from "./prises-notees";

/**
 * Ce que la séance reprise dit des prises coupées qu'elle a rendues ; vide s'il n'y en a pas.
 *
 * SEULE UNE PRISE REVENUE DU DISQUE SE DIT ICI : celle que le disque n'a pas rendue est déjà nommée
 * parmi les fichiers introuvables (`rapportDeLaSeance`). Une prise complète, que la fermeture avait
 * arrêtée, revient sans un mot.
 */
export function rapportDesPrisesCoupees(
  noeuds: readonly { id: string; data?: Record<string, unknown> }[], reprises: readonly PriseReprise[],
): string {
  const rendues = reprises.filter((r) => r.coupee && noeuds.some((n) => n.id === r.id && n.data?.[r.porte] instanceof Blob));
  return rendues.length ? [traduire("prise.coupees"), ...rendues.map((r) => `• ${r.chemin}`)].join("\n") : "";
}

/** Ce que l'écriture au fil demande au pont d'Electron, en plus de ce qu'une prise demande. */
export interface PontAuFil extends PontDesPrises {
  ajouterAuFichier?: (chemin: string, donnees: Uint8Array) => Promise<unknown>;
}

export interface OptionsPriseAuFil {
  api: PontAuFil | undefined;
  /** Le dossier de travail réglé ; vide, celui que le pont donne. */
  dossier: string;
  /** Le type de la prise, qui donne l'extension de son fichier. */
  type: string;
  /** La note de la prise, sans son chemin : le nœud, la fenêtre, les champs, le chemin d'avant. */
  note: Omit<PriseNotee, "chemin" | "complete">;
  quand?: Date;
}

export interface EcrivainDePrise {
  /** Ajoute un morceau au fichier, dans l'ordre des appels. Ne lève jamais. */
  ajouter(morceau: Blob): void;
  /** Réécrit tout le fichier. Ne lève jamais. */
  remplacer(contenu: Blob): void;
  /** Attend tout ce qui a été confié ; rend le chemin si TOUT a été écrit, sinon `null`. */
  terminer(): Promise<string | null>;
  /** La prise est abandonnée : rien de plus ne s'écrit, et sa note s'efface. Le fichier reste. */
  abandonner(): Promise<void>;
}

export function ouvrirPriseAuFil(o: OptionsPriseAuFil): EcrivainDePrise {
  const { api } = o;
  const quand = o.quand ?? instantNeuf();
  let file: Promise<void> = Promise.resolve();
  let cible: string | null = null;
  let chemin: string | null = null;
  let echec = !(api?.ecrireFichier && api.ajouterAuFichier);

  const resoudre = async (): Promise<string> => {
    if (cible) return cible;
    let dossier = o.dossier;
    if (!dossier) {
      try { dossier = String((await api!.obtenirRepertoireTravail?.()) ?? ""); } catch { dossier = ""; }
    }
    if (!dossier) throw new Error("aucun dossier de travail");
    cible = cheminDeLaPrise(dossier, nomDeLaPrise(o.note.id, quand, o.type));
    return cible;
  };

  const ecrireTout = async (contenu: Blob) => {
    const ecrit = await api!.ecrireFichier!(await resoudre(), new Uint8Array(await contenu.arrayBuffer()));
    if (!ecrit) throw new Error("écriture refusée");
    const premier = chemin === null;
    chemin = String(ecrit);
    if (premier) noterLaPrise({ ...o.note, chemin });
  };

  const ajouterAuBout = async (morceau: Blob) => {
    if (chemin === null) return ecrireTout(morceau);
    if (!(await api!.ajouterAuFichier!(chemin, new Uint8Array(await morceau.arrayBuffer())))) {
      throw new Error("ajout refusé");
    }
  };

  const enFile = (travail: () => Promise<void>) => {
    file = file.then(async () => {
      if (echec) return;
      try { await travail(); } catch { echec = true; }
    });
  };

  return {
    ajouter: (morceau) => enFile(() => ajouterAuBout(morceau)),
    remplacer: (contenu) => enFile(() => ecrireTout(contenu)),
    async terminer() {
      await file;
      if (echec || chemin === null) {
        if (chemin) oublierLaPrise(chemin);
        return null;
      }
      priseComplete(chemin);
      return chemin;
    },
    async abandonner() {
      echec = true;
      await file;
      if (chemin) oublierLaPrise(chemin);
    },
  };
}

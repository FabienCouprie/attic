// plugins/lot-reecriture.ts — Rassembler un lot dans un fichier qui se réécrit entier.
//
// UN FICHIER MIDI OU UNE PARTITION NE S'ALLONGE PAS PAR LE BOUT, au contraire d'un WAV : la résolution,
// les pistes et les mesures se décident sur l'ensemble. Les résultats restent donc en mémoire, ce qui ne
// coûte rien (quelques kilo-octets chacun), et le fichier de travail se réécrit.
//
// PAS À CHAQUE PASSE. Réunir mille pièces après chacune des mille demanderait un demi-million de
// pièces relues : un lot de dix secondes prendrait des heures. Le fichier se réécrit quand le temps
// écoulé depuis la dernière écriture dépasse dix fois ce qu'elle a coûté, donc pour un dixième du temps du
// lot au plus ; et toujours à la fin, arrêt compris. Ce qu'un arrêt brutal d'Attic peut perdre tient dans
// cet intervalle, et le principal n'annonce que les passes écrites (`aJour`).

import { traduire } from "../i18n";
import { dureeLisible, type Jonction, type PontDuRassemblement, type Rassembleur } from "./lot-rassemblement";

/** Combien de fois le coût de la dernière écriture il faut attendre avant la suivante. */
const ESPACEMENT = 10;

export interface Reecriture<T> {
  chemin: string;
  api: Pick<PontDuRassemblement, "ecrireFichier">;
  /** Les notes et la durée d'un résultat pris seul. Lève quand il ne peut pas être réuni aux autres. */
  mesurer: (valeur: T) => Promise<{ notes: number; duree: number }>;
  /** Le temps ajouté entre deux résultats, en secondes. */
  silence: number;
  reunir: (valeurs: readonly T[]) => Promise<{ octets: Uint8Array; remarque?: string | null }>;
  /** En millisecondes ; celle de la machine par défaut. */
  horloge?: () => number;
}

/** Un rassembleur qui garde les résultats et réécrit le fichier de temps en temps. */
export function rassembleurEnReecriture<T>({ chemin, api, mesurer, silence, reunir, horloge = () => performance.now() }: Reecriture<T>): Rassembleur<T> {
  const valeurs: T[] = [];
  let duree = 0;
  let ecrites = 0;
  let finie = 0;
  let cout = 0;
  let remarque: string | null = null;

  const ecrire = async () => {
    const debut = horloge();
    const r = await reunir(valeurs);
    if (!(await api.ecrireFichier(chemin, r.octets))) throw new Error(traduire("msg.ecriture_refusee", chemin));
    remarque = r.remarque ?? null;
    ecrites = valeurs.length;
    finie = horloge();
    cout = finie - debut;
  };

  return {
    async joindre(valeur): Promise<Jonction> {
      let m: { notes: number; duree: number };
      try {
        m = await mesurer(valeur);
      } catch (e: unknown) {
        // UN RÉSULTAT QUI NE SE RÉUNIT PAS EST ÉCARTÉ SEUL : les autres gardent leur fichier.
        return { refus: e instanceof Error ? e.message : String(e) };
      }
      duree += m.duree + (valeurs.length > 0 ? silence : 0);
      valeurs.push(valeur);
      try {
        if (ecrites === 0 || horloge() - finie >= ESPACEMENT * cout) await ecrire();
      } catch (e: unknown) {
        return { refus: e instanceof Error ? e.message : String(e), arret: true };
      }
      return { detail: `${dureeLisible(m.duree).padStart(10)}  ${m.notes} notes`, resume: dureeLisible(duree) };
    },
    aJour: () => ecrites === valeurs.length,
    async vider() { if (ecrites < valeurs.length) await ecrire(); },
    remarque: () => remarque,
  };
}

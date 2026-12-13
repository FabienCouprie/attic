// ui/AvisFichierChangeAilleurs.tsx — Le projet ouvert a changé hors de cette fenêtre (D20-A).
//
// L'AVIS EST LA QUESTION, ET IL NE BLOQUE RIEN. Décidé par Fabien le 2026-12-13 : la sauvegarde
// automatique qui trouve le fichier changé ailleurs n'écrit plus et le dit une fois, sans dialogue —
// un minuteur n'ouvre pas de fenêtre dans le dos de personne —, et Ctrl+S demande quoi faire. Les
// trois réponses sont ici : rouvrir ce que le disque porte, le remplacer par ce que la fenêtre montre,
// ou enregistrer celle-ci ailleurs. Tant qu'on n'a pas choisi, rien ne s'écrit dans ce fichier ; le
// graphe de la fenêtre reste dans l'en-cours. Voir `ui/fichier-change-ailleurs.ts`.
import { useI18n } from "../i18n";

export interface ProprietesAvis {
  /** Le fichier changé ailleurs ; `null`, l'avis ne paraît pas. */
  chemin: string | null;
  onRecharger: () => void;
  onEcraser: () => void;
  onEnregistrerSous: () => void;
}

const nomDuFichier = (chemin: string) => chemin.split(/[\\/]/).pop() || chemin;

export function AvisFichierChangeAilleurs({ chemin, onRecharger, onEcraser, onEnregistrerSous }: ProprietesAvis) {
  const { t } = useI18n();
  if (!chemin) return null;
  return (
    <div className="attic-avis-change-ailleurs" role="alert">
      <span className="attic-avis-change-ailleurs-texte" title={chemin}>
        {t("persistance.changeAilleurs").replace("{nom}", nomDuFichier(chemin))}
      </span>
      <button type="button" className="attic-avis-change-ailleurs-bouton" onClick={onRecharger}>
        {t("persistance.changeAilleurs.recharger")}
      </button>
      <button type="button" className="attic-avis-change-ailleurs-bouton" onClick={onEcraser}>
        {t("persistance.changeAilleurs.ecraser")}
      </button>
      <button type="button" className="attic-avis-change-ailleurs-bouton" onClick={onEnregistrerSous}>
        {t("persistance.changeAilleurs.enregistrerSous")}
      </button>
    </div>
  );
}

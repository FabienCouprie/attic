// ui/IndicateurMemoire.tsx — La mémoire de toute l'application, dans la barre d'outils.
//
// SORTI DE `BarreOutils.tsx` LE 2026-12-12, pour faire la place de l'icône du journal dans un fichier
// en dette de taille qui ne peut plus grossir (décision de Fabien). Il emporte son relevé : c'est
// désormais lui seul qui se rend toutes les deux secondes, et non la barre entière.
import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { PERIODE_MESURE_MS, agregerMetriques, apparenceMemoire, formaterMo, type MesureMemoire } from "./memoire-vive";

/**
 * Compteur de mémoire : seul le processus principal connaît le total de l'application, donc rien ne
 * s'affiche hors d'Electron. Un relevé toutes les deux secondes, arrêté avec le composant — un
 * minuteur qui survit à son affichage interrogerait une fenêtre fermée.
 */
export function IndicateurMemoire() {
  const { t } = useI18n();
  const [memoire, setMemoire] = useState<MesureMemoire | null>(null);
  useEffect(() => {
    const api = (window as any).api;
    if (!api?.mesurerMemoire) return;
    let vivant = true;
    const relever = async () => {
      try {
        const metriques = await api.mesurerMemoire();
        if (vivant && Array.isArray(metriques)) setMemoire(agregerMetriques(metriques));
      } catch { /* le processus principal n'a pas répondu : on retentera au prochain battement */ }
    };
    relever();
    const minuteur = setInterval(relever, PERIODE_MESURE_MS);
    return () => { vivant = false; clearInterval(minuteur); };
  }, []);

  if (!memoire) return null;
  return <span {...apparenceMemoire(memoire, t)}>{formaterMo(memoire.total)}</span>;
}

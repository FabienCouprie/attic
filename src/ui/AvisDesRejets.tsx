// ui/AvisDesRejets.tsx — Les actions qui n'ont pas abouti, dites sans rien bloquer (D29-C).
//
// Le filet de `ui/rejets-non-tenus.ts` y pose le message de chaque promesse rejetée que personne
// n'attendait. L'AVIS S'EFFACE APRÈS CINQ SECONDES (demande de Fabien du 2026-12-19) : il restait
// jusqu'à sa croix, et un avis déclenché ne s'en allait plus. Les cinq secondes comptent de son
// apparition à l'écran, et le même message revenu entre-temps ne les prolonge pas : une erreur qui se
// répète ne le rend pas permanent. Le journal garde l'erreur. Il est posé par `main.tsx`, sous sa propre
// frontière et hors de la frontière globale : il reste lisible quand l'atelier est tombé.
import { useEffect, useSyncExternalStore } from "react";
import { useI18n } from "../i18n";
import { abonnerAuxAvis, DUREE_AVIS_MS, fermerUnAvis, lireLesAvis, type AvisDeRejet } from "./rejets-non-tenus";
import "./avis-rejets.css";

function Avis({ id, message, fois }: AvisDeRejet) {
  const { t } = useI18n();
  useEffect(() => {
    const minuteur = setTimeout(() => fermerUnAvis(id), DUREE_AVIS_MS);
    return () => clearTimeout(minuteur);
  }, [id]);
  return (
    <div className="attic-avis-rejet">
      <div className="attic-avis-rejet-texte">
        <strong>{t("rejet.titre")}</strong>
        {fois > 1 && <span className="attic-avis-rejet-fois"> ×{fois}</span>}
        <div className="attic-avis-rejet-message">{message}</div>
      </div>
      <button type="button" className="attic-avis-rejet-fermer" aria-label={t("frontiere.fermer")}
        title={t("frontiere.fermer")} onClick={() => fermerUnAvis(id)}>×</button>
    </div>
  );
}

export function AvisDesRejets() {
  const avis = useSyncExternalStore(abonnerAuxAvis, lireLesAvis);
  if (avis.length === 0) return null;
  return (
    <div className="attic-avis-rejets" role="alert">
      {avis.map((a) => <Avis key={a.id} {...a} />)}
    </div>
  );
}

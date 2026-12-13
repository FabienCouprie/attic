// ui/AvisDesRejets.tsx — Les actions qui n'ont pas abouti, dites sans rien bloquer (D29-C).
//
// Le filet de `ui/rejets-non-tenus.ts` y pose le message de chaque promesse rejetée que personne
// n'attendait. L'avis reste jusqu'à ce qu'on le ferme : une erreur qui s'effacerait seule pourrait
// passer pendant qu'on regarde ailleurs. Il est posé par `main.tsx`, sous sa propre frontière et hors
// de la frontière globale : il reste lisible quand l'atelier est tombé.
import { useSyncExternalStore } from "react";
import { useI18n } from "../i18n";
import { abonnerAuxAvis, fermerUnAvis, lireLesAvis } from "./rejets-non-tenus";
import "./avis-rejets.css";

export function AvisDesRejets() {
  const { t } = useI18n();
  const avis = useSyncExternalStore(abonnerAuxAvis, lireLesAvis);
  if (avis.length === 0) return null;
  return (
    <div className="attic-avis-rejets" role="alert">
      {avis.map((a) => (
        <div key={a.id} className="attic-avis-rejet">
          <div className="attic-avis-rejet-texte">
            <strong>{t("rejet.titre")}</strong>
            {a.fois > 1 && <span className="attic-avis-rejet-fois"> ×{a.fois}</span>}
            <div className="attic-avis-rejet-message">{a.message}</div>
          </div>
          <button type="button" className="attic-avis-rejet-fermer" aria-label={t("frontiere.fermer")}
            title={t("frontiere.fermer")} onClick={() => fermerUnAvis(a.id)}>×</button>
        </div>
      ))}
    </div>
  );
}

// ui/AvisPrincipalOccupe.tsx — Le bandeau « Attic est occupé » (D31-A).
//
// Il paraît quand le processus principal ne répond plus au pouls de la page depuis plus de 3 s, compte
// les secondes, et s'efface dès qu'il répond. Il n'a pas de bouton : pendant ce temps, la fenêtre ne
// traite pas ses clics (déduit de « ne répond pas », les clics n'ont pas été essayés). Voir
// `ui/principal-occupe.ts`, où vit la mesure, et pourquoi la page peut encore peindre quand le
// principal est tenu.
import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { surveillerLePrincipal } from "./principal-occupe";
import "./avis-principal-occupe.css";

export function AvisPrincipalOccupe() {
  const { t } = useI18n();
  const [occupeDepuisMs, setOccupeDepuisMs] = useState<number | null>(null);

  useEffect(() => {
    const api = (window as unknown as { api?: { pouls?: () => Promise<unknown> } }).api;
    if (typeof api?.pouls !== "function") return;
    const pouls = api.pouls;
    return surveillerLePrincipal({ pouls: () => pouls(), surEtat: setOccupeDepuisMs });
  }, []);

  if (occupeDepuisMs === null) return null;
  return (
    <div className="attic-avis-principal-occupe" role="status" aria-live="polite">
      {t("principal.occupe").replace("{__VAR_0__}", String(Math.floor(occupeDepuisMs / 1000)))}
    </div>
  );
}

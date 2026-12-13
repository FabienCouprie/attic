// ui/BoiteAttic.tsx — La boîte d'Attic : les alertes et les questions de la page, aux couleurs du thème
// (D41-A, voir `ui/boite-attic.ts`).
//
// ELLE EST POSÉE PAR `main.tsx` AVANT LA FRONTIÈRE GLOBALE, sous sa propre frontière : elle reste
// lisible quand l'atelier est tombé, et elle est montée avant que l'atelier dise quoi que ce soit au
// démarrage. Tombée elle-même, elle se démonte, et les messages en attente reprennent la boîte du
// système.
//
// ELLE SE CONDUIT COMME LA BOÎTE DU SYSTÈME QU'ELLE REMPLACE : rien de l'atelier ne reçoit les touches
// tant qu'elle est ouverte, Entrée vaut le bouton qui a le focus (« OK » à l'ouverture), Échap vaut
// « Annuler », Tab ne sort pas de la boîte, et un clic à côté ne fait rien. Le focus revient où il était.
//
// LE TEXTE EST CELUI DE L'APPEL, tel quel. Un message fait de plusieurs paragraphes montre le premier
// comme un titre, et les suivants en dessous.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useI18n } from "../i18n";
import { abonnerALaBoite, boiteOuverte, monterLaBoite, repondreALaBoite } from "./boite-attic";
import "./boite-attic.css";

function boutonsDe(boite: HTMLElement | null): HTMLButtonElement[] {
  return boite ? [...boite.querySelectorAll("button")] : [];
}

export function BoiteAttic() {
  const { t } = useI18n();
  const demande = useSyncExternalStore(abonnerALaBoite, boiteOuverte, boiteOuverte);
  const boite = useRef<HTMLDivElement>(null);
  const ok = useRef<HTMLButtonElement>(null);

  // AVANT LES EFFETS DE L'ATELIER : un message posé par son premier rendu trouve la boîte montée.
  useLayoutEffect(() => monterLaBoite(), []);

  useEffect(() => {
    if (!demande) return;
    const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ok.current?.focus();
    // À LA CAPTURE, SUR LA FENÊTRE : avant les raccourcis de l'atelier, du canevas et de ses nœuds.
    const touche = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.type !== "keydown") return;
      if (e.key === "Escape") {
        e.preventDefault();
        repondreALaBoite(demande.id, false);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const actif = document.activeElement;
        const cible = actif instanceof HTMLButtonElement && boite.current?.contains(actif) ? actif : ok.current;
        cible?.click();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const boutons = boutonsDe(boite.current);
        const i = boutons.indexOf(document.activeElement as HTMLButtonElement);
        const pas = e.shiftKey ? -1 : 1;
        boutons[(i + pas + boutons.length) % boutons.length]?.focus();
      }
    };
    for (const genre of ["keydown", "keyup", "keypress"]) window.addEventListener(genre, touche as EventListener, true);
    return () => {
      for (const genre of ["keydown", "keyup", "keypress"]) window.removeEventListener(genre, touche as EventListener, true);
      if (avant?.isConnected) avant.focus();
    };
  }, [demande]);

  if (!demande) return null;
  const [tete, ...suite] = demande.message.split(/\n[ \t]*\n/);
  const titre = suite.length > 0 ? tete : null;
  const texte = suite.length > 0 ? suite.join("\n\n") : demande.message;
  const repondre = (oui: boolean) => repondreALaBoite(demande.id, oui);
  return (
    // UN ÉLÉMENT PAR MESSAGE (`key`) : deux messages qui se suivent ne partagent ni le focus ni l'élément.
    <div key={demande.id} className="attic-boite-fond" data-genre={demande.genre}
      onMouseDown={(e) => { if (e.target === e.currentTarget) e.preventDefault(); }}>
      <div ref={boite} className="attic-boite" role="alertdialog" aria-modal="true"
        aria-labelledby={titre ? "attic-boite-titre" : undefined} aria-describedby="attic-boite-texte">
        {titre && <div id="attic-boite-titre" className="attic-boite-titre">{titre}</div>}
        <div id="attic-boite-texte" className={titre ? "attic-boite-detail" : "attic-boite-texte"}>{texte}</div>
        <div className="attic-boite-boutons">
          <button ref={ok} type="button" className="attic-boite-ok" onClick={() => repondre(true)}>{t("boite.ok")}</button>
          {demande.genre === "question" && (
            <button type="button" className="attic-boite-annuler" onClick={() => repondre(false)}>{t("boite.annuler")}</button>
          )}
        </div>
      </div>
    </div>
  );
}

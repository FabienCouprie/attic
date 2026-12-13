// ui/BoutonJournal.tsx — L'icône du journal de l'application, dans la barre du haut.
//
// Elle ouvre le journal dans SA PROPRE FENÊTRE, qui survit à la mort de la page : décision de Fabien
// du 2026-12-12 (voir `electron/fenetre-journal.cjs`). Sa pastille rouge compte les erreurs arrivées
// depuis la dernière ouverture ; les avertissements ne la font pas monter. Hors d'Electron, il n'y a
// pas de journal, et rien ne s'affiche.
//
// EN MONTANT, ELLE ANNONCE LA LANGUE DE L'INTERFACE au processus principal : c'est dans celle-là
// qu'il écrit ses dialogues de plantage, quand la page n'est plus là pour traduire. ET LE THÈME, à
// chaque changement : il les montre à ses couleurs, comme le journal (D42-A, D45-A).
import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import { etiquetteOutil } from "./barre-outils-groupes";

/** Le thème posé sur la racine du document par `usePreferencesAtelier` : rien pour le violet. */
const themeDuDocument = (): "violet" | "black" => (document.documentElement.dataset.theme === "black" ? "black" : "violet");

/** Le thème du document, suivi : il change par un attribut, hors de tout état que ce bouton lirait. */
function useThemeDuDocument(): "violet" | "black" {
  const [theme, setTheme] = useState(themeDuDocument);
  useEffect(() => {
    const observateur = new MutationObserver(() => setTheme(themeDuDocument()));
    observateur.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    setTheme(themeDuDocument());
    return () => observateur.disconnect();
  }, []);
  return theme;
}

export function BoutonJournal() {
  const { t, lang } = useI18n();
  const [nonVues, setNonVues] = useState(0);
  const theme = useThemeDuDocument();
  const api = (window as any).api;

  // LA LANGUE ET LE THÈME : le principal écrit ses dialogues dans l'une, et les montre aux couleurs de
  // l'autre, dans sa boîte et dans le journal (D42-A, D45-A).
  useEffect(() => {
    if (!api?.journalSuivre) return;
    let vivant = true;
    api.journalSuivre(lang, theme)
      .then((r: { nonVues?: number } | null) => { if (vivant && r) setNonVues(r.nonVues ?? 0); })
      .catch(() => { /* le principal n'a pas répondu : la pastille reste à zéro */ });
    return () => { vivant = false; };
  }, [api, lang, theme]);

  useEffect(() => (api?.surJournalNonVues ? api.surJournalNonVues((n: number) => setNonVues(n)) : undefined), [api]);

  if (!api?.journalOuvrir) return null;
  const etiquette = etiquetteOutil("journal", t, nonVues > 0 ? t("barre.journal.nonVues").replace("{n}", String(nonVues)) : undefined);
  return (
    <button className="attic-btn-icon" title={etiquette} aria-label={etiquette}
      onClick={() => { api.journalOuvrir(); setNonVues(0); }}
      style={{ position: "relative", width: 28, height: 28 }}>
      {/* Une page et ses lignes, la première marquée : un journal qu'on lit de haut en bas. */}
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
        <rect x="2.5" y="1.5" width="11" height="13" rx="1.5" />
        <path d="M5 5h6M5 8h6M5 11h4" />
      </svg>
      {nonVues > 0 && (
        <span aria-hidden="true" style={{
          position: "absolute", top: -2, right: -3, minWidth: 14, height: 14, padding: "0 3px", borderRadius: 7,
          background: "#e5484d", color: "#fff", fontSize: 9, lineHeight: "14px", textAlign: "center", fontWeight: 600,
        }}>
          {nonVues > 99 ? "99+" : nonVues}
        </span>
      )}
    </button>
  );
}

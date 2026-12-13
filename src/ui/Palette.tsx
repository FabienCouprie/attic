// ui/Palette.tsx — Catalogue des nœuds
//
// UN COMPOSANT SE POSE DE TROIS FAÇONS, et toutes passent par le même `ajouterNoeud` : le glisser,
// le double-clic et Entrée. Décisions de Fabien du 2026-12-12 (D1 à D5) : un clic simple ne pose rien,
// pour qu'on parcoure la palette sans semer de nœuds ; la liste est un arbre au sens de l'ARIA, avec
// un seul arrêt de Tab et les flèches à l'intérieur (`navigation-palette.ts`) ; le focus reste sur
// l'élément après la pose ; une zone d'annonce dit au lecteur d'écran ce qui a été posé.
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ToucheReact } from "react";

import { useI18n } from "../i18n";

import type { FicheUI } from "./registre-actif";
import { quitterLeChamp } from "./champ-de-saisie";
import { filtrerFiches } from "./recherche-palette";
import { grouperFiches } from "./ordre-palette";
import { nomFiche, resumeFiche } from "./libelles-fiche";
import { contenuInfobulle, type ContenuInfobulle, type Rectangle } from "./infobulle-fiche";
import { InfobulleFiche } from "./InfobulleFiche";
import { registreUI } from "./registre-actif";
import {
  cleComposant, cleFamille, cleUnivers, entreeDepuisLeChamp, gesteDeTouche, lignesVisibles,
} from "./navigation-palette";
import { demander } from "./boite-attic";
import "./palette.css";

// Le survol ouvre après un court délai : parcourir la liste à la souris ne doit pas
// faire clignoter un panneau à chaque entrée traversée. 120 ms se ressent comme
// immédiat, là où l'infobulle du système demandait près d'une seconde.
const DELAI_SURVOL_MS = 120;

/**
 * Le temps pendant lequel un défilement de la liste est celui qu'une flèche vient de provoquer.
 * `focus()` amène la ligne dans la vue, et ce défilement-là ne doit pas fermer l'infobulle que le
 * même focus ouvre : elle lit sa place à l'ouverture, après lui.
 */
const DEFILEMENT_DU_CLAVIER_MS = 300;

/** Le focus est-il venu du clavier ? Un clic de souris donne aussi le focus à une ligne. */
function focusAuClavier(el: HTMLElement): boolean {
  try { return el.matches(":focus-visible"); } catch { return false; }
}

const COULEURS: Record<string, string> = {
  Entrées: "#4c6ef5", Traitement: "#495057", Sorties: "#e8590c",
  Collections: "#2b8a3e", Visualisation: "#ae3ec9", "Méta-composants": "#c2255c",
  "Nouvelles fonctionnalités": "#1a73e8",
  Autres: "#fab005",
};

interface Props {
  plugins: FicheUI[];
  onSupprimerMeta?: (id: string) => void;
  ouverte?: boolean;
  onToggle?: () => void;
  /** Pose la fiche sans glisser, au double-clic ou à Entrée ; rend `false` si rien n'a été posé. */
  onPoser?: (ficheId: string) => boolean | void;
}

export function Palette({ plugins, onSupprimerMeta, ouverte = true, onToggle, onPoser }: Props) {
  const [q, setQ] = useState("");
  const { t, lang } = useI18n();

  function nomDef(def: FicheUI) { return nomFiche(def, lang); }

  const arbreRef = useRef<HTMLDivElement>(null);
  const champRef = useRef<HTMLInputElement>(null);
  /** L'instant de la dernière ligne atteinte au clavier. Voir `DEFILEMENT_DU_CLAVIER_MS`. */
  const dernierPasAuClavier = useRef(0);

  // ── Infobulle maison ──
  const [survol, setSurvol] = useState<{ contenu: ContenuInfobulle; cible: Rectangle } | null>(null);
  const minuterie = useRef<number | null>(null);

  const annulerOuverture = () => {
    if (minuterie.current !== null) { window.clearTimeout(minuterie.current); minuterie.current = null; }
  };
  const fermerInfobulle = () => { annulerOuverture(); setSurvol(null); };
  // LA PLACE SE LIT À L'OUVERTURE, et non au survol : une ligne atteinte au clavier vient d'être
  // amenée dans la vue, et sa place d'avant le défilement serait fausse. Une ligne retirée entre-temps
  // par la recherche n'ouvre rien.
  const ouvrirInfobulle = (def: FicheUI, el: HTMLElement) => {
    annulerOuverture();
    minuterie.current = window.setTimeout(() => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      const cible = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      setSurvol({
        contenu: contenuInfobulle(def, lang, {
          couleurFlux: (type) => registreUI().couleurFlux(type),
          formeFlux: (type) => registreUI().formeFlux(type),
          libelleType: (type) => {
            // Le libellé du registre est français ; le dictionnaire traduit ceux qu'il
            // connaît, et un type venu d'un plugin garde le sien plutôt que rien.
            const cle = `typeFlux.${type}`;
            const traduit = t(cle);
            return traduit === cle ? (registreUI().typeFlux(type)?.libelle ?? type) : traduit;
          },
        }),
        cible,
      });
    }, DELAI_SURVOL_MS);
  };

  // Le panneau est en position fixe : il suivrait mal un défilement ou un
  // redimensionnement, et resterait affiché pendant un glisser-déposer. On le ferme.
  useEffect(() => {
    const fermer = (e: Event) => {
      const parLaFleche = e.type === "scroll" && e.target === arbreRef.current
        && performance.now() - dernierPasAuClavier.current < DEFILEMENT_DU_CLAVIER_MS;
      if (!parLaFleche) fermerInfobulle();
    };
    window.addEventListener("scroll", fermer, true);
    window.addEventListener("resize", fermer);
    window.addEventListener("dragstart", fermer);
    return () => {
      window.removeEventListener("scroll", fermer, true);
      window.removeEventListener("resize", fermer);
      window.removeEventListener("dragstart", fermer);
      annulerOuverture();
    };
  }, []);

  const filtres = useMemo(
    () => filtrerFiches(plugins, q, (famille) => (lang === "en" ? t(`famille.${famille}`) : "")),
    [q, plugins, lang, t],
  );

  // L'ORDRE DES RUBRIQUES NE DÉPEND PAS DE CE QU'ON CHERCHE, et il le faisait : les univers étaient
  // rangés dans l'ordre où les fiches retenues se présentaient, si bien que les Entrées, premières
  // sans recherche, se retrouvaient au milieu dès qu'on tapait trois lettres. Le classement est
  // dans `ordre-palette.ts`, éprouvé par des tests, et l'ordre des univers vient du même endroit
  // que celui de COMPONENTS.md.
  const groupes = useMemo(
    () => grouperFiches(filtres, nomDef, (famille) => t(`famille.${famille}`)),
    [filtres, t],
  );

  // Au démarrage, la palette est REPLIÉE au niveau des univers (menu non déployé).
  // L'utilisateur déplie ce dont il a besoin ; une recherche ré-ouvre tout.
  const [replies, setReplies] = useState<Set<string>>(() => new Set(plugins.map((p) => p.univers)));

  function basculer(cle: string) {
    setReplies((prev) => {
      const n = new Set(prev);
      if (n.has(cle)) n.delete(cle);
      else n.add(cle);
      return n;
    });
  }
  // Un groupe est ouvert s'il n'est pas replié — mais une recherche déplie tout
  // pour que les résultats restent visibles.
  const ouvert = (cle: string) => !!q.trim() || !replies.has(cle);

  // ── L'arbre au clavier ──
  // UN SEUL ARRÊT DE TAB, la ligne active, ou la première quand l'active n'est plus visible : un
  // titre replié à la souris a pu l'emporter avec lui.
  const lignes = useMemo(() => lignesVisibles(groupes, ouvert), [groupes, replies, q]);
  const [active, setActive] = useState<string | null>(null);
  const tabulable = lignes.some((l) => l.cle === active) ? active : (lignes[0]?.cle ?? null);
  const arret = (cle: string) => (cle === tabulable ? 0 : -1);

  /** Porte le focus sur une ligne visible ; elle est rendue, puisqu'un geste ne vise que celles-là. */
  function focaliser(cle: string) {
    const el = [...(arbreRef.current?.querySelectorAll<HTMLElement>("[data-ligne]") ?? [])]
      .find((e) => e.dataset.ligne === cle);
    if (!el) return;
    setActive(cle);
    dernierPasAuClavier.current = performance.now();
    el.focus();
  }

  /** Une ligne reçoit le focus : elle devient l'arrêt de Tab, et un composant atteint au clavier montre son infobulle. */
  function surFocus(cle: string, el: HTMLElement, def?: FicheUI) {
    setActive(cle);
    if (def && focusAuClavier(el)) ouvrirInfobulle(def, el);
  }

  // CE QUE DIT LE LECTEUR D'ÉCRAN APRÈS UNE POSE. Sans cette zone, un nœud apparaît sur le canevas et
  // rien ne l'entend. Deux poses du même composant changent le texte d'une espace insécable : une zone
  // dont le texte ne change pas ne se relit pas.
  const [annonce, setAnnonce] = useState("");
  function poser(ficheId: string) {
    const def = plugins.find((p) => p.id === ficheId);
    if (!def || !onPoser || onPoser(ficheId) === false) return;
    const message = t("palette.pose").replace("{nom}", nomDef(def));
    setAnnonce((avant) => (avant === message ? message + String.fromCharCode(0xa0) : message));
  }

  function surToucheArbre(e: ToucheReact<HTMLDivElement>) {
    const ligne = (e.target as HTMLElement).closest<HTMLElement>("[data-ligne]");
    if (!ligne?.dataset.ligne || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const geste = gesteDeTouche(lignes, ligne.dataset.ligne, e.key);
    if (!geste) return;
    e.preventDefault();
    if ("aller" in geste) focaliser(geste.aller);
    else if ("basculer" in geste) basculer(geste.basculer);
    else if ("poser" in geste) poser(geste.poser);
    else champRef.current?.focus();
  }

  return (
    <div className={`palette ${ouverte ? "" : "palette--repliee"}`}>
      {ouverte ? (
        <>
          <div className="palette-titre">
            <span>{t("palette.titre")}</span>
            <button className="palette-toggle" title={t("palette.replier")} onClick={onToggle} aria-label={t("palette.replier")}>‹</button>
          </div>
          {/* ÉCHAP QUITTE LE CHAMP, et c'est la seule sortie au clavier qu'il y avait jamais eu.
              Tant que le focus y reste, les quatre raccourcis du canevas — copier, couper, coller,
              annuler — sont morts, parce qu'ils se détournent de tout champ de saisie : mesuré,
              Ctrl+V et Ctrl+Z ne changeaient RIEN. Le garde est juste, c'est la sortie qui
              manquait. Échap est traité ICI plutôt que globalement, parce que les menus, le
              renommage d'un méta et les éditeurs de code s'en servent déjà pour se fermer. */}
          {/* ↓ ENTRE DANS LA LISTE, sur le premier composant trouvé. Entrée n'y pose rien
              (décision D3) : poser le premier résultat pendant qu'on tape serait poser à l'aveugle. */}
          <input ref={champRef} className="palette-recherche" placeholder={t("palette.recherche")} value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") quitterLeChamp(e.currentTarget);
              const entree = e.key === "ArrowDown" ? entreeDepuisLeChamp(lignes) : null;
              if (entree) { e.preventDefault(); focaliser(entree); }
            }} />
          <div ref={arbreRef} className="palette-arbre" role="tree" aria-label={t("palette.titre")} onKeyDown={surToucheArbre}>
            {groupes.map((g, iu) => {
              const cleU = cleUnivers(g.univers);
              const nomU = t(`univers.${g.univers}`);
              return (
              <div key={g.univers} className="palette-univers">
                <div className="palette-univers-titre" style={{ borderLeftColor: COULEURS[g.univers] ?? "#999" }} onClick={() => basculer(g.univers)}
                  role="treeitem" aria-level={1} aria-posinset={iu + 1} aria-setsize={groupes.length}
                  aria-expanded={ouvert(g.univers)} aria-label={nomU}
                  data-ligne={cleU} tabIndex={arret(cleU)} onFocus={(e) => surFocus(cleU, e.currentTarget)}>
                  <span><span className="palette-chevron">{ouvert(g.univers) ? "▾" : "▸"}</span>{nomU}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {/* × ET 🗑 RESTENT À LA SOURIS (décision D5) : l'ARIA refuse un bouton dans une
                        ligne d'arbre, et ils n'étaient joignables au clavier qu'après un dépliage à
                        la souris. */}
                    {g.univers === "Méta-composants" && onSupprimerMeta && g.familles.reduce((n, f) => n + f.defs.length, 0) > 0 && (
                      <button className="palette-composant-suppr" title={t("palette.effacerToutMeta")} tabIndex={-1}
                        onClick={(e) => {
                          e.stopPropagation();
                          // Les métas montrés au clic, ceux dont la question parlait (D41-A : elle ne bloque plus la page).
                          const ids = g.familles.flatMap((fg) => fg.defs.map((def) => def.id));
                          void demander(t("palette.confirmEffacer")).then((oui) => { if (oui) for (const id of ids) onSupprimerMeta(id); });
                        }}>🗑</button>
                    )}
                    <span className="palette-compteur">{g.familles.reduce((n, f) => n + f.defs.length, 0)}</span>
                  </span>
                </div>
                {ouvert(g.univers) && g.familles.map((fg, iff) => {
                  const cle = `${g.univers}/${fg.famille}`;
                  const cleF = cleFamille(cle);
                  const nomF = t(`famille.${fg.famille}`);
                  return (
                    <div key={cle} className="palette-famille">
                      <div className="palette-famille-titre" onClick={() => basculer(cle)}
                        role="treeitem" aria-level={2} aria-posinset={iff + 1} aria-setsize={g.familles.length}
                        aria-expanded={ouvert(cle)} aria-label={nomF}
                        data-ligne={cleF} tabIndex={arret(cleF)} onFocus={(e) => surFocus(cleF, e.currentTarget)}>
                        <span><span className="palette-chevron">{ouvert(cle) ? "▾" : "▸"}</span>{nomF}</span>
                        <span className="palette-compteur">{fg.defs.length}</span>
                      </div>
                      {ouvert(cle) && fg.defs.map((def, ic) => {
                        const cleC = cleComposant(def.id);
                        return (
                        <div key={def.id} className="palette-composant" draggable style={{ cursor: "grab" }}
                          // GLISSER UN COMPOSANT REND LE FOCUS AU CANEVAS, et c'est la réparation du
                          // parcours réel : on clique le champ de recherche, on tape, on glisse — et
                          // un glisser ne retire pas le focus d'un champ. L'utilisateur venait donc
                          // de poser un nœud, et Ctrl+Z ne l'annulait pas. C'est exactement l'instant
                          // où il cesse de taper et recommence à manipuler des nœuds.
                          onDragStart={(e) => { quitterLeChamp(); e.dataTransfer.setData("application/attic-fiche-id", def.id); e.dataTransfer.effectAllowed = "move"; }}
                          // UN CLIC SIMPLE NE POSE RIEN, il donne le focus (décision D1) : on parcourt
                          // la palette sans semer de nœuds. Le double-clic pose, comme il ouvre un méta
                          // sur le canevas.
                          onDoubleClick={() => poser(def.id)}
                          role="treeitem" aria-level={3} aria-posinset={ic + 1} aria-setsize={fg.defs.length}
                          data-ligne={cleC} data-fiche={def.id} tabIndex={arret(cleC)}
                          onFocus={(e) => surFocus(cleC, e.currentTarget, def)} onBlur={fermerInfobulle}
                          // `title` est parti : l'infobulle du système doublait celle-ci, une seconde
                          // plus tard. Le lecteur d'écran lit le nom, puis le résumé en description
                          // (décision D4) : le nom seul se parcourt plus vite à l'oreille.
                          aria-label={nomDef(def)} aria-description={resumeFiche(def, lang)}
                          onMouseEnter={(e) => ouvrirInfobulle(def, e.currentTarget)}
                          onMouseLeave={fermerInfobulle}
                        >
                          <span className="palette-composant-puce" style={{ background: COULEURS[g.univers] ?? "#999" }} />
                          <span className="palette-composant-nom">{nomDef(def)}</span>
                          {g.univers === "Méta-composants" && onSupprimerMeta && (
                            <button className="palette-composant-suppr" title={t("palette.supprimerMeta")} tabIndex={-1}
                              onClick={(e) => { e.stopPropagation(); onSupprimerMeta(def.id); }}>×</button>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              );
            })}
          </div>
          <div className="palette-annonce" role="status">{annonce}</div>
        </>
      ) : (
        <button className="palette-toggle palette-toggle--repliee" title={t("palette.deplier")} onClick={onToggle} aria-label={t("palette.deplier")}>›</button>
      )}
      {survol && <InfobulleFiche contenu={survol.contenu} cible={survol.cible} />}
    </div>
  );
}

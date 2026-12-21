// ui/BoutonModeles.tsx — L'icône qui récupère les modèles IA, à la demande.
//
// POURQUOI UNE ICÔNE, ET NON UN TÉLÉCHARGEMENT AU PREMIER USAGE. L'installeur ne contient aucun
// modèle ONNX. Les récupérer quand un nœud en a besoin ferait attendre au pire moment — au milieu
// d'un travail, sans l'avoir demandé, peut-être sans réseau. Ici c'est l'utilisateur qui décide
// quand, et il voit ce que ça pèse avant de commencer.
//
// LE PANNEAU MONTRE L'INVENTAIRE ENTIER, et non plus seulement ce qui manque : chaque modèle y a
// sa ligne, sa marque d'état et son poids. C'est le seul endroit de l'application où l'on peut
// répondre à « ce modèle est-il là ? », et c'est de là qu'on reprend un modèle abîmé — tronqué par
// un disque plein ou par un antivirus — au lieu de réinstaller. Le fichier retéléchargé va dans le
// dossier de l'utilisateur, que le résolveur regarde AVANT les ressources livrées.
//
// Tout ce qui se décide — quelle pastille, quelle infobulle, ce qu'un clic déclenche — vit dans
// `etat-modeles.ts` et s'y éprouve : sur un poste qui a déjà tous les modèles, cinq des six états
// ne s'affichent jamais.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { traduire } from "../i18n";
import { apparenceModeles, aPrendre, sansAdresse, inventaireAffiche, formaterOctets, type EtatLigne, type EtatModeles, type LigneModele, type ProgressionModeles } from "./etat-modeles";
import { langueCourante } from "../i18n";
import { messageDuRejet } from "./rejets-non-tenus";
import type { PlaceManquante } from "../../types/canaux-des-modeles";
import { AncienDossierDesModeles } from "./AncienDossierDesModeles";

const COULEURS: Record<string, string | undefined> = {
  complet: "#2a9d8f",
  manquants: "#e9a13b",
  telechargement: "#4c6ef5",
  extraction: "#4c6ef5",
  deplacement: "#4c6ef5",
  erreur: "#e44",
};

// La marque qui tient lieu d'état, en tête de ligne : une colonne qu'on parcourt du regard.
// Elle n'est jamais seule à le dire — l'infobulle de la ligne le dit en mots, et c'est elle que
// l'étiquette accessible reprend.
const MARQUES: Record<EtatLigne, string> = { "a-prendre": "↓", muet: "—", present: "✓" };
const INFOBULLES: Record<EtatLigne, string> = {
  "a-prendre": "modeles.prendre", muet: "modeles.sansAdresseUn", present: "modeles.reprendre",
};

export function BoutonModeles({ etiquette }: { etiquette: string }) {
  const [etat, setEtat] = useState<EtatModeles | null>(null);
  const [progression, setProgression] = useState<ProgressionModeles | null>(null);
  const [panneau, setPanneau] = useState(false);
  const enVol = useRef(false);
  const ancre = useRef<HTMLSpanElement | null>(null);
  const boite = useRef<HTMLDivElement | null>(null);
  const [ancrage, setAncrage] = useState<"droite" | "gauche">("droite");

  // DE QUEL CÔTÉ LE PANNEAU TOMBE, mesuré à l'ouverture et non décidé une fois pour toutes.
  //
  // CE QUI A ÉTÉ VU DANS L'APPLICATION : le panneau s'ancrait sur le bord DROIT de l'icône. Dans
  // une fenêtre large, la barre tient sur une ligne et l'icône est à droite : il tombait bien.
  // Dans une fenêtre de 900 px, la barre passe à deux lignes et l'icône revient à gauche, à 78 px
  // du bord — le panneau partait alors à −186 px, et les noms des modèles étaient hors de l'écran,
  // seuls les poids restant lisibles. Trois lignes le cachaient à peine ; vingt le rendent évident.
  //
  // La mesure part du conteneur et de la largeur du panneau, jamais de sa position courante : un
  // calcul fondé sur celle-ci oscillerait d'un bord à l'autre.
  useLayoutEffect(() => {
    if (!panneau || !ancre.current || !boite.current) return;
    const bord = ancre.current.getBoundingClientRect().right;
    setAncrage(bord - boite.current.offsetWidth < 8 ? "gauche" : "droite");
  }, [panneau]);

  const rafraichir = useCallback(async () => {
    const api = window.api;
    if (!api?.modelesEtat) return;
    try { setEtat(await api.modelesEtat()); } catch { /* le processus principal n'est pas là */ }
  }, []);

  useEffect(() => {
    rafraichir();
    const api = window.api;
    // `modelesProgression` rend de quoi se désabonner : sans cela, chaque montage laisserait un
    // écouteur de plus, et la barre est remontée à chaque changement de langue ou de thème.
    const stop = api?.modelesProgression?.((e: ProgressionModeles) => {
      setProgression(e);
      if (e.phase === "fini" || e.phase === "annule" || e.phase === "erreur") {
        enVol.current = false;
        // L'inventaire est relu APRÈS la fin : c'est lui qui fait foi, pas le compte-rendu.
        rafraichir();
        if (e.phase !== "erreur") setProgression(null);
      }
    });
    return () => { stop?.(); };
  }, [rafraichir]);

  const apparence = apparenceModeles(etat, progression);

  // UN CLIC N'ENGAGE PLUS 1,9 Go D'UN COUP. Deux modèles pèsent à eux seuls 1,3 Go : le bouton
  // ouvre donc la liste de ce qui manque, avec le poids de chacun, et l'on prend ce qu'on veut —
  // un modèle, ou tout. Pendant un téléchargement, le bouton redevient ce qu'il était : un clic
  // l'interrompt.
  const lancer = useCallback(async (geste: "telecharger" | "deplacer", ids?: string[]) => {
    const api = window.api;
    if (!api || enVol.current) return;
    enVol.current = true;
    setPanneau(false);
    setProgression(null);
    // UN PONT QUI LÈVE NE LAISSE PLUS LE BOUTON MORT (D29-C, 2026-12-13) : `enVol` restait levé, et
    // tout clic suivant était ignoré jusqu'au rechargement. L'erreur se dit comme un échec rendu.
    let res: { ok?: boolean; annule?: boolean; erreur?: string; place?: PlaceManquante } | undefined;
    try {
      res = await (geste === "deplacer" ? api.modelesDeplacer?.() : api.modelesTelecharger?.(ids));
    } catch (e) {
      res = { ok: false, erreur: messageDuRejet(e) };
    } finally {
      enVol.current = false;
    }
    if (res && !res.ok && !res.annule) {
      setProgression({ phase: "erreur", erreur: res.erreur, ...(geste === "deplacer" ? { deplacement: { place: res.place } } : {}) });
    }
    await rafraichir();
  }, [rafraichir]);
  const telecharger = useCallback((ids?: string[]) => lancer("telecharger", ids), [lancer]);

  const cliquer = async () => {
    const api = window.api;
    if (!apparence.actionnable || !api) return;
    // LE CLIC N'INTERROMPT PLUS, ET C'EST UN RENVERSEMENT. Il le faisait, et le bouton le disait ;
    // mais on clique dessus pour VOIR où ça en est, et l'interruption partait alors sans rien
    // demander — sur un modèle de 1,7 Go, le geste coûtait cher. Relevé par Fabien. Le panneau
    // s'ouvre donc dans tous les cas, et l'arrêt y est un bouton nommé.
    if (enVol.current && !apparence.enCours) return;
    // Le panneau s'ouvre dans tous les cas : il montre désormais l'inventaire entier, et il a donc
    // quelque chose à dire même quand il n'y a rien à prendre.
    setPanneau((v) => !v);
  };

  const infobulle = `${etiquette} — ${traduire(apparence.cle, ...apparence.vars)}`;
  const couleur = COULEURS[apparence.variante];

  const anglais = langueCourante() === "en";
  const liste = aPrendre(etat, anglais);
  const muets = sansAdresse(etat, anglais);
  const tout = inventaireAffiche(etat, anglais);

  return (
    <span ref={ancre} style={{ position: "relative", display: "inline-flex" }}>
    <button
      className="attic-btn-icon"
      title={infobulle}
      aria-label={infobulle}
      onClick={cliquer}
      disabled={!apparence.actionnable}
      style={{ position: "relative", width: 28, height: 28, color: couleur }}
    >
      {/* Une puce — le modèle — avec une flèche qui descend dedans : ce qu'on va chercher. */}
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
        <path d="M6.5 1v2.5M9.5 1v2.5M6.5 12.5V15M9.5 12.5V15M1 6.5h2.5M1 9.5h2.5M12.5 6.5H15M12.5 9.5H15" />
        {apparence.variante === "complet"
          ? <path d="M6 8l1.5 1.5L10.5 6.5" />
          : <path d="M8 5.5v4M6.5 8l1.5 1.5L9.5 8" />}
      </svg>
      {apparence.badge && (
        <span
          aria-hidden="true"
          style={{
            position: "absolute", right: -2, bottom: -2,
            fontSize: apparence.badge.length > 2 ? 8 : 9, lineHeight: "10px",
            padding: "0 2px", borderRadius: 4,
            background: couleur ?? "var(--text-muted)", color: "#fff",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {apparence.badge}
        </span>
      )}
    </button>
    {panneau && (
      <div
        ref={boite}
        className="attic-modeles-panneau"
        style={ancrage === "gauche" ? { left: 0, right: "auto" } : { left: "auto", right: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {etat?.ancien && !apparence.enCours && (
          <AncienDossierDesModeles
            ancien={etat.ancien}
            echec={progression?.phase === "erreur" && progression.deplacement ? traduire(apparence.cle, ...apparence.vars) : null}
            deplacer={() => { void lancer("deplacer"); }}
          />
        )}
        {apparence.enCours ? (
          // L'ARRÊT EST UN GESTE NOMMÉ, et il ne vit que pendant un téléchargement. Il remplace le
          // bouton « tout prendre », qui n'aurait rien à proposer tant que le précédent tourne.
          <button
            className="attic-modeles-tout"
            // LA COULEUR EST POSÉE ICI ET NON DANS LA FEUILLE DE STYLE, et c'est la norme de taille
            // qui l'a décidé : `atelier.css` est en dette, elle ne grossit plus. Ce qu'on ajoute à
            // un fichier trop gros va ailleurs, et une règle d'une ligne pour un seul bouton n'a
            // pas besoin d'une classe.
            style={{ color: COULEURS.erreur }}
            onClick={() => { void window.api?.modelesAnnuler?.(); }}
          >
            {traduire(apparence.variante === "deplacement" ? "modeles.deplacement.interrompre" : "modeles.interrompre")}
          </button>
        ) : liste.length > 0 ? (
          <button className="attic-modeles-tout" onClick={() => telecharger()}>
            {traduire("modeles.tout", liste.length, formaterOctets(liste.reduce((s, m) => s + m.octets, 0)))}
          </button>
        ) : (
          // LE COMPTE EST CELUI DES PRÉSENTS, et non le total : avec un modèle sans source
          // publiée, rien n'est à prendre et pourtant tout n'est pas là.
          <div className="attic-modeles-vide">
            {traduire("modeles.rienAPrendre", tout.filter((m) => m.ligne === "present").length)}
          </div>
        )}
        {tout.map((m: LigneModele) => {
          // Un modèle sans adresse n'a pas de bouton à offrir : rien n'irait le chercher. Les
          // autres en ont un, y compris les présents — c'est par là qu'on reprend un fichier
          // abîmé, le seul geste qui rendait l'installation entière nécessaire jusqu'ici.
          const mot = traduire(m.partiel ? "modeles.partiel" : INFOBULLES[m.ligne], m.nom);
          const contenu = (
            <>
              <span className="attic-modeles-marque" aria-hidden="true">{MARQUES[m.ligne]}</span>
              <span className="attic-modeles-nom">{m.nom}</span>
              <span className="attic-modeles-poids">{formaterOctets(m.octets)}</span>
            </>
          );
          return m.ligne === "muet" ? (
            <div key={m.id} className="attic-modeles-ligne attic-modeles-ligne-inerte" title={mot} aria-label={mot}>
              {contenu}
            </div>
          ) : (
            <button
              key={m.id}
              className={`attic-modeles-ligne${m.ligne === "present" ? " attic-modeles-ligne-presente" : ""}`}
              onClick={() => telecharger([m.id])}
              title={mot}
              aria-label={mot}
            >
              {contenu}
            </button>
          );
        })}
        {muets.length > 0 && (
          <div className="attic-modeles-vide">{traduire("modeles.sansAdresse", muets.length)}</div>
        )}
      </div>
    )}
    </span>
  );
}

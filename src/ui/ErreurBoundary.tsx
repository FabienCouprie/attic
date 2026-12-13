// ui/ErreurBoundary.tsx — Attrape les erreurs React pour éviter l'écran blanc
//
// LA FRONTIÈRE GLOBALE, EN DERNIER RECOURS (D12-A, décision de Fabien du 2026-12-12). Elle est posée
// dans `main.tsx` autour de l'application entière, et ne reçoit que ce qui lève hors de toute
// frontière locale (`ui/FrontiereLocale.tsx`) : le rendu d'`Atelier` lui-même, qui tient le graphe.
//
// « RÉESSAYER » RECHARGE LA PAGE (D10-A, même jour). Il remontait l'application, et c'était une perte :
// au remontage, `useEnCours` relit `demarrage().encours`, que `ui/fenetre.ts` ne lit qu'une fois par
// chargement de page. Mesuré dans l'application : un geste fait, puis l'atelier tombé, « Réessayer »
// remettait le graphe tel qu'au chargement, et le journal de session réécrivait l'en-cours avec lui.
// Un rechargement relit l'en-cours courant, mesuré lui aussi : le graphe revient, moins au plus les
// gestes des 1,5 dernières secondes ; les résultats calculés sont perdus, comme au remontage.
//
// ELLE SE DIT AU JOURNAL (D11-B) : sa ligne de la console porte la marque de `ui/marque-frontiere.ts`.
//
// QUAND LA CHUTE REVIENT APRÈS UN RECHARGEMENT, ELLE OFFRE D'OUVRIR SANS LE GRAPHE EN COURS (D3-C,
// 2026-12-13) : un graphe qui fait lever le rendu d'`Atelier` retombait à chaque « Réessayer ». Elle
// retient sa chute pour la page suivante, et met le graphe de côté dans un fichier avant de recharger :
// voir `ui/sans-le-graphe.ts`.
//
// TANT QU'ELLE MONTRE SON ÉCRAN, C'EST ELLE QUI RÉPOND À LA FERMETURE, ET ELLE N'ÉCRIT PAS LE PROJET
// (D4-B, 2026-12-13). L'écoute de la sauvegarde automatique part avec l'atelier ; elle restait, et
// réécrivait le projet avec le graphe d'un rendu d'avant la chute : 7 nœuds devenus 0, mesuré dans
// l'application. Les prises en cours, qui vivent hors de l'atelier, s'arrêtent et s'écrivent d'abord,
// comme à toute fermeture (D21-C) ; sans prise, la réponse part aussitôt. Voir
// `hooks/useSauvegardeAutomatique.ts`.
//
// UNE PRISE QUI TOURNE SOUS LA CHUTE SE DIT, ET NE S'ARRÊTE QU'À LA DEMANDE OU AU DÉPART DE LA PAGE
// (D46-A, D39-A, D40-A, 2026-12-13). Mesuré le même jour : la prise continuait sous cet écran, micro
// ouvert, sans un mot ; « Réessayer » rechargeait sans l'arrêter, et elle revenait coupée de sa
// dernière seconde ; « Ouvrir sans le graphe en cours » la laissait rattachée à rien. L'écran la dit
// et offre de l'arrêter (`ui/prises-sous-la-chute.tsx`) ; « Réessayer » l'arrête et l'écrit avant de
// recharger, comme « Recharger la fenêtre » (D36-A) ; la mise de côté l'arrête d'abord, et le fichier
// la porte sur son nœud (`ui/sans-le-graphe.ts`).
import { Component, type ErrorInfo, type ReactNode } from "react";
// `traduire` et non le crochet : une classe n'en a pas, et cet écran remplace l'application entière.
import { traduire } from "../i18n";
import { arreterLesCaptures } from "./captures-en-cours";
import { BORNE_DES_CAPTURES_MS } from "./hooks/useSauvegardeAutomatique";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { PrisesSousLaChute } from "./prises-sous-la-chute";
import { chuteAvantCeChargement, mettreDeCoteLeGrapheEnCours, noterLaChute, type IssueMiseDeCote } from "./sans-le-graphe";
import "./frontieres.css";

/** Ce que le préchargement offre pour la fermeture : `electron/preload.cjs`. */
interface PontFermeture {
  fermetureDemandeSauvegarde?: (rappel: () => Promise<void>) => unknown;
  fermeturePrete?: () => void;
}

interface Props {
  children: ReactNode;
  /** Ce que fait « Réessayer » ; les cas y mettent un espion, l'application recharge la page. */
  recharger?: () => void;
  /** La page d'avant est-elle tombée ? Les cas le disent ; l'application le relève. */
  chuteAvant?: boolean;
  /** Ce que fait « Ouvrir sans le graphe en cours » avant de recharger ; les cas y mettent un espion. */
  mettreDeCote?: () => Promise<IssueMiseDeCote>;
}
interface State { erreur: Error | null; occupee: boolean; echec: string | null }

const rechargerLaPage = () => location.reload();

export class ErreurBoundary extends Component<Props, State> {
  state: State = { erreur: null, occupee: false, echec: null };
  /** Relevé au montage, avant toute chute de cette page : c'est elle qui pose la marque suivante. */
  private readonly chuteAvant: boolean;

  constructor(props: Props) {
    super(props);
    this.chuteAvant = props.chuteAvant ?? chuteAvantCeChargement();
  }

  static getDerivedStateFromError(e: Error) { return { erreur: e }; }

  componentDidCatch(e: unknown, info: ErrorInfo) {
    console.error(`${MARQUE_FRONTIERE} ${traduire("frontiere.application")}`, e, info.componentStack);
    noterLaChute();
    this.repondreALaFermeture();
  }

  componentWillUnmount() {
    this.retirerReponseFermeture?.();
    this.retirerReponseFermeture = null;
  }

  /** De quoi retirer la réponse à la fermeture, posée à la chute ; `null` avant elle. */
  private retirerReponseFermeture: (() => void) | null = null;

  /** Le processus principal demande la sauvegarde et attend : les prises s'arrêtent, rien d'autre ne s'écrit. */
  private repondreALaFermeture() {
    const api = (window as unknown as { api?: PontFermeture }).api;
    if (this.retirerReponseFermeture || !api?.fermetureDemandeSauvegarde) return;
    const retirer = api.fermetureDemandeSauvegarde(async () => {
      try {
        await arreterLesCaptures(BORNE_DES_CAPTURES_MS);
      } finally {
        api.fermeturePrete?.();
      }
    });
    this.retirerReponseFermeture = typeof retirer === "function" ? (retirer as () => void) : () => {};
  }

  private recharger = () => (this.props.recharger ?? rechargerLaPage)();

  /** « Réessayer » : les prises s'arrêtent et s'écrivent, puis la page recharge (D39-A). */
  private reessayer = async () => {
    await arreterLesCaptures(BORNE_DES_CAPTURES_MS);
    this.recharger();
  };

  /**
   * Les prises s'arrêtent et s'écrivent (D40-A), le graphe part dans un fichier qui les porte, puis la
   * page recharge sur un canevas vide ; un dialogue fermé ne recharge pas.
   */
  private ouvrirSansLeGraphe = async () => {
    this.setState({ occupee: true, echec: null });
    try {
      await arreterLesCaptures(BORNE_DES_CAPTURES_MS);
      const r = await (this.props.mettreDeCote ?? mettreDeCoteLeGrapheEnCours)();
      if (r.issue === "abandon") { this.setState({ occupee: false }); return; }
      this.recharger();
    } catch (e) {
      this.setState({ occupee: false, echec: e instanceof Error ? e.message : String(e) });
    }
  };

  render() {
    if (this.state.erreur) {
      // AUX COULEURS DU THÈME, LA PILE REPLIÉE SOUS « DÉTAILS » (D44-A, 2026-12-13) : un écran noir en
      // monospace rouge, la pile entière dépliée. Le texte est le même ; voir `frontieres.css`. Les
      // prises qui tournent se disent sous le message (D46-A).
      return (
        <div className="attic-chute">
          <div className="attic-chute-carte">
            <h2>{traduire("erreurInterface.titre")}</h2>
            <pre className="attic-chute-message">{this.state.erreur.message}</pre>
            <PrisesSousLaChute />
            {this.state.erreur.stack && (
              <details>
                <summary>{traduire("frontiere.details")}</summary>
                <pre>{this.state.erreur.stack}</pre>
              </details>
            )}
            {this.chuteAvant && <p className="attic-chute-aide">{traduire("erreurInterface.sansLeGrapheAide")}</p>}
            {this.state.echec && <p role="alert" className="attic-chute-echec">{traduire("erreurInterface.sansLeGrapheEchec", this.state.echec)}</p>}
            <div className="attic-chute-boutons">
              <button type="button" className="attic-chute-principal" onClick={() => void this.reessayer()}>{traduire("erreurInterface.reessayer")}</button>
              {this.chuteAvant && (
                <button type="button" onClick={this.ouvrirSansLeGraphe} disabled={this.state.occupee}>
                  {traduire("erreurInterface.sansLeGraphe")}
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

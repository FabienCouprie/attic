// ui/FrontiereLocale.tsx — Une frontière d'erreur posée autour d'UN morceau de l'affichage.
//
// POURQUOI CE MODULE. L'application n'avait qu'une frontière d'erreur, `ui/ErreurBoundary.tsx`, posée
// dans `main.tsx` autour de l'application entière. Une vue de nœud qui levait pendant son rendu, un
// panneau, un câble : n'importe lequel remplaçait TOUT l'écran par le texte de l'erreur, et le bouton
// « Réessayer » remontait l'atelier depuis rien, c'est-à-dire sans le graphe qu'on avait sous les yeux,
// sauf ce que la reprise de séance en avait gardé. Relevé par la revue du 2026-12-06.
//
// CE QUE FAIT CELLE-CI. Elle se pose autour d'un morceau et ne remplace que lui : une vue dans son
// nœud, un nœud sur le canevas, un panneau dans la grille. Le reste reste monté, donc le graphe, son
// état et la barre qui sert à l'enregistrer. La frontière globale reste où elle est, en dernier
// recours, pour ce qui lève hors de tout morceau gardé.
//
// ELLE SE RELÈVE DE DEUX FAÇONS : par son bouton, et seule quand `reprise` change. Une vue qui lève
// sur le résultat d'un run retente donc au run suivant sans qu'on le lui demande, et un inspecteur
// tombé sur un nœud se relève quand on en sélectionne un autre. Ce qui se ferme, un menu, reçoit en
// plus de quoi se fermer une fois tombé (`fermer`).
//
// CE QU'ELLE NE VOIT PAS D'ELLE-MÊME, comme toute frontière de React : ce qui lève dans un gestionnaire
// d'événement, dans une promesse ou dans un minuteur. Les gestes tenus par `ui/gestes-tenus.ts`
// (l'inspecteur, les nœuds et leurs vues, le canevas) lui rendent pourtant ce qui lève dans leurs
// gestionnaires et leurs mises à jour, relancé dans un rendu et marqué `ChuteDeGeste`. Elle dit alors
// le geste, et non l'affichage (D25-A) : « Ce geste n'a pas pu se faire. », la ligne « Le changement qui
// a échoué n'a pas été appliqué. » quand c'est une mise à jour qui a levé, et « Revenir » au lieu de
// « Réessayer », qui ne refaisait pas le geste. Une promesse et un minuteur ne passent toujours pas ici.
import { Component, type ComponentType, type CSSProperties, type ErrorInfo, type FunctionComponent, type ReactNode } from "react";
// `traduire` et non le crochet : une classe n'en a pas.
import { traduire } from "../i18n";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { ChuteDeGeste, titreDeChute } from "./gestes-tenus";

/** La place que prend le repli : dans un nœud, à la place d'un nœud, à la place d'un panneau. */
export type FormeDeRepli = "vue" | "noeud" | "panneau";

export interface PropsFrontiere {
  /** La clé de traduction de la ligne qui nomme ce qui a levé. */
  lieu: string;
  forme: FormeDeRepli;
  /** Quand cette valeur change, la frontière se relève seule et retente le rendu. */
  reprise?: unknown;
  /** Le placement du repli, quand le morceau gardé en avait un dans la grille. */
  style?: CSSProperties;
  /**
   * Ce qui ferme le morceau gardé, s'il se ferme : le repli gagne alors un bouton « Fermer ». Un menu
   * écoute lui-même le clic ailleurs et Échap, donc un menu tombé ne se fermerait plus jamais.
   */
  fermer?: () => void;
  /** Un repli propre, pour ce qui ne peut pas montrer un cadre de texte : un câble est du SVG. */
  repli?: (erreur: Error, reessayer: () => void) => ReactNode;
  children?: ReactNode;
}

interface Etat {
  erreur: Error | null;
  /** La valeur de `reprise` au dernier rendu : c'est son changement qui relève, et une fois. */
  reprise: unknown;
}

const enErreur = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

const CADRE: CSSProperties = {
  boxSizing: "border-box", border: "1px solid #e44", borderRadius: 4, overflow: "auto",
  background: "var(--bg-surface, #1b1b1b)", color: "var(--text-primary, #ddd)", lineHeight: 1.35,
};
const PAR_FORME: Record<FormeDeRepli, CSSProperties> = {
  vue: { margin: "4px 8px", padding: "6px 8px", fontSize: 11 },
  noeud: { width: "100%", height: "100%", minWidth: 180, padding: "8px 10px", fontSize: 11 },
  panneau: { minWidth: 0, padding: 12, fontSize: 12 },
};
const MESSAGE: CSSProperties = {
  margin: "4px 0", whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "monospace", color: "#e44",
};
const BOUTON: CSSProperties = {
  marginTop: 2, padding: "3px 10px", fontSize: "inherit", cursor: "pointer",
  border: "1px solid #e44", borderRadius: 4, background: "transparent", color: "#e44",
};

export class FrontiereLocale extends Component<PropsFrontiere, Etat> {
  state: Etat = { erreur: null, reprise: undefined };

  static getDerivedStateFromError(e: unknown): Partial<Etat> { return { erreur: enErreur(e) }; }

  /**
   * UNE VALEUR NEUVE DE `reprise` VAUT UNE TENTATIVE, ET UNE SEULE. Elle est lue ici, avant le rendu,
   * et non après coup dans `componentDidUpdate` : une valeur qui change dans le rendu même où le
   * morceau lève y était vue « changée, et en erreur », et le rendu retenté une seconde fois pour
   * rien, avec une seconde ligne dans la console. Mesuré dans l'application sur le menu contextuel
   * et sur l'inspecteur : deux lignes pour une seule chute.
   */
  static getDerivedStateFromProps(props: PropsFrontiere, etat: Etat): Partial<Etat> | null {
    return Object.is(props.reprise, etat.reprise) ? null : { erreur: null, reprise: props.reprise };
  }

  /**
   * L'endroit est dit dans la console avec l'erreur : le repli n'en montre que le message. La marque
   * en tête fait de cette ligne une erreur du journal d'Attic (D11-B, `ui/marque-frontiere.ts`). Le
   * titre est celui du repli : le geste pour une chute de geste, et la pile des composants dit où.
   */
  componentDidCatch(e: unknown, info: ErrorInfo) {
    console.error(`${MARQUE_FRONTIERE} ${titreDeChute(e, this.props.lieu)}`, e, info.componentStack);
  }

  reessayer = () => this.setState({ erreur: null });

  render() {
    const { erreur } = this.state;
    if (!erreur) return this.props.children;
    if (this.props.repli) return this.props.repli(erreur, this.reessayer);
    const { forme, lieu, style, fermer } = this.props;
    const geste = erreur instanceof ChuteDeGeste;
    return (
      <div className={`attic-frontiere attic-frontiere-${forme}`} role="alert" style={{ ...CADRE, ...PAR_FORME[forme], ...style }}>
        <strong>{titreDeChute(erreur, lieu)}</strong>
        <pre style={MESSAGE}>{erreur.message}</pre>
        {geste && erreur.nonAppliquee && <div>{traduire("frontiere.nonAppliquee")}</div>}
        {forme !== "vue" && <div>{traduire("frontiere.reste")}</div>}
        {/* `nodrag`, et le pointeur retenu : dans un nœud, sans cela, presser le bouton le déplace.
            Après un geste, le bouton ne retente rien : il rend le morceau tel qu'il était. */}
        <button className="nodrag" style={BOUTON} onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); this.reessayer(); }}>{traduire(geste ? "frontiere.revenir" : "erreurInterface.reessayer")}</button>
        {fermer && <button className="nodrag" style={{ ...BOUTON, marginLeft: 6 }} onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); fermer(); }}>{traduire("frontiere.fermer")}</button>}
      </div>
    );
  }
}

/** La marque d'un composant passé par `garder`. Un garde du dépôt lit celle-ci, et non un nom. */
const MARQUE = Symbol.for("attic.frontiere-locale");

export interface OptionsDeGarde<P> {
  lieu: string;
  forme: FormeDeRepli;
  /** Ce qui, dans les propriétés du composant, vaut une nouvelle chance quand il change. */
  reprise?: (props: P) => unknown;
  repli?: (props: P, erreur: Error, reessayer: () => void) => ReactNode;
}

/**
 * Ce que rend un composant gardé. AU NIVEAU DU MODULE, et non dans le corps de `garder` : un
 * composant déclaré dans le corps d'une fonction est refusé par `ui/composants-imbriques.test.ts`.
 * Ce qu'il aurait pris de la fermeture lui est passé.
 */
function rendreGarde<P extends object>(Composant: ComponentType<P>, options: OptionsDeGarde<P>, props: P) {
  const { lieu, forme, reprise, repli } = options;
  return (
    <FrontiereLocale lieu={lieu} forme={forme} reprise={reprise?.(props)}
      repli={repli && ((erreur, reessayer) => repli(props, erreur, reessayer))}>
      <Composant {...props} />
    </FrontiereLocale>
  );
}

/**
 * Le même composant, derrière sa frontière.
 *
 * POUR LES TABLES QUE REACT FLOW REÇOIT, où l'on donne un composant et non un élément : un type de
 * nœud, un type d'arête. Le type rendu est construit une fois par appel : `garder` s'appelle donc au
 * niveau d'un module, jamais dans un rendu, où il ferait remonter tous les nœuds à chaque passage.
 */
export function garder<P extends object>(Composant: ComponentType<P>, options: OptionsDeGarde<P>): FunctionComponent<P> {
  const garde: FunctionComponent<P> = (props) => rendreGarde(Composant, options, props);
  garde.displayName = `Garde(${Composant.displayName || Composant.name || "anonyme"})`;
  return Object.assign(garde, { [MARQUE]: true });
}

/** Ce composant est-il passé par `garder` ? */
export const estGarde = (composant: unknown): boolean =>
  typeof composant === "function" && (composant as unknown as Record<symbol, unknown>)[MARQUE] === true;

// ui/etat-modeles.ts — Ce que l'icône des modèles montre, et ce qu'un clic y fait.
//
// POURQUOI CETTE LOGIQUE VIT HORS DU COMPOSANT. Un bouton qui change d'apparence selon six états —
// on ne sait pas encore, tout est là, il manque des modèles, ça télécharge, ça extrait, ça a
// échoué — est exactement le genre d'endroit où l'on se trompe sans le voir : sur un poste de
// développement qui a déjà tous les modèles, cinq des six états ne s'affichent JAMAIS. Ils se
// découvrent chez quelqu'un qui installe la version allégée.
//
// Le composant ne fait donc que dessiner ce que cette fonction décide, et la décision s'éprouve.
//
// LE TEXTE N'EST PAS TRADUIT ICI : la fonction rend une CLÉ et ses variables. Les clés littérales
// sont vérifiées par `i18n.test.ts`, qui exige que toute clé citée dans le code existe dans le
// dictionnaire — une clé oubliée en anglais se voit donc à la compilation des tests, et non à
// l'écran d'un anglophone.
import type { AncienDossier, PlaceManquante } from "../../types/canaux-des-modeles";

/** Un modèle, tel que l'inventaire du processus principal le décrit. */
export interface ModeleEtat {
  id: string;
  nom: string;
  nomEn?: string;
  octets: number;
  complet: boolean;
  /** Présent à moitié : il se reprend en entier. */
  partiel: boolean;
  telechargeable: boolean;
  noeuds?: string[];
}

/** L'inventaire tel que le processus principal le rend. */
export interface EtatModeles {
  complets: number;
  total: number;
  octetsAPrendre: number;
  manquants: string[];
  sansAdresse: string[];
  modeles?: ModeleEtat[];
  /** Ce qui est resté hors du dossier choisi, et que « Déplacer » y amène. */
  ancien?: AncienDossier | null;
}

/**
 * Ce que le panneau propose de prendre, du plus lourd au plus léger.
 *
 * POURQUOI DU PLUS LOURD. Deux modèles pèsent à eux seuls 1,3 Go sur les 1,9 que l'inventaire peut
 * proposer : c'est ce que quelqu'un veut voir en premier pour décider s'il le prend maintenant, et
 * non une liste alphabétique où le poids se découvre en cours de téléchargement.
 */
export function aPrendre(etat: EtatModeles | null, anglais = false): ModeleEtat[] {
  const modeles = etat?.modeles ?? [];
  return modeles
    .filter((m) => !m.complet && m.telechargeable)
    .map((m) => ({ ...m, nom: (anglais && m.nomEn) || m.nom }))
    .sort((a, b) => b.octets - a.octets);
}

/** Ce qu'on ne peut pas proposer : présent nulle part et sans adresse pour aller le chercher. */
export function sansAdresse(etat: EtatModeles | null, anglais = false): ModeleEtat[] {
  return (etat?.modeles ?? [])
    .filter((m) => !m.complet && !m.telechargeable)
    .map((m) => ({ ...m, nom: (anglais && m.nomEn) || m.nom }));
}

/** L'état d'une ligne du panneau, qui décide de sa marque et de ce qu'un clic y fait. */
export type EtatLigne = "a-prendre" | "muet" | "present";

export interface LigneModele extends ModeleEtat {
  ligne: EtatLigne;
}

const RANG: Record<EtatLigne, number> = { "a-prendre": 0, muet: 1, present: 2 };

/**
 * TOUT L'INVENTAIRE, chaque modèle avec son état, et non plus seulement ce qui manque.
 *
 * CE QUE L'ANCIENNE LISTE NE DISAIT PAS. Elle ne montrait que les modèles absents et
 * téléchargeables ; les présents n'apparaissaient nulle part. Sur une installation complète le
 * panneau ne contenait donc qu'une phrase, et les vingt modèles n'étaient visibles d'aucun endroit
 * de l'application : pour savoir si tel modèle était là, il fallait aller regarder un dossier.
 * Un modèle présent mais abîmé n'avait pas davantage de ligne où le reprendre, de sorte que la
 * seule issue restait de réinstaller l'application — ce que l'en-tête du bouton promettait
 * pourtant d'éviter.
 *
 * L'ORDRE : d'abord ce qu'il y a à prendre, du plus lourd au plus léger, parce que c'est le poids
 * qui décide si on le prend maintenant ; puis ce qu'on ne peut pas aller chercher ; puis les
 * présents par ordre alphabétique, parce qu'on les parcourt pour trouver un nom.
 */
export function inventaireAffiche(etat: EtatModeles | null, anglais = false): LigneModele[] {
  return (etat?.modeles ?? [])
    .map((m) => ({
      ...m,
      nom: (anglais && m.nomEn) || m.nom,
      ligne: (m.complet ? "present" : m.telechargeable ? "a-prendre" : "muet") as EtatLigne,
    }))
    .sort((a, b) => RANG[a.ligne] - RANG[b.ligne]
      || (a.ligne === "a-prendre" ? b.octets - a.octets : a.nom.localeCompare(b.nom, "fr")));
}

/** Un message de progression du processus principal. */
export interface ProgressionModeles {
  phase: "telechargement" | "extraction" | "deplacement" | "fini" | "erreur" | "annule";
  modele?: string;
  nom?: string;
  erreur?: string;
  /** Posé quand c'est un déplacement qui a échoué, avec la place qui manquait. */
  deplacement?: { place?: PlaceManquante };
  fraction?: number;
  fait?: number;
  nombre?: number;
  /**
   * D30-A : l'avancement de l'extraction, après chaque fichier posé. Elle tourne dans un fil du
   * processus principal, qui reste libre de le dire ; avant, elle le figeait jusqu'à la fin.
   */
  extraction?: { fait: number; nombre: number; fraction: number };
}

export type VarianteModeles =
  | "inconnu" | "complet" | "manquants" | "telechargement" | "extraction" | "deplacement" | "erreur";

export interface ApparenceModeles {
  variante: VarianteModeles;
  /** Ce qui s'écrit dans la pastille, ou `null` quand il n'y a rien à signaler. */
  badge: string | null;
  /** La clé d'infobulle, et ses variables, à passer à `traduire`. */
  cle: string;
  vars: (string | number)[];
  /** Un clic fait-il quelque chose ? Faux tant qu'on ne sait pas ce qu'il y a. */
  actionnable: boolean;
  /**
   * Un téléchargement est en cours, ou un déplacement.
   *
   * LE CLIC N'INTERROMPT PLUS, et c'est un renversement. Il le faisait, et le bouton le disait ;
   * mais on clique dessus pour VOIR où ça en est, et l'interruption partait alors sans rien
   * demander. Relevé par Fabien. Le clic ouvre donc le panneau dans tous les cas, et l'arrêt y
   * devient un geste nommé. Ce champ ne décide plus de ce que fait le clic : il dit seulement
   * qu'il y a quelque chose à arrêter.
   */
  enCours: boolean;
}

/**
 * Un poids en mégaoctets, ou en gigaoctets au-delà de mille.
 *
 * « 1172 Mo » se lit mal quand il s'agit de décider si on lance le téléchargement maintenant ;
 * « 1,1 Go » se compare à ce qu'on sait de sa connexion.
 */
// LE CALCUL EST SORTI DANS `core/octets.ts`, où il n'est plus écrit qu'une fois : il l'était neuf
// fois dans le dépôt, et les neuf divisaient par 1 048 576 en écrivant « Mo ». Il est réexporté
// ici parce que trois modules l'importent de cette adresse.
import { formaterOctets } from "../core/octets";
export { formaterOctets };

/** Le pourcentage affiché : entier, jamais 100 % avant la fin. */
function pourcent(fraction: number): string {
  const p = Math.max(0, Math.min(1, fraction)) * 100;
  return `${p >= 99.5 && p < 100 ? 99 : Math.round(p)} %`;
}

export function apparenceModeles(
  etat: EtatModeles | null,
  progression: ProgressionModeles | null,
): ApparenceModeles {
  // Un téléchargement en cours l'emporte sur tout : c'est ce qu'on regarde à ce moment-là.
  const extraction = progression?.phase === "extraction" ? progression.extraction : undefined;
  if (extraction) {
    return {
      variante: "extraction", badge: pourcent(extraction.fraction), cle: "modeles.extraction.avancement",
      vars: [progression?.nom ?? progression?.modele ?? "", extraction.fait, extraction.nombre],
      actionnable: true, enCours: true,
    };
  }
  if (progression && (progression.phase === "telechargement" || progression.phase === "extraction")) {
    const fraction = progression.fraction ?? 0;
    return {
      variante: progression.phase === "extraction" ? "extraction" : "telechargement",
      badge: progression.phase === "extraction" ? "…" : pourcent(fraction),
      cle: progression.phase === "extraction" ? "modeles.extraction" : "modeles.encours",
      vars: [progression.nom ?? progression.modele ?? "", (progression.fait ?? 0) + 1, progression.nombre ?? 1],
      actionnable: true,
      enCours: true,
    };
  }
  if (progression?.phase === "deplacement") {
    return {
      variante: "deplacement", badge: pourcent(progression.fraction ?? 0), cle: "modeles.deplacement",
      vars: [(progression.fait ?? 0) + 1, progression.nombre ?? 1],
      actionnable: true, enCours: true,
    };
  }
  if (progression?.phase === "erreur") {
    const place = progression.deplacement?.place;
    return {
      variante: "erreur", badge: "!",
      ...(place
        ? { cle: "modeles.deplacement.place", vars: [formaterOctets(place.besoin), formaterOctets(place.libre)] }
        : { cle: progression.deplacement ? "modeles.deplacement.erreur" : "modeles.erreur", vars: [progression.erreur ?? ""] }),
      actionnable: true, enCours: false,
    };
  }
  if (!etat) {
    // Tant que l'inventaire n'est pas revenu, ne rien promettre : un bouton qui paraît prêt et ne
    // fait rien au clic est pire qu'un bouton visiblement en attente.
    return { variante: "inconnu", badge: null, cle: "modeles.verification", vars: [], actionnable: false, enCours: false };
  }

  // AVANT CE QUI MANQUE : ce qui manque est peut-être là, dans l'ancien dossier, et le dire en premier évite
  // de reprendre des gigaoctets qu'on a déjà.
  if (etat.ancien) {
    return {
      variante: "manquants", badge: "→",
      cle: "modeles.ancien.infobulle", vars: [formaterOctets(etat.ancien.octets)],
      actionnable: true, enCours: false,
    };
  }

  const nombreAPrendre = etat.manquants.length;
  if (nombreAPrendre === 0) {
    // Rien à prendre, mais il peut rester des modèles sans source publiée : le dire, sinon
    // l'utilisateur d'une version allégée croirait que tout est là alors qu'un nœud restera muet.
    if (etat.sansAdresse.length > 0) {
      return {
        variante: "manquants", badge: "?",
        cle: "modeles.sansAdresse", vars: [etat.sansAdresse.length],
        // UN CLIC OUVRE LA LISTE, il ne lance rien : c'est pour cela qu'il reste permis. Le refuser
        // — ce que ce cas faisait, pour ne pas promettre un téléchargement impossible — cachait
        // tout l'inventaire dès qu'UN modèle manquait d'adresse, c'est-à-dire exactement quand on
        // veut voir lequel. La ligne du modèle sans source est inerte, et elle dit pourquoi.
        actionnable: true, enCours: false,
      };
    }
    return {
      variante: "complet", badge: null,
      cle: "modeles.complets", vars: [etat.total],
      actionnable: true, enCours: false,
    };
  }
  return {
    variante: "manquants", badge: String(nombreAPrendre),
    cle: "modeles.manquants", vars: [nombreAPrendre, formaterOctets(etat.octetsAPrendre)],
    actionnable: true, enCours: false,
  };
}

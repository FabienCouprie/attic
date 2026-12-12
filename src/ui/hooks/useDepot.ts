// ui/hooks/useDepot.ts — Ce qu'un dépôt sur le canevas devient : un composant tiré de la palette, ou
// des fichiers venus du système. Et la pose d'un composant SANS glisser, au double-clic ou à Entrée.
//
// Sorti d'`App.tsx` le 2026-11-01, à l'identique : mêmes coordonnées, mêmes sortes reconnues, même
// cascade de positions. Les décisions sur les fichiers, quelle sorte et où les poser, vivent dans
// `ui/fichiers-deposes.ts` ; ce crochet ne fait que les relier à React.
//
// LA POSE SANS GLISSER EST ICI, À CÔTÉ DU DÉPÔT, et passe par le même `ajouterNoeud` : il ne doit pas
// y avoir de second chemin pour poser un composant. La dictée en avait un, et cela a déjà coûté un
// défaut (`ui/dictee/appliquer-commandes.ts`). Seule la place diffère : sous le pointeur pour un
// dépôt, au centre de la vue visible pour l'autre (`ui/pose-palette.ts`).
import { useCallback } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";

import { defautCanoniqueChoix, defautParametre, type Langue } from "../../i18n";
import { positionsEnCascade, sorteDeposee, type SorteDeposee } from "../fichiers-deposes";
import { idUnique } from "../ids";
import { centreVisible, positionDePose } from "../pose-palette";
import { trouverDef } from "../ports-canevas";
import { tailleDefaut } from "../tailles-noeuds";
import { creerUrlMedia } from "../urls-medias";
import type { PlaceDePose } from "./usePoseDeNoeud";

export interface OptionsDepot {
  rfInstance: any;
  ajouterNoeud: (ficheId: string, place: PlaceDePose) => void;
  setNodes: Dispatch<SetStateAction<any[]>>;
  pushHistorique: () => void;
  lang: Langue;
  /** L'élément de React Flow : c'est son rectangle qui est la vue. */
  vueRef: RefObject<HTMLElement | null>;
}

/** Ce qui peut couvrir le canevas par la droite : l'inspecteur qu'on a tiré par-dessus. */
const COUVRANTS = ".inspecteur-panneau-deploye";

export function useDepot({ rfInstance, ajouterNoeud, setNodes, pushHistorique, lang, vueRef }: OptionsDepot) {
  /**
   * Un son lâché sur le canevas devient une entrée audio, déjà remplie.
   *
   * LE NŒUD NAÎT AVEC SON FICHIER, en une seule écriture. Le poser puis le remplir demanderait de
   * connaître son identifiant entre les deux, or il est tiré à l'intérieur de la mise à jour ; et
   * deux écritures de suite laisseraient un nœud vide le temps d'un rendu.
   *
   * Le chemin disque est relevé au passage, comme le fait le chargement par le sélecteur : c'est
   * lui qui permettra de retrouver le fichier à la réouverture du projet.
   */
  const deposerSons = useCallback((fichiers: { fichier: File; sorte: SorteDeposee }[], depart: { x: number; y: number }) => {
    const reconnus = fichiers.filter((f) => trouverDef(f.sorte === "midi" ? "lecteur-midi" : "entree-audio"));
    if (reconnus.length === 0) return;
    pushHistorique();
    const api = (window as any).api;
    const positions = positionsEnCascade(depart, reconnus.length);
    // LES URL SE CRÉENT HORS DU RÉDUCTEUR, et par le registre. MESURÉ : créées dedans, un son déposé
    // en recevait deux, React rejouant le réducteur en mode strict, et la seconde n'était tenue par
    // personne. Voir `ui/urls-medias.ts`.
    const urls = reconnus.map(({ fichier, sorte }) => (sorte === "midi" ? null : creerUrlMedia(fichier)));
    setNodes((nds) => {
      const ajoutes: any[] = [];
      for (const [i, { fichier, sorte }] of reconnus.entries()) {
        const ficheId = sorte === "midi" ? "lecteur-midi" : "entree-audio";
        const def = trouverDef(ficheId)!;
        const parametres: Record<string, number | string> = {};
        for (const p of def.parametres) {
          parametres[p.nom] = p.type === "choix" ? defautCanoniqueChoix(p) : defautParametre(p, lang);
        }
        parametres.Chemin = api?.cheminFichier ? api.cheminFichier(fichier) : "";
        // Chaque sorte a ses champs, et ce sont ceux que les vues et le rechargement de session
        // attendent : les inventer ici ferait un nœud qui paraît rempli et ne lit rien.
        const media = sorte === "midi"
          ? { midiFichier: fichier, midiNom: fichier.name }
          : { audioFichier: fichier, audioNom: fichier.name, audioUrl: urls[i] };
        const { width, height } = tailleDefaut(def);
        ajoutes.push({
          id: idUnique([...nds, ...ajoutes]),
          type: "atelier",
          position: positions[i],
          width, height,
          data: { ficheId, parametres, ...media },
        });
      }
      return [...nds, ...ajoutes];
    });
  }, [setNodes, pushHistorique, lang]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!rfInstance) return;
    // `screenToFlowPosition` ATTEND DES COORDONNÉES CLIENT : elle retire elle-même la position du
    // canevas à l'écran. Lui retirer d'avance le rectangle de l'enveloppe le comptait donc deux
    // fois, et le nœud tombait à 240 px à gauche et 118 px au-dessus du pointeur — mesuré à 1600 px
    // en visant le milieu du canevas. Le correctif enlève la soustraction ; il rend aussi le dépôt
    // INDÉPENDANT de la mise en page, ce qui compte depuis que la barre d'outils n'est plus dans
    // l'enveloppe du canevas et que son rectangle ne commence plus au même endroit.
    const position = rfInstance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const ficheId = e.dataTransfer.getData("application/attic-fiche-id");
    if (ficheId) { ajouterNoeud(ficheId, position); return; }
    // Pas de composant tiré de la palette : peut-être des fichiers venus du système. Ceux dont
    // aucun composant ne sait quoi faire sont laissés de côté, comme avant — le canevas ne les
    // refuse pas, il ne sait simplement pas encore les lire.
    const connus = [...(e.dataTransfer.files ?? [])]
      .map((fichier) => ({ fichier, sorte: sorteDeposee(fichier.name, fichier.type) }))
      .filter((f): f is { fichier: File; sorte: SorteDeposee } => f.sorte !== null);
    if (connus.length > 0) deposerSons(connus, position);
  }, [ajouterNoeud, deposerSons, rfInstance]);

  /**
   * Pose un composant au centre de ce qu'on voit du canevas, sans glisser. Décisions D1 et D2 de
   * Fabien, le 2026-12-12 : le double-clic et Entrée dans la palette, le nœud centré sur la vue, en
   * escalier quand la place est prise.
   *
   * Rend `false` quand rien n'a pu être posé, pour que la palette n'annonce pas une pose qui n'a pas
   * eu lieu : fiche inconnue, ou canevas pas encore monté.
   */
  const poserAuCentre = useCallback((ficheId: string): boolean => {
    const def = trouverDef(ficheId);
    const vue = vueRef.current;
    if (!def || !rfInstance || !vue) return false;
    const couvrants = [...document.querySelectorAll(COUVRANTS)].map((el) => el.getBoundingClientRect());
    const centre = rfInstance.screenToFlowPosition(centreVisible(vue.getBoundingClientRect(), couvrants));
    const taille = tailleDefaut(def);
    ajouterNoeud(ficheId, (noeuds) => positionDePose(centre, taille, noeuds));
    return true;
  }, [ajouterNoeud, rfInstance, vueRef]);

  return { onDrop, poserAuCentre };
}

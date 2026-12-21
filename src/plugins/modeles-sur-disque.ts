// plugins/modeles-sur-disque.ts — Où vivent les modèles appris : un dossier chacun, sous le répertoire de
// travail.
//
//   modeles-midi/<nom>/modele.json    la forme, les mots, les courbes, ce qu'il a lu
//                      poids.bin      ses poids : le meilleur point de l'apprentissage
//                      reprise.bin    de quoi continuer : les derniers poids, et les deux moyennes d'AdamW
//
// `modele.json` S'ÉCRIT EN DERNIER, et porte l'empreinte des poids : une écriture coupée au milieu se
// reconnaît, au lieu de rendre un modèle fait de deux moitiés.
//
// HORS DE L'APPLICATION DE BUREAU, les modèles vivent en mémoire jusqu'à la fermeture de la page.

import type { PontDesFichiers } from "../../types/canaux-des-fichiers";
import { nombreDePoids } from "../audio/apprentissage/configuration";
import { estModeleMidi, saitQuelqueChose, type ApprentissageEnCours, type ModeleAppris, type ModeleMidi, type ModeleQuiSait } from "../audio/apprentissage/modele";
import { empreinteEntiere } from "../audio/empreinte-de-corpus";
import { assainirNomFichier, joindre } from "./lotGlobal";
import { octetsLus } from "./partition-source";
import { cheminDansTravail, ecrireOuLever } from "./pont-electron";

export const DOSSIER_DES_MODELES = "modeles-midi";
/** Le préfixe d'un modèle dans la liste de « Modèle appris » : voir `ui/options-machine.ts`. */
export const PREFIXE_MODELE = "modele:";
const CARTE = "modele.json", DERNIER = "dernier.json", POIDS = "poids.bin", REPRISE = "reprise.bin", FORMAT = "attic-modele-midi";

type Pont = Pick<PontDesFichiers, "ecrireFichier" | "lireBinaire" | "lireDossier">;

/** Ce que `modele.json` porte : le modèle sans ses poids, et de quoi les vérifier. */
interface CarteEcrite extends Omit<ModeleMidi, "appris"> {
  format: typeof FORMAT;
  version: 1;
  appris: Omit<ModeleAppris, "poids">;
  empreinteDesPoids: string;
  /** Le pas et les secondes de la reprise ; son propre compte, puisqu'elle va au-delà du meilleur point. */
  reprise: { pas: number; secondes: number; pasDeLOptimiseur: number; empreinte: string } | null;
}

/** Un modèle que le dossier porte et qu'on n'a pas su relire. */
export class ModeleIllisible extends Error {}

export interface DepotDeModeles {
  /** Où le modèle de ce nom est rangé, ou `null` en mémoire. */
  chemin(nom: string): string | null;
  lire(nom: string): Promise<ModeleQuiSait | null>;
  /** Le modèle et de quoi continuer son apprentissage ; `null` s'il n'existe pas ou ne se reprend pas. */
  reprendre(nom: string): Promise<ApprentissageEnCours | null>;
  enregistrer(a: ApprentissageEnCours): Promise<void>;
  /** Les noms des modèles, dans l'ordre alphabétique. */
  lister(): Promise<string[]>;
  /** Le nom du dernier modèle enregistré, s'il est toujours là. */
  dernier(): Promise<string | null>;
}

/** Le nom d'un modèle tel qu'il sert de dossier ; vide si rien n'en reste. */
export const nomDeModele = (nom: string): string => assainirNomFichier(nom.trim());

const enMemoire = new Map<string, ApprentissageEnCours>();
const depotEnMemoire: DepotDeModeles = {
  chemin: () => null,
  lire: async (nom) => enMemoire.get(nom)?.modele ?? null,
  reprendre: async (nom) => enMemoire.get(nom) ?? null,
  enregistrer: async (a) => { enMemoire.delete(a.modele.nom); enMemoire.set(a.modele.nom, a); },
  lister: async () => [...enMemoire.keys()].sort(),
  dernier: async () => [...enMemoire.keys()].at(-1) ?? null,
};

const octetsDe = (t: Float32Array) => new Uint8Array(t.buffer as ArrayBuffer, t.byteOffset, t.byteLength);
/** Des nombres relus d'un fichier : copiés, puisque les octets reçus ne sont pas toujours alignés. */
const nombresDe = (o: Uint8Array) => new Float32Array(o.slice().buffer);

function depotSurDisque(api: Pont, racine: string): DepotDeModeles {
  const fichier = (nom: string, quoi: string) => joindre(joindre(racine, nom), quoi);
  const octets = async (nom: string, quoi: string) => octetsLus(await api.lireBinaire(fichier(nom, quoi)).catch(() => null));

  async function lireLaCarte(nom: string): Promise<CarteEcrite | null> {
    const o = await octets(nom, CARTE);
    if (!o) return null;
    let c: CarteEcrite;
    try { c = JSON.parse(new TextDecoder().decode(o)) as CarteEcrite; } catch { throw new ModeleIllisible(fichier(nom, CARTE)); }
    if (c.format !== FORMAT || c.version !== 1 || !c.appris?.vocabulaire) throw new ModeleIllisible(fichier(nom, CARTE));
    return c;
  }
  async function lireAvec(nom: string, c: CarteEcrite): Promise<ModeleQuiSait> {
    const o = await octets(nom, POIDS), attendus = nombreDePoids(c.forme, c.appris.vocabulaire.signes.length);
    const poids = o && o.byteLength === attendus * 4 ? nombresDe(o) : null;
    if (!poids || empreinteEntiere(poids) !== c.empreinteDesPoids) throw new ModeleIllisible(fichier(nom, POIDS));
    // LE NOM EST CELUI DU DOSSIER : renommer le dossier renomme le modèle.
    const m = { nom, taille: c.taille, forme: c.forme, graine: c.graine, appris: { ...c.appris, poids } };
    if (!estModeleMidi(m) || !saitQuelqueChose(m)) throw new ModeleIllisible(fichier(nom, CARTE));
    return m;
  }
  return {
    chemin: (nom) => joindre(racine, nom),
    lire: async (nom) => { const c = await lireLaCarte(nom); return c && lireAvec(nom, c); },
    reprendre: async (nom) => {
      const c = await lireLaCarte(nom);
      if (!c?.reprise) return null;
      const modele = await lireAvec(nom, c), o = await octets(nom, REPRISE), n = modele.appris.poids.length;
      if (!o || o.byteLength !== n * 12) return null;
      const tout = nombresDe(o);
      if (empreinteEntiere(tout) !== c.reprise.empreinte) return null;
      const { courbe, meilleur, poids } = modele.appris;
      return {
        modele,
        capture: {
          pas: c.reprise.pas, secondes: c.reprise.secondes, courbe, meilleur: { ...meilleur, poids },
          derniers: tout.subarray(0, n), reprise: { pas: c.reprise.pasDeLOptimiseur, m: tout.subarray(n, 2 * n), v: tout.subarray(2 * n) },
        },
      };
    },
    enregistrer: async ({ modele, capture }) => {
      const { nom, taille, forme, graine, appris: { poids, ...appris } } = modele, n = poids.length;
      const tout = new Float32Array(3 * n);
      tout.set(capture.derniers);
      tout.set(capture.reprise.m, n);
      tout.set(capture.reprise.v, 2 * n);
      await ecrireOuLever(api, fichier(nom, POIDS), octetsDe(poids));
      await ecrireOuLever(api, fichier(nom, REPRISE), octetsDe(tout));
      const carte: CarteEcrite = {
        format: FORMAT, version: 1, nom, taille, forme, graine, appris, empreinteDesPoids: empreinteEntiere(poids),
        reprise: { pas: capture.pas, secondes: capture.secondes, pasDeLOptimiseur: capture.reprise.pas, empreinte: empreinteEntiere(tout) },
      };
      await ecrireOuLever(api, fichier(nom, CARTE), JSON.stringify(carte));
      await ecrireOuLever(api, joindre(racine, DERNIER), JSON.stringify({ nom }));
    },
    lister: async () => {
      const l = await api.lireDossier(racine, { extensions: [".json"], recursif: true }).catch(() => null);
      return (l ?? []).filter((f) => f.nom === CARTE)
        .map((f) => f.chemin.split(/[\\/]/).at(-2) ?? "").filter(Boolean).sort();
    },
    dernier: async () => {
      const o = octetsLus(await api.lireBinaire(joindre(racine, DERNIER)).catch(() => null));
      try { return o ? String((JSON.parse(new TextDecoder().decode(o)) as { nom?: unknown }).nom || "") || null : null; } catch { return null; }
    },
  };
}

/** Le dépôt des modèles : sur le disque dans l'application de bureau, en mémoire ailleurs. */
export function depotDeModeles({ repertoireTravail }: { repertoireTravail?: unknown }): DepotDeModeles | { refus: string } {
  const api = typeof window !== "undefined" ? window.api : undefined;
  if (!api?.ecrireFichier || !api.lireBinaire || !api.lireDossier) return depotEnMemoire;
  const cible = cheminDansTravail(repertoireTravail, DOSSIER_DES_MODELES);
  return cible.ok ? depotSurDisque(api, cible.chemin) : { refus: cible.message };
}

/** Le répertoire de travail choisi dans la barre d'outils, ou celui de l'application. */
async function repertoireChoisi(): Promise<string> {
  const garde = typeof localStorage !== "undefined" ? localStorage.getItem("attic-repertoire") : null;
  return garde || String(await window.api?.obtenirRepertoireTravail?.() ?? "");
}

/** Les modèles du répertoire de travail, pour la liste de l'inspecteur. */
export async function modelesDeLaMachine(): Promise<{ valeur: string; libelle: string }[]> {
  const depot = depotDeModeles({ repertoireTravail: typeof window !== "undefined" ? await repertoireChoisi() : "" });
  return "refus" in depot ? [] : (await depot.lister()).map((nom) => ({ valeur: `${PREFIXE_MODELE}${nom}`, libelle: nom }));
}

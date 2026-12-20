// ui/copie-du-stockage.ts — Le stockage de la page a sa copie dans un fichier à part, et la reprend (D79-A).
//
// MESURÉ DANS ELECTRON LE 2026-12-20 : Chromium peut perdre toute la base de `localStorage`, sans un mot, et
// la page ne le voit pas de la séance ; la relance n'avait plus ni projet en cours, ni méta-composants, ni
// nœuds installés, ni réglages. Les mesures sont dans `electron/copie-du-stockage.cjs`, qui écrit la copie.
//
// TOUT LE STOCKAGE, ET NON UNE LISTE DE CLÉS : une clé ajoutée demain est copiée sans qu'on y pense, et les
// clés restent d'accord entre elles, le graphe avec son fichier et les notes de ses prises.
//
// LA PAGE REGARDE TOUTES LES CINQ SECONDES, et n'envoie que ce qui a changé. Elle envoie aussi en partant :
// voir `hooks/useSauvegardeAutomatique.ts`.
//
// UN STOCKAGE PERDU N'EST JAMAIS COPIÉ, et c'est lui seul qui reprend la copie. CHAQUE LANCEMENT Y ÉCRIT UN
// TÉMOIN : un stockage qui le porte est vivant, même quand son seul graphe a été fermé sans l'enregistrer ou
// mis de côté. Rien de ce qu'on a fermé ne revient donc par ici. Sans témoin, une des choses que garde la
// sauvegarde de mise à jour suffit (`aSurvecu`) : c'est le stockage d'une version d'avant.
import { langueCourante, traduire } from "../i18n";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { aSurvecu, CLE_TEMOIN } from "./sauvegarde-avant-maj";

export const PERIODE_DE_LA_COPIE_MS = 5000;
/** Ce que la fermeture accorde à la dernière copie : un disque qui ne répond plus ne retient pas la fenêtre. */
export const BORNE_A_LA_FERMETURE_MS = 1000;

/** Ce que porte la dernière copie en place, ou `null` avant elle. */
let copie: Map<string, string> | null = null;
/** Vrai tant qu'une reprise n'est pas allée au bout : la copie vaut mieux que ce que le stockage en a reçu. */
let aNePasRecouvrir = false;
let file: Promise<void> = Promise.resolve();

const pont = () => (globalThis as unknown as Window).api;

function relever(s: Storage): Map<string, string> {
  const etat = new Map<string, string>();
  for (let i = 0; i < s.length; i++) {
    const cle = s.key(i);
    const valeur = cle === null ? null : s.getItem(cle);
    if (cle !== null && valeur !== null) etat.set(cle, valeur);
  }
  return etat;
}

const pareils = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([cle, v]) => b.get(cle) === v);

/**
 * Au lancement, avant que rien ne lise le stockage : s'il est revenu vide, la copie y est remise. Rend sa
 * date, ou `null` quand rien n'a été remis. Ne lève pas, et ne demande rien quand le stockage est là.
 */
export async function reprendreLaCopie(): Promise<string | null> {
  try {
    const api = pont();
    if (!api?.stockageReprendre || aSurvecu(localStorage)) return null;
    aNePasRecouvrir = true;
    const rendue = await api.stockageReprendre();
    for (const [cle, valeur] of Object.entries(rendue?.entrees ?? {})) localStorage.setItem(cle, valeur);
    aNePasRecouvrir = false;
    return rendue?.date ?? null;
  } catch (e) {
    console.error(`${MARQUE_FRONTIERE} La copie du stockage n'a pas pu être remise ; elle est gardée :`, e);
    return null;
  }
}

async function copierSiChange(): Promise<void> {
  const api = pont();
  if (!api?.stockageCopier || aNePasRecouvrir) return;
  try {
    if (!aSurvecu(localStorage)) return;
    const etat = relever(localStorage);
    if (copie && pareils(copie, etat)) return;
    const texte = JSON.stringify({ date: new Date().toISOString(), entrees: Object.fromEntries(etat) });
    // UNE COPIE REFUSÉE N'EST PAS NOTÉE : le tour suivant la retente. Le principal l'a dit au journal.
    if (await api.stockageCopier(texte)) copie = etat;
  } catch { /* stockage ou pont refusés : le tour suivant retente */ }
}

/** Confie le stockage au processus principal s'il a changé ; se tient quand la copie est en place. */
export function copierLeStockage(): Promise<void> {
  file = file.then(copierSiChange);
  return file;
}

/** La dernière copie, en partant : celle du tour en route d'abord, puis la sienne, sans retenir la fenêtre. */
export async function copierEnPartant(): Promise<void> {
  await Promise.race([copierLeStockage(), new Promise((r) => setTimeout(r, BORNE_A_LA_FERMETURE_MS))]);
}

/** Pose le témoin, puis tient la copie à jour pendant la séance ; rend de quoi arrêter. */
export function tenirLaCopie(): () => void {
  // SANS REPRISE ENTIÈRE, PAS DE TÉMOIN : le lancement suivant redemandera la copie, si rien d'autre n'est écrit.
  if (pont()?.stockageCopier && !aNePasRecouvrir) try { localStorage.setItem(CLE_TEMOIN, "1"); } catch { /* stockage refusé */ }
  const tours = setInterval(() => { void copierLeStockage(); }, PERIODE_DE_LA_COPIE_MS);
  return () => clearInterval(tours);
}

/** Ce que dit l'atelier quand la copie a servi ; rien sinon. */
export function messageDeLaCopie(date: string | null): string[] {
  if (date === null) return [];
  const quand = new Date(date).toLocaleString(langueCourante() === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeStyle: "short" });
  return [traduire("persistance.copieRendue").replace("{date}", () => quand)];
}

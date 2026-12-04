// plugins/presets-declares.ts — Les presets que les nœuds « Preset SoundFont » d'un graphe déclarent.
//
// LOT 4 DU CHANTIER « LES SONS D'ATTIC DANS LE SOUNDFONT » (2026-12-04) : tout le MIDI doit pouvoir
// choisir un preset fait de sons d'Attic par sa banque et son programme. Le sélecteur d'instrument
// listait les seuls presets du SoundFont chargé ; un preset du graphe n'y figurait pas, et une valeur
// qui le désignait s'affichait comme le premier preset de la liste.
//
// LES PRESETS SE LISENT DANS LES RÉGLAGES DES NŒUDS, ET NON DANS LEUR EXÉCUTION. Le preset vit dans le
// graphe (décision 2 de Fabien, 2026-11-29) : sa banque, son programme et son nom sont des réglages,
// connus avant tout lancer, et le sélecteur n'a rien à attendre du moteur. Les noms des réglages sont
// ceux de la fiche ; `plugins/presets-declares.test.ts` les confronte au preset que la fiche rend.
import { BANQUE_PERCUSSION_SF2 } from "../audio/midi-canal-percussion";

/** La fiche qui déclare des presets. */
export const FICHE_PRESET_SF2 = "preset-soundfont";

/** Un preset déclaré par un nœud : sa banque, son programme, son nom. */
export interface PresetDeclare { banque: number; programme: number; nom: string }

const entier = (v: unknown, defaut: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(127, n)) : defaut;
};

/** Le preset qu'un nœud « Preset SoundFont » déclare par ses réglages. */
export function presetDeclare(parametres: Record<string, unknown>): PresetDeclare {
  const mode = String(parametres["Mode"] ?? "melodique").toLowerCase();
  const batterie = mode === "batterie" || mode === "drums";
  return {
    banque: batterie ? BANQUE_PERCUSSION_SF2 : entier(parametres["Numéro de banque"], 64),
    programme: entier(parametres["Programme"], 64),
    nom: String(parametres["Nom"] ?? "").trim() || "Sons d'Attic",
  };
}

/** Les presets que déclarent les nœuds « Preset SoundFont » d'un graphe, un par rang. */
export function presetsDeclares(noeuds: ReadonlyArray<{ data?: unknown }>): PresetDeclare[] {
  const vus = new Map<number, PresetDeclare>();
  for (const n of noeuds) {
    const data = (n.data ?? {}) as { ficheId?: unknown; parametres?: unknown };
    if (data.ficheId !== FICHE_PRESET_SF2) continue;
    const p = presetDeclare((data.parametres ?? {}) as Record<string, unknown>);
    const rang = p.banque * 128 + p.programme;
    if (!vus.has(rang)) vus.set(rang, p);
  }
  return [...vus.values()].sort((a, b) => a.banque - b.banque || a.programme - b.programme);
}

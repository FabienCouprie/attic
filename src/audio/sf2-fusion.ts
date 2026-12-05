// audio/sf2-fusion.ts — Le SoundFont chargé, augmenté des presets d'un autre, pour un rendu.
//
// POURQUOI UNE FUSION ET NON UN AJOUT AU SOUNDFONT GLOBAL. Les presets faits de sons d'Attic vivent
// dans le graphe, décision de Fabien du 2026-11-29 : ils arrivent par un câble, et le point d'écoute
// qui les reçoit les joue avec le SoundFont chargé, pour son rendu seulement. Les ajouter à
// `__attic_sf2__` en ferait un effet de bord que ni le cache ni un autre graphe ne verraient. La
// fusion rend donc une structure NEUVE ; la base n'est pas touchée, et un cas le tient.
//
// CE QU'ELLE NE RECOPIE PAS : les points de la base. Ceux de FluidR3 pèsent 148 Mo, et toutes les
// zones d'un fichier lisent le même tableau `smpl`. Un échantillon ajouté porte donc ses propres
// points (`EchantillonSF2.donnees`), et la fusion n'ajoute que des listes : les échantillons et les
// instruments ajoutés à la suite de ceux de la base, leurs indices décalés d'autant.
//
// UN PRESET AJOUTÉ PREND LA PLACE d'un preset de la base qui porte la même banque et le même
// programme, À SA PLACE dans la liste. L'ordre compte : `chercherZonesInstrument` joue le premier
// preset du fichier quand le preset demandé manque, et ce repli doit rester celui de la base. Un
// preset ajouté sans homologue va à la fin.
import type { StructureSF2 } from "./soundfont";

const cle = (p: { banque: number; programme: number }) => `${p.banque}:${p.programme}`;

/** La base et l'ajout réunis ; sans base, l'ajout seul. Aucune des deux n'est modifiée. */
export function fusionnerSF2(base: StructureSF2 | null, ajout: StructureSF2): StructureSF2 {
  if (!base) return ajout;
  const decalageEch = base.echantillons.length, decalageInst = base.instruments.length;
  const echantillons = [
    ...base.echantillons,
    // Les huit bits bas suivent leurs points : ceux de l'ajout, s'il est en 24 bits (`sm24`).
    ...ajout.echantillons.map((e) => ({ ...e, donnees: e.donnees ?? ajout.smpl, bas: e.donnees ? e.bas : ajout.sm24 })),
  ];
  const instruments = [
    ...base.instruments,
    ...ajout.instruments.map((i) => ({ ...i, zones: i.zones.map((z) => ({ ...z, echantillonId: z.echantillonId + decalageEch })) })),
  ];
  const ajoutes = new Map(ajout.presets.map((p) => [cle(p), {
    ...p, zones: p.zones.map((z) => ({ ...z, instrumentIdx: z.instrumentIdx + decalageInst })),
  }]));
  const places = new Set<string>();
  const presets = base.presets.map((p) => {
    const remplacant = ajoutes.get(cle(p));
    if (!remplacant) return p;
    places.add(cle(p));
    return remplacant;
  });
  for (const [k, p] of ajoutes) if (!places.has(k)) presets.push(p);
  return { ...base, presets, instruments, echantillons };
}

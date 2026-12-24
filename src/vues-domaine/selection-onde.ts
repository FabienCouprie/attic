// vues-domaine/selection-onde.ts — La sélection qu'on trace ou qu'on déplace sur l'onde du « Sélecteur multi-zones ».

/** La sélection tracée du point saisi à `t`, dans un sens ou dans l'autre. */
export function selectionTracee(depart: number, t: number): { debut: number; duree: number } {
  return { debut: Math.min(depart, t), duree: Math.abs(t - depart) };
}

/**
 * La sélection déplacée, `prise` étant l'écart entre son début et le point saisi.
 *
 * ELLE RESTE DANS LE SON, SANS CHANGER DE DURÉE. Son début n'était borné qu'à gauche : traînée vers la droite, elle
 * pouvait commencer là où le son finit, et la zone ajoutée ne contenait rien. « Extraire zones (sélecteur) » tombait
 * dessus, sur « Invalid length: 0 ». Relevé par la revue du 2026-12-24. Le rouleau des zones MIDI borne les deux côtés
 * depuis sa naissance : voir `selectionDeplacee` de `selecteur-zones-midi-calcul.ts`.
 */
export function selectionDeplacee(t: number, prise: number, duree: number, dureeDuSon: number): { debut: number; duree: number } {
  return { debut: Math.max(0, Math.min(t - prise, dureeDuSon - duree)), duree };
}

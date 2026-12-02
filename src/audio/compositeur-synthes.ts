// audio/compositeur-synthes.ts — Quelles voix jouent au « Synthé soustractif », et sur quel préréglage.
//
// DÉCISION 7 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option A ») : l'« Instrument » d'une voix gagne
// cinq valeurs, « Synthé : lead » à « Synthé : supersaw », et chacune pose un « Synthé soustractif »
// réglé par son préréglage (décision 6, la table `synthes` de `communs.json`). Une voix le demande par
// `{voix}.synthe=<préréglage>` ; `compositeur-dimensions.ts` pose ce pseudo-réglage, et les réglages
// du préréglage sous `{voix}.synthe.<Réglage>`.
//
// LES PERCUSSIONS N'Y JOUENT PAS : leurs numéros de note nomment des instruments, non des hauteurs. Une
// voix au synthé ne joue pas non plus sur un son : `batirGraphe` ne lui en cherche pas.

import type { Ecart } from "./compositeur-graphe";
import { SORTES } from "./compositeur-roles";
import { PREREGLAGES_SYNTHE, type PrereglageSynthe } from "./compositeur-styles";

/** Une voix jouée au synthé : son rôle et son préréglage. */
export interface VoixAuSynthe { role: string; prereglage: PrereglageSynthe }

const estPrereglage = (x: string): x is PrereglageSynthe => (PREREGLAGES_SYNTHE as readonly string[]).includes(x);

/** Les voix qui jouent au synthé, dans l'ordre des voix, et les écarts de celles qui ne le peuvent pas. */
export function choisirLesSynthes(
  voix: readonly { role: string; sorte: string }[],
  syntheDe: (role: string) => string | undefined,
  ecarts: Ecart[],
): VoixAuSynthe[] {
  const out: VoixAuSynthe[] = [];
  for (const { role, sorte } of voix) {
    const brut = syntheDe(role);
    if (brut === undefined) continue;
    if (SORTES[sorte]?.percussions) {
      ecarts.push({ fr: `« ${role} » ne joue pas au synthé : ses notes nomment des percussions, non des hauteurs`,
        en: `« ${role} » does not play on the synth: its notes name percussion instruments, not pitches` });
      continue;
    }
    const id = brut.trim().toLowerCase();
    if (!estPrereglage(id)) {
      ecarts.push({ fr: `« ${role} » : le synthé n'a pas de préréglage « ${brut} », il a ${PREREGLAGES_SYNTHE.join(", ")}`,
        en: `« ${role} »: the synth has no preset « ${brut} », it has ${PREREGLAGES_SYNTHE.join(", ")}` });
      continue;
    }
    out.push({ role, prereglage: id });
  }
  return out;
}

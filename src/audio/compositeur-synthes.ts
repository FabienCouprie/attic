// audio/compositeur-synthes.ts — Quelles voix jouent sur un synthé d'Attic, sur quel préréglage, et par
// quelle fiche : le « Synthé soustractif » pour une voix à hauteurs, la « Batterie synthétisée » pour la
// batterie et les percussions.
//
// DÉCISION 7 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option A ») : l'« Instrument » d'une voix gagne
// cinq valeurs, « Synthé : lead » à « Synthé : supersaw », et chacune pose un « Synthé soustractif »
// réglé par son préréglage (décision 6, la table `synthes` de `communs.json`). DÉCISION 7 DU PLAN DE LA
// BATTERIE (2026-12-03, « Option A ») : celui de la batterie gagne « Synthétisée : 808 » et « Synthétisée :
// 909 », et les percussions la suivent, chacune par sa « Batterie synthétisée » (la table `batteries`).
//
// UNE VOIX LE DEMANDE PAR `{voix}.synthe=<préréglage>` ; `compositeur-dimensions.ts` pose ce pseudo-réglage,
// et les réglages du préréglage sous `{voix}.synthe.<Réglage>`. Les notes d'une batterie nomment des
// frappes et non des hauteurs : elle ne joue pas sur le synthé soustractif, et une voix à hauteurs ne joue
// pas sur la batterie synthétisée. Une voix au synthé ne joue pas non plus sur un son.

import type { Ecart } from "./compositeur-graphe";
import { SORTES } from "./compositeur-roles";
import { PREREGLAGES_BATTERIE, PREREGLAGES_SYNTHE, type PrereglageBatterie, type PrereglageSynthe } from "./compositeur-styles";

/** Une voix jouée sur un synthé : son rôle, son préréglage, et la fiche qui la joue. */
export interface VoixAuSynthe { role: string; prereglage: PrereglageSynthe | PrereglageBatterie; ficheId: string }

/** Les fiches des deux synthés. */
export const FICHE_SYNTHE = "synthe-soustractif";
export const FICHE_BATTERIE = "batterie-synthetisee";

const dans = <T extends string>(liste: readonly T[], x: string): x is T => (liste as readonly string[]).includes(x);

/** Les voix qui jouent sur un synthé, dans l'ordre des voix, et les écarts de celles qui ne le peuvent pas. */
export function choisirLesSynthes(
  voix: readonly { role: string; sorte: string }[],
  syntheDe: (role: string) => string | undefined,
  ecarts: Ecart[],
): VoixAuSynthe[] {
  const out: VoixAuSynthe[] = [];
  for (const { role, sorte } of voix) {
    const brut = syntheDe(role);
    if (brut === undefined) continue;
    const id = brut.trim().toLowerCase();
    const percussive = SORTES[sorte]?.percussions === true;
    if (percussive && dans(PREREGLAGES_BATTERIE, id)) { out.push({ role, prereglage: id, ficheId: FICHE_BATTERIE }); continue; }
    if (!percussive && dans(PREREGLAGES_SYNTHE, id)) { out.push({ role, prereglage: id, ficheId: FICHE_SYNTHE }); continue; }
    if (percussive && dans(PREREGLAGES_SYNTHE, id)) {
      ecarts.push({ fr: `« ${role} » ne joue pas au synthé : ses notes nomment des percussions, non des hauteurs`,
        en: `« ${role} » does not play on the synth: its notes name percussion instruments, not pitches` });
      continue;
    }
    if (!percussive && dans(PREREGLAGES_BATTERIE, id)) {
      ecarts.push({ fr: `« ${role} » ne joue pas sur la batterie synthétisée : ses notes sont des hauteurs, non des frappes`,
        en: `« ${role} » does not play on the synthesized drums: its notes are pitches, not hits` });
      continue;
    }
    const offerts = (percussive ? PREREGLAGES_BATTERIE : PREREGLAGES_SYNTHE).join(", ");
    ecarts.push({ fr: `« ${role} » : le synthé n'a pas de préréglage « ${brut} », il a ${offerts}`,
      en: `« ${role} »: the synth has no preset « ${brut} », it has ${offerts}` });
  }
  return out;
}

// audio/compositeur-sons.ts — Quelles voix jouent sur un son d'Attic, et lesquelles restent sur leur
// instrument du SoundFont.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 5 (plan du 2026-11-28), décision (d) de Fabien : les voix
// se règlent voix par voix, chacune sur un programme SF2 ou sur une banque faite d'un son d'Attic. Une
// voix le demande par `{voix}.son=k` ; le son k arrive sur l'entrée « Son k » du compositeur.
//
// UNE VOIX PAR SON. Le son k donne une banque, une partie du répartiteur et un canal, le 10 + k : deux
// voix sur un même canal se refermeraient l'une l'autre leurs notes de même hauteur, et ne sonneraient
// qu'avec un instrument. Une seconde voix qui demande un son déjà pris reste sur son instrument, et
// l'écart le dit. Les percussions ne jouent pas sur un son : leurs numéros de note nomment des
// instruments, non des hauteurs.

import type { Ecart } from "./compositeur-graphe";
import { SONS_MAX, SORTES } from "./compositeur-roles";

/** Une voix jouée par un son : son rôle, le numéro du son, et son rang au mélangeur MIDI. */
export interface VoixSurSon { role: string; son: number; rang: number }

/** Le canal MIDI, compté de 1 à 16, d'une voix jouée par le son k. */
export const canalDuSon = (son: number) => 10 + son;

/**
 * Les voix qui jouent sur un son, et les écarts de celles qui ne le peuvent pas. LES VOIX QUE LA PHRASE
 * NOMME PASSENT D'ABORD, dans l'ordre où elle les nomme : « la mélodie au son 1, la basse au son 1 »
 * donne le son à la mélodie. Les autres suivent, dans l'ordre du mélangeur.
 */
export function choisirLesSons(
  voix: readonly { role: string; sorte: string }[],
  sonDe: (role: string) => string | undefined,
  branches: readonly number[],
  ecarts: Ecart[],
  nommes: readonly string[] = [],
): { surSons: VoixSurSon[]; absents: number[] } {
  const surSons: VoixSurSon[] = [];
  const absents: number[] = [];
  const ordre = (r: string) => (nommes.includes(r) ? nommes.indexOf(r) : nommes.length);
  const parPhrase = voix.map((v, rang) => ({ ...v, rang })).sort((a, b) => ordre(a.role) - ordre(b.role) || a.rang - b.rang);
  parPhrase.forEach(({ role, sorte, rang }) => {
    const brut = sonDe(role);
    if (brut === undefined) return;
    const k = Number(brut);
    if (SORTES[sorte]?.percussions) {
      ecarts.push({ fr: `« ${role} » ne joue pas sur un son : ses notes nomment des percussions, non des hauteurs`,
        en: `« ${role} » does not play on a sound: its notes name percussion instruments, not pitches` });
      return;
    }
    if (!Number.isInteger(k) || k < 1 || k > SONS_MAX) {
      ecarts.push({ fr: `« ${role} » : il n'y a pas de son ${brut}, les sons vont de 1 à ${SONS_MAX}`,
        en: `« ${role} »: there is no sound ${brut}, sounds go from 1 to ${SONS_MAX}` });
      return;
    }
    if (!branches.includes(k)) {
      if (!absents.includes(k)) absents.push(k);
      ecarts.push({ fr: `« Son ${k} » n'est pas branché : « ${role} » reste sur son instrument`,
        en: `« Sound ${k} » is not connected: « ${role} » keeps its instrument` });
      return;
    }
    const deja = surSons.find((s) => s.son === k);
    if (deja) {
      ecarts.push({ fr: `« Son ${k} » joue déjà « ${deja.role} » : « ${role} » reste sur son instrument`,
        en: `« Sound ${k} » already plays « ${deja.role} »: « ${role} » keeps its instrument` });
      return;
    }
    surSons.push({ role, son: k, rang });
  });
  return { surSons, absents };
}

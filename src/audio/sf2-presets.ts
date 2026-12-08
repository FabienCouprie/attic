// audio/sf2-presets.ts — Des banques du sampler écrites en presets SoundFont.
//
// POURQUOI. Les sons d'Attic se jouaient par une banque du sampler, et seulement dans les nœuds qui
// en prennent une. Écrits en presets SoundFont, ils se choisissent par leur banque et leur programme
// comme ceux du fichier chargé, et s'exportent en `.sf2` lisible ailleurs. Une `Banque`
// (`clavier-banque.ts`) se traduit presque champ pour champ : une zone du sampler devient une zone
// d'instrument, et chaque preset a son instrument.
//
// CE QUE CHAQUE CHAMP DEVIENT.
//
//  · `basse`, `haute` : la plage de touches, générateur 43 ; `velBasse`, `velHaute` : celle des
//    vélocités, 44, écrite seulement quand la zone ne couvre pas toutes les nuances.
//  · `racine` : la touche d'origine, 58, et la note d'origine de l'échantillon.
//  · `accord` : l'accord, en demi-tons (51) et en cents (52).
//  · `gain` : CUIT DANS LES ÉCHANTILLONS, et non écrit en atténuation. L'atténuation ne sait que
//    baisser, et les lecteurs ne la lisent pas tous à la même échelle ; multiplier les échantillons
//    rend le même niveau partout.
//  · `boucle` : le mode 1 du générateur 54 et les bornes de l'échantillon, LE RACCORD FONDU CUIT DANS
//    LE TAMPON par `audioBoucleFondue`, comme le sampler le fait pour le jeu en direct : un lecteur
//    SoundFont saute de la fin au début sans rien fondre.
//  · un son stéréo : deux échantillons liés, gauche et droite, et deux zones placées à −500 et +500.
//
// LA TOUCHE QUI NE SUIT PAS LE CLAVIER TEMPÉRÉ. Une zone de kit (`suitLaTouche` faux) ou d'un autre
// tempérament (`centsParTouche`) s'écrirait en SoundFont par le générateur 56, qu'`analyserSF2` ne lit
// pas : le son entendu dans l'application et celui du fichier exporté diraient deux choses. Une telle
// zone, quand elle couvre plus d'une touche, s'écrit donc touche par touche, chacune accordée par 51
// et 52 sur la hauteur que le sampler lui donne. Une zone d'une seule touche n'en a pas besoin.
//
// UN COUP, ET C'EST LE SEUL CHOIX QUI N'EST PAS UNE TRADUCTION. Le SoundFont n'a pas de « one shot » :
// une note relâchée s'éteint en un relâchement, d'une milliseconde par défaut dans la norme, de seize
// dans le rendu d'Attic, qui pose ce plancher (`sf2-enveloppe.ts`). Une frappe de kit écrite sans lui
// se couperait à la fin de sa note MIDI. Une zone de kit, ou qui porte
// `unCoup`, reçoit donc le relâchement le plus long que la norme permette, 8000 timecents, environ
// cent une secondes pour cent décibels : un décibel par seconde, rien d'audible sur une frappe, qui
// sonne ainsi jusqu'à la fin de son échantillon.
//
// LES CHARLEYS D'UN KIT S'ÉTOUFFENT L'UN L'AUTRE, 42, 44 et 46, par la classe exclusive 1, comme sur
// une batterie. Relevé le 2026-11-29 : le kit Standard de FluidR3 les met tous trois en classe 1,
// son TR-808 n'en met aucun.
//
// LES POINTS S'ÉCRIVENT SUR VINGT-QUATRE BITS, décision de Fabien du 2026-12-07 : les seize bits
// hauts dans `smpl`, les huit bas dans `sm24` (`sf2-ecriture.ts`). L'arrondi d'un point s'écarte du
// son de 256 fois moins qu'en seize bits, 48 dB plus bas. Le fichier y gagne un octet par point, la
// moitié du poids de ses échantillons.
//
// CE QUI NE SE TRADUIT PAS. `suiviVelocite` (`amp_veltrack`) demanderait un modulateur : le niveau
// d'une zone suit la vélocité par la courbe par défaut des lecteurs. Un son qui dépasse la pleine
// échelle ne peut s'écrire en entiers : l'échantillon est ramené sous elle, et le relevé le dit.
import { audioBoucleFondue, type Banque, type Zone } from "./clavier-banque";
import { GEN, ecrireSF2, plage, type EchantillonEcrit, type InstrumentEcrit, type PresetEcrit, type ZoneEcrite } from "./sf2-ecriture";

/** Un preset fait d'une banque du sampler. */
export interface PresetAttic {
  nom: string;
  banque: number;
  programme: number;
  source: Banque;
  /** Le relâchement des zones qui ne sonnent pas d'un coup, en secondes. */
  relachement: number;
  /** Le fondu cuit au raccord d'une boucle, en secondes ; vingt millisecondes à défaut, comme le sampler. */
  fonduBoucle?: number;
}

/** Ce que l'écriture a dû faire aux sons. */
export interface ReleveEcriture {
  echantillons: number;
  zones: number;
  /** Les échantillons ramenés sous la pleine échelle, et la plus forte réduction, en décibels. */
  ramenes: number;
  reductionMaxDb: number;
}

/** Le relâchement le plus long que la norme permette, en timecents : celui d'une zone qui sonne d'un coup. */
export const RELACHEMENT_UN_COUP = 8000;

/** Les charleys du General MIDI, fermé, à la pédale et ouvert, qui partagent une classe exclusive. */
const CHARLEYS = new Set([42, 44, 46]);

const enTimecents = (secondes: number) => Math.max(-12000, Math.min(8000, Math.round(1200 * Math.log2(Math.max(0.001, secondes)))));

/** L'accord en cents, en demi-tons et en cents restants, comme les générateurs 51 et 52 le portent. */
function accordEnGenerateurs(cents: number): ZoneEcrite {
  const arrondi = Math.round(cents);
  const gros = Math.trunc(arrondi / 100), fin = arrondi - gros * 100;
  const z: ZoneEcrite = [];
  if (gros) z.push([GEN.accordGros, gros]);
  if (fin) z.push([GEN.accordFin, fin]);
  return z;
}

/** Les touches d'une zone et leur accord, en cents : une plage, ou une touche par touche. */
function touchesDe(z: Zone): Array<{ basse: number; haute: number; cents: number }> {
  const parTouche = z.suitLaTouche === false ? 0 : (z.centsParTouche ?? 100);
  const accord = z.accord ?? 0;
  if (parTouche === 100 || z.basse === z.haute) return [{ basse: z.basse, haute: z.haute, cents: accord }];
  const touches: Array<{ basse: number; haute: number; cents: number }> = [];
  for (let k = z.basse; k <= z.haute; k++) touches.push({ basse: k, haute: k, cents: accord + (k - z.racine) * (parTouche - 100) });
  return touches;
}

/** Un nom d'échantillon de vingt caractères au plus : le preset, la racine, le côté. */
const nomEchantillon = (preset: string, racine: number, cote: string) => `${preset.slice(0, 12)} ${racine}${cote}`.slice(0, 20);

/** La plus grande valeur d'un point sur vingt-quatre bits. */
const PLEINE_ECHELLE_24 = 0x7fffff;

/**
 * Les échantillons d'un son, sur vingt-quatre bits, gain cuit et ramenés sous la pleine échelle s'il le
 * faut : les seize bits hauts de chaque point, et ses huit bits bas, tels que `smpl` et `sm24` les portent.
 */
function versVingtQuatreBits(audio: AudioBuffer, gain: number, releve: ReleveEcriture): Array<{ donnees: Int16Array; bas: Uint8Array }> {
  const voies = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, c) => audio.getChannelData(c));
  let crete = 0;
  for (const v of voies) for (let i = 0; i < v.length; i++) crete = Math.max(crete, Math.abs(v[i]));
  let k = gain;
  if (crete * gain > 1) {
    k = 1 / crete;
    releve.ramenes++;
    releve.reductionMaxDb = Math.max(releve.reductionMaxDb, 20 * Math.log10(crete * gain));
  }
  return voies.map((v) => {
    const donnees = new Int16Array(v.length), bas = new Uint8Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const p = Math.max(-PLEINE_ECHELLE_24 - 1, Math.min(PLEINE_ECHELLE_24, Math.round(v[i] * k * PLEINE_ECHELLE_24)));
      donnees[i] = p >> 8;
      bas[i] = p & 0xff;
    }
    return { donnees, bas };
  });
}

/**
 * Le fichier SoundFont de ces presets, et ce que l'écriture a fait aux sons.
 *
 * Deux presets ne peuvent porter la même banque et le même programme : un lecteur ne jouerait que
 * l'un des deux, et lequel dépend du lecteur. L'appelant les départage avant ; `doublonsDePresets`
 * les nomme.
 */
export function ecrirePresetsAttic(presets: readonly PresetAttic[], nom: string): { octets: ArrayBuffer; releve: ReleveEcriture } {
  if (doublonsDePresets(presets).length > 0) throw new RangeError("deux presets portent la même banque et le même programme");
  const releve: ReleveEcriture = { echantillons: 0, zones: 0, ramenes: 0, reductionMaxDb: 0 };
  const echantillons: EchantillonEcrit[] = [];
  const instruments: InstrumentEcrit[] = [];
  const ecrits: PresetEcrit[] = [];
  const tries = [...presets].sort((a, b) => a.banque - b.banque || a.programme - b.programme);
  for (const p of tries) {
    const zones: ZoneEcrite[] = [];
    // Un son partagé par plusieurs zones, au même gain et à la même boucle, ne s'écrit qu'une fois.
    const dejaEcrits = new Map<AudioBuffer, Map<string, number[]>>();
    for (const z of p.source.zones) {
      const sr = z.audio.sampleRate;
      const audio = z.boucle ? audioBoucleFondue(z.audio, z.boucle, (p.fonduBoucle ?? 0.02) * sr) : z.audio;
      const cle = `${z.gain ?? 1}|${z.boucle?.debut ?? ""}|${z.boucle?.fin ?? ""}`;
      const parCle = dejaEcrits.get(z.audio) ?? new Map<string, number[]>();
      let rangs = parCle.get(cle);
      if (!rangs) {
        const voies = versVingtQuatreBits(audio, z.gain ?? 1, releve);
        const premier = echantillons.length;
        rangs = voies.map(({ donnees, bas }, c) => {
          const stereo = voies.length === 2;
          echantillons.push({
            nom: nomEchantillon(p.nom, z.racine, stereo ? (c === 0 ? "L" : "R") : ""),
            donnees, bas, taux: sr, noteOriginale: Math.max(0, Math.min(127, Math.round(z.racine))),
            ...(z.boucle ? { boucle: [z.boucle.debut, z.boucle.fin] as [number, number] } : {}),
            ...(stereo ? { type: c === 0 ? 4 : 2, lien: premier + 1 - c } as const : {}),
          });
          return premier + c;
        });
        parCle.set(cle, rangs);
        dejaEcrits.set(z.audio, parCle);
      }
      const unCoup = p.source.kit === true || z.unCoup === true;
      const relachement = unCoup ? RELACHEMENT_UN_COUP : enTimecents(p.relachement);
      const velocites: ZoneEcrite = (z.velBasse ?? 0) > 0 || (z.velHaute ?? 127) < 127
        ? [[GEN.velocites, plage(z.velBasse ?? 0, z.velHaute ?? 127)]] : [];
      const classe: ZoneEcrite = p.source.kit && CHARLEYS.has(z.racine) ? [[GEN.classe, 1]] : [];
      const voies = rangs;
      for (const t of touchesDe(z)) {
        voies.forEach((rang, c) => {
          const pan: ZoneEcrite = voies.length === 2 ? [[GEN.pan, c === 0 ? -500 : 500]] : [];
          zones.push([
            [GEN.touches, plage(t.basse, t.haute)], ...velocites, ...pan, [GEN.relachement, relachement],
            ...accordEnGenerateurs(t.cents), ...(z.boucle ? [[GEN.modes, 1] as [number, number]] : []), ...classe,
            [GEN.racine, Math.max(0, Math.min(127, Math.round(z.racine)))], [GEN.echantillon, rang],
          ]);
        });
      }
    }
    releve.zones += zones.length;
    ecrits.push({ nom: p.nom, banque: p.banque, programme: p.programme, zones: [[[GEN.instrument, instruments.length]]] });
    instruments.push({ nom: p.nom, zones });
  }
  releve.echantillons = echantillons.length;
  return { octets: ecrireSF2(echantillons, instruments, ecrits, { nom }), releve };
}

/** Les couples banque et programme que plusieurs presets portent, écrits `banque.programme`. */
export function doublonsDePresets(presets: readonly Pick<PresetAttic, "banque" | "programme">[]): string[] {
  const vus = new Set<string>(), doublons = new Set<string>();
  for (const p of presets) {
    const cle = `${p.banque}.${p.programme}`;
    if (vus.has(cle)) doublons.add(cle); else vus.add(cle);
  }
  return [...doublons];
}

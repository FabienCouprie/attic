import { traduire } from "../i18n";
import { BORNES, bornesDeZone, type BornesEcrites, type DeplacementDesBornes } from "./sf2-boucle";
import {
  AUCUN_DECALAGE, ENVELOPPE_PAR_DEFAUT, additionnerEnveloppes, enveloppeDeZone, lireGenerateurEnveloppe,
  type GenerateursEnveloppe,
} from "./sf2-enveloppe";
import {
  AUCUN_DECALAGE_FILTRE, FILTRE_PAR_DEFAUT, additionnerFiltres, filtreDeZone, lireGenerateurFiltre, type GenerateursFiltre,
} from "./sf2-filtre";
import { deZone, lireDans, type Champs } from "./sf2-generateurs";
import {
  AUCUN_DECALAGE_HAUTEUR, HAUTEUR_PAR_DEFAUT, additionnerHauteurs, hauteurDeZone, lireGenerateurHauteur, type GenerateursHauteur,
} from "./sf2-hauteur";
import { presetDuRang } from "./sf2-repli";
import {
  chercherList, chercherSousChunk, lireChaine, lireInt8, lireQuatreCc, lireUint16, lireUint32, lireUint8,
} from "./sf2-riff";

export interface EchantillonSF2 {
  nom: string;
  debut: number;
  fin: number;
  debutBoucle: number;
  finBoucle: number;
  taux: number;
  noteOriginale: number;
  correction: number;
  type: number;
  /**
   * Les points de cet échantillon, quand ce ne sont pas ceux du fichier : `debut` et `fin` s'y lisent.
   * Absent pour tout échantillon lu d'un fichier ; posé par `sf2-fusion.ts` sur ceux qu'un SoundFont
   * ajouté apporte, ce qui évite de recopier les points du fichier chargé.
   */
  donnees?: Int16Array;
  /** Les huit bits bas de `donnees`, quand l'échantillon ajouté vient d'un fichier en 24 bits. */
  bas?: Uint8Array;
}

export interface ZoneInstrument {
  noteMin: number;
  noteMax: number;
  velMin: number;
  velMax: number;
  echantillonId: number;
  boucleActive: boolean;
  rootKey?: number;
  coarseTune?: number;
  fineTune?: number;
  attenuation?: number;
  pan?: number;
  /** Les cents qui séparent deux touches (générateur 56) ; absent, cent. */
  suiviClavier?: number;
  /** L'enveloppe de volume, valeurs absolues ; absente, ce sont les défauts de la norme. */
  enveloppe?: GenerateursEnveloppe;
  /** Générateur 57 : une note plus jeune de la même classe étouffe celle-ci. Zéro ou absent, aucune. */
  classeExclusive?: number;
  /** Le filtre et l'enveloppe de modulation, valeurs absolues ; absents, un filtre ouvert. */
  filtre?: GenerateursFiltre;
  /** Ce qui fait bouger la hauteur, valeurs absolues (`sf2-hauteur.ts`) ; absent, rien. */
  hauteur?: GenerateursHauteur;
  /** Ce qui déplace les bornes de l'échantillon et de sa boucle (`sf2-boucle.ts`) ; absent, rien. */
  bornes?: DeplacementDesBornes;
}

export interface InstrumentSF2 {
  nom: string;
  zones: ZoneInstrument[];
}

export interface PresetZone {
  noteMin: number;
  noteMax: number;
  velMin: number;
  velMax: number;
  instrumentIdx: number;
  coarseTune?: number;
  fineTune?: number;
  attenuation?: number;
  pan?: number;
  /** Les cents par touche que la zone de preset ajoute à ceux de l'instrument ; absent, aucun. */
  suiviClavier?: number;
  /** Ce que la zone de preset ajoute à l'enveloppe, au filtre et à la hauteur de l'instrument ; absents, rien. */
  enveloppe?: GenerateursEnveloppe;
  filtre?: GenerateursFiltre;
  hauteur?: GenerateursHauteur;
}

export interface PresetSF2 {
  nom: string;
  programme: number;
  banque: number;
  zones: PresetZone[];
}

export interface StructureSF2 {
  programme: number;
  nom: string;
  presets: PresetSF2[];
  echantillons: EchantillonSF2[];
  instruments: InstrumentSF2[];
  smpl: Int16Array;
  /** Les huit bits bas de chaque point de `smpl`, quand le fichier est en 24 bits : voir `sm24Entendu`. */
  sm24?: Uint8Array;
  bufferOriginal: ArrayBuffer;
}

/**
 * LES HUIT BITS BAS D'UN SOUNDFONT EN 24 BITS, le chunk `sm24`, lus depuis le 2026-12-05 sur l'ordre de
 * Fabien : avant, un fichier en 24 bits jouait en 16. Un point vaut `smpl` + `sm24` / 256, en unités de
 * seize bits.
 *
 * LA RÈGLE EST CELLE DE FLUIDSYNTH 2.6.3, mesurée sur des fichiers d'essai : le chunk n'est entendu que
 * si `ifil` dit une version 2 à partir de 2.04, et si sa taille vaut le nombre de points arrondi au pair
 * supérieur. Hors
 * de là, FluidSynth joue le fichier en 16 bits, et Attic aussi : un fichier sonne pareil dans les deux.
 * La fusion d'octets (`sf2-fusion-octets.ts`) suit la même règle.
 */
export const sm24Entendu = (majeur: number, mineur: number, taille: number, points: number): boolean =>
  majeur === 2 && mineur >= 4 && taille === points + (points % 2);

/**
 * Le nom que la banque se donne : le sous-chunk `INAM` de sa liste `INFO`.
 *
 * Rend la chaîne vide quand le fichier n'en porte pas, à charge de l'appelant de se replier.
 * Exportée pour être tenue par un test sans charger un fichier de cent cinquante mégaoctets.
 */
export function nomDeBanqueSF2(v: DataView, limite: number): string {
  const info = chercherList(v, 12, limite, "INFO");
  if (!info) return "";
  const inam = chercherSousChunk(v, info.pos, info.pos + info.taille, "INAM");
  if (!inam || inam.taille === 0) return "";
  return lireChaine(v, inam.pos, Math.min(inam.taille, 256));
}

// GenOper types used in SF2
const GEN_KEY_RANGE = 43;
const GEN_VEL_RANGE = 44;
const GEN_INSTRUMENT = 41;
const GEN_SAMPLE_ID = 53;
const GEN_SAMPLE_MODES = 54;
const GEN_OVERRIDING_ROOT_KEY = 58;
const GEN_EXCLUSIVE_CLASS = 57;

/**
 * LE NIVEAU, LA PLACE ET L'ACCORD D'UNE ZONE, que l'instrument et le preset écrivent tous deux.
 *
 * SIGNÉS, comme `lireDans` les lit. Lu sans signe, un panoramique de −500 devenait 65036, et toute zone
 * placée à gauche sortait à droite ; une atténuation de −214 dans un preset devenait 65 322 centibels,
 * et cinq presets de FluidR3 se taisaient.
 *
 * LE SUIVI DU CLAVIER, générateur 56, lu depuis le 2026-12-24, est le seul dont le défaut n'est pas nul : une
 * zone d'instrument qui ne l'écrit pas joue cent cents par touche, et une zone de preset n'y ajoute rien.
 */
interface NiveauEtAccord { pan: number; attenuation: number; coarseTune: number; fineTune: number; suiviClavier: number }
const NIVEAU_ET_ACCORD: Champs<NiveauEtAccord> = {
  17: "pan", 48: "attenuation", 51: "coarseTune", 52: "fineTune", 56: "suiviClavier",
};
const AUCUN_REGLAGE: Readonly<NiveauEtAccord> = { pan: 0, attenuation: 0, coarseTune: 0, fineTune: 0, suiviClavier: 0 };
/** Cent cents par touche, un demi-ton : le défaut de la norme pour une zone d'instrument. */
export const SUIVI_ENTIER = 100;
const REGLAGES_D_INSTRUMENT: Readonly<NiveauEtAccord> = { ...AUCUN_REGLAGE, suiviClavier: SUIVI_ENTIER };

/** Comment une zone d'instrument lit son échantillon : ce que le preset, lui, ne peut pas écrire. */
type LectureEchantillon = Pick<ZoneInstrument, "boucleActive" | "rootKey">;

export function analyserSF2(buffer: ArrayBuffer): StructureSF2 {
  const v = new DataView(buffer);
  if (lireQuatreCc(v, 0) !== "RIFF" || lireQuatreCc(v, 8) !== "sfbk") {
    throw new Error(traduire("msg.format_soundfont_invalide"));
  }
  const tailleFichier = lireUint32(v, 4);
  const limite = Math.min(buffer.byteLength, 12 + tailleFichier);

  const sdta = chercherList(v, 12, limite, "sdta");
  const pdta = chercherList(v, 12, limite, "pdta");

  if (!sdta || !pdta) throw new Error(traduire("msg.chunks_sdta_pdta_introuvables"));

  // --- Sample data ---
  const smplChunk = chercherSousChunk(v, sdta.pos, sdta.pos + sdta.taille, "smpl");
  if (!smplChunk) throw new Error(traduire("msg.chunk_smpl_introuvable"));
  const nbSamples = Math.floor(smplChunk.taille / 2);
  if (smplChunk.pos & 1) throw new Error(traduire("msg.chunk_smpl_mal_align"));
  const smpl = new Int16Array(buffer, smplChunk.pos, nbSamples);
  const sm24 = huitBitsBas(v, limite, sdta, nbSamples);

  // --- Sample headers (shdr) ---
  const shdrChunk = chercherSousChunk(v, pdta.pos, pdta.pos + pdta.taille, "shdr");
  if (!shdrChunk) throw new Error(traduire("msg.chunk_shdr_introuvable"));
  const nbEchantillons = Math.floor(shdrChunk.taille / 46) - 1; // last record is terminator
  const echantillons: EchantillonSF2[] = [];
  for (let i = 0; i < nbEchantillons; i++) {
    const base = shdrChunk.pos + i * 46;
    echantillons.push({
      nom: lireChaine(v, base, 20),
      debut: lireUint32(v, base + 20),
      fin: lireUint32(v, base + 24),
      debutBoucle: lireUint32(v, base + 28),
      finBoucle: lireUint32(v, base + 32),
      taux: lireUint32(v, base + 36),
        noteOriginale: lireUint8(v, base + 40),
        correction: lireInt8(v, base + 41),
        type: lireUint16(v, base + 44),
      });
  }

  // --- Instrument headers (inst) ---
  const instChunk = chercherSousChunk(v, pdta.pos, pdta.pos + pdta.taille, "inst");
  const ibagChunk = chercherSousChunk(v, pdta.pos, pdta.pos + pdta.taille, "ibag");
  const igenChunk = chercherSousChunk(v, pdta.pos, pdta.pos + pdta.taille, "igen");

  if (!instChunk || !ibagChunk || !igenChunk) throw new Error(traduire("msg.chunks_pdta_manquants"));

  const nbInstruments = Math.floor(instChunk.taille / 22) - 1;
  const nbIbag = Math.floor(ibagChunk.taille / 4);
  const nbIgen = Math.floor(igenChunk.taille / 4);

  function lireIbagIndex(i: number): number {
    if (i >= nbIbag) return nbIgen;
    return lireUint16(v, ibagChunk!.pos + i * 4);
  }

  const instruments: InstrumentSF2[] = [];
  for (let i = 0; i < nbInstruments; i++) {
    const instBase = instChunk.pos + i * 22;
    const nomInst = lireChaine(v, instBase, 20);
    const zoneDebut = lireUint16(v, instBase + 20);
    const zoneFin = i + 1 <= nbInstruments ? lireUint16(v, instChunk.pos + (i + 1) * 22 + 20) : nbIbag;

    const zones: ZoneInstrument[] = [];
    // ═══ LA ZONE GLOBALE D'UN INSTRUMENT VAUT POUR TOUTE ZONE QUI N'ÉCRIT PAS LE SIEN ═══
    //
    // La première zone d'un instrument qui ne nomme aucun échantillon donne ses générateurs par défaut
    // aux autres. FluidR3 y écrit l'enveloppe de 132 de ses 193 instruments ; Timbres of Heaven, la
    // boucle qu'emploient 126 de ses 366 presets, dont les notes s'arrêtaient à la fin de l'échantillon
    // tant qu'elle n'était pas lue. Un générateur local REMPLACE le global, même quand il vaut zéro,
    // comme dans FluidSynth : voir `soundfont-zone-globale.test.ts`.
    let enveloppeGlobale: Partial<GenerateursEnveloppe> = {}, filtreGlobal: Partial<GenerateursFiltre> = {};
    let reglagesGlobaux: Partial<NiveauEtAccord> = {}, lectureGlobale: Partial<LectureEchantillon> = {};
    let bornesGlobales: Partial<BornesEcrites> = {}, hauteurGlobale: Partial<GenerateursHauteur> = {}, classeGlobale = 0;
    for (let zi = zoneDebut; zi < Math.min(zoneFin, nbIbag); zi++) {
      const genDebut = lireIbagIndex(zi);
      const genFin = lireIbagIndex(zi + 1);

      let noteMin = 0, noteMax = 127;
      let velMin = 0, velMax = 127;
      let echantillonId = -1;
      const enveloppe: Partial<GenerateursEnveloppe> = {}, filtre: Partial<GenerateursFiltre> = {};
      const reglages: Partial<NiveauEtAccord> = {}, lecture: Partial<LectureEchantillon> = {}, bornes: Partial<BornesEcrites> = {};
      const hauteur: Partial<GenerateursHauteur> = {};
      let classeExclusive: number | undefined;

      for (let gi = genDebut; gi < Math.min(genFin, nbIgen); gi++) {
        const genBase = igenChunk.pos + gi * 4;
        const type = lireUint16(v, genBase);
        const valeur = lireUint16(v, genBase + 2);

        if (lireGenerateurEnveloppe(enveloppe, type, valeur) || lireGenerateurFiltre(filtre, type, valeur)
          || lireGenerateurHauteur(hauteur, type, valeur)
          || lireDans(NIVEAU_ET_ACCORD, reglages, type, valeur) || lireDans(BORNES, bornes, type, valeur)) continue;
        if (type === GEN_KEY_RANGE) {
          noteMin = valeur & 0xFF;
          noteMax = (valeur >> 8) & 0xFF;
        } else if (type === GEN_VEL_RANGE) {
          velMin = valeur & 0xFF;
          velMax = (valeur >> 8) & 0xFF;
        } else if (type === GEN_SAMPLE_ID) {
          echantillonId = valeur;
        } else if (type === GEN_SAMPLE_MODES) {
          const loopMode = valeur & 0x03;
          lecture.boucleActive = (loopMode === 1 || loopMode === 3);
        } else if (type === GEN_OVERRIDING_ROOT_KEY) {
          // −1, soit 65535, rend la touche de l'échantillon, et remplace donc celle de la zone globale.
          lecture.rootKey = valeur === 0xFFFF ? undefined : valeur & 0x7F;
        } else if (type === GEN_EXCLUSIVE_CLASS) {
          classeExclusive = valeur;
        }
      }

      if (echantillonId >= 0 && echantillonId < nbEchantillons) {
        zones.push({
          noteMin, noteMax, velMin, velMax, echantillonId,
          ...deZone(lectureGlobale, lecture, { boucleActive: false }),
          ...deZone(reglagesGlobaux, reglages, REGLAGES_D_INSTRUMENT),
          enveloppe: enveloppeDeZone(enveloppeGlobale, enveloppe, ENVELOPPE_PAR_DEFAUT),
          classeExclusive: classeExclusive ?? classeGlobale, filtre: filtreDeZone(filtreGlobal, filtre, FILTRE_PAR_DEFAUT),
          hauteur: hauteurDeZone(hauteurGlobale, hauteur, HAUTEUR_PAR_DEFAUT), bornes: bornesDeZone(bornesGlobales, bornes),
        });
      } else if (zi === zoneDebut && echantillonId === -1) {
        enveloppeGlobale = enveloppe;
        filtreGlobal = filtre;
        reglagesGlobaux = reglages;
        lectureGlobale = lecture;
        bornesGlobales = bornes;
        hauteurGlobale = hauteur;
        classeGlobale = classeExclusive ?? 0;
      }
    }

    instruments.push({ nom: nomInst, zones });
  }

  // --- Preset headers (phdr) ---
  const phdrChunk = chercherSousChunk(v, pdta.pos, pdta.pos + pdta.taille, "phdr");
  const pbagChunk = chercherSousChunk(v, pdta.pos, pdta.pos + pdta.taille, "pbag");
  const pgenChunk = chercherSousChunk(v, pdta.pos, pdta.pos + pdta.taille, "pgen");
  if (!phdrChunk || !pbagChunk || !pgenChunk) throw new Error(traduire("msg.chunks_pdta_manquants"));

  const nbPresets = Math.floor(phdrChunk.taille / 38) - 1;
  const nbPbag = Math.floor(pbagChunk.taille / 4);
  const nbPgen = Math.floor(pgenChunk.taille / 4);

  function lirePbagIndex(i: number): number {
    if (i >= nbPbag) return nbPgen;
    return lireUint16(v, pbagChunk!.pos + i * 4);
  }

  const presets: PresetSF2[] = [];
  for (let i = 0; i < nbPresets; i++) {
    const base = phdrChunk.pos + i * 38;
    const zoneDebut = lireUint16(v, base + 24);
    const zoneFin = i + 1 < nbPresets
      ? lireUint16(v, phdrChunk.pos + (i + 1) * 38 + 24)
      : nbPbag;

    const zones: PresetZone[] = [];
    // Une zone de preset DÉCALE ce que l'instrument écrit. Sa zone globale, elle, suit la même règle que
    // celle de l'instrument : un générateur local la REMPLACE, il ne s'y ajoute pas. L'atténuation,
    // l'accord et le panoramique s'y ajoutaient jusqu'au 2026-12-22 : 300 centibels en global et 100 en
    // local en valaient 400.
    let enveloppeGlobale: Partial<GenerateursEnveloppe> = {}, filtreGlobal: Partial<GenerateursFiltre> = {};
    let reglagesGlobaux: Partial<NiveauEtAccord> = {}, hauteurGlobale: Partial<GenerateursHauteur> = {};
    for (let zi = zoneDebut; zi < Math.min(zoneFin, nbPbag); zi++) {
      const genDebut = lirePbagIndex(zi);
      const genFin = lirePbagIndex(zi + 1);

      let noteMin = 0, noteMax = 127;
      let velMin = 0, velMax = 127;
      let instrumentIdx = -1;
      const enveloppe: Partial<GenerateursEnveloppe> = {}, filtre: Partial<GenerateursFiltre> = {};
      const reglages: Partial<NiveauEtAccord> = {}, hauteur: Partial<GenerateursHauteur> = {};

      for (let gi = genDebut; gi < Math.min(genFin, nbPgen); gi++) {
        const genBase = pgenChunk.pos + gi * 4;
        const type = lireUint16(v, genBase);
        const valeur = lireUint16(v, genBase + 2);

        if (lireGenerateurEnveloppe(enveloppe, type, valeur) || lireGenerateurFiltre(filtre, type, valeur)
          || lireGenerateurHauteur(hauteur, type, valeur) || lireDans(NIVEAU_ET_ACCORD, reglages, type, valeur)) continue;
        if (type === GEN_KEY_RANGE) {
          noteMin = valeur & 0xFF;
          noteMax = (valeur >> 8) & 0xFF;
        } else if (type === GEN_VEL_RANGE) {
          velMin = valeur & 0xFF;
          velMax = (valeur >> 8) & 0xFF;
        } else if (type === GEN_INSTRUMENT) {
          instrumentIdx = valeur;
        }
      }

      if (instrumentIdx >= 0 && instrumentIdx < nbInstruments) {
        zones.push({
          noteMin, noteMax, velMin, velMax,
          instrumentIdx,
          ...deZone(reglagesGlobaux, reglages, AUCUN_REGLAGE),
          enveloppe: enveloppeDeZone(enveloppeGlobale, enveloppe, AUCUN_DECALAGE),
          filtre: filtreDeZone(filtreGlobal, filtre, AUCUN_DECALAGE_FILTRE),
          hauteur: hauteurDeZone(hauteurGlobale, hauteur, AUCUN_DECALAGE_HAUTEUR),
        });
      } else if (zi === zoneDebut && instrumentIdx === -1) {
        // La première zone, et elle seule : FluidSynth écarte une zone sans instrument qui vient après.
        enveloppeGlobale = enveloppe;
        filtreGlobal = filtre;
        reglagesGlobaux = reglages;
        hauteurGlobale = hauteur;
      }
    }

    presets.push({
      nom: lireChaine(v, base, 20),
      programme: lireUint16(v, base + 20),
      banque: lireUint16(v, base + 22),
      zones,
    });
  }
  const programme = presets.length > 0 ? presets[0].programme : 0;

  // LE NOM DE LA BANQUE EST CELUI DE LA BANQUE, ET NON DE SON PREMIER PRESET.
  //
  // Il était pris sur `presets[0]`, c'est-à-dire sur le premier preset dans l'ORDRE DU FICHIER, qui
  // n'a aucune raison d'être représentatif. Relevé par Fabien sur une banque General MIDI de cent
  // quatre-vingt-neuf presets : son premier est « Gun Shot », le programme 127, et c'est donc « Gun
  // Shot » que l'interface annonçait pour la banque entière — pendant qu'elle affichait par
  // ailleurs « Yamaha Grand Piano », le preset réellement retenu pour le programme 0. Deux noms
  // pour deux choses différentes, dont un faux, et de quoi croire que le moteur joue autre chose
  // que ce qu'on lui demande.
  //
  // LE VRAI NOM EST DANS LE FICHIER : le sous-chunk `INAM` de la liste `INFO`, que la spécification
  // SF2 réserve précisément à cela. Le repli sur le premier preset ne sert plus que pour un fichier
  // qui n'en porterait pas.
  const nom = nomDeBanqueSF2(v, limite) || (presets.length > 0 ? presets[0].nom : "");

  return { programme, nom, presets, echantillons, instruments, smpl, ...(sm24 ? { sm24 } : {}), bufferOriginal: buffer };
}

/** Le `sm24` du fichier, s'il est entendu ; sinon rien, et le fichier joue en 16 bits. */
function huitBitsBas(v: DataView, limite: number, sdta: { pos: number; taille: number }, points: number): Uint8Array | undefined {
  const info = chercherList(v, 12, limite, "INFO");
  const ifil = info ? chercherSousChunk(v, info.pos, info.pos + info.taille, "ifil") : null;
  const sm24 = chercherSousChunk(v, sdta.pos, sdta.pos + sdta.taille, "sm24");
  if (!ifil || ifil.taille < 4 || !sm24) return undefined;
  if (!sm24Entendu(lireUint16(v, ifil.pos), lireUint16(v, ifil.pos + 2), sm24.taille, points)) return undefined;
  return new Uint8Array(v.buffer, sm24.pos, points);
}

/** Une zone d'instrument retenue pour jouer une note, ses réglages de preset déjà ajoutés. */
export interface ZoneJouee {
  echantillon: EchantillonSF2;
  zone: ZoneInstrument;
  donnees: Int16Array;
  /** Les huit bits bas de `donnees`, d'un fichier en 24 bits ; absents, les points sont sur seize bits. */
  bas?: Uint8Array;
  instrumentIdx: number;
  /** L'atténuation de l'instrument et du preset additionnés, à `PART_D_ATTENUATION`, NON bornée : la vélocité s'y ajoute avant le bornage (`sf2-velocite.ts`). */
  attenuationDesZones: number;
}

/**
 * LA PART DE L'ATTÉNUATION ÉCRITE QUI SE JOUE : quarante pour cent, et non la totalité, depuis le
 * 2026-12-22. Le matériel E-mu, sur lequel les banques se règlent à l'oreille, n'applique que cette part
 * du générateur 48 d'une zone d'instrument ou de preset, et FluidSynth le suit (`EMU_ATTENUATION_FACTOR`
 * de `fluid_defsfont.c`). Appliquée en entier, elle déséquilibrait de quinze décibels les instruments de
 * FluidR3.
 *
 * LA RÈGLE EST CELLE DE FLUIDSYNTH 2.6.3, mesurée sur un fichier d'essai : l'instrument et le preset
 * s'additionnent avec leur signe et SANS BORNAGE, 2 000 centibels écrits en jouant 800 ; la part s'y
 * applique ; la vélocité et les contrôleurs s'ajoutent ENSUITE, en entier ; la somme est bornée en
 * dernier. Voir `soundfont-attenuation-fluidsynth.test.ts`. La structure lue du fichier garde les
 * valeurs écrites : seule la zone jouée porte la part.
 */
const PART_D_ATTENUATION = 0.4;

export function chercherZonesInstrument(sf: StructureSF2, noteMidi: number, velocite: number, programme = 0, banque = 0): ZoneJouee[] {
  // Le preset demandé, sinon son remplaçant General MIDI : voir `sf2-repli.ts`.
  const { preset } = presetDuRang(sf.presets, programme, banque);
  if (!preset) return sf.instruments.length > 0 ? zonesDeLInstrument(sf, 0, undefined, noteMidi, velocite) : [];

  // ═══ LA PREMIÈRE ZONE DE PRESET QUI SONNE, ET NON LA PREMIÈRE QUI COUVRE LA NOTE ═══
  //
  // Un kit de percussion range ses sons dans plusieurs instruments : dans FluidR3, les huit zones du
  // kit « Standard » couvrent toutes les touches 0 à 127, et c'est l'instrument de chacune qui n'a
  // que quelques touches. S'arrêter à la première zone qui couvrait la note rendait la grosse caisse
  // muette, « Misc. Percussion » n'ayant pas la 36 : relevé le 2026-11-24, 33 presets de FluidR3 sur
  // 189 avaient ainsi des notes muettes, dont ses 31 kits. La règle est de Fabien, le même jour. Elle
  // ne change rien à un preset dont la première zone sonnait déjà, et n'additionne pas les couches :
  // un preset à deux zones qui sonnent toutes deux n'en joue qu'une. Voir `soundfont-zones.test.ts`.
  for (const presetZone of preset.zones) {
    if (noteMidi < presetZone.noteMin || noteMidi > presetZone.noteMax ||
        velocite < presetZone.velMin || velocite > presetZone.velMax) continue;
    const matches = zonesDeLInstrument(sf, presetZone.instrumentIdx, presetZone, noteMidi, velocite);
    if (matches.length > 0) return matches;
  }
  return [];
}

/** Les zones d'un instrument qui jouent une note, avec les réglages de la zone de preset ajoutés. */
function zonesDeLInstrument(
  sf: StructureSF2, instrumentIdx: number, presetZone: PresetZone | undefined, noteMidi: number, velocite: number,
): ZoneJouee[] {
  const inst = sf.instruments[instrumentIdx];
  if (!inst) return [];

  const matches: ZoneJouee[] = [];

  for (const zone of inst.zones) {
    if (noteMidi < zone.noteMin || noteMidi > zone.noteMax ||
        velocite < zone.velMin || velocite > zone.velMax) continue;

    const ech = sf.echantillons[zone.echantillonId];
    if (!ech || ech.debut >= ech.fin) continue;

    // La norme borne la somme de 0 à 1440 centibels : une atténuation négative ne devient pas un gain.
    const sommeAttenuation = PART_D_ATTENUATION * ((zone.attenuation ?? 0) + (presetZone?.attenuation ?? 0));
    const finalAttenuation = Math.max(0, Math.min(1440, sommeAttenuation));
    const finalPan = Math.max(-500, Math.min(500, (zone.pan ?? 0) + (presetZone?.pan ?? 0)));
    const combinedZone: ZoneInstrument = {
      ...zone,
      coarseTune: (zone.coarseTune ?? 0) + (presetZone?.coarseTune ?? 0),
      fineTune: (zone.fineTune ?? 0) + (presetZone?.fineTune ?? 0),
      suiviClavier: (zone.suiviClavier ?? SUIVI_ENTIER) + (presetZone?.suiviClavier ?? 0),
      attenuation: finalAttenuation,
      pan: finalPan,
      enveloppe: additionnerEnveloppes(zone.enveloppe ?? ENVELOPPE_PAR_DEFAUT, presetZone?.enveloppe),
      filtre: additionnerFiltres(zone.filtre ?? FILTRE_PAR_DEFAUT, presetZone?.filtre),
      hauteur: additionnerHauteurs(zone.hauteur ?? HAUTEUR_PAR_DEFAUT, presetZone?.hauteur),
    };

    matches.push({
      echantillon: ech,
      zone: combinedZone,
      donnees: ech.donnees ?? sf.smpl,
      bas: ech.donnees ? ech.bas : sf.sm24,
      instrumentIdx,
      attenuationDesZones: sommeAttenuation,
    });
  }

  return matches;
}

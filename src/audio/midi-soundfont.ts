// audio/midi-soundfont.ts — Le rendu par echantillons d'un SoundFont.
//
// Une part de ce qui tenait dans un seul fichier, decoupee selon ses dependances.
//
// ═══ CHAQUE VOIX SUIT L'ENVELOPPE DE VOLUME QUE LE SOUNDFONT DÉCRIT ═══
//
// Avant le 2026-11-28, chaque note s'éteignait par un fondu de cinq millisecondes à la fin exacte de
// sa durée MIDI, quoi que le fichier écrive : une nappe de cordes coupait net, une caisse claire
// s'arrêtait au relâchement de sa touche. La voix suit désormais `CourseEnveloppe` de
// `sf2-enveloppe.ts` : retard, attaque, maintien, chute, palier, puis le RELÂCHEMENT, qui part de la
// fin MIDI et prolonge le son au-delà. Le tampon s'allonge donc de la queue la plus longue, la boucle
// de l'échantillon continue de tourner pendant le relâchement, et un échantillon sans boucle s'arrête
// à sa fin, comme avant.

import type { StructureSF2, ZoneJouee } from "./soundfont";
import { SUIVI_ENTIER, chercherZonesInstrument } from "./soundfont";
import type { NoteEvenement } from "./midi-sequence";
import { hauteurJouee } from "./note";
import { frequenceDeTravail } from "./frequence-de-travail";
import { CourseEnveloppe, ENVELOPPE_PAR_DEFAUT, RELACHEMENT_ETOUFFE, enveloppeEnSecondes } from "./sf2-enveloppe";
import { CourseModulation, FILTRE_PAR_DEFAUT, FiltreVoix, filtreOuvert, modulationEnSecondes } from "./sf2-filtre";
import { HAUTEUR_PAR_DEFAUT, hauteurFixe, modulationDeHauteur } from "./sf2-hauteur";
import { attenuationJouee } from "./sf2-velocite";
import type { ChangementControleur } from "./midi";
import { CourbeControleurs, GainParBlocs, partADroite, partAGauche } from "./sf2-controleurs";
import { noterRang } from "./sf2-repli";
import { lectureJouee, type LectureJouee } from "./sf2-boucle";
import { refuserTropLong } from "./echecs-lisibles";
import { SouffleDeRendu, type RenduCoopératif } from "./souffle-de-rendu";
import { RapportParBlocs, echantillonsPourParcourir, moletteBouge } from "./molette";

/**
 * LE GAIN GÉNÉRAL DU SOUNDFONT, par lequel toute voix est multipliée : 0,8 jusqu'au 2026-12-23, et 4,5 dB de
 * moins depuis, par décision de Fabien. L'atténuation des zones ne se joue plus qu'à quarante pour cent
 * (`PART_D_ATTENUATION`, `soundfont.ts`), ce qui rendait le General MIDI de FluidR3 plus fort de 3 à 8 dB que
 * les synthés du compositeur, accordés sur lui et sans la marge de volume pour le suivre.
 *
 * CE N'EST PAS UNE NORME : un synthétiseur choisit son gain, et FluidSynth laisse régler le sien. Changer
 * cette valeur déplace tout rendu au SoundFont, et demande d'accorder de nouveau `dosageSynthe` et les
 * batteries de `communs.json`. Tenu par `soundfont-gain-general.test.ts`.
 */
export const GAIN_GENERAL_SF2 = 0.8 * 10 ** (-4.5 / 20);

/** Une note jouée par une zone, prête à rendre : tout ce que la boucle d'échantillons lit. */
interface Voix {
  match: ZoneJouee;
  debutEch: number;
  /** Échantillons de sortie qu'elle occupe, relâchement compris et fin d'échantillon comprise. */
  nbEch: number;
  /** Le pas de lecture de l'échantillon à l'attaque. */
  ratio: number;
  /** Le rapport du pas à `ratio`, par blocs, quand la molette ou la zone fait bouger la hauteur, sinon rien. */
  rapport: RapportParBlocs | null;
  gain: number;
  /** Le gain par blocs quand le volume ou l'expression du canal change pendant la voix, sinon rien. */
  parBlocs: GainParBlocs | null;
  gainGauche: number;
  gainDroite: number;
  /** Les deux côtés par blocs quand le panoramique du canal change pendant la voix, sinon rien. */
  cotesParBlocs: { gauche: GainParBlocs; droite: GainParBlocs } | null;
  /** Où elle lit son échantillon, et la boucle où elle tourne, à la règle de FluidSynth (`sf2-boucle.ts`). */
  lecture: LectureJouee;
  enveloppe: CourseEnveloppe;
  /** Le passe-bas de la zone, ou rien quand il est ouvert : voir `sf2-filtre.ts`. */
  filtre: FiltreVoix | null;
}

/**
 * La place d'une voix, en dixièmes de pour cent : la zone plus le canal, que `partADroite` borne ensemble. LE TYPE
 * DE L'ÉCHANTILLON, gauche ou droite, n'y entre pas : FluidSynth l'ignore, et une paire stéréo tient ses côtés de ses zones.
 */
const placeA = (match: ZoneJouee, courbe: CourbeControleurs) => (instant: number) =>
  (match.zone.pan ?? 0) + courbe.panoramiqueA(instant);

function preparerVoix(
  match: ZoneJouee, n: NoteEvenement, sr: number, vol: number, courbe: CourbeControleurs, etouffe?: number,
): Voix | null {
  const ech = match.echantillon;
  const zone = match.zone;
  // UNE BOUCLE ÉCRITE HORS DE L'ÉCHANTILLON se corrige comme FluidSynth le fait, et la zone déplace la boucle
  // et les bornes : voir `sf2-boucle.ts`.
  const lecture = lectureJouee(ech, match.donnees.length, zone.boucleActive, zone.bornes);
  if (!lecture) return null;

  const rootNote = zone.rootKey ?? ech.noteOriginale;
  // LA HAUTEUR JOUÉE, ÉCART DU PITCH BEND COMPRIS ; la zone, elle, a été choisie sur la touche entière,
  // comme le fait un synthétiseur. Voir `Note.ecart`.
  //
  // LE SUIVI DU CLAVIER (générateur 56) ne réduit que la distance de la touche à la touche d'origine : l'accord
  // de la zone, la correction de l'échantillon et le pitch bend jouent en entier, comme dans FluidSynth. Écrit en
  // écart au suivi entier, il laisse au bit près la hauteur d'une zone qui ne le règle pas.
  const suivi = ((zone.suiviClavier ?? SUIVI_ENTIER) - SUIVI_ENTIER) / 100 * (n.note - rootNote);
  const noteDiff = hauteurJouee(n) - rootNote + (zone.coarseTune ?? 0) + (ech.correction + (zone.fineTune ?? 0)) / 100 + suivi;
  const sampleRate = ech.taux || sr;
  const ratio = (sampleRate / sr) * (2 ** (noteDiff / 12));
  // La vélocité, le volume et l'expression du canal ne multiplient pas l'amplitude : ils s'ajoutent à
  // l'atténuation des zones, en courbe concave, avant le bornage, comme les modulateurs par défaut de
  // FluidSynth. Voir `sf2-velocite.ts` et `sf2-controleurs.ts`.
  const gainA = (instant: number) =>
    vol * GAIN_GENERAL_SF2 * Math.pow(10, -attenuationJouee(match.attenuationDesZones + courbe.attenuationA(instant), n.velocite) / 200);
  const gain = gainA(n.debut);
  const place = placeA(match, courbe);
  const pan = place(n.debut);

  const tenue = Math.floor((n.fin - n.debut) * sr);
  const debutEch = Math.max(0, Math.floor(n.debut * sr));
  const etouffement = etouffe === undefined ? undefined : { debut: etouffe - debutEch, relachement: RELACHEMENT_ETOUFFE };
  const enveloppe = new CourseEnveloppe(enveloppeEnSecondes(zone.enveloppe ?? ENVELOPPE_PAR_DEFAUT, n.note), sr, tenue, etouffement);
  const f = zone.filtre ?? FILTRE_PAR_DEFAUT, h = zone.hauteur ?? HAUTEUR_PAR_DEFAUT;
  // UNE SEULE ENVELOPPE DE MODULATION, pour la coupure (11) et pour la hauteur (7).
  const modulation = f.versCoupure !== 0 || h.deLEnveloppe !== 0
    ? new CourseModulation(modulationEnSecondes(f, n.note), sr, tenue, etouffement) : null;
  const filtre = filtreOuvert(f) ? null : new FiltreVoix(f, sr, modulation);
  // LA MOLETTE DE LA NOTE (`Note.molette`), LES LFO ET L'ENVELOPPE DE LA ZONE font varier le pas de lecture par
  // blocs de 64 échantillons, comme FluidSynth : voir `molette.ts` et `sf2-hauteur.ts`. Une voix sans rien de
  // cela garde son pas fixe, au bit près.
  const fixe = hauteurFixe(h);
  const rapport = fixe && !moletteBouge(n) ? null
    : new RapportParBlocs(n, sr, debutEch, n.debut, fixe ? null : modulationDeHauteur(h, sr, modulation));
  // Sans boucle, la voix ne dure pas plus que son échantillon, quoi que dise le relâchement : un
  // relâchement de vingt-neuf secondes sur une frappe de trois dixièmes n'allonge pas le tampon.
  const srcLen = lecture.fin - lecture.debut;
  const finEchantillon = lecture.boucle ? Infinity
    : rapport ? echantillonsPourParcourir(rapport, ratio, srcLen, enveloppe.longueur)
    : Math.ceil(srcLen / ratio);
  const nbEch = Math.min(enveloppe.longueur, finEchantillon);
  const parBlocs = courbe.constanteEntre(n.debut, (debutEch + nbEch) / sr) ? null : new GainParBlocs(gainA, debutEch, sr, n.debut);
  // UN PANORAMIQUE QUI BOUGE PENDANT LA VOIX la déplace par blocs, comme le volume : voir `sf2-controleurs.ts`.
  const cotesParBlocs = courbe.panoramiqueConstantEntre(n.debut, (debutEch + nbEch) / sr) ? null : {
    gauche: new GainParBlocs((t) => partAGauche(place(t)), debutEch, sr, n.debut),
    droite: new GainParBlocs((t) => partADroite(place(t)), debutEch, sr, n.debut),
  };
  return {
    match, debutEch, nbEch, ratio, rapport, gain, parBlocs, cotesParBlocs,
    gainGauche: partAGauche(pan), gainDroite: partADroite(pan), lecture, enveloppe, filtre,
  };
}

function* jouerVoixEtapes(v: Voix, gauche: Float32Array, droite: Float32Array): Generator<void, void, void> {
  const { match, ratio, rapport, gain, parBlocs, gainGauche, gainDroite, cotesParBlocs, enveloppe, debutEch, filtre } = v;
  const { depart, boucle } = v.lecture;
  const donnees = match.donnees;
  // UN FICHIER EN 24 BITS ajoute à chaque point ses huit bits bas, en fraction de l'unité de seize bits
  // (`sm24Entendu`, dans `soundfont.ts`) : la suite du calcul reste celle d'un point de seize bits.
  const bas = match.bas;
  const srcDebut = v.lecture.debut;
  const srcLen = v.lecture.fin - srcDebut;
  const boucleActive = boucle !== null;
  const debutBoucle = boucle?.debut ?? 0;
  const finBoucle = boucle?.fin ?? 0;
  const longueurBoucle = finBoucle - debutBoucle;

  let dansLaBoucle = false;
  // Le chemin parcouru dans l'échantillon, déroulé, quand le pas varie : la somme des pas déjà faits.
  let parcouru = depart;
  for (let j = 0; j < v.nbEch; j++) {
    const posSortie = debutEch + j;
    if (posSortie >= gauche.length) break;

    let srcPos = rapport ? parcouru : depart + j * ratio;
    if (rapport) parcouru += ratio * rapport.suivant();

    // ON BOUCLE AVANT DE LIRE, comme avant : la position revient dans la boucle, puis on lit
    // autour d'elle. `dansLaBoucle` retient qu'on y est, et ce drapeau compte — voir plus bas.
    dansLaBoucle = boucleActive && longueurBoucle > 0
      && srcPos >= debutBoucle + longueurBoucle;
    if (dansLaBoucle) srcPos = debutBoucle + ((srcPos - debutBoucle) % longueurBoucle);

    if (!boucleActive && srcDebut + Math.floor(srcPos) + 1 >= srcDebut + srcLen) {
      break;
    }

    // ═══ CUBIQUE, ET NON PLUS LINÉAIRE, SUR UN SON QUI BOUCLE ═══
    //
    // Ce chemin TRANSPOSE une note d'une banque SF2 : l'interpolateur décide de ce qu'on entend,
    // et il était linéaire. Ce que cela coûtait est mesuré dans `interpolation.test.ts` : vingt
    // décibels de parasites de plus qu'un cubique, 33,7 dB contre 55,8 sur une octave vers le bas.
    //
    // Le noyau de `echantillonCubique` est écrit ici, à la main, pour les quatre points : l'appeler
    // avec une fermeture par échantillon coûtait cher sur un MIDI de plusieurs milliers de notes.
    // Les opérations sont les mêmes, dans le même ordre.
    const position = srcDebut + srcPos;
    const indice = Math.floor(position);
    const fraction = position - indice;
    let rel = indice - 1 - srcDebut;
    if (boucleActive && longueurBoucle > 0) {
      if (rel >= finBoucle) rel = debutBoucle + ((rel - finBoucle) % longueurBoucle);
      else if (rel < debutBoucle && dansLaBoucle) rel = finBoucle - ((debutBoucle - rel) % longueurBoucle);
    }
    let k = srcDebut + Math.min(srcLen - 1, Math.max(0, rel));
    const p0 = bas ? donnees[k] + bas[k] / 256 : donnees[k];

    rel = indice - srcDebut;
    if (boucleActive && longueurBoucle > 0) {
      if (rel >= finBoucle) rel = debutBoucle + ((rel - finBoucle) % longueurBoucle);
      else if (rel < debutBoucle && dansLaBoucle) rel = finBoucle - ((debutBoucle - rel) % longueurBoucle);
    }
    k = srcDebut + Math.min(srcLen - 1, Math.max(0, rel));
    const p1 = bas ? donnees[k] + bas[k] / 256 : donnees[k];

    rel = indice + 1 - srcDebut;
    if (boucleActive && longueurBoucle > 0) {
      if (rel >= finBoucle) rel = debutBoucle + ((rel - finBoucle) % longueurBoucle);
      else if (rel < debutBoucle && dansLaBoucle) rel = finBoucle - ((debutBoucle - rel) % longueurBoucle);
    }
    k = srcDebut + Math.min(srcLen - 1, Math.max(0, rel));
    const p2 = bas ? donnees[k] + bas[k] / 256 : donnees[k];

    rel = indice + 2 - srcDebut;
    if (boucleActive && longueurBoucle > 0) {
      if (rel >= finBoucle) rel = debutBoucle + ((rel - finBoucle) % longueurBoucle);
      else if (rel < debutBoucle && dansLaBoucle) rel = finBoucle - ((debutBoucle - rel) % longueurBoucle);
    }
    k = srcDebut + Math.min(srcLen - 1, Math.max(0, rel));
    const p3 = bas ? donnees[k] + bas[k] / 256 : donnees[k];

    const t2 = fraction * fraction;
    const t3 = t2 * fraction;
    const lu = p1
      + 0.5 * (p2 - p0) * fraction
      + (p0 - 2.5 * p1 + 2 * p2 - 0.5 * p3) * t2
      + (-0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3) * t3;
    const g = filtre ? filtre.traiter(lu) : lu;
    const mono = (g / 32768) * (parBlocs ? parBlocs.suivant() : gain) * enveloppe.suivant();
    gauche[posSortie] += mono * (cotesParBlocs ? cotesParBlocs.gauche.suivant() : gainGauche);
    droite[posSortie] += mono * (cotesParBlocs ? cotesParBlocs.droite.suivant() : gainDroite);
    if ((j & 16383) === 16383) yield;
  }
}

function jouerVoix(v: Voix, gauche: Float32Array, droite: Float32Array): void {
  for (const _ of jouerVoixEtapes(v, gauche, droite)) { /* le rendu synchrone ne rend pas la main */ }
}

/**
 * Une note à rendre, et l'instrument qu'elle joue quand ce n'est pas celui de l'appel.
 *
 * UN CANAL QUI CHANGE D'INSTRUMENT SE REND EN UN SEUL APPEL, chaque note au sien (`midi-programmes.ts`).
 * Un appel par instrument normaliserait chaque passage à part, et le niveau de l'un par rapport à
 * l'autre ne serait plus celui du fichier. Le champ ne s'appelle pas `instrument`, celui que la lecture
 * pose sur une note : un appelant qui impose le sien en rendant des notes lues le verrait ignoré.
 */
export type NoteAuRang = NoteEvenement & { rang?: { programme: number; banque: number } };

/** Une zone qui joue une note, et l'échantillon de sortie où la note part. */
interface Jouee { match: ZoneJouee; n: NoteEvenement; debutEch: number }

/**
 * ═══ LA CLASSE EXCLUSIVE : UNE NOTE PLUS JEUNE ÉTOUFFE LES VOIX DE SA CLASSE ═══
 *
 * Générateur 57. Le charleston ouvert, le fermé et la pédale d'un kit partagent une classe : une
 * frappe de l'un fait taire l'autre, comme sur une vraie batterie. Avant l'enveloppe de volume,
 * l'absence de cette règle ne s'entendait pas, chaque note s'éteignant à sa fin MIDI ; avec le
 * relâchement, le charleston ouvert de FluidR3 sonnait 2,69 s par-dessus les fermés qui le suivent.
 *
 * Rend, pour chaque zone jouée d'une classe non nulle, l'échantillon où part la note plus jeune la
 * plus proche de la même classe, ou rien. La portée est celle d'un appel, un canal, quel que soit le
 * preset de chaque note, comme chez FluidSynth (`fluid_synth_kill_by_exclusive_class_LOCAL`), qui
 * épargne aussi les voix de la note qui part. UN ÉCART, DIT : deux notes de la même classe parties au
 * même échantillon ne s'étouffent pas, là où FluidSynth fait taire celle qu'il a lue la première.
 */
function instantsDEtouffement(jouees: readonly Jouee[]): (number | undefined)[] {
  const parClasse = new Map<number, number[]>();
  jouees.forEach((j, k) => {
    const classe = j.match.zone.classeExclusive ?? 0;
    if (classe === 0) return;
    const rangs = parClasse.get(classe);
    if (rangs) rangs.push(k); else parClasse.set(classe, [k]);
  });
  const instants: (number | undefined)[] = new Array(jouees.length).fill(undefined);
  for (const rangs of parClasse.values()) {
    rangs.sort((a, b) => jouees[a].debutEch - jouees[b].debutEch);
    // En remontant depuis la plus jeune : l'attaque du groupe suivant est celle qui étouffe.
    let enCours: number | undefined, plusJeune: number | undefined;
    for (let k = rangs.length - 1; k >= 0; k--) {
      const t = jouees[rangs[k]].debutEch;
      if (t !== enCours) { plusJeune = enCours; enCours = t; }
      instants[rangs[k]] = plusJeune;
    }
  }
  return instants;
}

function preparerRenduAvecSF2(
  sf: StructureSF2,
  notes: NoteAuRang[],
  volume: number,
  programme: number,
  banque: number,
  controleurs: readonly ChangementControleur[],
): { sr: number; voix: Voix[]; length: number } {
  const deLAppel = { programme, banque };
  // UN RANG ABSENT EST NOTÉ AU RECUEIL DU NŒUD QUI TOURNE, et le moteur le dit (`sf2-repli.ts`).
  for (const rang of new Set(notes.length ? notes.map((n) => n.rang ?? deLAppel) : [deLAppel])) noterRang(sf.presets, rang);

  const sr = frequenceDeTravail();
  const vol = Math.max(0, Math.min(1, volume / 100));
  const courbe = new CourbeControleurs(controleurs);

  // PREMIÈRE PASSE : chaque zone qui joue chaque note, puis l'étouffement de chacune, puis les voix et
  // leur longueur, pour que le tampon tienne la queue la plus longue.
  const jouees: Jouee[] = [];
  notes.forEach((n, rang) => {
    if (n.fin - n.debut <= 0.001) return;
    const joue = n.rang ?? deLAppel;
    const matches = chercherZonesInstrument(sf, n.note, n.velocite, joue.programme, joue.banque);
    if (matches.length === 0) return;
    if (rang < 5) {
      const first = matches[0];
      const ech = first.echantillon;
      const zone = first.zone;
      const root = zone.rootKey ?? ech.noteOriginale;
      const env = enveloppeEnSecondes(zone.enveloppe ?? ENVELOPPE_PAR_DEFAUT, n.note);
      console.log(`[attic] SF2 note ${n.note} vel=${n.velocite} -> inst=${first.instrumentIdx} zones=${matches.length} sample="${ech.nom}" root=${root} sr=${ech.taux || 44100} loop=${zone.boucleActive} att=${zone.attenuation ?? 0} type=${ech.type} pan=${zone.pan ?? 0} palier=${env.palier}cB rel=${env.relachement.toFixed(3)}s`);
    }
    for (const match of matches) jouees.push({ match, n, debutEch: Math.max(0, Math.floor(n.debut * sr)) });
  });
  const etouffements = instantsDEtouffement(jouees);
  const voix: Voix[] = [];
  // SANS PLANCHER D'UNE DEMI-SECONDE : il rallongeait d'un silence final toute note plus courte,
  // même après son relâchement. Un tampon AudioBuffer ne peut pas être vide : une durée nulle
  // reçoit un seul échantillon, et rien de plus.
  const finDemandee = notes.reduce((m, n) => Math.max(m, n.fin), 0);
  let length = finDemandee > 0 ? Math.ceil(finDemandee * sr) : 1;
  jouees.forEach((j, k) => {
    const v = preparerVoix(j.match, j.n, sr, vol, courbe, etouffements[k]);
    if (!v) return;
    voix.push(v);
    length = Math.max(length, v.debutEch + v.nbEch);
  });
  // UNE NOTE PLACÉE À LA 27e HEURE par un fichier abîmé rendait un tampon d'une seconde, sans un mot.
  refuserTropLong(length, sr);
  return { sr, voix, length };
}

export function rendreAvecSF2(
  sf: StructureSF2,
  notes: NoteAuRang[],
  volume: number,
  programme = 0,
  banque = 0,
  /** Les changements de volume, de panoramique et d'expression du canal ; sans eux, ceux d'un canal neuf. */
  controleurs: readonly ChangementControleur[] = [],
): AudioBuffer {
  if (notes.length === 0) {
    const ctx = new OfflineAudioContext(2, 22050, frequenceDeTravail());
    return ctx.startRendering() as unknown as AudioBuffer;
  }
  const { sr, voix, length } = preparerRenduAvecSF2(sf, notes, volume, programme, banque, controleurs);
  const resultat = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: sr });
  const gauche = resultat.getChannelData(0);
  const droite = resultat.getChannelData(1);
  for (const v of voix) jouerVoix(v, gauche, droite);

  normaliserBuffer(resultat);
  return resultat;
}

/**
 * Le même rendu que `rendreAvecSF2`, mais coopératif : il rend la main régulièrement.
 *
 * `souffle` est l'horloge de l'appelant, quand ce rendu n'est qu'une part du sien : un canal d'un fichier.
 */
export async function rendreAvecSF2Async(
  sf: StructureSF2,
  notes: NoteAuRang[],
  volume: number,
  programme: number,
  banque: number,
  controleurs: readonly ChangementControleur[],
  options: RenduCoopératif,
  souffle = new SouffleDeRendu(options),
): Promise<AudioBuffer> {
  if (notes.length === 0) {
    const ctx = new OfflineAudioContext(2, 22050, frequenceDeTravail());
    return await ctx.startRendering();
  }
  const { sr, voix, length } = preparerRenduAvecSF2(sf, notes, volume, programme, banque, controleurs);
  const resultat = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: sr });
  const gauche = resultat.getChannelData(0);
  const droite = resultat.getChannelData(1);
  let voixFaites = 0;
  options.progres?.(0, voix.length);
  for (const v of voix) {
    for (const _ of jouerVoixEtapes(v, gauche, droite)) {
      if (souffle.presse()) await souffle.ceder();
    }
    voixFaites++;
    if (souffle.presse()) {
      options.progres?.(voixFaites, voix.length);
      await souffle.ceder();
    }
  }
  options.progres?.(voixFaites, voix.length);
  await normaliserBufferAsync(resultat, souffle);
  return resultat;
}

/**
 * Une couche ajoutée à un mélange, qui S'ALLONGE s'il le faut, et le mélange rendu.
 *
 * Le relâchement d'une enveloppe dépasse la fin MIDI de la dernière note : un mélange taillé à la
 * durée du fichier coupait cette queue net, et faisait claquer la fin de la pièce. Le mélange garde
 * donc la couche la plus longue. Rend `melange` lui-même quand il suffit.
 */
export function mixerCouche(melange: AudioBuffer, couche: AudioBuffer): AudioBuffer {
  const cible = allongeA(melange, couche.length);
  ajouterEntre(cible, couche, 0, couche.length);
  return cible;
}

/** Le même mélange, qui rend la main : `souffle` le coupe en tranches. */
export async function mixerCoucheAsync(melange: AudioBuffer, couche: AudioBuffer, souffle: SouffleDeRendu): Promise<AudioBuffer> {
  const cible = allongeA(melange, couche.length);
  await souffle.parTranches(couche.length, (de, a) => ajouterEntre(cible, couche, de, a));
  return cible;
}

/** Le tampon lui-même s'il tient cette longueur, sinon sa copie allongée de silence. */
function allongeA(melange: AudioBuffer, longueur: number): AudioBuffer {
  if (longueur <= melange.length) return melange;
  const cible = new AudioBuffer({ numberOfChannels: melange.numberOfChannels, length: longueur, sampleRate: melange.sampleRate });
  for (let c = 0; c < melange.numberOfChannels; c++) cible.copyToChannel(melange.getChannelData(c), c, 0);
  return cible;
}

function ajouterEntre(cible: AudioBuffer, couche: AudioBuffer, de: number, a: number): void {
  // Canaux sortis de la boucle : appeler `getChannelData` par échantillon coûtait 40× le temps du
  // même calcul, pour un résultat identique.
  const mixL = cible.getChannelData(0), mixR = cible.getChannelData(1);
  const srcL = couche.getChannelData(0), srcR = couche.getChannelData(1);
  for (let i = de; i < a; i++) { mixL[i] += srcL[i]; mixR[i] += srcR[i]; }
}

export function normaliserBuffer(buffer: AudioBuffer, ceiling = 1): void {
  const peak = creteEntre(buffer, 0, buffer.length);
  if (peak > ceiling) multiplierEntre(buffer, ceiling / peak, 0, buffer.length);
}

/** La même normalisation, qui rend la main : `souffle` la coupe en tranches. */
export async function normaliserBufferAsync(buffer: AudioBuffer, souffle: SouffleDeRendu, ceiling = 1): Promise<void> {
  let peak = 0;
  await souffle.parTranches(buffer.length, (de, a) => { peak = Math.max(peak, creteEntre(buffer, de, a)); });
  if (peak > ceiling) await souffle.parTranches(buffer.length, (de, a) => multiplierEntre(buffer, ceiling / peak, de, a));
}

function creteEntre(buffer: AudioBuffer, de: number, a: number): number {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = de; i < a; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}

function multiplierEntre(buffer: AudioBuffer, s: number, de: number, a: number): void {
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = de; i < a; i++) ch[i] *= s;
  }
}

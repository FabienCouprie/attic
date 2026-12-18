// plugins/melange-soundfont.ts — Mélange de trois sons du SoundFont selon un point dans un triangle.
//
// Le nœud rend le MIDI reçu trois fois, une fois par réglage parmi Son 1, Son 2 et Son 3, puis
// mélange linéairement les trois couches avec les poids de la position du point rouge. Les couches
// sont déposées dans `designe` pour que la vue puisse les jouer en direct pendant qu'on déplace le
// point : un changement de Position périme la sortie mais garde les trois couches déjà rendues.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { ErreurAnnulation } from "../core/annulation";
import { respirer } from "../core/respirer";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import {
  melangerCouches, poidsMelange, lirePosition, signatureDesCouches,
  SONS_MELANGE_PAR_DEFAUT, TEXTE_POSITION_CENTRE, VOLUME_MELANGE_PAR_DEFAUT,
} from "../audio/melange-soundfont";
import { rendreMidiDepuisBytes } from "../audio/midi-montage";
import { PARAMETRE_INSTRUMENT_SF2, decoderInstrumentSF2, sf2Chargee, sf2Nom } from "./soundfontGlobal";
import type { DesigneMelangeSoundFont } from "./formes-des-canaux";
import type { StructureSF2 } from "../audio/soundfont";

/**
 * Les dernières couches rendues par nœud, pour ne pas refaire trois rendus SoundFont quand un
 * relâchement de Position ne change ni le MIDI, ni les sons, ni le volume. Le cache garde aussi la
 * référence du SoundFont chargé : en changer invalide les couches même si son nom est le même.
 */
type CouchesEnCache = { signature: string; sf2: StructureSF2; couches: AudioBuffer[] };
const cacheCouches = new Map<string, CouchesEnCache>();
const CACHE_MAX = 8;

function couchesEnCache(id: string, signature: string, sf2: StructureSF2): AudioBuffer[] | null {
  const entree = cacheCouches.get(id);
  if (!entree || entree.signature !== signature || entree.sf2 !== sf2) return null;
  cacheCouches.delete(id);
  cacheCouches.set(id, entree);
  return entree.couches;
}

function retenirCouches(id: string, signature: string, sf2: StructureSF2, couches: AudioBuffer[]): void {
  cacheCouches.delete(id);
  cacheCouches.set(id, { signature, sf2, couches });
  while (cacheCouches.size > CACHE_MAX) {
    const premiere = cacheCouches.keys().next().value;
    if (premiere === undefined) break;
    cacheCouches.delete(premiere);
  }
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "melange-soundfont",
    nomDicte: "mélange de trois sons",
    nomDicteEn: "three sound blend",
    nom: "Mélange SoundFont",
    nomEn: "SoundFont Blend",
    univers: "Autres",
    famille: "Génération",
    resume: "Mélange trois sons du SoundFont selon la position d'un point dans un triangle.",
    resumeEn: "Blends three SoundFont sounds according to the position of a point in a triangle.",
    notice: `Mélange SoundFont rend le MIDI reçu trois fois avec le SoundFont global, une couche par réglage parmi Son 1, Son 2 et Son 3, puis mélange les trois couches.

Son 1, Son 2 et Son 3 choisissent chacun un preset du SoundFont global pour sa couche, ou Suivre le MIDI pour laisser le fichier désigner le sien. Volume fixe le niveau des trois couches rendues avant leur mélange. La position du point rouge dans le graphe fixe la part de chaque couche : chaque part est proportionnelle à l'inverse du carré de la distance au point jaune correspondant, et la somme des trois parts vaut un. Au centre du triangle, les trois parts sont égales ; à l'emplacement d'un point jaune, la couche correspondante sonne seule.

La position est enregistrée au relâchement du point rouge dans le réglage Position. La sortie Audio rend le mélange des trois couches à la position enregistrée lors du lancement. Après un lancement, le bouton Écouter joue les trois couches ensemble ; déplacer le point rouge pendant cette lecture modifie les parts en continu, et Arrêter met fin à l'écoute. Modifier Son 1, Son 2, Son 3 ou Volume demande un nouveau lancement pour reconstruire les couches.`,
    noticeEn: `SoundFont Blend renders the received MIDI three times with the global SoundFont, one layer for each of Sound 1, Sound 2 and Sound 3, then mixes the three layers.

Sound 1, Sound 2 and Sound 3 each choose a preset of the global SoundFont for their layer, or Follow MIDI to let the file choose its own. Volume sets the level of the three rendered layers before they are mixed. The position of the red point in the graph sets each layer's share: each share is proportional to the inverse square of the distance to the matching yellow point, and the three shares sum to one. At the centre of the triangle the three shares are equal; at a yellow point the matching layer sounds alone.

The position is stored in the Position setting when the red point is released. The Audio output renders the mix of the three layers at the position stored when the node runs. After a run, the Listen button plays the three layers together; moving the red point during that playback changes the shares continuously, and Stop ends listening. Changing Sound 1, Sound 2, Sound 3 or Volume requires running the node again to rebuild the layers.`,
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { ...PARAMETRE_INSTRUMENT_SF2, nom: "Son 1", nomEn: "Sound 1", defaut: SONS_MELANGE_PAR_DEFAUT[0],
        doc: "Preset du SoundFont global utilisé pour la première couche du mélange, ou Suivre le MIDI.",
        docEn: "Preset of the global SoundFont used for the first layer of the blend, or Follow MIDI." },
      { ...PARAMETRE_INSTRUMENT_SF2, nom: "Son 2", nomEn: "Sound 2", defaut: SONS_MELANGE_PAR_DEFAUT[1],
        doc: "Preset du SoundFont global utilisé pour la deuxième couche du mélange, ou Suivre le MIDI.",
        docEn: "Preset of the global SoundFont used for the second layer of the blend, or Follow MIDI." },
      { ...PARAMETRE_INSTRUMENT_SF2, nom: "Son 3", nomEn: "Sound 3", defaut: SONS_MELANGE_PAR_DEFAUT[2],
        doc: "Preset du SoundFont global utilisé pour la troisième couche du mélange, ou Suivre le MIDI.",
        docEn: "Preset of the global SoundFont used for the third layer of the blend, or Follow MIDI." },
      { nom: "Volume", nomEn: "Volume", type: "curseur", plage: [0, 100], pas: 1,
        defaut: VOLUME_MELANGE_PAR_DEFAUT, unite: "%",
        doc: "Volume des trois couches rendues avant leur mélange.",
        docEn: "Volume of the three rendered layers before they are mixed." },
      { nom: "Position", nomEn: "Position", type: "texte", defaut: TEXTE_POSITION_CENTRE,
        defautEn: TEXTE_POSITION_CENTRE, hidden: true,
        doc: "Position du point rouge dans le carré, écrite x:y. Vide ou illisible, le point se place au centre.",
        docEn: "Position of the red point in the square, written x:y. Empty or unreadable, the point sits at the centre." },
    ],
    async executer(ctx) {
      const midi = ctx.entree(0);
      if (!(midi instanceof File)) {
        return { valeurs: [null], erreur: true, message: traduire("msg.aucun_midi") };
      }
      const sf2 = sf2Chargee();
      if (!sf2) {
        return { valeurs: [null], erreur: true, message: traduire("msg.sf2.non.charge") };
      }
      const volume = ctx.paramNombre("Volume", VOLUME_MELANGE_PAR_DEFAUT);
      const sons: [number, number, number] = [
        ctx.paramNombre("Son 1", SONS_MELANGE_PAR_DEFAUT[0]),
        ctx.paramNombre("Son 2", SONS_MELANGE_PAR_DEFAUT[1]),
        ctx.paramNombre("Son 3", SONS_MELANGE_PAR_DEFAUT[2]),
      ];
      const octets = new Uint8Array(await midi.arrayBuffer());
      const signature = signatureDesCouches(octets, sf2Nom(), sons, volume);
      let couches = couchesEnCache(ctx.noeud.id ?? "", signature, sf2);
      if (!couches) {
        couches = [];
        for (let i = 0; i < sons.length; i++) {
          if (ctx.signal?.aborted) throw new ErreurAnnulation();
          // Le statut dit quelle couche se rend ; respirer laisse l'interface peindre ce statut et
          // atteindre le bouton Arrêter entre deux couches.
          ctx.onProgress?.(traduire("progress.melange_soundfont.couche", String(i + 1), "0"));
          if (ctx.signal?.aborted) throw new ErreurAnnulation();
          const { programme, banque } = decoderInstrumentSF2(sons[i]);
          let dernierAffichage = Date.now();
          const couche = await rendreMidiDepuisBytes(octets, "SoundFont", volume, programme, banque, undefined, sf2, {
            verifier: () => { if (ctx.signal?.aborted) throw new ErreurAnnulation(); },
            respirer,
            progres: (fait, total) => {
              const maintenant = Date.now();
              if (maintenant - dernierAffichage < 150 && fait < total) return;
              dernierAffichage = maintenant;
              const pourcent = total > 0 ? Math.round((fait / total) * 100) : 100;
              ctx.onProgress?.(traduire("progress.melange_soundfont.couche", String(i + 1), String(pourcent)));
            },
          });
          couches.push(couche);
        }
        retenirCouches(ctx.noeud.id ?? "", signature, sf2, couches);
      }
      const position = lirePosition(ctx.paramTexte("Position", TEXTE_POSITION_CENTRE));
      const melange = melangerCouches(couches, poidsMelange(position));
      const designe: DesigneMelangeSoundFont = {
        couches,
        signature,
        reglages: { sons, volume },
      };
      return {
        valeurs: [melange],
        designe,
        message: traduire("msg.melange_soundfont.resultat", melange.duration.toFixed(1)),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

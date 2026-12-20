// plugins/preset-soundfont.ts — Faire d'un son, ou de huit, un preset SoundFont.
//
// LE CHANTIER, décidé par Fabien le 2026-11-29 : que les sons d'Attic enrichissent les kits et les
// instruments du SoundFont, pour tout le MIDI de l'application, et non plus seulement par une banque
// du sampler dans un nœud qui en prend une. Ce nœud fabrique le preset ; le point d'écoute MIDI le
// joue avec le SoundFont chargé (lot 3) ; l'export le pose sur le disque en `.sf2` (lot 5).
//
// LE PRESET VIT DANS LE GRAPHE, deuxième décision du même jour. Il sort sur un câble, refait à chaque
// passe dont l'amont change et rendu par le cache sinon, et rien n'est écrit dans le SoundFont
// global : deux graphes ouverts l'un après l'autre ne se lèguent pas leurs presets.
//
// LE MODE MÉLODIQUE PAR ZONES, troisième décision : chaque son branché devient une zone à sa hauteur
// mesurée, et l'entrée « Banque » reçoit un son déjà étalé sur le clavier. La logique est dans
// `audio/sf2-sons.ts` et `audio/sf2-presets.ts`, testée ; ce fichier n'est que la prise.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import type { Banque } from "../audio/clavier-banque";
import { NOTES_PERCUSSION_GM, PERCUSSIONS_JOUABLES, choixPercussion } from "../audio/batterie-midi";
import { rendreAvecSF2Async } from "../audio/midi-soundfont";
import { renduCooperatif } from "./rendu-cooperatif";
import { RACINE_SANS_HAUTEUR, banqueDeHauteurs, banqueDeKit, hauteurDuSon, racineDe, racinesEnDouble } from "../audio/sf2-sons";
import type { PresetAttic } from "../audio/sf2-presets";
import { estSoundFontAttic, nomDeRang, rangsDe, type SoundFontAttic } from "../audio/soundfont-attic";
import { ecritureDe } from "../audio/soundfont-attic-ecrit";
import { fusionnerValeurs } from "../audio/sf2-fusion-valeurs";
import { NOTICE_PRESET_SF2, NOTICE_PRESET_SF2_EN } from "./preset-soundfont-notice";

const en = () => langueCourante() === "en";
/** Un compte et son nom, au singulier pour un, au pluriel au-delà, dans les deux langues. */
const compte = (n: number, fr: string, anglais: string) => `${n} ${en() ? anglais : fr}${n > 1 ? "s" : ""}`;
const NUMEROS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** Le premier port de son : « SoundFont » est au rang 0, « Banque » au rang 1. */
const PREMIER_SON = 2;

const estBanque = (v: unknown): v is Banque => !!v && typeof v === "object" && Array.isArray((v as Banque).zones);

/** Le mode lu dans les données d'un nœud, quelle que soit la langue où il a été enregistré. */
function modeDans(data: Record<string, unknown>): "melodique" | "batterie" {
  const v = String(((data.parametres ?? {}) as Record<string, unknown>)["Mode"] ?? "melodique").toLowerCase();
  return v === "batterie" || v === "drums" ? "batterie" : "melodique";
}

const enBatterie = {
  inerte: (data: Record<string, unknown>) => modeDans(data) === "batterie",
  inerteRaison: "En « Batterie », le preset est un kit : il va à la banque 128, et chaque frappe sonne jusqu'à la fin de son échantillon.",
  inerteRaisonEn: "In « Drums », the preset is a kit: it goes to bank 128, and each hit rings to the end of its sample.",
};
const enMelodique = {
  inerte: (data: Record<string, unknown>) => modeDans(data) === "melodique",
  inerteRaison: "En « Mélodique », chaque son se pose à la touche de sa hauteur mesurée, et non sur une note de percussion.",
  inerteRaisonEn: "In « Melodic », each sound goes to the key of its measured pitch, not to a percussion note.",
};

const libellePercussion = (note: number) => PERCUSSIONS_JOUABLES.find((p) => p.note === note)!;

export const fiches: FicheAudio[] = ([
  fiche({
    id: "preset-soundfont", nomDicte: "preset de fonte sonore", nomDicteEn: "sound font preset", nom: "Preset SoundFont", nomEn: "SoundFont Preset",
    univers: "Traitement", famille: "Effets",
    resume: "Fait des sons reçus un preset SoundFont, mélodique ou kit, rangé à une banque et à un programme.",
    resumeEn: "Turns the received sounds into a SoundFont preset, melodic or a kit, filed under a bank and a program.",
    notice: NOTICE_PRESET_SF2,
    noticeEn: NOTICE_PRESET_SF2_EN,
    etiquettes: ["sf2", "soundfont", "preset", "kit", "instrument", "banque 128"],
    entrees: [
      { nom: "SoundFont", nomEn: "SoundFont", type: "soundfont", requis: false },
      { nom: "Banque", nomEn: "Bank", type: "banque", requis: false },
      ...NUMEROS.map((k) => ({ nom: `Son ${k}`, nomEn: `Sound ${k}`, type: "audio" as const, requis: false })),
    ],
    sorties: [
      { nom: "SoundFont", nomEn: "SoundFont", type: "soundfont" },
      { nom: "Aperçu", nomEn: "Preview", type: "audio" },
    ],
    parametres: [
      { nom: "Mode", nomEn: "Mode", type: "choix", options: ["Mélodique", "Batterie"], optionsEn: ["Melodic", "Drums"],
        optionIds: ["melodique", "batterie"], defaut: "Mélodique", defautEn: "Melodic",
        doc: "Ce que sont les sons. « Mélodique » : chaque son se pose à la touche la plus proche de sa hauteur, et le clavier se partage entre eux. « Batterie » : chaque son se pose sur la note de percussion de son réglage, sans transposition, et le preset est un kit de la banque 128.",
        docEn: "What the sounds are. « Melodic »: each sound goes to the key nearest its pitch, and the keyboard is shared between them. « Drums »: each sound goes to the percussion note of its setting, untransposed, and the preset is a bank 128 kit." },
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "Sons d'Attic", defautEn: "Attic sounds",
        doc: "Le nom du preset, vingt caractères au plus : au-delà, il est coupé.",
        docEn: "The preset's name, twenty characters at most: beyond that, it is cut." },
      { nom: "Numéro de banque", nomEn: "Bank number", type: "curseur", plage: [0, 127], pas: 1, defaut: 64, ...enBatterie,
        doc: "La banque du preset quand « Mode » vaut « Mélodique », de 0 à 127 ; en « Batterie », le kit va à la banque 128. Un preset du SoundFont chargé à la même banque et au même programme est remplacé par celui-ci.",
        docEn: "The preset's bank when « Mode » is « Melodic », from 0 to 127; in « Drums », the kit goes to bank 128. A preset of the loaded SoundFont at the same bank and program is replaced by this one." },
      { nom: "Programme", nomEn: "Program", type: "curseur", plage: [0, 127], pas: 1, defaut: 64,
        doc: "Le programme du preset, de 0 à 127, celui qu'un changement de programme MIDI désigne.",
        docEn: "The preset's program, from 0 to 127, the one a MIDI program change designates." },
      { nom: "Relâchement", nomEn: "Release", type: "curseur", plage: [10, 3000], pas: 10, defaut: 300, unite: "ms", ...enBatterie,
        doc: "Le temps d'extinction d'une note après sa fin, quand « Mode » vaut « Mélodique » ; en « Batterie », chaque frappe sonne jusqu'à la fin de son échantillon.",
        docEn: "A note's fade-out time after it ends, when « Mode » is « Melodic »; in « Drums », each hit rings to the end of its sample." },
      ...NUMEROS.map((k) => ({
        nom: `Note du son ${k}` as const, nomEn: `Sound ${k} note`, type: "choix" as const, ...choixPercussion(),
        defaut: libellePercussion(NOTES_PERCUSSION_GM[k - 1]).fr, defautEn: libellePercussion(NOTES_PERCUSSION_GM[k - 1]).en,
        port: PREMIER_SON + k - 1, ...enMelodique,
        doc: `La note de percussion où se pose le son branché sur « Son ${k} », quand « Mode » vaut « Batterie ».`,
        docEn: `The percussion note where the sound connected to « Sound ${k} » goes, when « Mode » is « Drums ».`,
      })),
    ],
    async executer(ctx) {
      const echec = (fr: string, anglais: string) => ({ valeurs: [null, null], erreur: true, message: en() ? anglais : fr });
      const amont = ctx.entree(0);
      const banqueRecue = ctx.entree(1);
      const base = estBanque(banqueRecue) && banqueRecue.zones.length > 0 ? banqueRecue : null;
      const sons = NUMEROS.flatMap((k) => {
        const audio = ctx.entree(PREMIER_SON + k - 1);
        return audio instanceof AudioBuffer ? [{ k, audio }] : [];
      });
      if (!base && sons.length === 0) {
        return echec("Aucun son ni banque reçus : rien à mettre dans le preset.", "No sound or bank received: nothing to put in the preset.");
      }
      const batterie = ctx.paramTexte("Mode", "melodique") === "batterie";
      const programme = Math.round(ctx.paramNombre("Programme", 64));
      const banque = batterie ? 128 : Math.round(ctx.paramNombre("Numéro de banque", 64));
      const nom = ctx.paramTexte("Nom", "Sons d'Attic").trim() || "Preset";
      const notes: string[] = [];
      let source: Banque;
      if (batterie) {
        const places = sons.map(({ k, audio }) => ({ k, audio, note: Number(ctx.paramTexte(`Note du son ${k}`, String(NOTES_PERCUSSION_GM[k - 1]))) }));
        const doublee = places.find((p, i) => places.findIndex((q) => q.note === p.note) !== i);
        if (doublee) {
          const ou = places.filter((p) => p.note === doublee.note).map((p) => `${en() ? "Sound" : "Son"} ${p.k}`).join(", ");
          return echec(`Deux sons sur la note ${doublee.note} : ${ou}.`, `Two sounds on note ${doublee.note}: ${ou}.`);
        }
        const kit = banqueDeKit(places, base);
        source = kit.banque;
        if (kit.remplacees > 0) {
          const n = kit.remplacees, s = n > 1 ? "s" : "";
          notes.push(en() ? `${compte(n, "", "bank zone")} replaced` : `${n} zone${s} de la banque remplacée${s}`);
        }
      } else {
        if (base && sons.length > 0) {
          return echec("En « Mélodique », la banque et les sons ne vont pas ensemble : branchez l'une ou les autres.",
            "In « Melodic », the bank and the sounds do not go together: connect one or the others.");
        }
        if (base) source = base;
        else {
          const mesures = sons.map(({ k, audio }) => ({ k, audio, mesuree: hauteurDuSon(audio) }));
          for (const m of mesures) {
            if (m.mesuree === null) notes.push(en() ? `Sound ${m.k}: no measurable pitch, placed on ${RACINE_SANS_HAUTEUR}` : `Son ${m.k} : hauteur non mesurée, posé sur ${RACINE_SANS_HAUTEUR}`);
          }
          const hauteurs = mesures.map((m) => ({ audio: m.audio, k: m.k, hauteur: m.mesuree ?? RACINE_SANS_HAUTEUR }));
          const doubles = racinesEnDouble(hauteurs.map((h) => h.hauteur));
          if (doubles.length > 0) {
            const ou = hauteurs.filter((h) => racineDe(h.hauteur) === doubles[0]).map((h) => `${en() ? "Sound" : "Son"} ${h.k}`).join(", ");
            return echec(`Deux sons sur la touche ${doubles[0]} : ${ou}.`, `Two sounds on key ${doubles[0]}: ${ou}.`);
          }
          source = banqueDeHauteurs(hauteurs);
        }
      }

      // UN KIT NE LIT PAS LE RELÂCHEMENT : chaque frappe sonne jusqu'à la fin de son échantillon
      // (`sf2-presets.ts`). Il n'est donc pas porté dans la valeur, où il changerait l'empreinte du
      // câble sans rien changer au son, et ferait rejouer l'aval pour rien.
      const relachement = batterie ? 0 : ctx.paramNombre("Relâchement", 300) / 1000;
      const preset: PresetAttic = { nom, banque, programme, source, relachement };
      const avant = estSoundFontAttic(amont) ? rangsDe(amont) : [];
      if (avant.some((p) => p.banque === banque && p.programme === programme)) {
        return echec(`Un preset en amont occupe déjà ${nomDeRang(preset)}.`, `A preset upstream already holds ${nomDeRang(preset)}.`);
      }
      // UN FICHIER EN AMONT GARDE SES OCTETS : le preset y est ajouté par la fusion sur les octets, et
      // la sortie porte le fichier réuni ; des presets en amont s'allongent du nouveau.
      // Un fichier en amont qui n'est qu'en seize bits y ramène le preset (`sf2-fusion-octets.ts`, règle
      // de Fabien du 2026-12-07) : le message le dit.
      let sortie: SoundFontAttic, ramene = false;
      if (estSoundFontAttic(amont) && amont.fichier) {
        try {
          const fusion = fusionnerValeurs(amont, { presets: [preset] }, "refuser");
          sortie = fusion.valeur!;
          ramene = fusion.sm24Laisse;
        } catch (e) {
          const raison = (e as Error).message;
          return echec(`Ajout impossible au fichier en amont : ${raison}.`, `Cannot add to the upstream file: ${raison}.`);
        }
      } else sortie = { presets: [...(estSoundFontAttic(amont) ? amont.presets : []), preset] };
      const seul = ecritureDe({ presets: [preset] });

      // L'APERÇU EST JOUÉ PAR LE RENDU SOUNDFONT, sur le fichier écrit et relu : ce qu'on entend est
      // ce que le preset fera entendre, et non le son brut. Une note par racine, l'une après l'autre.
      const pas = batterie ? 0.28 : 0.35;
      const racines = [...new Set(source.zones.map((z) => z.racine))].sort((a, b) => a - b);
      const apercu = await rendreAvecSF2Async(seul.structure,
        racines.map((note, i) => ({ note, velocite: 100, debut: i * pas, fin: i * pas + pas * 0.9 })), 100, programme, banque, [], renduCooperatif(ctx));

      if (seul.releve.ramenes > 0) {
        const db = seul.releve.reductionMaxDb.toFixed(1);
        const n = seul.releve.ramenes, s = n > 1 ? "s" : "";
        notes.push(en() ? `${compte(n, "", "sound")} brought under full scale, by up to ${db} dB` : `${n} son${s} ramené${s} sous la pleine échelle, de ${db.replace(".", ",")} dB au plus`);
      }
      if (ramene) notes.push(en() ? "brought to 16 bits, like the upstream file" : "ramené à 16 bits, comme le fichier en amont");
      if (avant.length > 0) notes.push(en() ? `${compte(avant.length, "", "preset")} upstream` : `${compte(avant.length, "preset", "")} en amont`);
      const n = source.zones.length;
      const quoi = batterie
        ? (en() ? `Kit ${nomDeRang(preset)} « ${nom} »: ${compte(n, "", "hit")}, ${n > 1 ? "notes" : "note"} ${racines.join(", ")}` : `Kit ${nomDeRang(preset)} « ${nom} » : ${compte(n, "frappe", "")}, ${n > 1 ? "notes" : "note"} ${racines.join(", ")}`)
        : (en() ? `Preset ${nomDeRang(preset)} « ${nom} »: ${compte(n, "", "zone")}, ${racines.length > 1 ? "roots" : "root"} ${racines.join(", ")}` : `Preset ${nomDeRang(preset)} « ${nom} » : ${compte(n, "zone", "")}, ${racines.length > 1 ? "racines" : "racine"} ${racines.join(", ")}`);
      return { valeurs: [sortie, apercu], message: [quoi, ...notes].join(" · ") };
    },
  }),
] as FicheAudio[]).map(avecDoc);

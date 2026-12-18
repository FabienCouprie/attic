// plugins/composer-midi.ts — Un morceau décrit en mots, écrit en MIDI par text2midi.
//
// LE MODÈLE EST text2midi d'AMAAI Lab (AAAI 2025), sous Apache 2.0 : un encodeur de texte T5 et un
// décodeur qui écrit des jetons REMI, appris sur les légendes de MidiCaps. Il est exporté en ONNX et
// publié par `scripts/export-text2midi.py`, en deux paquets, float32 et float16. Depuis le 2026-12-06,
// le décodeur tourne dans le régime de son entraînement (2047 positions), une position à la fois avec
// un cache : dans celui du `generate` publié, qui relisait toute la suite à chaque pas, il composait
// dans une disposition de ses têtes qu'il n'avait jamais vue (voir l'en-tête du script).
//
// LA BOUCLE VIT ICI, DANS LA PAGE, et le processus principal ne fait que les passes du modèle
// (`electron/text2midi.cjs`). Le tokeniseur du texte (`audio/text2midi-tokeniseur.ts`), le décodage
// contraint (`audio/text2midi-composition.ts`) et l'écriture du MIDI (`audio/text2midi-remi.ts`) sont
// en TypeScript, rendus à l'identique du code de référence par le lot 2. Entre deux pas, la page peut
// s'arrêter et dire où elle en est.
//
// LES CHAMPS IMPOSÉS sont la décision D2 de Fabien du 2026-12-05 : instruments, batterie, mesure,
// tempo, gamme et polyphonie, chacun laissé au modèle par défaut. Le tempo imposé est le jeton le plus
// proche des trente-deux que le modèle connaît, et le fichier porte la valeur exacte (D3) ; la précision
// se choisit, le float16 sur la carte seulement (D4) ; mille jetons par défaut, de cent à deux mille
// (D5) ; le nœud est rangé dans « Entrées › Gen AI midi (text2midi) » (décision de Fabien du
// 2026-12-17, qui remplace la D6 du 2026-12-05).
import { fiche, lecteurDe, reglagePartage, type ContexteQuiDeclare } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { annoncerModele } from "./message-modele";
import { parametreCalculDirectML } from "./parametre-calcul";
import { PROGRAMMES_GM } from "../audio/programmes-gm";
import { GAMMES, degresDeGamme } from "../audio/gammes";
import { PARAMETRE_TONIQUE } from "../audio/cles";
import { choixOuiNon, estOui } from "../core/oui-non";
import { hasardDuNoeud } from "../core";
import { ErreurAnnulation, estAnnulation } from "../core/annulation";
import { SIGNATURES } from "../audio/signatures";
import { lireModeleSentencePiece, tokeniserT5, type ModeleSentencePiece } from "../audio/text2midi-tokeniseur";
import { composerJetons, DecodageContraint, type ChampsText2midi } from "../audio/text2midi-composition";
import { estStyleAppris, orienterParStyle } from "../audio/text2midi-style";
import { decoderRemi, mesuresDuTokeniseur, partitionVersMidi } from "../audio/text2midi-remi";
import { NOTICE_COMPOSER_MIDI, NOTICE_COMPOSER_MIDI_EN } from "./composer-midi-notice";

const en = () => langueCourante() === "en";

/** Une légende à la façon de MidiCaps, sur laquelle le modèle a appris : elle vaut exemple. */
export const PROMPT_DEFAUT = "A melodic and relaxing classical piece featuring piano and strings, in C major at a moderate tempo, with a 4/4 time signature.";

/**
 * Le poids du style par défaut. MESURÉ le 2026-12-06 sur douze chorals de Bach écartés de
 * l'apprentissage, style d'ordre 8 avec l'octave, dans le régime de l'entraînement : 0,685 bit par
 * jeton pour le modèle seul, 0,641 au poids 0,1, 0,636 à 0,2, 0,673 à 0,5, 0,818 à 1. Le modèle prédit
 * presque deux fois mieux que dans le régime d'avant (1,276 bit), où le défaut était 0,5 : le style y
 * corrige moins, et le demi ne gagne presque plus rien.
 */
export const POIDS_DU_STYLE = 0.2;

/** Les deux paquets, par la précision ; `electron/text2midi.cjs` porte les mêmes. */
const PAQUETS = { fp32: "text2midi-v2", fp16: "text2midi-v2-fp16" } as const;

/** Les mesures que le tokeniseur publié sait écrire, dans l'ordre de la table commune. */
export const MESURES_TEXT2MIDI: readonly string[] = SIGNATURES.filter((s) => mesuresDuTokeniseur().includes(s));

const AU_MODELE = { id: "modele", fr: "Au modèle", en: "Model's choice" };
const AUCUN = { id: "aucun", fr: "Aucun", en: "None" };
const NUMEROS_INSTRUMENT = [1, 2, 3, 4] as const;

/** Les valeurs enregistrées qui veulent dire « au modèle », dans les deux langues. */
const estAuModele = (v: unknown) => [AU_MODELE.id, AU_MODELE.fr, AU_MODELE.en].includes(String(v ?? AU_MODELE.id));

const gammeLaisseeAuModele = (data: Record<string, unknown>) =>
  estAuModele(((data.parametres ?? {}) as Record<string, unknown>)["Gamme"]);

type ReglagesDesChamps = `Instrument ${(typeof NUMEROS_INSTRUMENT)[number]}` | "Batterie" | "Mesure" | "Tempo"
  | "Gamme" | "Tonique" | "Polyphonie" | "Arrêt à la fin";

/** Les champs imposés, tels que les réglages les disent. */
export function lireChamps<N extends string>(ctx: ContexteQuiDeclare<N, ReglagesDesChamps>): ChampsText2midi {
  const lu = lecteurDe<ReglagesDesChamps>(ctx);
  const instruments = NUMEROS_INSTRUMENT
    .map((n) => lu.paramTexte(`Instrument ${n}`, AUCUN.id))
    .filter((v) => v !== AUCUN.id && /^\d+$/.test(v))
    .map(Number);
  const mesure = lu.paramTexte("Mesure", AU_MODELE.id);
  const gamme = lu.paramTexte("Gamme", AU_MODELE.id);
  const tonique = parseInt(lu.paramTexte("Tonique", "0"), 10) || 0;
  return {
    instruments: instruments.length ? [...new Set(instruments)] : null,
    batterie: estOui(lu.paramTexte("Batterie", "oui")),
    mesure: MESURES_TEXT2MIDI.includes(mesure) ? mesure : null,
    tempo: Math.max(0, lu.paramNombre("Tempo", 0)),
    classes: estAuModele(gamme) ? null : [...new Set(degresDeGamme(gamme).map((d) => (((d + tonique) % 12) + 12) % 12))],
    polyphonie: Math.max(0, Math.round(lu.paramNombre("Polyphonie", 4))),
    finPermise: estOui(lu.paramTexte("Arrêt à la fin", "non")),
  };
}

/** Le tokeniseur du texte, lu une fois par paquet : il ne change qu'avec lui. */
const tokeniseurs = new Map<string, ModeleSentencePiece>();

interface ApiText2midi {
  text2midiOuvrir(o: { precision: string; calcul: string }): Promise<{
    ok: boolean; erreur?: string; jetons: string[]; spiece: Uint8Array; fournisseur: string; paquet: string;
  }>;
  text2midiEncoder(o: { precision: string; calcul: string; ids: number[] }): Promise<{ ok: boolean; erreur?: string; numero: number }>;
  text2midiPas(o: { numero: number; jetons: readonly number[] }): Promise<{ ok: boolean; erreur?: string; logits: Float32Array }>;
  text2midiLiberer(o: { numero: number }): Promise<unknown>;
}

const echec = (message: string) => ({ valeurs: [null], erreur: true, message });

const instrument = <N extends (typeof NUMEROS_INSTRUMENT)[number]>(n: N) => reglagePartage({
  nom: `Instrument ${n}` as `Instrument ${N}`, nomEn: `Instrument ${n}`, type: "choix" as const,
  options: [AUCUN.fr, ...PROGRAMMES_GM.map((p) => p.fr)],
  optionsEn: [AUCUN.en, ...PROGRAMMES_GM.map((p) => p.en)],
  optionIds: [AUCUN.id, ...PROGRAMMES_GM.map((p) => String(p.programme))],
  defaut: AUCUN.fr, defautEn: AUCUN.en,
  doc: "Un instrument du General MIDI que le modèle peut employer. Les quatre à « Aucun » laissent les instruments au modèle ; sinon, il n'emploie que ceux-là.",
  docEn: "A General MIDI instrument the model may use. All four at « None » leave the instruments to the model; otherwise, it uses only those.",
});

export const fiches: FicheAudio[] = ([
  fiche({
    id: "composer-midi", nom: "Composer un MIDI", nomEn: "Compose a MIDI",
    univers: "Entrées", famille: "Gen AI midi (text2midi)",
    resume: "Écrit un morceau en MIDI à partir d'une description en mots, sous les instruments, la mesure, le tempo et la gamme demandés.",
    resumeEn: "Writes a piece as MIDI from a description in words, under the requested instruments, metre, tempo and scale.",
    notice: NOTICE_COMPOSER_MIDI,
    noticeEn: NOTICE_COMPOSER_MIDI_EN,
    entrees: [
      { nom: "Prompt", nomEn: "Prompt", type: "texte", sousType: "prompt", requis: false },
      { nom: "Style", nomEn: "Style", type: "style-appris", requis: false },
    ],
    sorties: [{ nom: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Prompt", nomEn: "Prompt", type: "texte", defaut: PROMPT_DEFAUT, defautEn: PROMPT_DEFAUT,
        doc: "La description du morceau, en anglais : genre, humeur, instruments, tonalité, tempo, mesure. Les champs ci-dessous l'emportent sur ce qu'elle dit.",
        docEn: "The description of the piece, in English: genre, mood, instruments, key, tempo, metre. The fields below override what it says." },
      { nom: "Précision", nomEn: "Precision", type: "choix",
        options: ["Float32", "Float16"], optionsEn: ["Float32", "Float16"], optionIds: ["fp32", "fp16"],
        defaut: "Float32", defautEn: "Float32",
        doc: "Le paquet du modèle. « Float32 » rend exactement le modèle publié, sur la carte ou au processeur. « Float16 » pèse moitié moins à télécharger, sans aller plus vite, et sur la carte graphique seulement ; ses morceaux diffèrent de ceux du float32 à graine égale.",
        docEn: "The model package. « Float32 » gives exactly the published model, on the card or the processor. « Float16 » is half the download, without running faster, and on the graphics card only; its pieces differ from the float32 ones at equal seed." },
      parametreCalculDirectML(
        "En « Float16 », « Automatique » ne retombe pas sur le processeur, et « Processeur » est refusé.",
        "In « Float16 », « Automatic » does not fall back to the processor, and « Processor » is refused.",
      ),
      ...NUMEROS_INSTRUMENT.map(instrument),
      { nom: "Batterie", nomEn: "Drums", type: "choix", ...choixOuiNon("oui"), defaut: "Oui", defautEn: "Yes",
        doc: "« Oui » permet la batterie, sans l'imposer. « Non » l'interdit.",
        docEn: "« Yes » allows the drums, without imposing them. « No » forbids them." },
      { nom: "Mesure", nomEn: "Time signature", type: "choix",
        options: [AU_MODELE.fr, ...MESURES_TEXT2MIDI], optionsEn: [AU_MODELE.en, ...MESURES_TEXT2MIDI],
        optionIds: [AU_MODELE.id, ...MESURES_TEXT2MIDI], defaut: AU_MODELE.fr, defautEn: AU_MODELE.en,
        doc: "La mesure du morceau, parmi les neuf que le modèle sait écrire, ou celle qu'il choisit.",
        docEn: "The time signature of the piece, among the nine the model can write, or the one it chooses." },
      { nom: "Tempo", nomEn: "Tempo", type: "curseur", plage: [0, 250], pas: 1, defaut: 0, unite: "BPM",
        doc: "À zéro, le modèle choisit. Sinon, il compose au plus proche des trente-deux tempos qu'il connaît, de 40 à 250, et le fichier porte la valeur demandée.",
        docEn: "At zero, the model chooses. Otherwise, it composes at the nearest of the thirty-two tempos it knows, from 40 to 250, and the file carries the requested value." },
      { nom: "Gamme", nomEn: "Scale", type: "choix",
        options: [AU_MODELE.fr, ...GAMMES.map((g) => g.fr)], optionsEn: [AU_MODELE.en, ...GAMMES.map((g) => g.en)],
        optionIds: [AU_MODELE.id, ...GAMMES.map((g) => g.id)], defaut: AU_MODELE.fr, defautEn: AU_MODELE.en,
        doc: "Les hauteurs permises aux instruments mélodiques : celles de la gamme, posée sur la tonique. La batterie n'est pas concernée.",
        docEn: "The pitches allowed to the melodic instruments: those of the scale, set on the tonic. The drums are not affected." },
      { ...PARAMETRE_TONIQUE,
        inerte: gammeLaisseeAuModele,
        inerteRaison: "La gamme est laissée au modèle : la tonique ne sert qu'à poser une gamme imposée.",
        inerteRaisonEn: "The scale is left to the model: the tonic only serves to set an imposed scale." },
      { nom: "Polyphonie", nomEn: "Polyphony", type: "curseur", plage: [0, 8], pas: 1, defaut: 4, unite: "notes",
        doc: "Le plus de notes attaquées ensemble, tous instruments compris. À zéro, rien ne borne.",
        docEn: "The most notes struck together, all instruments included. At zero, nothing bounds it." },
      { nom: "Longueur", nomEn: "Length", type: "curseur", plage: [100, 2000], pas: 50, defaut: 1000, unite: "jetons", uniteEn: "tokens",
        doc: "Le nombre de jetons écrits. Quatre jetons font une note ; mille donnent une à deux minutes de musique.",
        docEn: "The number of tokens written. Four tokens make a note; a thousand give one to two minutes of music." },
      { nom: "Température", nomEn: "Temperature", type: "curseur", plage: [0.1, 2], pas: 0.05, defaut: 0.9,
        doc: "Basse, le modèle prend ce qu'il préfère ; haute, il s'en écarte.",
        docEn: "Low, the model takes what it prefers; high, it strays from it." },
      { nom: "Poids du style", nomEn: "Style weight", type: "curseur", plage: [0, 2], pas: 0.05, defaut: POIDS_DU_STYLE,
        doc: "La part du style branché sur l'entrée « Style » dans chaque choix du modèle. À zéro, ou sans style branché, il n'agit pas.",
        docEn: "The share of the style connected to the « Style » input in every choice of the model. At zero, or with no style connected, it does not act." },
      { nom: "Arrêt à la fin", nomEn: "Stop at the end", type: "choix", ...choixOuiNon("non"), defaut: "Non", defautEn: "No",
        doc: "« Oui » laisse le modèle finir le morceau avant la longueur demandée. « Non » écrit toujours toute la longueur.",
        docEn: "« Yes » lets the model end the piece before the requested length. « No » always writes the whole length." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "curseur", plage: [0, 999999], pas: 1, defaut: 0,
        doc: "Fixe le tirage. À zéro, une graine est tirée à chaque exécution, et le message la donne.",
        docEn: "Fixes the draw. At zero, a seed is drawn at each run, and the message gives it." },
    ],
    async executer(ctx) {
      const pont = (typeof window !== "undefined" ? (window as unknown as { api?: Partial<ApiText2midi> }).api : null) ?? null;
      if (!pont?.text2midiOuvrir || !pont.text2midiEncoder || !pont.text2midiPas || !pont.text2midiLiberer) {
        return echec(en() ? "This node requires the desktop application." : "Ce composant demande l'application de bureau.");
      }
      const api = pont as ApiText2midi;
      const entree = ctx.entree(0);
      const prompt = typeof entree === "string" && entree.trim() ? entree.trim() : ctx.paramTexte("Prompt", PROMPT_DEFAUT);
      const precision = ctx.paramTexte("Précision", "fp32") === "fp16" ? "fp16" : "fp32";
      const calcul = ctx.paramTexte("Calcul", "auto") || "auto";
      const champs = lireChamps(ctx);
      const longueur = Math.round(Math.min(2000, Math.max(100, ctx.paramNombre("Longueur", 1000))));
      const temperature = Math.max(0.05, ctx.paramNombre("Température", 0.9));
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));
      const style = ctx.entree(1);
      const poids = estStyleAppris(style) ? Math.max(0, ctx.paramNombre("Poids du style", POIDS_DU_STYLE)) : 0;

      // L'AUTRE PAQUET EST ÉCARTÉ : la précision choisie n'a besoin que du sien.
      await annoncerModele(ctx, "composer-midi", traduire("progress.text2midi.ouverture"), [PAQUETS[precision === "fp16" ? "fp32" : "fp16"]]);
      const t0 = performance.now();
      let numero: number | null = null;
      try {
        const ouvert = await api.text2midiOuvrir({ precision, calcul });
        if (!ouvert?.ok) return echec(String(ouvert?.erreur ?? (en() ? "unknown error" : "erreur inconnue")));
        let tokeniseur = tokeniseurs.get(ouvert.paquet);
        if (!tokeniseur) tokeniseurs.set(ouvert.paquet, (tokeniseur = lireModeleSentencePiece(new Uint8Array(ouvert.spiece))));
        const contraintes = new DecodageContraint(ouvert.jetons, champs);
        const encode = await api.text2midiEncoder({ precision, calcul, ids: tokeniserT5(tokeniseur, prompt) });
        if (!encode?.ok) return echec(String(encode?.erreur));
        numero = encode.numero;
        const memoire = numero;
        const jetons = await composerJetons({
          pas: async (suite) => {
            const r = await api.text2midiPas({ numero: memoire, jetons: suite });
            if (!r?.ok) throw new Error(String(r?.erreur));
            return r.logits;
          },
          contraintes, longueur, temperature, aleatoire,
          ...(poids > 0 && estStyleAppris(style) ? { orienter: orienterParStyle(style, ouvert.jetons, poids) } : {}),
          surJeton: (n) => { if (n % 10 === 0) ctx.onProgress(traduire("progress.text2midi.jetons", n, longueur)); },
          verifierArret: () => { if (ctx.signal?.aborted) throw new ErreurAnnulation(); },
        });

        const partition = decoderRemi(jetons.map((j) => ouvert.jetons[j]));
        // LE TEMPO DEMANDÉ, ET NON LE JETON QUI L'APPROCHE (D3) : le décodage contraint n'en a écrit qu'un.
        if (champs.tempo > 0) partition.tempos = [{ tic: 0, bpm: champs.tempo }];
        const notes = partition.pistes.reduce((s, p) => s + p.notes.length, 0);
        if (notes === 0) return echec(en() ? "The model wrote no note." : "Le modèle n'a écrit aucune note.");
        const midi = new File([partitionVersMidi(partition) as unknown as BlobPart], "composer-midi.mid", { type: "audio/midi" });
        const { numerateur, denominateur } = partition.mesures[0];
        const secondes = ((performance.now() - t0) / 1000).toFixed(0);
        return {
          valeurs: [midi],
          message: [
            `${ouvert.paquet} · ${ouvert.fournisseur}`,
            en() ? `${jetons.length} tokens` : `${jetons.length} jetons`,
            `${notes} notes`,
            en() ? `${partition.pistes.length} tracks` : `${partition.pistes.length} pistes`,
            `${Math.round(partition.tempos[0].bpm * 100) / 100} BPM`,
            `${numerateur}/${denominateur}`,
            en() ? `seed ${graine}` : `graine ${graine}`,
            ...(poids > 0 ? [`style ${en() ? poids : String(poids).replace(".", ",")}`] : []),
            `${secondes} s`,
          ].join(" · "),
        };
      } catch (err) {
        // UN ARRÊT DEMANDÉ N'EST PAS UN ÉCHEC : il remonte au moteur, qu'il vienne du signal lu entre
        // deux pas ou d'`onProgress`, qui lève une fois le run annulé.
        if (estAnnulation(err)) throw err;
        return echec(String((err as Error)?.message ?? err));
      } finally {
        if (numero !== null) void api.text2midiLiberer({ numero }).catch(() => {});
      }
    },
  }),
] as FicheAudio[]).map(avecDoc);

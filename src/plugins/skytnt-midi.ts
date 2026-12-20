// plugins/skytnt-midi.ts — Composer et continuer un MIDI avec midi-model (SkyTNT).
//
// Les deux composants reçoivent ou écrivent un fichier MIDI et s'appuient sur le modèle
// `skytnt/midi-model-tv2o-medium` (Apache-2.0, 0,2 milliard de paramètres, deux graphes ONNX de
// 821,7 et 116,7 Mo). La boucle, le tokeniseur et l'écriture du MIDI sont en TypeScript dans
// `audio/skytnt/` ; seuls les graphes et leurs caches vivent dans leur processus de calcul.
import { parseMidi } from "../audio/lire-midi";
import type { FicheAudio } from "../audio/types-domaine";
import {
  amorceComposition, genererSkyTnt, ouvrirSkyTnt, type PontSkyTnt,
} from "../audio/skytnt/generation";
import { detokeniserJetons } from "../audio/skytnt/detokenisation";
import { tokeniserScore } from "../audio/skytnt/tokeniseur";
import { midiDuScore, scoreDuMidi } from "../audio/skytnt/score";
import { BATTERIES, CANAUX_INSTRUMENTS, TONALITES } from "../audio/skytnt/constantes";
import { SIGNATURES } from "../audio/signatures";
import { PROGRAMMES_GM } from "../audio/programmes-gm";
import { ErreurAnnulation, estAnnulation } from "../core/annulation";
import { hasardDuNoeud } from "../core/hasard";
import { langueCourante, traduire } from "../i18n";
import { choixOuiNon, estOui } from "../core/oui-non";
import { fiche, reglagePartage } from "./fiche";
import { avecDoc } from "./notices";
import { couperAuSignal } from "./arret-des-travaux";
import { annoncerModele } from "./message-modele";
import { messageEchecPont } from "./pont-electron";
import {
  NOTICE_COMPOSER_SKYTNT, NOTICE_COMPOSER_SKYTNT_EN,
  NOTICE_CONTINUER_SKYTNT, NOTICE_CONTINUER_SKYTNT_EN,
} from "./skytnt-midi-notices";

const en = () => langueCourante() === "en";
const CANAL = "skytnt:ouvrir";

const api = () => (typeof window !== "undefined"
  ? window.api
  : undefined);

function pontSkyTnt(): PontSkyTnt | null {
  const p = api();
  if (!p) return null;
  for (const nom of ["skytntOuvrir", "skytntDemarrer", "skytntBasePas", "skytntTokenPas", "skytntLiberer"] as const) {
    if (typeof p[nom] !== "function") return null;
  }
  return p;
}

const echec = (message: string) => ({ valeurs: [null], erreur: true, message });

async function octetsDuMidi(entree: unknown): Promise<Uint8Array | null> {
  if (entree instanceof Blob) return new Uint8Array(await entree.arrayBuffer());
  if (entree instanceof Uint8Array) return entree;
  if (entree instanceof ArrayBuffer) return new Uint8Array(entree);
  return null;
}

function notesDuMidi(octets: Uint8Array): number {
  try {
    const midi = parseMidi(octets);
    let n = 0;
    for (const piste of midi.tracks) {
      for (const ev of piste) if (ev.type === "noteOn" && (ev as { velocity?: number }).velocity) n++;
    }
    return n;
  } catch {
    return 0;
  }
}

const fichierMidi = (octets: Uint8Array, nom: string) =>
  new File([new Uint8Array(octets) as unknown as BlobPart], nom, { type: "audio/midi" });

function secondes(ms: number): string {
  const s = (ms / 1000).toFixed(1);
  return en() ? `${s} s` : `${s.replace(".", ",")} s`;
}

function annulationOuErreur(err: unknown, signal: AbortSignal | undefined) {
  if (estAnnulation(err)) throw err;
  if (signal?.aborted) throw new ErreurAnnulation();
}

const parametreTemperature = () => reglagePartage({
  nom: "Température", nomEn: "Temperature", type: "curseur" as const,
  plage: [0.1, 2], pas: 0.05, defaut: 1.0,
  doc: "L'écart au choix préféré du modèle : basse, il prend ce qu'il préfère ; haute, il s'en écarte.",
  docEn: "The departure from the model's preferred choice: low, it takes what it prefers; high, it strays from it.",
});

const parametreTopK = () => reglagePartage({
  nom: "Top-k", nomEn: "Top-k", type: "curseur" as const,
  plage: [1, 200], pas: 1, defaut: 20,
  doc: "Le nombre de choix les plus probables entre lesquels le tirage se fait à chaque jeton.",
  docEn: "The number of most probable choices the draw is made among at each token.",
});

const parametreTopP = () => reglagePartage({
  nom: "Top-p", nomEn: "Top-p", type: "curseur" as const,
  plage: [0.1, 1], pas: 0.01, defaut: 0.98,
  doc: "La part de probabilité cumulée que les choix retenus réunissent avant le tirage.",
  docEn: "The cumulative probability gathered by the retained choices before the draw.",
});

const parametreControles = () => reglagePartage({
  nom: "Contrôles", nomEn: "Controls", type: "choix" as const,
  ...choixOuiNon("non"),
  defaut: "Non", defautEn: "No",
  doc: "À « Oui », le modèle peut écrire des changements de contrôle ; à « Non », il ne peut pas.",
  docEn: "At « Yes », the model may write controller changes; at « No », it cannot.",
});

const parametreGraine = () => reglagePartage({
  nom: "Graine", nomEn: "Seed", type: "curseur" as const, graine: true,
  plage: [0, 999999], pas: 1, defaut: 0,
  doc: "Fixe le tirage. À zéro, une graine est tirée à chaque exécution, et le message donne laquelle.",
  docEn: "Fixes the draw. At zero, a seed is drawn at each run, and the message gives which one.",
});

const parametreEvenements = (defaut: number) => reglagePartage({
  nom: "Événements", nomEn: "Events", type: "curseur" as const,
  plage: [32, 512], pas: 32, defaut,
  unite: "événements", uniteEn: "events",
  doc: "Le nombre maximal d'événements MIDI écrits par le modèle ; la génération s'arrête plus tôt quand le modèle termine le morceau.",
  docEn: "The maximum number of MIDI events written by the model; generation stops earlier when the model finishes the piece.",
});

const AUCUN_INSTRUMENT = { id: "aucun", fr: "Aucun", en: "None" };
const NUMEROS_INSTRUMENT = Array.from({ length: CANAUX_INSTRUMENTS.length }, (_, i) => i + 1);

const parametreInstrument = (n: number) => reglagePartage({
  nom: `Instrument ${n}`, nomEn: `Instrument ${n}`, type: "choix" as const,
  options: [AUCUN_INSTRUMENT.fr, ...PROGRAMMES_GM.map((p) => p.fr)],
  optionsEn: [AUCUN_INSTRUMENT.en, ...PROGRAMMES_GM.map((p) => p.en)],
  optionIds: [AUCUN_INSTRUMENT.id, ...PROGRAMMES_GM.map((p) => String(p.programme))],
  defaut: AUCUN_INSTRUMENT.fr, defautEn: AUCUN_INSTRUMENT.en,
  doc: "Un instrument du General MIDI que le modèle emploie sur son propre canal. Tant que tous les réglages d'instrument restent à « Aucun », le modèle choisit ses instruments et peut en employer plusieurs ; dès que l'un est choisi, il n'emploie que ceux-là.",
  docEn: "A General MIDI instrument the model uses on its own channel. While every instrument setting stays at « None », the model chooses its instruments and may use several; as soon as one is chosen, it uses only those.",
});

const modelesTonalite = TONALITES.filter((t) => t.id !== "auto");

export const fiches = ([
  fiche({
    id: "composer-midi-skytnt",
    nom: "Composer un MIDI (SkyTNT)", nomEn: "Compose a MIDI (SkyTNT)",
    nomDicte: "composition libre", nomDicteEn: "free composition",
    univers: "Entrées", famille: "Gen AI midi (SkyTNT)",
    resume: "Compose un morceau MIDI à plusieurs pistes à partir des instruments, du tempo et de la mesure, avec SkyTNT.",
    resumeEn: "Composes a multi-track MIDI piece from the instruments, tempo and time signature, with SkyTNT.",
    notice: NOTICE_COMPOSER_SKYTNT,
    noticeEn: NOTICE_COMPOSER_SKYTNT_EN,
    entrees: [],
    sorties: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: [
      ...NUMEROS_INSTRUMENT.map(parametreInstrument),
      { nom: "Batterie", nomEn: "Drums", type: "choix",
        options: BATTERIES.map((b) => b.fr), optionsEn: BATTERIES.map((b) => b.en),
        optionIds: BATTERIES.map((b) => String(b.programme)),
        defaut: BATTERIES[0].fr, defautEn: BATTERIES[0].en,
        doc: "Le kit de batterie ajouté sur le canal 10 ; à « Aucune », aucune batterie n'est imposée.",
        docEn: "The drum kit added on channel 10; at « None », no drums are imposed." },
      { nom: "Tempo", nomEn: "Tempo", type: "curseur", plage: [0, 240], pas: 1, defaut: 120, unite: "BPM",
        doc: "Le tempo inscrit dans le morceau ; à zéro, le modèle le choisit.",
        docEn: "The tempo written into the piece; at zero, the model chooses it." },
      { nom: "Écrire la mesure", nomEn: "Write time signature", type: "choix",
        ...choixOuiNon("non"), defaut: "Non", defautEn: "No",
        doc: "À « Oui », la mesure choisie dans « Mesure » est écrite dans le morceau ; à « Non », le modèle choisit.",
        docEn: "At « Yes », the time signature chosen in « Time signature » is written into the piece; at « No », the model chooses it." },
      { nom: "Mesure", nomEn: "Time signature", type: "choix",
        options: [...SIGNATURES], optionsEn: [...SIGNATURES], optionIds: [...SIGNATURES],
        defaut: "4/4", defautEn: "4/4",
        inerte: (data) => !estOui(((data.parametres ?? {}) as Record<string, unknown>)["Écrire la mesure"] ?? "non"),
        inerteRaison: "« Écrire la mesure » vaut « Non » : la mesure reste au modèle.",
        inerteRaisonEn: "« Write time signature » is at « No »: the time signature is left to the model.",
        doc: "La mesure inscrite dans le morceau quand « Écrire la mesure » vaut « Oui », parmi les trente signatures de la table commune ; sans effet sinon.",
        docEn: "The time signature written into the piece when « Write time signature » is « Yes », among the thirty signatures of the common table; without effect otherwise." },
      { nom: "Tonalité", nomEn: "Key", type: "choix",
        options: ["Automatique", ...modelesTonalite.map((t) => t.fr)],
        optionsEn: ["Automatic", ...modelesTonalite.map((t) => t.en)],
        optionIds: ["auto", ...modelesTonalite.map((t) => `${t.sf}:${t.mi}`)],
        defaut: "Automatique", defautEn: "Automatic",
        doc: "L'armure inscrite dans le morceau, parmi les trente que le modèle connaît ; à « Automatique », le modèle la choisit.",
        docEn: "The key signature written into the piece, among the thirty the model knows; at « Automatic », the model chooses it." },
      parametreEvenements(64),
      parametreTemperature(),
      parametreTopK(),
      parametreTopP(),
      parametreControles(),
      parametreGraine(),
    ],
    async executer(ctx) {
      const pont = pontSkyTnt();
      if (!pont) return echec(traductionElectron());
      const instruments: string[] = [];
      for (const n of NUMEROS_INSTRUMENT) {
        const valeur = ctx.paramTexte(`Instrument ${n}`, AUCUN_INSTRUMENT.id);
        if (valeur !== AUCUN_INSTRUMENT.id && /^\d+$/.test(valeur)) instruments.push(valeur);
      }
      const batterie = ctx.paramTexte("Batterie", "-1");
      const tempo = Math.round(Math.min(240, Math.max(0, ctx.paramNombre("Tempo", 120))));
      const mesure = estOui(ctx.paramTexte("Écrire la mesure", "non")) ? ctx.paramTexte("Mesure", "4/4") : "auto";
      const tonalite = ctx.paramTexte("Tonalité", "auto");
      const evenements = Math.round(Math.min(512, Math.max(32, ctx.paramNombre("Événements", 64))) / 32) * 32;
      const temperature = Math.max(0.1, ctx.paramNombre("Température", 1.0));
      const topK = Math.round(Math.min(200, Math.max(1, ctx.paramNombre("Top-k", 20))));
      const topP = Math.min(1, Math.max(0.1, ctx.paramNombre("Top-p", 0.98)));
      const controles = estOui(ctx.paramTexte("Contrôles", "non"));
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));

      await annoncerModele(ctx, "composer-midi-skytnt",
        en() ? "Writing the piece with SkyTNT…" : "Écriture du morceau par SkyTNT…");
      const debut = performance.now();
      try {
        const amorce = amorceComposition({ instruments, batterie, tempo, mesure, tonalite });
        const pret = await couperAuSignal(ctx.signal, () => ouvrirSkyTnt(pont));
        const r = await couperAuSignal(ctx.signal, () => genererSkyTnt(pont, {
          amorce: amorce.x, maxEvenements: evenements, temperature, topK, topP,
          disablePatchChange: amorce.disablePatchChange,
          disableControlChange: !controles,
          disableChannels: amorce.disableChannels,
          aleatoire, signal: ctx.signal,
          onProgress: (n) => {
            if (n > 0 && n % 8 === 0) ctx.onProgress?.(en() ? `SkyTNT: ${n} events…` : `SkyTNT : ${n} événements…`);
          },
        }));
        const midi = midiDuScore(detokeniserJetons(r.sequence));
        const notes = notesDuMidi(midi);
        if (notes === 0) return echec(en() ? "The model wrote no note." : "Le modèle n'a écrit aucune note.");
        return {
          valeurs: [fichierMidi(midi, "composition-skytnt.mid")],
          message: [
            `${pret.paquet} · ${pret.fournisseur}`,
            en() ? `${r.generes} events` : `${r.generes} événements`,
            `${notes} notes`,
            en() ? `seed ${graine}` : `graine ${graine}`,
            secondes(performance.now() - debut),
          ].join(" · "),
        };
      } catch (err) {
        annulationOuErreur(err, ctx.signal);
        return echec(messageEchecPont(err, CANAL));
      }
    },
  }),

  fiche({
    id: "continuer-midi-skytnt",
    nom: "Continuer un MIDI (SkyTNT)", nomEn: "Continue a MIDI (SkyTNT)",
    nomDicte: "prolonger le morceau", nomDicteEn: "extend the piece",
    univers: "Entrées", famille: "Gen AI midi (SkyTNT)",
    resume: "Prolonge un morceau MIDI reçu par une suite écrite avec midi-model de SkyTNT.",
    resumeEn: "Extends a received MIDI piece with a continuation written by SkyTNT's midi-model.",
    notice: NOTICE_CONTINUER_SKYTNT,
    noticeEn: NOTICE_CONTINUER_SKYTNT_EN,
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Amorce", nomEn: "Prompt", type: "curseur", plage: [1, 2048], pas: 1, defaut: 128,
        unite: "événements", uniteEn: "events",
        doc: "Le nombre d'événements du début du morceau reçu qui servent de départ au modèle ; le reste du fichier n'est pas lu.",
        docEn: "The number of events at the start of the received piece that serve as the model's starting point; the rest of the file is not read." },
      parametreEvenements(64),
      parametreTemperature(),
      parametreTopK(),
      parametreTopP(),
      parametreControles(),
      parametreGraine(),
    ],
    async executer(ctx) {
      const pont = pontSkyTnt();
      if (!pont) return echec(traductionElectron());
      const octets = await octetsDuMidi(ctx.entree(0));
      if (!octets || octets.length === 0) return echec(en() ? "No MIDI received." : "Aucun MIDI reçu.");
      const nbAmorce = Math.round(Math.min(2048, Math.max(1, ctx.paramNombre("Amorce", 128))));
      const evenements = Math.round(Math.min(512, Math.max(32, ctx.paramNombre("Événements", 64))) / 32) * 32;
      const temperature = Math.max(0.1, ctx.paramNombre("Température", 1.0));
      const topK = Math.round(Math.min(200, Math.max(1, ctx.paramNombre("Top-k", 20))));
      const topP = Math.min(1, Math.max(0.1, ctx.paramNombre("Top-p", 0.98)));
      const controles = estOui(ctx.paramTexte("Contrôles", "non"));
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));

      await annoncerModele(ctx, "continuer-midi-skytnt",
        en() ? "Continuing the piece with SkyTNT…" : "Poursuite du morceau par SkyTNT…");
      const debut = performance.now();
      try {
        let prompt: number[][];
        try {
          prompt = tokeniserScore(scoreDuMidi(octets)).slice(0, nbAmorce);
        } catch (e) {
          return echec((e as Error)?.message ?? String(e));
        }
        if (prompt.length === 0) return echec(en() ? "The MIDI file holds no event." : "Le fichier MIDI ne porte aucun événement.");
        const pret = await couperAuSignal(ctx.signal, () => ouvrirSkyTnt(pont));
        const r = await couperAuSignal(ctx.signal, () => genererSkyTnt(pont, {
          amorce: prompt, maxEvenements: evenements, temperature, topK, topP,
          disableControlChange: !controles, aleatoire, signal: ctx.signal,
          onProgress: (n) => {
            if (n > 0 && n % 8 === 0) ctx.onProgress?.(en() ? `SkyTNT: ${n} events…` : `SkyTNT : ${n} événements…`);
          },
        }));
        const midi = midiDuScore(detokeniserJetons(r.sequence));
        const notes = notesDuMidi(midi);
        return {
          valeurs: [fichierMidi(midi, "suite-skytnt.mid")],
          message: [
            `${pret.paquet} · ${pret.fournisseur}`,
            en() ? `${prompt.length} prompt events` : `${prompt.length} événements d'amorce`,
            en() ? `${r.generes} written events` : `${r.generes} événements écrits`,
            `${notes} notes`,
            en() ? `seed ${graine}` : `graine ${graine}`,
            secondes(performance.now() - debut),
          ].join(" · "),
        };
      } catch (err) {
        annulationOuErreur(err, ctx.signal);
        return echec(messageEchecPont(err, CANAL));
      }
    },
  }),
] as FicheAudio[]).map(avecDoc);

function traductionElectron(): string {
  return traduire("msg.n_cessite_electron");
}

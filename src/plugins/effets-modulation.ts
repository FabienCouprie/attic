// plugins/effets-modulation.ts — Modulations lentes : tremolo, panoramique, vibrato.
//
// Les fiches sont rangees par nature du traitement, et non par famille : les quarante-trois
// effets declarent la meme, « Effets », ce qui ne decoupe rien. Les fabriques partagees vivent
// dans `effets-aides.ts`.


import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { valeursParametre } from "../audio/courbe";

import { CADENCE } from "../audio/courbe";
import { bornesModulation, modulationNommee, portModulation, reglageModule } from "./effets-aides";
import { FORMES_ONDE_CHOIX, LIBELLES_HERITES_FORMES } from "../audio/timbres";
import { entreeAudio, sansEntree } from "./lire-entree";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "shift-formants", nomDicte: "déplacement des timbres", nom: "Shift formants", nomEn: "Formant Shift",
    univers: "Traitement", famille: "Effets",
    resume: "Décalage formantique par LPC, change hauteur et timbre indépendamment (conversion vocale).",
    resumeEn: "Formant shifting via LPC: change pitch and timbre independently (voice conversion).",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Hauteur", nomEn: "Pitch", plage: [-12, 12], pas: 0.01, defaut: 0, unite: " ½-ton", uniteEn: "st",
        doc: "Transposition de hauteur en demi-tons. +12 = 1 octave plus haut. S'applique à la source glottale sans changer les formants.",
        docEn: "Pitch transposition in semitones. +12 = 1 octave higher. Applied to the glottal source without changing formants." },
      { nom: "Formants", nomEn: "Formants", plage: [50, 200], pas: 1, defaut: 100, unite: "%",
        doc: "Décalage des formants (filtre vocal) en %. 100% = pas de changement. >100% = formants plus hauts (voix plus claire/aiguë). <100% = formants plus bas (voix plus sombre/grave). Pour conversion homme→femme : Hauteur +12, Formants 120%. Pour femme→homme : Hauteur −12, Formants 80%.",
        docEn: "Formant shift (vocal tract filter) in %. 100% = no change. >100% = higher formants (brighter/higher voice). <100% = lower formants (darker/lower voice). For male→female: Pitch +12, Formants 120%. For female→male: Pitch −12, Formants 80%." },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0);
      if (sansEntree(a)) return a;
      const { shiftFormants } = await import("../audio");
      const pitch = ctx.paramNombre("Hauteur", 0);
      const formantRatio = ctx.paramNombre("Formants", 100) / 100;
      ctx.onProgress(traduire("progress.analyse_lpc"));
      const r = shiftFormants(a, pitch, formantRatio);
      const pitchInfo = pitch !== 0
        ? traduire("msg.shift_formants.pitch", `${pitch > 0 ? "+" : ""}${pitch}`) : traduire("msg.shift_formants.pitch_inchange");
      const formantInfo = formantRatio !== 1
        ? `formants ${Math.round(formantRatio * 100)}%` : traduire("msg.shift_formants.formants_inchanges");
      return { valeurs: [r], message: traduire("msg.var_0_var_1_2", pitchInfo, formantInfo) };
   },
 }),
  fiche({
    id: "ajouter-silence", nom: "Ajouter silence", nomEn: "Add Silence",
    univers: "Traitement", famille: "Montage",
    resume: "Ajoute du silence au début et/ou à la fin de la piste.",
    resumeEn: "Adds silence at the beginning and/or end of the track.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    // EN MILLISECONDES DEPUIS LE 2026-12-05, sur la même étendue de temps : de 0 à 240 s. Les deux
    // réglages s'appelaient « Avant » et « Après » et se comptaient en secondes. Ils ont changé de
    // nom en changeant d'unité, parce qu'un projet n'enregistre que le nombre : sous le même nom, la
    // seconde d'un graphe enregistré se serait relue une milliseconde. Le chargement passe l'ancien
    // nom au nouveau multiplié par `facteurHerite` (`ui/pertes-chargement.ts`).
    parametres: [
      { nom: "Silence avant", nomEn: "Silence before", plage: [0, 240000], pas: 1, defaut: 1000, unite: "ms",
        nomsHerites: ["Avant"], facteurHerite: 1000,
        doc: "Durée du silence ajouté au début de la piste, en millisecondes, de 0 à 240 000 ms (4 min). 1000 ms valent une seconde.",
        docEn: "Length of the silence added at the start of the track, in milliseconds, 0 to 240,000 ms (4 min). 1000 ms is one second." },
      { nom: "Silence après", nomEn: "Silence after", plage: [0, 240000], pas: 1, defaut: 1000, unite: "ms",
        nomsHerites: ["Après"], facteurHerite: 1000,
        doc: "Durée du silence ajouté à la fin de la piste, en millisecondes, de 0 à 240 000 ms (4 min). 1000 ms valent une seconde.",
        docEn: "Length of the silence added at the end of the track, in milliseconds, 0 to 240,000 ms (4 min). 1000 ms is one second." },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0);
      if (sansEntree(a)) return a;
      const avant = Math.max(0, ctx.paramNombre("Silence avant", 1000));
      const apres = Math.max(0, ctx.paramNombre("Silence après", 1000));
      if (avant === 0 && apres === 0) return { valeurs: [a], message: traduire("msg.aucun_silence_ajouter") };
      const sr = a.sampleRate;
      // LE PRODUIT AVANT LA DIVISION : pour une durée en millisecondes entières, `ms × sr` est un
      // entier exact, et sa division par mille ne porte pas l'erreur binaire de 0,001.
      const debutEch = Math.round(avant * sr / 1000);
      const finEch = Math.round(apres * sr / 1000);
      const totalLen = a.length + debutEch + finEch;
      const resultat = new AudioBuffer({ numberOfChannels: a.numberOfChannels, length: totalLen, sampleRate: sr });
      for (let c = 0; c < a.numberOfChannels; c++) {
        const src = a.getChannelData(c);
        const dst = resultat.getChannelData(c);
        dst.set(src, debutEch);
      }
      return { valeurs: [resultat], message: traduire("msg.var_0_ms_avant_var_1_ms_apr_s_total_var_2_s", avant, apres, resultat.duration.toFixed(3)) };
   },
 }),
  fiche({
    id: "tremolo", nomDicte: "variation de volume", nomDicteEn: "volume variation", nom: "Tremolo", nomEn: "Tremolo", univers: "Traitement", famille: "Effets",
    memoire: "flux", // dst[i] = src[i] * gain
    resume: "Modulation d'amplitude (variations de volume périodiques).",
    resumeEn: "Amplitude modulation (periodic volume variations).",
    entrees: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      { nom: "Modulation", nomEn: "Modulation", type: "courbe", requis: false, module: "Profondeur" },
      { nom: "Modulation fréquence", nomEn: "Rate modulation", type: "courbe", requis: false, module: "Fréquence" },
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Fréquence", nomEn: "Rate", type: "curseur", plage: [0.1, 20], pas: 0.1, defaut: 5, unite: "Hz",
        doc: "Fréquence de la modulation (vibrations par seconde). Une courbe branchée sur l'entrée Modulation fréquence prend la main : le trémolo qui s'accélère ou se calme.", docEn: "Modulation rate (vibrations per second). A curve connected to the Rate modulation input takes over: the tremolo that speeds up or settles." },
      { nom: "Fréquence min", nomEn: "Rate min", modulationDe: "Fréquence", type: "curseur", plage: [0.1, 20], pas: 0.1, defaut: 1, unite: "Hz",
        doc: "Fréquence que vaut le zéro d'une courbe branchée sur l'entrée Modulation fréquence. La course se parcourt en multipliant : de 1 à 16 Hz, le milieu de la courbe vaut 4 Hz, et chaque octave dure autant. Sans courbe, ce réglage ne sert pas.",
        docEn: "Rate that a curve's zero means on the Rate modulation input. The travel is multiplicative: from 1 to 16 Hz, the middle of the curve is 4 Hz, and every octave lasts as long. With no curve, this setting does nothing." },
      { nom: "Fréquence max", nomEn: "Rate max", modulationDe: "Fréquence", type: "curseur", plage: [0.1, 20], pas: 0.1, defaut: 10, unite: "Hz",
        doc: "Fréquence que vaut le un de la courbe. Sans courbe, ce réglage ne sert pas.", docEn: "Rate that the curve's one means. With no curve, this setting does nothing." },
      { nom: "Profondeur", nomEn: "Depth", type: "curseur", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
        doc: "Intensité de la modulation (0% = aucun effet, 100% = volume coupé complètement). Une courbe branchée sur l'entrée Modulation prend la main : c'est ainsi qu'on obtient le trémolo dont la profondeur suit une suite logistique, sans qu'il faille un composant séparé pour cela.", docEn: "Modulation depth (0% = no effect, 100% = volume fully cut). A curve connected to the Modulation input takes over: that is how one gets a tremolo whose depth follows a logistic sequence, without needing a separate node for it." },
      { nom: "Modulation min", nomEn: "Modulation min", modulationDe: "Profondeur", type: "curseur", plage: [0, 100], pas: 1, defaut: 0, unite: "%",
        doc: "Profondeur que vaut le zéro d'une courbe branchée. Sans courbe, ce réglage ne sert pas.",
        docEn: "Depth that a connected curve's zero means. With no curve, this setting does nothing." },
      { nom: "Modulation max", nomEn: "Modulation max", modulationDe: "Profondeur", type: "curseur", plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "Profondeur que vaut le un de la courbe. Sans courbe, ce réglage ne sert pas.", docEn: "Depth that the curve's one means. With no curve, this setting does nothing." },
      // SES IDENTIFIANTS ÉTAIENT SES LIBELLÉS FRANÇAIS CAPITALISÉS, dont « Sawtooth », qui n'est
      // pas un mot français et qui était pourtant offert en français. Ils sont canoniques
      // désormais, et les anciens restent lus.
      { nom: "Forme", nomEn: "Shape", type: "choix", options: FORMES_ONDE_CHOIX.fr, optionIds: FORMES_ONDE_CHOIX.ids,
        optionsEn: FORMES_ONDE_CHOIX.en, optionsHeritees: LIBELLES_HERITES_FORMES, defaut: "Sinus",
        doc: "Forme de l'onde de modulation.", docEn: "LFO waveform shape.", defautEn: "Sine" },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0);
      if (sansEntree(a)) return a;
      const freq = ctx.paramNombre("Fréquence", 5);
      // Un seul chemin : sans courbe, une constante à la valeur du réglage.
      const profondeurs = valeursParametre(ctx.entree(1), a.length, ctx.paramNombre("Profondeur", 50) / 100,
        { min: ctx.paramNombre("Modulation min", 0) / 100, max: ctx.paramNombre("Modulation max", 100) / 100 });
      const forme = ctx.paramTexte("Forme", "Sinus");
      const { tremolo } = await import("../audio");
      return { valeurs: [tremolo(a, freq, profondeurs, forme, ctx.entree(2), {
        min: ctx.paramNombre("Fréquence min", 1), max: ctx.paramNombre("Fréquence max", 10),
      })] };
   },
 }),
  fiche({
    id: "etirement-glissant", nom: "Étirement glissant", nomEn: "Slide Stretch", univers: "Traitement", famille: "Effets",
    resume: "Étirement dont le facteur varie progressivement du début à la fin.",
    resumeEn: "Time-stretch with a factor that gradually changes from start to end.",
    entrees: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      portModulation("Début", "Start", { court: false }),
      portModulation("Fin", "End", { court: false }),
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Début", nomEn: "Start", type: "curseur", plage: [0.25, 4], pas: 0.05, defaut: 1, unite: "x",
        doc: "Facteur d'étirement au début (0.25 = accéléré 4x, 1 = normal, 4 = ralenti 4x). Une courbe branchée sur l'entrée Modulation début fait varier cette borne au fil du son, lue sur la source. La course entre le zéro et le un se parcourt en multipliant.", docEn: "Stretch factor at the start (0.25 = 4x faster, 1 = normal, 4 = 4x slower). A curve connected to the Modulation start input varies this bound along the sound, read on the source. The travel between zero and one is multiplicative." },
      { nom: "Fin", nomEn: "End", type: "curseur", plage: [0.25, 4], pas: 0.05, defaut: 2, unite: "x",
        doc: "Facteur d'étirement à la fin. Une courbe branchée sur l'entrée Modulation fin fait varier cette borne au fil du son, lue sur la source. La course entre le zéro et le un se parcourt en multipliant.", docEn: "Stretch factor at the end. A curve connected to the Modulation end input varies this bound along the sound, read on the source. The travel between zero and one is multiplicative." },
      ...bornesModulation({ ...modulationNommee("Début", "Start", [0.25, 4], "x"), defauts: [0.5, 3], pas: 0.05 }),
      ...bornesModulation({ ...modulationNommee("Fin", "End", [0.25, 4], "x"), defauts: [0.5, 3], pas: 0.05 }),
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0);
      if (sansEntree(a)) return a;
      const { etirementGlissant } = await import("../audio");
      const debut = reglageModule(ctx, a.length, 1, {
        reglage: "Début", defaut: 1, rendu: "pourCent", bornes: [0.25, 4],
        noms: ["Début min", "Début max"], echelle: "logarithmique",
      });
      const fin = reglageModule(ctx, a.length, 2, {
        reglage: "Fin", defaut: 2, rendu: "pourCent", bornes: [0.25, 4],
        noms: ["Fin min", "Fin max"], echelle: "logarithmique",
      });
      const out = etirementGlissant(a, debut, fin);
      if (typeof debut === "number" && typeof fin === "number") {
        return { valeurs: [out], message: traduire("msg.var_0_x_var_1_x_var_2_s_var_3_s", debut, fin, a.duration.toFixed(1), (a.duration * (debut + fin) / 2).toFixed(1)) };
      }
      let bas = Infinity, haut = -Infinity;
      for (const v of [debut, fin]) {
        if (typeof v === "number") { bas = Math.min(bas, v); haut = Math.max(haut, v); continue; }
        for (const x of v) { if (x < bas) bas = x; if (x > haut) haut = x; }
      }
      const nb = (v: number) => (langueCourante() === "en" ? v.toFixed(1) : v.toFixed(1).replace(".", ","));
      return {
        valeurs: [out],
        message: traduire("msg.etirement_glissant.course", nb(out.duration), nb(bas), nb(haut)),
      };
   },
 }),
  fiche({
    id: "spatialisation-stereo", nomDicteEn: "stereo placement", nom: "Spatialisation stéréo", nomEn: "Stereo Spatialization", univers: "Traitement", famille: "Effets",
    resume: "Positionne le son dans l'espace stéréo (gauche/droite).",
    resumeEn: "Positions the sound in stereo space (left/right).",
    entrees: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      // Ajoutée EN DERNIER : les prises sont identifiées par leur rang, l'insérer avant l'audio
      // aurait déplacé les branchements de tous les graphes enregistrés.
      { nom: "Modulation", nomEn: "Modulation", type: "courbe", requis: false, module: "Position" },
      portModulation("Largeur", "Width", { court: false }),
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Position", nomEn: "Position", type: "curseur", plage: [-100, 100], pas: 1, defaut: 0, unite: "%",
        doc: "Position stéréo (-100% = gauche, 0% = centre, 100% = droite). Une courbe branchée sur l'entrée Modulation prend la main : le son se déplace alors au lieu de rester posé, et c'est le trajet de la courbe qu'on entend.",
        docEn: "Stereo position (-100% = left, 0% = center, 100% = right). A curve connected to the Modulation input takes over: the sound then travels instead of sitting still, and what one hears is the curve's path." },
      { nom: "Largeur", nomEn: "Width", type: "curseur", plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "Ampleur du déplacement autour de la position : 0 % laisse le son au centre, 100 % l'emmène jusqu'à la position réglée. Le son est d'abord ramené en mono ; sans effet quand la position est au centre et qu'aucune courbe n'est branchée.", docEn: "Extent of the movement around the position: 0% leaves the sound in the centre, 100% takes it all the way to the set position. The sound is first folded to mono; no effect when the position is centred and no curve is connected." },
      { nom: "Modulation min", nomEn: "Modulation min", modulationDe: "Position", type: "curseur", plage: [-100, 100], pas: 1, defaut: -100, unite: "%",
        doc: "Position que vaut le zéro d'une courbe branchée. Sans courbe, ce réglage ne sert pas.",
        docEn: "Position that a connected curve's zero means. With no curve, this setting does nothing." },
      { nom: "Modulation max", nomEn: "Modulation max", modulationDe: "Position", type: "curseur", plage: [-100, 100], pas: 1, defaut: 100, unite: "%",
        doc: "Position que vaut le un de la courbe.", docEn: "Position that the curve's one means." },
      // LA BORNE S'ARRÊTE À CENT, comme le réglage, et c'est le réglage qui avait raison : sa
      // documentation dit que cent pour cent « emmène le son JUSQU'À la position réglée ». Au-delà
      // il la dépasserait, ce qui n'est plus une largeur. La borne montait à deux cents.
      ...bornesModulation(modulationNommee("Largeur", "Width", [0, 100], "%")),
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0);
      if (sansEntree(a)) return a;
      const { spatialiserStereo } = await import("../audio");
      const pos = ctx.paramNombre("Position", 0) / 100;
      // LA LARGEUR SE LIT À LA CADENCE DE LA TRAJECTOIRE, non par échantillon : c'est déjà celle
      // que ce composant emploie pour sa position, deux cents points par seconde.
      const larg = reglageModule(ctx, Math.round((a.length / a.sampleRate) * CADENCE), 2, {
        // Le repli des bornes est donné : sa course monte à deux cents pour cent, non à cent.
        reglage: "Largeur", defaut: 100, noms: ["Largeur min", "Largeur max"], bornes: [0, 100],
      });
      return { valeurs: [await spatialiserStereo(a, pos, larg, ctx.entree(1), {
        min: ctx.paramNombre("Modulation min", -100) / 100,
        max: ctx.paramNombre("Modulation max", 100) / 100,
      })] };
   },
 }),
  fiche({
    id: "auto-pan", nom: "Auto-pan", nomEn: "Auto-pan", univers: "Traitement", famille: "Effets",
    memoire: "flux", // dst[i] = src[i] * gain
    resume: "Balayage automatique gauche/droite (panoramique animé).",
    resumeEn: "Automatic left/right sweep (animated panning).",
    entrees: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      { nom: "Modulation fréquence", nomEn: "Rate modulation", type: "courbe", requis: false, module: "Fréquence" },
      // EN DERNIER RANG, ET NON À CÔTÉ DE SON RÉGLAGE : les entrées se branchent par leur numéro, et
      // l'intercaler renverrait l'entrée fréquence d'un graphe enregistré vers la profondeur.
      { nom: "Modulation", nomEn: "Modulation", type: "courbe", requis: false, module: "Profondeur" },
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [
      { nom: "Fréquence", nomEn: "Rate", type: "curseur", plage: [0.1, 20], pas: 0.1, defaut: 2, unite: "Hz",
        doc: "Vitesse du balayage (allers-retours par seconde).", docEn: "Sweep speed (round trips per second)." },
      { nom: "Profondeur", nomEn: "Depth", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Amplitude du balayage (0% = fixe, 100% = gauche extrême à droite extrême). Une courbe branchée sur l'entrée Modulation prend la main : le balancement qui s'ouvre au fil du morceau.", docEn: "Sweep depth (0% = static, 100% = extreme left to extreme right). A curve connected to the Modulation input takes over: the sway that opens up as the piece goes on." },
      { nom: "Modulation min", nomEn: "Modulation min", modulationDe: "Profondeur", type: "curseur", plage: [0, 100], pas: 1, defaut: 0, unite: "%",
        doc: "Amplitude que vaut le zéro d'une courbe branchée sur l'entrée Modulation. Sans courbe, ce réglage ne sert pas.",
        docEn: "Depth that a connected curve's zero means on the Modulation input. With no curve, this setting does nothing." },
      { nom: "Modulation max", nomEn: "Modulation max", modulationDe: "Profondeur", type: "curseur", plage: [0, 100], pas: 1, defaut: 100, unite: "%",
        doc: "Amplitude que vaut le un de la courbe.", docEn: "Depth that the curve's one means." },
      { nom: "Fréquence min", nomEn: "Rate min", modulationDe: "Fréquence", type: "curseur", plage: [0.1, 20], pas: 0.1, defaut: 0.5, unite: "Hz",
        doc: "Fréquence que vaut le zéro d'une courbe branchée sur l'entrée Modulation fréquence : le balancement qui s'accélère. La course se parcourt en multipliant, comme pour toute fréquence. Sans courbe, ce réglage ne sert pas.",
        docEn: "Rate that a curve's zero means on the Rate modulation input: the sway that speeds up. The travel is multiplicative, as for any frequency. With no curve, this setting does nothing." },
      { nom: "Fréquence max", nomEn: "Rate max", modulationDe: "Fréquence", type: "curseur", plage: [0.1, 20], pas: 0.1, defaut: 8, unite: "Hz",
        doc: "Fréquence que vaut le un de la courbe.", docEn: "Rate that the curve's one means." },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0);
      if (sansEntree(a)) return a;
      const { autoPan } = await import("../audio");
      const freq = ctx.paramNombre("Fréquence", 2);
      // Un seul chemin : sans courbe, un tableau plat à la valeur du réglage.
      const depth = valeursParametre(ctx.entree(2), a.length, ctx.paramNombre("Profondeur", 80), {
        min: ctx.paramNombre("Modulation min", 0), max: ctx.paramNombre("Modulation max", 100),
      });
      return { valeurs: [await autoPan(a, freq, depth, ctx.entree(1), { min: ctx.paramNombre("Fréquence min", 0.5), max: ctx.paramNombre("Fréquence max", 8) })] };
   },
  }),
] as FicheAudio[]).map(avecDoc);

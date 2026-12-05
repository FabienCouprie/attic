// plugins/montage.ts — Nœuds montage (issus du découpage de complements.ts).

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import {
  appliquerEchoPingPong, appliquerReverbeProgressive,
  reinsererZone, melangerPistes, placerSonSurZones,
  fusionnerPistes, bouclerAudio,
} from "../audio";
import { avecDoc } from "./notices";
import { entreeAudio, sansEntree } from "./lire-entree";
import { valeursParametre } from "../audio/courbe";
import { enveloppeDeZones } from "../audio/dosage";
import { creerAleatoire, GRAINES_PAR_TOUR, REGLAGE_GRAINES, REGLAGE_TOURS } from "../core";
// LE DÉBUT DE BOUCLE SUR UN PLAN EST GREFFÉ ICI, ET NON AU BARIL : `plugins/index.ts` est en dette
// de taille et ne grossit plus. Sa place est auprès des trois autres bouts de boucle.
import { fiches as fichesBouclePlan } from "./boucle-plan";

function zonesValides(z: any) {
  return (Array.isArray(z) ? z : []).filter((x: any): x is { debut: number; duree: number } => x && typeof x.debut === "number" && typeof x.duree === "number");
}

function fusionnerZones(zones: any[]): any[] {
  if (zones.length === 0) return [];
  const tri = [...zones].sort((a, b) => a.debut - b.debut);
  const res = [tri[0]];
  for (let i = 1; i < tri.length; i++) {
    const last = res[res.length - 1];
    const cur = tri[i];
    if (cur.debut <= last.debut + last.duree) {
      last.duree = Math.max(last.debut + last.duree, cur.debut + cur.duree) - last.debut;
    } else {
      res.push(cur);
    }
  }
  return res;
}

function complementZones(zones: any[], dureeTotale: number): any[] {
  if (zones.length === 0) return [{ debut: 0, duree: dureeTotale }];
  const res: any[] = [];
  let fin = 0;
  for (const z of zones) {
    if (z.debut > fin) res.push({ debut: fin, duree: z.debut - fin });
    fin = Math.max(fin, z.debut + z.duree);
  }
  if (fin < dureeTotale) res.push({ debut: fin, duree: dureeTotale - fin });
  return res;
}

function appliquerFonduSegment(src: Float32Array, dst: Float32Array, offset: number, len: number, fonduEch: number) {
  if (fonduEch <= 0) {
    for (let i = 0; i < len; i++) dst[offset + i] = src[i];
    return;
  }
  for (let i = 0; i < len; i++) {
    let echantillon = src[i];
    if (i < fonduEch) {
      const t = i / fonduEch;
      echantillon *= 0.5 * (1 - Math.cos(Math.PI * t));
    } else if (i >= len - fonduEch) {
      const t = (len - i) / fonduEch;
      echantillon *= 0.5 * (1 - Math.cos(Math.PI * t));
    }
    dst[offset + i] = echantillon;
  }
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "echo-ping-pong", nom: "Echo Ping-Pong", nomEn: "Ping-Pong Echo", univers: "Traitement", famille: "Effets",
    resume: "Écho stéréo ping-pong.",
    resumeEn: "Stereo ping-pong echo.",
    entrees: [
      { nom: "Audio", type: "audio" },
      { nom: "Modulation temps", nomEn: "Time modulation", type: "courbe", requis: false, module: "Temps" },
      { nom: "Modulation feedback", nomEn: "Feedback modulation", type: "courbe", requis: false, module: "Feedback" },
    ],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Temps", nomEn: "Time", defaut: 250, unite: "ms", doc: "Délai entre les répétitions.", docEn: "Delay between repeats." },
      { nom: "Feedback", nomEn: "Feedback", defaut: 35, unite: "%", doc: "Quantité de signal réinjecté.", docEn: "Amount fed back." },
      { nom: "Pan", nomEn: "Pan", defaut: 80, unite: "%", doc: "Répartition gauche/droite.", docEn: "Left/right balance." },
      { nom: "Temps min", nomEn: "Time min", modulationDe: "Temps", type: "curseur", plage: [50, 2000], pas: 10, defaut: 100, unite: "ms",
        doc: "Retard que vaut le zéro d'une courbe branchée sur l'entrée Modulation temps. Faire bouger le retard fait glisser la hauteur des répétitions, comme un écho à bande dont on touche la vitesse : c'est le son voulu. Sans courbe, ce réglage ne sert pas.",
        docEn: "Delay that a curve's zero means on the Time modulation input. Moving the delay makes the repeats glide in pitch, like a tape echo whose speed is touched: that is the intended sound. With no curve, this setting does nothing." },
      { nom: "Temps max", nomEn: "Time max", modulationDe: "Temps", type: "curseur", plage: [50, 2000], pas: 10, defaut: 800, unite: "ms",
        doc: "Retard que vaut le un de la courbe.", docEn: "Delay that the curve's one means." },
      { nom: "Feedback min", nomEn: "Feedback min", modulationDe: "Feedback", type: "curseur", plage: [0, 95], pas: 1, defaut: 0, unite: "%",
        doc: "Réinjection que vaut le zéro d'une courbe branchée sur l'entrée Modulation feedback : l'écho qui s'éteint, ou qui s'emballe. Plafonnée à 95 %, comme le réglage, pour que la boucle ne diverge jamais.",
        docEn: "Feedback that a curve's zero means on the Feedback modulation input: the echo that dies away, or that runs away. Capped at 95%, like the setting, so the loop never diverges." },
      { nom: "Feedback max", nomEn: "Feedback max", modulationDe: "Feedback", type: "curseur", plage: [0, 95], pas: 1, defaut: 80, unite: "%",
        doc: "Réinjection que vaut le un de la courbe.", docEn: "Feedback that the curve's one means." },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0); if (sansEntree(a)) return a;
      return { valeurs: [await appliquerEchoPingPong(a, ctx.paramNombre("Temps",250), ctx.paramNombre("Feedback",35), ctx.paramNombre("Pan",80),
      {
        temps: ctx.entree(1), bornesTemps: { min: ctx.paramNombre("Temps min", 100), max: ctx.paramNombre("Temps max", 800) },
        feedback: ctx.entree(2), bornesFeedback: { min: ctx.paramNombre("Feedback min", 0), max: ctx.paramNombre("Feedback max", 80) },
      })] };
   },
 }),
  fiche({
    id: "reverb-progressive", nom: "Reverb Progressive", nomEn: "Progressive Reverb", univers: "Traitement", famille: "Effets",
    resume: "Réverbération progressive (dry→wet).",
    resumeEn: "Progressive reverb (dry→wet).",
    entrees: [{ nom: "Audio", type: "audio" }], sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Taille", nomEn: "Size", defaut: 50, doc: "Taille de la pièce simulée.", docEn: "Simulated room size." },
      { nom: "Début", nomEn: "Start", defaut: 0, doc: "Mix wet au début (0=sec seulement).", docEn: "Wet mix at start (0=dry only)." },
      { nom: "Fin", nomEn: "End", defaut: 50, doc: "Mix wet à la fin du fondu.", docEn: "Wet mix after fade completes." },
      { nom: "Fondu", nomEn: "Fade", plage: [0, 60], pas: 0.5, defaut: 8, unite: "s", doc: "Durée du passage du sec au mouillé. Plafonnée à la durée du rendu, le son plus la queue de réverbération : au-delà, le fondu n'arrive jamais à sa valeur de fin. 0 : sur toute la durée du son.", docEn: "Length of the move from dry to wet. Capped at the length of the render, that is the sound plus the reverb tail : beyond that, the fade never reaches its end value. 0: over the whole sound." },
      { nom: "Graine", graine: true, nomEn: "Seed", plage: [0, 999999], pas: 1, defaut: 42,
        doc: "Graine du bruit de la réponse impulsionnelle. Valeur par défaut fixe : une réverbération qui change de pièce à chaque exécution serait un défaut.",
        docEn: "Seed for the impulse-response noise. The default is fixed: a reverb that moves to a different room on every run would be a defect." },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0); if (sansEntree(a)) return a;
      const fondu = ctx.paramNombre("Fondu", 8);
      const d = fondu > 0 ? fondu : a.duration;
      return { valeurs: [await appliquerReverbeProgressive(a, ctx.paramNombre("Taille",50), ctx.paramNombre("Début",0), ctx.paramNombre("Fin",50), d,
        creerAleatoire(ctx.paramNombre("Graine", 42)))] };
   },
 }),
  fiche({
    id: "amplificateur", nom: "Amplificateur", univers: "Traitement", famille: "Effets",
    resume: "Amplification/atténuation du signal.",
    entrees: [
      { nom: "Audio", type: "audio" },
      { nom: "Modulation", nomEn: "Modulation", type: "courbe", requis: false, module: "Gain" },
    ],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      {nom:"Gain",plage:[-60,60],defaut:0,unite:"dB", nomEn: "Gain",
        doc: "Gain appliqué quand aucune courbe n'est branchée sur l'entrée Modulation.",
        docEn: "Gain applied when no curve is connected to the Modulation input."},
      {nom:"Modulation min",nomEn:"Modulation min",modulationDe:"Gain",plage:[-60,60],defaut:-24,unite:"dB",
        doc: "Ce que le zéro de la courbe veut dire. Sans courbe branchée, ce réglage ne sert pas.",
        docEn: "What the curve's zero means. With no curve connected, this setting does nothing."},
      {nom:"Modulation max",nomEn:"Modulation max",modulationDe:"Gain",plage:[-60,60],defaut:0,unite:"dB",
        doc: "Ce que le un de la courbe veut dire.",
        docEn: "What the curve's one means."},
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0); if (sansEntree(a)) return a;
      // UN SEUL CHEMIN DE CALCUL : sans courbe branchée, `valeursParametre` rend une constante à
      // la valeur du réglage. Il n'existe donc pas de version « ordinaire » qui pourrait diverger
      // de la version modulée — c'est l'invariant, tenu par construction plutôt que promis.
      const decibels = valeursParametre(ctx.entree(1), a.length, ctx.paramNombre("Gain",0),
        { min: ctx.paramNombre("Modulation min",-24), max: ctx.paramNombre("Modulation max",0) });
      const gains = Float32Array.from(decibels, (db) => Math.pow(10, db/20));
      const r = new AudioBuffer({numberOfChannels:a.numberOfChannels,length:a.length,sampleRate:a.sampleRate});
      for (let ch=0;ch<a.numberOfChannels;ch++) { const s=a.getChannelData(ch),d=r.getChannelData(ch); for(let i=0;i<s.length;i++) d[i]=s[i]*gains[i]; }
      return { valeurs:[r] };
   }, nomEn: "Amplifier", resumeEn: "Amplification/ attenuation of the signal.",
 }),

  // ── Montage ──
  fiche({
    id: "reinserer-zone", nom: "Réinsérer une zone", univers: "Traitement", famille: "Montage",
    resume: "Réinsère une zone traitée dans la piste originale.",
    entrees: [{ nom: "Piste", nomEn: "Track", type: "audio" }, { nom: "Zone traitée", nomEn: "Processed zone", type: "audio" }, { nom: "Zone", nomEn: "Zone", type: "controle", sousType: "zones" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [{ nom:"Fondu", plage:[0,100], defaut:15, unite:"ms", nomEn: "Fade" }],
    async executer(ctx) {
      // Deux sons attendus, et le message dit LEQUEL manque : un test tient à ce qu'on ne les confonde pas.
      const piste = entreeAudio(ctx, 0, { message: traduire("msg.piste_non_connect_e") });
      const zoneTraitee = entreeAudio(ctx, 1, { message: traduire("msg.zone_trait_e_non_connect_e") });
      const zoneEntree = ctx.entree(2);
      if (sansEntree(piste)) return piste;
      if (sansEntree(zoneTraitee)) return zoneTraitee;

      // Le port « Zone » accepte AUSSI une liste. Le sélecteur multi-zones et
      // « Extraire zones » émettent un tableau sur un port de type `controle`,
      // qui se branche ici sans que rien ne s'y oppose — les deux ports ont le
      // même type de flux. Ce nœud n'acceptait qu'un objet unique et répondait
      // « Zone non connectée » alors que l'arête était bien là : le message
      // désignait le seul cas qui n'était PAS le sien.
      const zones = zonesValides(Array.isArray(zoneEntree) ? zoneEntree : [zoneEntree]);
      if (zones.length === 0) {
        // Distinguer les deux causes, faute de quoi on renvoie l'utilisateur
        // vérifier un câblage qui est correct.
        return {
          valeurs: [null],
          message: zoneEntree == null
            ? traduire("msg.zone_non_connect_e")
            : traduire("msg.zone_inexploitable"),
        };
      }

      // Ce nœud réinsère UN tampon traité à UNE position : avec plusieurs
      // zones, on prend la première et on le dit, plutôt que d'en choisir une
      // en silence.
      const zone = zones[0];
      // `reinsererZone` attend des MILLISECONDES et divise lui-même par 1000.
      // Le nœud divisait déjà : un fondu réglé à 15 ms valait 0,015 ms, ramené
      // à 1 échantillon par le garde-fou de la fonction — donc un clic à la
      // jointure, pour tout réglage.
      const fonduMs = ctx.paramNombre("Fondu", 15);
      const resultat = reinsererZone(piste, zoneTraitee, zone.debut, fonduMs);
      const suffixe = zones.length > 1 ? " " + traduire("msg.zones_premiere_retenue", zones.length) : "";
      return {
        valeurs: [resultat],
        message: traduire("msg.zone_r_ins_r_e_var_0_s", zone.debut.toFixed(2)) + suffixe,
      };
   }, nomEn: "Reinsert Zone", resumeEn: "Reinserts a treated zone into the original track.",
  }),
  fiche({
    id: "selecteur-multi-zones", nom: "Sélecteur multi-zones", nomEn: "Multi-Zone Selector", univers: "Traitement", famille: "Montage",
    resume: "Sélectionne plusieurs zones audio et les transmet en liste.",
    resumeEn: "Selects multiple audio zones and passes them as a list.",
    entrees: [{ nom: "Audio", type: "audio" }], sorties: [{ nom: "Audio", type: "audio" }, { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" }, { nom: "Durée", nomEn: "Duration", type: "controle", sousType: "duree" }],
    parametres: [],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0, { sorties: 3 }); if (sansEntree(a)) return a;
      return { valeurs:[a, (ctx.noeud.data as any).zonesSelectionnees ?? [], { debut: 0, duree: a.duration }] };
   },
 }),
  fiche({
    id: "masque-zones", nom: "Masque de zones", nomEn: "Zone Mask", univers: "Traitement", famille: "Montage",
    resume: "Selon l'option, supprime le son sur les zones sélectionnées ou ne conserve qu'elles.",
    resumeEn: "Depending on the option, mutes the selected zones or keeps only them.",
    entrees: [{ nom: "Audio", type: "audio" }, { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Action", nomEn: "Action", type: "choix",
        options: ["Supprimer les zones", "Conserver les zones"], optionsEn: ["Mute zones", "Keep zones"], optionIds: ["mute", "keep"], defaut: "Supprimer les zones",
        doc: "« Supprimer » coupe le son dans les zones et garde le reste ; « Conserver » ne garde que les zones et coupe le reste. Les deux sont complémentaires.",
        docEn: "« Mute » silences the zones and keeps the rest; « Keep » keeps only the zones and silences the rest. The two are complementary.", defautEn: "Mute zones" },
      { nom: "Fondu d'entrée", nomEn: "Fade in", type: "curseur", plage: [0, 2000], pas: 5, defaut: 10, unite: "ms",
        doc: "Durée de la rampe qui précède chaque zone. Elle se tient à l'extérieur, de sorte qu'une zone soit conservée ou supprimée en entier quelle que soit sa longueur.",
        docEn: "Length of the ramp before each zone. It sits outside, so that a zone is kept or muted whole whatever its length." },
      { nom: "Fondu de sortie", nomEn: "Fade out", type: "curseur", plage: [0, 2000], pas: 5, defaut: 10, unite: "ms",
        doc: "Durée de la rampe qui suit chaque zone, à l'extérieur d'elle également. Deux zones dont les rampes se rencontrent prennent la plus haute des deux valeurs.",
        docEn: "Length of the ramp after each zone, outside it as well. Two zones whose ramps meet take the higher of the two values." },
    ],
    // L'ANCIEN FONDU UNIQUE, que les deux fondus nommés ont remplacé le 2026-09-27. Il posait une
    // rampe de la moitié de sa valeur de chaque côté : un projet enregistré avant eux s'ouvre donc
    // avec cette moitié dans chacun, sauf celui qu'il porte déjà. La conversion se fait au
    // chargement (`ui/pertes-chargement.ts`) : lue ici en repli d'un réglage déclaré, la moitié
    // n'était jamais prise, le moteur rendant le défaut déclaré, et « Fondu: 40 » sonnait à 10 ms.
    reglagesScindes: [{ ancien: "Fondu", vers: { "Fondu d'entrée": 0.5, "Fondu de sortie": 0.5 } }],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0);
      if (sansEntree(a)) return a;
      const z = ctx.entree(1);
      const zones = (Array.isArray(z) ? z : []).filter((x: any): x is { debut: number; duree: number } => x && typeof x.debut === "number" && typeof x.duree === "number");
      const action = ctx.paramTexte("Action", "mute");
      const garder = action === "keep";
      const sr = a.sampleRate, len = a.length;

      // L'ENVELOPPE EST CELLE DU DOSAGE, et c'est ce qui garantit que les deux nœuds marquent les
      // mêmes frontières. Lus sur les mêmes zones, un masque et un dosage doivent monter et
      // descendre aux mêmes échantillons, sans quoi les combiner laisserait un bord découvert.
      const g = enveloppeDeZones({
        longueur: len, sampleRate: sr, zones,
        fonduEntreeSec: Math.max(0, ctx.paramNombre("Fondu d'entrée", 10)) / 1000,
        fonduSortieSec: Math.max(0, ctx.paramNombre("Fondu de sortie", 10)) / 1000,
        horsZones: !garder,
      });

      const out = new AudioBuffer({ numberOfChannels: a.numberOfChannels, length: len, sampleRate: sr });
      for (let c = 0; c < a.numberOfChannels; c++) {
        const s = a.getChannelData(c), o = out.getChannelData(c);
        for (let i = 0; i < len; i++) o[i] = s[i] * g[i];
      }
      return { valeurs: [out], message: traduire("msg.var_0_var_1_zone_s", traduire(garder ? "msg.masque_zones.conserve" : "msg.masque_zones.supprime"), zones.length) };
   },
 }),
  fiche({
    id: "placer-sons-zones", nom: "Placer un son sur zones", nomEn: "Place sound on zones", univers: "Traitement", famille: "Montage",
    resume: "Insère une copie d'un son au centre de chaque zone sur une piste cible, ou sur une piste silencieuse de la durée fournie.",
    resumeEn: "Inserts a copy of a sound at the center of each zone onto a target track, or onto a silent track of the given duration.",
    entrees: [
      { nom: "Son", nomEn: "Sound", type: "audio" },
      { nom: "Piste", nomEn: "Track", type: "audio", requis: false },
      { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" },
      { nom: "Durée", nomEn: "Duration", type: "controle", requis: false, sousType: "duree" },
    ],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [],
    async executer(ctx) {
      const son = entreeAudio(ctx, 0);
      const piste = ctx.entree(1);
      const zones = ctx.entree(2);
      const duree = ctx.entree(3);
      if (sansEntree(son)) return son;
      if (!Array.isArray(zones)) return { valeurs:[null], message:traduire("msg.branchez_le_s_lecteur_multi_zones") };
      if (!zones.length) return { valeurs:[null], message:traduire("msg.aucune_zone_placer") };
      const dureeTotaleSec = piste instanceof AudioBuffer ? piste.duration : (duree && typeof duree === "object" && "duree" in duree ? (duree as any).duree : null);
      if (typeof dureeTotaleSec !== "number" || dureeTotaleSec <= 0) return { valeurs:[null], message:traduire("msg.branchez_une_piste_ou_duree") };
      return { valeurs:[await placerSonSurZones(son, dureeTotaleSec, zones as any, piste instanceof AudioBuffer ? piste : undefined)] };
    },
  }),
  fiche({
    id: "melangeur", nom: "Mélangeur", univers: "Traitement", famille: "Montage",
    // Le résumé annonçait « avec niveaux réglables ». Le nœud n'a aucun
    // paramètre et applique un gain unique de 0 dB à la somme : il n'y a jamais
    // eu de niveau par piste, et un modèle de paramètres à une entrée par
    // connexion n'existe pas. Promettre un réglage absent envoie chercher dans
    // l'inspecteur ce qui se règle en amont — on dit donc où.
    resume: "Additionne plusieurs pistes en une seule. Le niveau de chaque piste se règle sur le composant qui la produit.",
    entrees: [{ nom: "Piste", nomEn: "Track", type: "audio", dynamique: true }], sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [],
    async executer(ctx) {
      const bufs = ctx.entrees().filter((v: any) => v instanceof AudioBuffer);
      if (bufs.length < 2) return { valeurs:[null], message:traduire("msg.2_entr_es") };
      return { valeurs:[await melangerPistes(bufs, 0)] };
   }, nomEn: "Mixer", resumeEn: "Sums several tracks into one. Each track's level is set on the node that produces it.",
 }),
  fiche({
    id: "boucle-graphe-debut", nom: "Début de boucle", nomEn: "Loop Start", univers: "Traitement", famille: "Montage",
    resume: "Marque le début d'une boucle de graphe : ce qui suit est rejoué N fois, chaque tour partant du résultat du précédent.",
    resumeEn: "Marks the start of a graph loop: what follows is replayed N times, each pass starting from the previous result.",
    // LE DÉPLIAGE LIT CE RÔLE, et les deux réglages ci-dessous sous les noms que le cœur leur donne.
    debutDeBoucle: "reboucle",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      // LE CHAMP EST OUVERT, ET C'EST UNE DÉROGATION ASSUMÉE. La règle des réglages veut qu'une
      // grandeur bornée porte une glissière ; celle-ci n'a pas de borne haute, donc pas de
      // glissière. Ce qui coûte n'est pas le nombre de tours mais le nombre de copies, et le moteur
      // le borne pour toutes les boucles à la fois, en REFUSANT et en le disant.
      { nom: REGLAGE_TOURS, nomEn: "Passes", type: "nombre", plage: [1, Infinity], pas: 1, defaut: 3,
        doc: "Nombre de fois où la chaîne comprise entre ce composant et la « Fin de boucle » (A, B ou C) est jouée. Les effets s'accumulent : si la chaîne transpose d'un demi-ton, le deuxième tour part d'un signal déjà transposé et monte donc de deux demi-tons. Le nombre est libre ; ce qui l'arrête est le nombre total de copies que le dépliage fabrique, boucles emboîtées comprises, et le composant dit alors ce qui aurait été nécessaire. Lancé sans « Fin de boucle » en aval, le composant laisse passer le son, et ce réglage ne sert pas.",
        docEn: "How many times the chain between this node and the « Loop End » (A, B or C) is played. Effects accumulate: if the chain transposes by a semitone, the second pass starts from an already transposed signal and therefore rises by two semitones. The number is free; what stops it is the total number of copies the unrolling builds, nested loops included, and the node then states what would have been needed. Run with no « Loop End » downstream, the node lets the sound through, and this setting does nothing." },
      // CE RÉGLAGE N'EST PAS UNE GRAINE, et ne porte donc pas le rôle : c'est un CHOIX qui dit ce
      // que les graines de la chaîne deviennent. Lui donner le rôle ferait résoudre son libellé
      // comme un nombre.
      { nom: REGLAGE_GRAINES, nomEn: "Seeds", type: "choix",
        options: ["Identiques", GRAINES_PAR_TOUR], optionsEn: ["Identical", "One per pass"],
        optionIds: ["Identiques", GRAINES_PAR_TOUR], defaut: "Identiques", defautEn: "Identical",
        doc: "Ce que deviennent les réglages « Graine » des composants de la chaîne. « Identiques » donne à tous les tours la même graine, qu'elle soit posée ou tirée : chaque tour applique donc le même tirage. « Une par tour » la dérive du numéro du tour : les tours diffèrent, et la même graine avec le même nombre de tours rend toujours la même suite. Dans les deux cas, une graine tirée est rendue dans le message, et la reposer rejoue la boucle entière.",
        docEn: "What becomes of the « Seed » settings of the chain's nodes. « Identical » gives every pass the same seed, whether it was set or drawn: every pass therefore applies the same draw. « One per pass » derives it from the pass number: the passes differ, and the same seed with the same pass count always returns the same series. Either way, a drawn seed is given back in the message, and putting it back replays the whole loop." },
    ],
    async executer(ctx) {
      // Ce nœud n'est normalement JAMAIS exécuté : le moteur déplie la boucle avant
      // l'exécution et le remplace par les copies de la chaîne. S'il s'exécute, c'est
      // que le dépliage n'a pas eu lieu — presque toujours faute de « Fin de boucle »
      // en aval. On laisse alors passer le signal, et on le dit.
      const a = ctx.entree(0);
      return { valeurs: [a ?? null], message: traduire("msg.boucle.nonDepliee") };
    },
  }),
  fiche({
    // Les trois fins de boucle referment la même boucle et reçoivent les mêmes n résultats :
    // elles ne diffèrent que par ce qu'elles en font. Le choix se fait donc en posant la
    // variante voulue, et non en réglant un paramètre « Mode » sur un nœud unique — un
    // paramètre qu'il faudrait ouvrir pour savoir ce que la boucle produit, alors que le nom
    // du nœud le dit depuis le graphe. L'identifiant de A reste `boucle-graphe-fin` : les
    // graphes enregistrés le portent. L'alias `boucle-graphe-fin-a` est dans `audio/alias.ts`, et il
    // referme aussi la boucle depuis que le dépliage lit ce rôle par `trouverDef`.
    id: "boucle-graphe-fin", nom: "Fin de boucle A", nomEn: "Loop End A", univers: "Traitement", famille: "Montage",
    resume: "Referme une boucle de graphe et met bout à bout les résultats de tous les tours.",
    resumeEn: "Closes a graph loop and puts every pass's result end to end.", finDeBoucle: true,
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Fondu", nomEn: "Fade", type: "nombre", plage: [0, 500], pas: 5, defaut: 0, unite: "ms",
        doc: "Fondu enchaîné entre deux tours. 0 = raccord sec, les tours se suivent exactement.",
        docEn: "Crossfade between two passes. 0 = hard join, the passes follow each other exactly." },
    ],
    async executer(ctx) {
      // Après dépliage, ce nœud reçoit UNE arête par tour, dans l'ordre des tours.
      const entrees = (ctx.entrees() as unknown[]).filter((v): v is AudioBuffer => v instanceof AudioBuffer);
      if (entrees.length === 0) return { valeurs: [null], message: traduire("msg.aucune_entr_e") };
      const fondu = ctx.paramNombre("Fondu", 0) / 1000;
      let resultat = entrees[0];
      for (let i = 1; i < entrees.length; i++) resultat = await fusionnerPistes(resultat, entrees[i], fondu);
      return {
        valeurs: [resultat],
        message: traduire("msg.boucle.tours", entrees.length, resultat.duration.toFixed(2)),
      };
    },
  }),
  fiche({
    id: "boucle-graphe-fin-b", nom: "Fin de boucle B", nomEn: "Loop End B", univers: "Traitement", famille: "Montage",
    resume: "Referme une boucle de graphe et ne garde que le résultat du dernier tour.",
    resumeEn: "Closes a graph loop and keeps only the last pass's result.", finDeBoucle: true,
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [],
    async executer(ctx) {
      // Les tours arrivent dans l'ordre : le dernier est le dernier de la liste. Les tours
      // précédents sont bel et bien calculés — ils doivent l'être, chacun partant du
      // résultat du précédent —, mais ils ne ressortent pas d'ici.
      const entrees = (ctx.entrees() as unknown[]).filter((v): v is AudioBuffer => v instanceof AudioBuffer);
      if (entrees.length === 0) return { valeurs: [null], message: traduire("msg.aucune_entr_e") };
      const dernier = entrees[entrees.length - 1];
      return {
        valeurs: [dernier],
        message: traduire("msg.boucle.dernier", entrees.length, dernier.duration.toFixed(2)),
      };
    },
  }),
  fiche({
    id: "boucle-graphe-fin-c", nom: "Fin de boucle C", nomEn: "Loop End C", univers: "Traitement", famille: "Montage",
    resume: "Referme une boucle de graphe et empile les tours l'un sur l'autre, comme le mélangeur.",
    resumeEn: "Closes a graph loop and stacks the passes on top of one another, like the mixer.", finDeBoucle: true,
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      // Le mélangeur n'a pas de niveau : « le niveau de chaque piste se règle sur le nœud
      // qui la produit ». Ici c'est impossible — les tours sont des copies d'une seule
      // chaîne, ils partagent donc leurs réglages. D'où ce niveau de sortie, et la crête
      // annoncée dans le message : empiler dix tours d'un même son dépasse 1, et cela doit
      // se voir sur le nœud plutôt que s'entendre à la lecture.
      { nom: "Niveau", nomEn: "Level", type: "nombre", plage: [-24, 6], pas: 0.5, defaut: 0, unite: "dB",
        doc: "Niveau appliqué à la somme des tours. À 0 dB, les tours s'additionnent tels quels, comme sur le mélangeur.",
        docEn: "Level applied to the sum of the passes. At 0 dB they add up as they are, as on the mixer." },
    ],
    async executer(ctx) {
      const entrees = (ctx.entrees() as unknown[]).filter((v): v is AudioBuffer => v instanceof AudioBuffer);
      if (entrees.length === 0) return { valeurs: [null], message: traduire("msg.aucune_entr_e") };
      // Un seul chemin, même pour un tour unique : rien qui puisse diverger du cas général.
      const resultat = await melangerPistes(entrees, ctx.paramNombre("Niveau", 0));
      let crete = 0;
      for (let c = 0; c < resultat.numberOfChannels; c++) {
        const d = resultat.getChannelData(c);
        for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > crete) crete = v; }
      }
      return {
        valeurs: [resultat],
        message: traduire("msg.boucle.empile", entrees.length, resultat.duration.toFixed(2), crete.toFixed(2)),
      };
    },
  }),
  fiche({
    id: "jointure-audio", nom: "Jointure audio", nomEn: "Audio Join", univers: "Traitement", famille: "Montage",
    resume: "Place deux pistes l'une après l'autre avec un fondu enchaîné.",
    resumeEn: "Places two tracks one after the other with a crossfade.",
    notice: "Met bout à bout deux pistes. La première se ferme en fondu pendant que la seconde s'ouvre, sur la durée que « Chevauchement » donne. Un chevauchement nul donne une simple concaténation, et la durée de sortie vaut alors la somme des deux.\n\nLes deux rampes sont linéaires et complémentaires : à chaque instant du recouvrement, ce qui sort de la première et ce qui entre dans la seconde font un, de sorte que deux signaux identiques gardent leur niveau au raccord.\n\nUn chevauchement plus long que la plus courte des deux pistes est ramené à cette durée : on ne recouvre pas plus de son qu'il n'y en a. La durée de sortie ne descend donc jamais sous celle de la plus longue des deux.",
    noticeEn: "Puts two tracks end to end. The first fades out while the second fades in, over the duration « Overlap » gives. A zero overlap gives a plain concatenation, and the output duration is then the sum of the two.\n\nThe two ramps are linear and complementary: at each instant of the overlap, what leaves the first and what enters the second make one, so that two identical signals keep their level at the join.\n\nAn overlap longer than the shorter of the two tracks is brought back to that duration: one does not overlap more sound than there is. The output duration therefore never falls below that of the longer of the two.",
    entrees: [{ nom: "Piste 1", nomEn: "Track 1", type: "audio" }, { nom: "Piste 2", nomEn: "Track 2", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Chevauchement", nomEn: "Overlap", plage: [0, 600], pas: 0.1, defaut: 2, unite: "s",
        doc: "Durée du fondu enchaîné entre la fin de la piste 1 et le début de la piste 2. Un chevauchement plus long que la plus courte des deux pistes est ramené à cette durée : on ne recouvre pas plus de son qu'il n'y en a.",
        docEn: "Crossfade duration between the end of track 1 and the start of track 2. An overlap longer than the shorter of the two tracks is brought back to that duration: one does not overlap more sound than there is." },
    ],
    async executer(ctx) {
      const p1 = entreeAudio(ctx, 0), p2 = entreeAudio(ctx, 1);
      if (sansEntree(p1)) return p1;
      if (sansEntree(p2)) return p2;
      return { valeurs:[await fusionnerPistes(p1, p2, ctx.paramNombre("Chevauchement", 2))] };
   },
 }),
  fiche({
    // Rangé dans « Montage » et non dans « Effets » : il ne transforme pas le son,
    // il le remet bout à bout — comme « Assemblage audio » et « Boucle MIDI », ses
    // voisins de fichier, avec lesquels il se cherchait dans deux familles différentes.
    id: "simple-boucle", nom: "Boucle", nomEn: "Loop", univers: "Traitement", famille: "Montage",
    resume: "Répète l'intégralité du signal un nombre de fois donné.",
    resumeEn: "Repeats the whole signal a given number of times.",
    notice: "Rejoue toute l'entrée « Répétitions » fois à la suite. Le paramètre Fondu permet d'adoucir chaque jonction ; à 0 ms le raccord est sec.",
    noticeEn: "Replays the whole input « Repeats » times in a row. The Fade parameter can smooth each join; at 0 ms the join is hard.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Répétitions", nomEn: "Repeats", plage: [1,32], pas: 1, defaut: 4, doc: "Nombre de fois où l'entrée est rejouée à la suite.", docEn: "Number of times the input is replayed in a row." },
      { nom: "Fondu", nomEn: "Fade", plage: [0,100], defaut: 0, unite: "ms", doc: "Fondu enchaîné à chaque raccord entre deux répétitions. 0 = pas de fondu (raccord sec).", docEn: "Crossfade at each join between two repetitions. 0 = no crossfade (hard join)." },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0); if (sansEntree(a)) return a;
      const reps = ctx.paramNombre("Répétitions", 4);
      const out = bouclerAudio(a, a.duration, reps, ctx.paramNombre("Fondu", 0));
      // Rend visible la durée réelle de l'entrée : si le total dépasse reps×4 s,
      // c'est que l'entrée fait déjà plus de 4 s (padding MP3, réverb/délai amont…),
      // pas la boucle — qui produit exactement reps × durée d'entrée.
      return { valeurs:[out], message: traduire("msg.var_0_var_1_s_var_2_s", reps, a.duration.toFixed(2), out.duration.toFixed(2)) };
   },
 }),

  // ── Générateurs ──
  fiche({
    id: "extraire-duree", nom: "Extraire durée", nomEn: "Extract duration", univers: "Traitement", famille: "Montage",
    resume: "Mesure la durée d'une piste et la transmet.",
    resumeEn: "Measures track duration and passes it along.",
    notice: "Produit une position début=0 / durée=longueur utilisable par les blocs qui acceptent une entrée de contrôle.",
    noticeEn: "Produces a start=0 / duration=length position usable by nodes that accept a control input.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }, { nom: "Durée", nomEn: "Duration", type: "controle", sousType: "duree" }],
    parametres: [],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(a)) return a;
      return { valeurs: [a, { debut: 0, duree: a.duration }] };
   },
 }),

   // ── Visualisation + Convertisseur ──

  // ── Extraction de zones (depuis sélecteur multi-zones) ──
  fiche({
    id: "extraire-zones-selecteur", nom: "Extraire zones (sélecteur)", nomEn: "Extract Zones (Selector)",
    univers: "Traitement", famille: "Montage",
    resume: "Découpe et concatène les zones choisies dans le sélecteur multi-zones.",
    resumeEn: "Cuts and concatenates the zones chosen in the multi-zone selector.",
    entrees: [{ nom: "Audio", type: "audio" }, { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" }],
    sorties: [{ nom: "Audio", type: "audio" }, { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" }],
    parametres: [
      { nom: "Mode", nomEn: "Mode", type: "choix",
        options: ["Zones sélectionnées", "Zones non sélectionnées"], optionsEn: ["Selected zones", "Unselected zones"], optionIds: ["selected", "unselected"], defaut: "Zones sélectionnées",
        doc: "Conserve les zones sélectionnées, ou à l'inverse les parties situées entre elles.",
        docEn: "Keep the selected zones, or conversely the parts between them.", defautEn: "Selected zones" },
      { nom: "Fondu", nomEn: "Fade", plage: [0, 100], defaut: 5, unite: "ms",
        doc: "Fondu aux bords de chaque zone extraite pour éviter les clics.", docEn: "Fade at the edges of each extracted zone to avoid clicks." },
    ],
    async executer(ctx) {
      const a = entreeAudio(ctx, 0, { sorties: 2 });
      const z = ctx.entree(1);
      if (sansEntree(a)) return a;
      const selected = zonesValides(z);
      if (selected.length === 0) return { valeurs: [null, null], message: traduire("msg.aucune_zone_re_ue_branchez_le_s_lecteur_multi_zones") };
      const mode = ctx.paramTexte("Mode", "selected");
      const sr = a.sampleRate;
      const dureeTotale = a.duration;
      const segments = mode === "unselected" ? complementZones(fusionnerZones(selected), dureeTotale) : selected;
      if (segments.length === 0) return { valeurs: [null, null], message: traduire("msg.aucune_zone_extraite") };

      const fonduSec = Math.max(0, ctx.paramNombre("Fondu", 5) / 1000);
      const totalSamples = segments.reduce((sum, zone) => {
        const d = Math.max(0, Math.floor(zone.debut * sr));
        const f = Math.min(a.length, Math.ceil((zone.debut + zone.duree) * sr));
        return sum + Math.max(0, f - d);
      }, 0);
      const resultat = new AudioBuffer({ numberOfChannels: a.numberOfChannels, length: totalSamples, sampleRate: sr });
      const extractedZones: any[] = [];
      let offset = 0;
      const temp = new Float32Array(a.length);

      for (const zone of segments) {
        const debutEch = Math.max(0, Math.floor(zone.debut * sr));
        const finEch = Math.min(a.length, Math.ceil((zone.debut + zone.duree) * sr));
        const len = finEch - debutEch;
        if (len <= 0) continue;
        const fonduEch = Math.min(Math.floor(len / 2), Math.round(fonduSec * sr));
        for (let ch = 0; ch < a.numberOfChannels; ch++) {
          const src = a.getChannelData(ch);
          const dst = resultat.getChannelData(ch);
          for (let i = 0; i < len; i++) temp[i] = src[debutEch + i];
          appliquerFonduSegment(temp, dst, offset, len, fonduEch);
        }
        extractedZones.push({ debut: offset / sr, duree: len / sr });
        offset += len;
      }

      return {
        valeurs: [resultat, extractedZones],
        message: traduire("msg.var_0_zones_rabout_es_var_1_s", extractedZones.length, (offset / sr).toFixed(2)),
      };
   },
  }),
] as FicheAudio[]).map(avecDoc).concat(fichesBouclePlan);

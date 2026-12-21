// electron/acestep-plan.cjs — Ce qu'une tâche réclame du moteur, et ce qu'elle écrit dans le plan.
//
// RELEVÉ EN MESURANT `ace-synth`, et non lu dans une documentation. Les quatre refus ci-dessous
// sont ses propres phrases, obtenues en les provoquant :
//   · un `task_type` hors de cette table est refusé — « unknown task_type 'x' » ;
//   · six des sept refusent de partir sans audio source — « task 'cover' requires source audio
//     or latents » ;
//   · une plage dont la fin n'est pas après le début est refusée — « [Region] ERROR: end (2.0)
//     <= start (6.0) » ;
//   · `lego`, `extract` et `complete` partent tout de même avec le modèle rapide, mais le moteur
//     avertit lui-même « requires base model, turbo output incoherent » : le son sort, et ne vaut
//     rien. Elles sont déclarées ici parce que le moteur les connaît ; `offerte` dit qu'aucun nœud
//     ne les propose tant que le modèle de base n'est pas publié.
//
// LE REFUS EST RENDU EN FRANÇAIS, et c'est le but de ce module. Sans lui, le moteur s'arrête et
// c'est sa phrase anglaise que le nœud montrerait, au bout d'un chargement de modèle pour rien.

/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"acestep:planifier">} DemandeDePlan */
/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"acestep:rendre">} DemandeDeRendu */

/**
 * Les sept tâches du moteur. `source` dit qu'un audio source est exigé, `base` que le modèle
 * rapide ne suffit pas, `piste` qu'un nom de piste est exigé, `offerte` qu'un nœud la propose.
 */
/**
 * Le débruiteur que le dépôt installe et sur lequel les réglages par défaut sont taillés.
 *
 * UNE REQUÊTE DE RENDU NOMME TOUJOURS SON MODÈLE, et ce n'est pas une précaution de style.
 * `ace-synth` enregistre comme débruiteur TOUT fichier du dossier qui en est un, et sans
 * `synth_model` il prend le premier venu. Mesuré en posant le modèle de base à côté du rapide :
 * le journal annonce alors `acestep-v15-base-Q6_K.gguf -> DiT` et le charge, là où huit pas de
 * débruitage sont taillés pour le rapide. Un fichier déposé dans le dossier changerait donc le
 * son rendu sans que rien ne le dise.
 */
const MODELE_RAPIDE = "acestep-v15-turbo-Q6_K.gguf";

/**
 * Le débruiteur de base, que trois tâches réclament et que le rapide ne remplace pas.
 *
 * MESURÉ PLUTÔT QUE SUPPOSÉ : sur `complete`, le rapide rend une sortie qui corrèle à 0,996 avec
 * l'audio reçu, c'est-à-dire qu'il ne fait rien, et le moteur avertit lui-même que sa sortie est
 * incohérente sur ces tâches. Le modèle de base pèse le même poids à soixante-quatre octets près.
 */
const MODELE_BASE = "acestep-v15-base-Q6_K.gguf";

/**
 * Le débruiteur SFT : le modèle de base affiné par apprentissage supervisé, ajouté le 2026-12-09 à
 * la demande du propriétaire.
 *
 * LE MOTEUR LE TRAITE COMME LA BASE, relevé dans son journal : `turbo=no`, le guidage disponible,
 * et sans consigne cinquante pas et un glissement de un. Il pèse le même poids que la base, Q6_K,
 * 1 970 472 000 octets.
 *
 * IL NE FAIT PAS LES TÂCHES DE LA BASE. La carte officielle d'ACE-Step 1.5 lui donne le texte vers
 * musique, la reprise et la retouche, et lui refuse l'extraction, le lego et la complétion ; le
 * moteur, lui, ne l'en avertit pas, son avertissement ne regardant que les modèles rapides. Le refus
 * est donc écrit ici, dans `appliquerTache`, comme celui du rapide.
 *
 * MESURÉ LE 2026-12-09 sur une RTX 2060, trente secondes de son, mêmes plans et mêmes graines que la
 * base : 75,5 à 76,1 s par rendu au guidage 7,5, comme la base ; 1 586 Mio de carte pendant le
 * débruitage, comme la base, et une crête de 2 047 Mio au décodage, la même pour les trois.
 */
const MODELE_SFT = "acestep-v15-sft-Q6_K.gguf";

/**
 * Les débruiteurs qui ne savent pas faire les tâches réservées à la base, et pourquoi.
 *
 * UN PLAN QUI NOMME UN AUTRE FICHIER GARDE LE SIEN, et n'est pas refusé : seuls les débruiteurs que
 * le dépôt connaît sont jugés ici.
 *
 * @type {Record<string, string>}
 */
const SANS_TACHES_DE_BASE = {
  [MODELE_RAPIDE]: "le modèle rapide rend un son incohérent",
  [MODELE_SFT]: "le modèle SFT n'est pas entraîné pour elle",
};

/**
 * Les débruiteurs qu'un nœud peut choisir, par un IDENTIFIANT et non par un nom de fichier.
 *
 * LA PAGE NE NOMME AUCUN FICHIER. Ce qu'elle envoie part dans `synth_model`, que `ace-synth` cherche
 * parmi les fichiers du dossier des modèles ; un nom reçu tel quel laisserait la page désigner
 * n'importe lequel. La correspondance vit donc ici, et un identifiant inconnu est refusé.
 *
 * LES PAS ET LE GLISSEMENT SUIVENT LE MODÈLE quand le nœud ne les pose pas, mesuré le 2026-10-31
 * en laissant les deux champs absents : le moteur résout seul `steps=8, shift=3.0` sur le rapide et
 * `steps=50, shift=1.0` sur la base, et sur le SFT comme sur la base (relevé le 2026-12-09). C'est ce
 * que veut dire leur zéro côté nœud.
 *
 * @type {Record<string, string>}
 */
const MODELES = { rapide: MODELE_RAPIDE, base: MODELE_BASE, sft: MODELE_SFT };

/** Les raisons d'un refus, dans les deux langues de l'interface. */
const REFUS_DU_DEBRUITEUR = Object.freeze({
  vide: { fr: "un débruiteur se nomme par un texte non vide", en: "a denoiser is named by a non-empty text" },
  dossier: { fr: "un nom de fichier seul est attendu, sans dossier", en: "a bare file name is expected, without a folder" },
  lecteur: { fr: "« : » et le caractère nul n'entrent pas dans un nom de fichier", en: "« : » and the null character do not belong in a file name" },
  extension: { fr: "un débruiteur est un fichier .gguf", en: "a denoiser is a .gguf file" },
});

/**
 * Pourquoi le débruiteur que nomme un plan est refusé ; `null` s'il est admis (D19-A).
 *
 * LE PLAN VIENT D'UNE ENTRÉE DU NŒUD, donc d'un graphe reçu aussi bien que du planificateur. Son
 * `synth_model` se joint sous `acestep/`, et le dossier où il arrive est celui que `ace-synth --models`
 * parcourt : le moteur y ouvre et analyse chaque GGUF. Mesuré le 2026-12-21 : un nom qui remontait par
 * `..` faisait parcourir un paquet déplié dans Téléchargements, à cinq dossiers du dossier des
 * ressources, sans connaître le nom de la personne.
 *
 * UN NOM DE FICHIER SEUL RESTE DANS L'UN DES DOSSIERS `acestep`, celui de la personne ou celui des
 * ressources livrées : un plan qui nomme ainsi son modèle le garde. « : » écarte à la fois un chemin
 * relatif à un lecteur (`C:x.gguf`) et un flux de fichier NTFS.
 *
 * @param {unknown} nom
 * @returns {{ fr: string, en: string } | null}
 */
function refusDuDebruiteur(nom) {
  if (typeof nom !== "string" || nom === "") return REFUS_DU_DEBRUITEUR.vide;
  if (/[\\/]/.test(nom)) return REFUS_DU_DEBRUITEUR.dossier;
  if (/[:\0]/.test(nom)) return REFUS_DU_DEBRUITEUR.lecteur;
  if (!/\.gguf$/i.test(nom)) return REFUS_DU_DEBRUITEUR.extension;
  return null;
}

/**
 * Le guidage de chaque débruiteur, quand le nœud ne le pose pas.
 *
 * LE MOTEUR NE LE FAIT PAS SUIVRE LE MODÈLE, à la différence des pas et du glissement : un
 * `guidance_scale` absent vaut 1,0 pour tous, base comprise (`pipeline-synth-ops.cpp` d'acestep.cpp,
 * « 0 = auto (1.0 for all models) »). C'est donc ici que le zéro du nœud devient la valeur du
 * modèle, et une requête de rendu nomme son guidage comme elle nomme son modèle.
 *
 * MESURÉ LE 2026-12-07 sur une RTX 2060, voix seule de vingt secondes, rapport harmoniques sur
 * bruit de la voix après un passe-haut à 150 Hz, mêmes plans et mêmes graines :
 *
 *   rapide   de 1 à 7,5   le rapport médian baisse sur quatre plans sur quatre, de 0,2 à 3,2 dB,
 *                         1,8 dB en moyenne ; au quart le plus bruité, 2,7 dB en moyenne
 *   base     de 1 à 7,5   15,5 → 18,4 dB, une seule prise
 *
 * Le rapide est distillé pour tourner sans guidage : le moteur avertit lui-même, au-dessus de 1,
 * « stacking CFG on top usually oversaturates », et le rendu s'allonge, de 10,5 à 11,1 s au guidage 1
 * contre 13,7 à 14,7 s à 7,5 sur ces vingt secondes, chargement compris. La base, elle, en a besoin :
 * à 1,0 sur une voix à accompagner, elle ne construit rien (voir `chanson-accompagnement.ts`).
 *
 * CE QUE LA MESURE NE DIT PAS : rien n'a été écouté, et le rapport harmoniques sur bruit n'est qu'un
 * indice de voix éraillée. La base ne porte qu'une prise.
 *
 * LE SFT PREND SEPT, la valeur que la documentation d'inférence d'ACE-Step 1.5 donne pour la base et
 * le SFT (« defaults target the base/SFT models », plage usuelle de 5 à 9), par décision du
 * propriétaire du 2026-12-09. La mesure ne départage pas : sur le SFT, de 1 à 7,5, la note médiane
 * d'un violon passe de 192 à 277 ms, et le rapport harmoniques sur bruit d'une voix de 17,0 à 12,9 dB
 * (une prise chacun).
 *
 * UN DÉBRUITEUR QUE LA TABLE NE CONNAÎT PAS NE REÇOIT RIEN : un plan peut nommer le sien, et le
 * moteur garde alors sa propre consigne.
 *
 * @type {Record<string, number>}
 */
const GUIDAGE_DU_MODELE = { [MODELE_RAPIDE]: 1, [MODELE_BASE]: 7.5, [MODELE_SFT]: 7 };

/**
 * La correction DCW, telle qu'un rendu l'écrit quand son nœud la demande.
 *
 * DCW, « Differential Correction in Wavelet domain » : une correction de chaque pas de débruitage,
 * faite par bandes dans le domaine des ondelettes (Yu, Sun, Zeng, Chu et Zhan, « Elucidating the
 * SNR-t Bias of Diffusion Probabilistic Models », CVPR 2026, arXiv:2604.16044). LE MOTEUR LA LAISSE
 * ÉTEINTE, `dcw_scaler` à zéro, là où le pipeline d'origine d'ACE-Step l'allume pour le modèle
 * rapide en mode `double`, à 0,05 sur la bande basse et 0,02 sur la bande haute. Ce sont ces trois
 * valeurs que la table porte, et aucune autre n'a été mesurée.
 *
 * MESURÉ LE 2026-12-07 sur une RTX 2060, modèle rapide, guidage 1, mêmes plans et mêmes graines,
 * la correction éteinte puis allumée :
 *
 *   violon seul, 30 s   +12 dB entre 5 et 8 kHz ; bord à −60 dB passé de 8,5 à 12,3 kHz
 *   chanson, 30 s       +3,6 dB entre 1,4 et 2,8 kHz
 *   voix seule, 20 s    rapport harmoniques sur bruit passé de 18,0 à 13,3 dB, une seule prise
 *
 * SUR LE MODÈLE DE BASE, guidage 7,5, le même plan du violon, une seule prise : le moteur corrige
 * 49 pas sur 50, l'aigu monte davantage, +11,9 dB entre 5 et 8 kHz, +14,9 dB entre 8 et 12 kHz, bord
 * à −60 dB passé de 12,3 à 19,9 kHz, et le médium baisse, −7,0 dB entre 1,4 et 2,8 kHz. Ces parts
 * sont celles de chaque bande dans la puissance totale. Le pipeline d'origine donne ses valeurs pour
 * le rapide ; ce qu'il fait sur la base n'a pas été relevé.
 *
 * ELLE N'EST DONC PAS ALLUMÉE D'OFFICE, par décision du propriétaire du 2026-12-07 : elle rend au
 * rapide l'aigu qui lui manque, et elle abîme la voix sur la seule prise mesurée. C'est un choix qui
 * se fait à l'oreille, rendu par rendu, et la même décision l'offre sur les deux débruiteurs.
 *
 * LES TROIS CHAMPS PARTENT ENSEMBLE, OU AUCUN. Le mode du moteur, quand il n'est pas écrit, est
 * `low`, relevé dans son journal (`dcw_mode=low scaler=0.100 high_scaler=0.000` pour un `dcw_scaler`
 * posé seul), et `dcw_high_scaler` n'est lu qu'en mode `double` (`request.h` d'acestep.cpp) : un
 * champ écrit sans les deux autres allumerait une autre correction que celle-ci.
 *
 * CE QUE LA MESURE NE DIT PAS : rien n'a été écouté, et la voix ne porte qu'une prise.
 */
const DCW_OFFICIEL = Object.freeze({ dcw_mode: "double", dcw_scaler: 0.05, dcw_high_scaler: 0.02 });

/** @type {Record<string, { source: boolean, base: boolean, piste: boolean, offerte: boolean }>} */
const TACHES = {
  text2music: { source: false, base: false, piste: false, offerte: true },
  cover: { source: true, base: false, piste: false, offerte: true },
  "cover-nofsq": { source: true, base: false, piste: false, offerte: true },
  repaint: { source: true, base: false, piste: false, offerte: true },
  lego: { source: true, base: true, piste: true, offerte: false },
  extract: { source: true, base: true, piste: true, offerte: false },
  complete: { source: true, base: true, piste: true, offerte: true },
};

/**
 * Les trois façons de planifier. `generate` écrit tout ; `inspire` part d'une phrase courte et
 * invente la description complète ; `format` prend une description et des paroles et ne remplit
 * que les métadonnées.
 *
 * MESURÉ : en `inspire`, une demande de trente secondes est revenue avec `duration: 162.0`. Ce
 * mode choisit sa longueur, et un nœud qui l'emploie ne peut donc pas promettre une durée.
 */
const MODES = { generate: true, inspire: true, format: true };

/**
 * La plage qui prolonge une pièce d'un côté ou de l'autre.
 *
 * MESURÉ, et c'est de là que viennent les deux formules. Sur une source de 11,84 s, la plage
 * `[-8, 0]` rend 19,84 s — huit secondes ajoutées avant le début ; une plage qui dépasse la fin
 * rend une pièce longue de sa propre fin. Le moteur étend donc la durée jusqu'à `min(début, 0)`
 * d'un côté et `max(fin, durée)` de l'autre, ce qui donne les deux cas ci-dessous.
 *
 * LES DEUX FORMES TIENNENT LA CONTRAINTE PAR CONSTRUCTION : dès que l'ajout est positif, la fin
 * est après le début, et le refus « end <= start » ne peut pas se produire.
 *
 * @param {string} cote  `avant`, ou tout autre nom pour la fin.
 * @param {number} ajout
 * @param {number} dureeSource
 */
function plageProlongement(cote, ajout, dureeSource) {
  if (!Number.isFinite(ajout) || ajout <= 0) return null;
  if (!Number.isFinite(dureeSource) || dureeSource < 0) return null;
  return cote === "avant"
    ? { debut: -ajout, fin: 0 }
    : { debut: dureeSource, fin: dureeSource + ajout };
}

/**
 * La plage de retouche que les options demandent : donnée telle quelle, ou calculée.
 *
 * @param {Partial<DemandeDeRendu>} options
 * @returns {{ debut: number, fin: number } | null}
 */
function plageDemandee(options) {
  if (options.prolongement) {
    return plageProlongement(options.prolongement.cote, options.prolongement.ajout, /** @type {number} */ (options.dureeSource));
  }
  const { debut, fin } = options;
  if (!Number.isFinite(debut) || !Number.isFinite(fin)) return null;
  return /** @type {{ debut: number, fin: number }} */ ({ debut, fin });
}

/**
 * Enrichit un plan de ce que sa tâche réclame, ou dit en une phrase pourquoi elle ne peut partir.
 *
 * LE PLAN REÇU N'EST JAMAIS MODIFIÉ : un plan se rend plusieurs fois, et deux rendus de tâches
 * différentes ne doivent pas se contaminer par l'objet qu'ils partagent.
 *
 * @param {Record<string, unknown>} plan
 * @param {Partial<DemandeDeRendu>} [options]
 * @returns {{ ok: true, plan: Record<string, any> } | { ok: false, erreur: string }}
 */
function appliquerTache(plan, options = {}) {
  const tache = options.tache || "text2music";
  const fiche = TACHES[tache];
  if (!fiche) return { ok: false, erreur: `Tâche inconnue : « ${tache} ».` };
  if (fiche.source && !options.audioSource) {
    return { ok: false, erreur: `La tâche « ${tache} » réclame un audio source, et rien n'est branché.` };
  }

  // LE DÉBRUITEUR SUIT LA TÂCHE, et non l'appelant : c'est ici que se trouve le relevé de ce que
  // chacune réclame, et un nœud n'a donc pas à nommer un fichier de modèle. Un plan qui nomme le
  // sien le garde, une fois son nom jugé par `refusDuDebruiteur` (`acestep.cjs` l'appelle avant).
  /** @type {Record<string, any>} */
  const sortie = { synth_model: fiche.base ? MODELE_BASE : MODELE_RAPIDE, ...plan, task_type: tache };
  if (options.modele !== undefined && options.modele !== "") {
    if (!Object.hasOwn(MODELES, options.modele)) {
      return { ok: false, erreur: `Modèle inconnu : « ${options.modele} ».` };
    }
    sortie.synth_model = MODELES[options.modele];
  }
  // ZÉRO NE POSE RIEN, et le moteur prend alors la valeur du modèle : voir `MODELES`.
  if (Number.isFinite(options.pas) && /** @type {number} */ (options.pas) > 0) sortie.inference_steps = options.pas;
  if (Number.isFinite(options.shift) && /** @type {number} */ (options.shift) > 0) sortie.shift = options.shift;
  // LE GUIDAGE SUIT LE MODÈLE quand le nœud ne le pose pas : voir `GUIDAGE_DU_MODELE`. Il se lit
  // APRÈS le choix du débruiteur, puisque c'est le fichier retenu qui décide. Un plan qui porte déjà
  // le sien le garde, comme il garde son modèle. ZÉRO N'EST PAS UNE CONSIGNE, ni dans les options ni
  // dans le plan : le moteur le lirait comme 1,0, sur la base aussi.
  const guidageDuPlan = Number.isFinite(sortie.guidance_scale) && sortie.guidance_scale > 0;
  if (Number.isFinite(options.guidage) && /** @type {number} */ (options.guidage) > 0) sortie.guidance_scale = options.guidage;
  else if (!guidageDuPlan && Object.hasOwn(GUIDAGE_DU_MODELE, sortie.synth_model)) {
    sortie.guidance_scale = GUIDAGE_DU_MODELE[sortie.synth_model];
  }
  // LA CORRECTION DCW NE S'ÉCRIT QUE DEMANDÉE, et par `true` seul : voir `DCW_OFFICIEL`. Non
  // demandée, la requête ne porte aucun des trois champs, et reste celle d'avant ce réglage ; un plan
  // qui porte déjà les siens les garde, comme il garde son modèle et son guidage.
  if (options.dcw === true) Object.assign(sortie, DCW_OFFICIEL);
  if (fiche.base && Object.hasOwn(SANS_TACHES_DE_BASE, sortie.synth_model)) {
    return {
      ok: false,
      erreur: `La tâche « ${tache} » réclame le modèle de base ; ${SANS_TACHES_DE_BASE[sortie.synth_model]}.`,
    };
  }

  if (tache === "cover" || tache === "cover-nofsq") {
    if (Number.isFinite(options.dosage)) sortie.audio_cover_strength = options.dosage;
    if (Number.isFinite(options.bruit)) sortie.cover_noise_strength = options.bruit;
  }

  if (tache === "repaint") {
    const plage = plageDemandee(options);
    if (!plage) {
      return { ok: false, erreur: "La retouche réclame un début et une fin en secondes." };
    }
    if (plage.fin <= plage.debut) {
      return {
        ok: false,
        erreur: `Plage vide : la fin (${plage.fin} s) doit être après le début (${plage.debut} s).`,
      };
    }
    sortie.repainting_start = plage.debut;
    sortie.repainting_end = plage.fin;
  }

  if (fiche.piste) {
    if (!options.piste) return { ok: false, erreur: `La tâche « ${tache} » réclame un nom de piste.` };
    sortie.track = options.piste;
  }

  return { ok: true, plan: sortie };
}

/**
 * Le mode de planification, ou néant s'il n'est pas de ceux que le moteur connaît.
 *
 * @param {string} [mode]
 */
function modeValide(mode) {
  if (!mode) return null;
  return Object.hasOwn(MODES, mode) ? mode : null;
}

/**
 * LES BORNES DU TEMPO QU'ON PEUT IMPOSER AU PLAN, en battements par minute : celles de l'arbre de
 * valeurs du planificateur (`metadata-fsm.h` d'acestep.cpp, « BPM 30-300 »). Un `bpm` posé dans la
 * requête force cette valeur dans l'automate des métadonnées ; le moteur écrirait aussi bien un 12
 * ou un 400, que le modèle n'a jamais vus, d'où la borne posée ici.
 */
const TEMPO_DU_PLAN = Object.freeze({ min: 30, max: 300 });

/**
 * Le tempo à écrire dans la requête, ou néant quand le planificateur doit le choisir.
 *
 * ZÉRO, UN NOMBRE NÉGATIF OU CE QUI N'EST PAS UN NOMBRE NE DEMANDENT RIEN : le champ reste absent, et
 * la requête est celle d'avant ce réglage. Une valeur posée est ARRONDIE, parce que le moteur lit un
 * entier et tronquerait 72,6 en 72, puis ramenée entre les bornes.
 *
 * @param {number} [tempo]
 */
function tempoDemande(tempo) {
  if (!Number.isFinite(tempo) || /** @type {number} */ (tempo) <= 0) return null;
  return Math.min(TEMPO_DU_PLAN.max, Math.max(TEMPO_DU_PLAN.min, Math.round(/** @type {number} */ (tempo))));
}

/**
 * La requête de planification, telle que le moteur la lit.
 *
 * LA GRAINE PART DANS LES DEUX CHAMPS DE GRAINE, et c'est ce qui la rend vraie. Mesuré : avec
 * `seed` seul, deux planifications de même graine rendaient deux plans différents, soixante-dix-neuf
 * secondes à 111 BPM puis deux cents secondes à 158 BPM sur la même demande, parce que le modèle
 * de langue tire son propre `lm_seed` au hasard à chaque appel. Les deux champs posés, le plan
 * ressort identique à l'octet. Une graine qui ne part qu'à moitié est une graine qui mentait.
 *
 * LE TEMPO N'EST ÉCRIT QUE S'IL EST DEMANDÉ. Sans lui, le planificateur écrit le sien, sans rapport
 * avec la description : relevé le 2026-12-07 sur onze plans, 188, 100, 158, 111, 136, 30 et 37
 * battements par minute pour « slow », « calm » ou « ballad ». Voir `tempoDemande`.
 *
 * @param {DemandeDePlan} [options]
 */
function requetePlanification(options = {}) {
  const graine = Number(options.graine);
  const posee = Number.isFinite(graine) && graine >= 0;
  const tempo = tempoDemande(options.tempo);
  return {
    caption: options.description || "instrumental",
    ...(options.paroles ? { lyrics: options.paroles } : {}),
    ...(options.dureeSec ? { duration: options.dureeSec } : {}),
    ...(tempo !== null ? { bpm: tempo } : {}),
    ...(posee ? { seed: graine, lm_seed: graine } : {}),
    vocal_language: options.langue || "fr",
    ...(modeValide(options.mode) ? { lm_mode: modeValide(options.mode) } : {}),
    output_format: "wav16",
  };
}

module.exports = {
  TACHES, MODES, MODELE_RAPIDE, MODELE_BASE, MODELE_SFT, MODELES, GUIDAGE_DU_MODELE, DCW_OFFICIEL,
  appliquerTache, plageProlongement, plageDemandee, modeValide, requetePlanification,
  REFUS_DU_DEBRUITEUR, refusDuDebruiteur,
  TEMPO_DU_PLAN,
};

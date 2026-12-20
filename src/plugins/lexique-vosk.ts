// plugins/lexique-vosk.ts — Les mots que le moteur ne sait pas prononcer, et pourquoi il faut
// les retirer de la grammaire plutôt que de les y laisser.
//
// LE DÉFAUT, relevé par Fabien : « la réverbération à convolution ne doit pas être dans le
// vocabulaire, elle ne ressort pas à l'oral ». Elle ne ressort pas, et c'est le moteur qui le
// dit : à la construction de la grammaire, Vosk écrit « Ignoring word missing in vocabulary:
// 'convolution' ». Le mot n'est pas dans le lexique du modèle français, et il est JETÉ.
//
// CE QUI RESTE EST PIRE QUE RIEN. La phrase n'est pas retirée, elle est MUTILÉE : il reste
// « réverbération à » dans la grammaire, qui concurrence « réverbération », un composant bien
// réel. Un nom qu'on ne peut pas dire ne se contente donc pas d'être inatteignable, il abîme
// la reconnaissance des noms qui, eux, marchent.
//
// ET LA GRAMMAIRE SE PAIE. Relevé auparavant sur le même chemin : porter la liste de 472 à 864
// entrées fait passer la reconnaissance de 1,8 à 5,0 secondes, la machine d'états se
// construisant à chaque exécution. Retirer ce qui ne peut pas servir n'est donc pas seulement
// plus juste, c'est plus rapide.
//
// COMMENT CETTE LISTE A ÉTÉ MESURÉE, et comment la refaire. Démarrer la dictée dans
// l'application, puis lire la console : le moteur y écrit une ligne « Ignoring word missing in
// vocabulary: 'xxx' » par mot jeté, à chaque occurrence. Les avertissements viennent du worker
// de `vosk-browser` et non du fil principal, de sorte qu'un `console.warn` posé dans la page ne
// les voit pas ; il faut lire la console du navigateur elle-même.
//
// UNE LISTE INCOMPLÈTE NE CASSE RIEN, et c'est ce qui rend cette forme tenable. Un mot oublié
// ici laisse simplement son nom dans la grammaire, c'est-à-dire l'état d'avant. La liste est
// une dette qui se rembourse, jamais un garde dont dépend la justesse.

/**
 * Les mots du catalogue absents du lexique du modèle VOSK FRANÇAIS.
 *
 * Noms propres, sigles, mots anglais et termes techniques que le français courant n'a pas.
 */
const HORS_LEXIQUE_FR: ReadonlySet<string> = new Set([
  // Noms propres et auteurs
  "mandelbrot", "schillinger", "scipio", "xenakis", "risset", "lucier", "wishart", "gendyn",
  "nancarrow", "nørgård", "möbius", "tonnetz", "meyda", "songsee", "pixeltone", "colorsynth",
  "kokoro", "ollama", "vexflow", "soundtouch", "paulstretch", "csound", "vosk",
  "quadrafuzz", "bitcrusher", "speecht5", "distilgpt", "qwen2", "qwen3", "skytnt", "midigenai", "wavesets", "pulsars",
  // Sigles
  "zcr", "stn", "pghi", "fdn", "sfz", "lufs", "adsr", "dtw", "lstm", "ddsp", "fof", "mp3",
  "musicxml", "nodes",
  // Mots anglais
  "rolloff", "ducking", "morphing", "shimmer", "looper", "panner", "pluck", "vocoder",
  "resonance", "processor", "granular", "harmonizer", "octaver", "flanger", "tremolo",
  "stutter", "transient", "esser", "modulator", "enhancer", "aural", "scanning", "voicings",
  "palindrome", "percussive",
  // Termes techniques que le lexique courant n'a pas
  "transcripteur", "débruitage", "glissando", "mappeur", "arpège", "spectrogramme",
  "attracteur", "euclidien", "décaleur", "sinusoïdes", "ambisonique", "pulsant", "multipiste",
  "permuter", "micromontage", "binauraux", "binaurale", "ubiquité", "ondelettes",
  "spatialiseur", "convolution", "résonateurs", "réordonner", "écrêtage", "tessitures",
  "soustractif", "multibande", "expandeur", "normaliseur", "déréverbération", "transposeur",
  "quantiseur", "arpégiateur", "aligneur", "formants", "goniomètre", "centroïde",
  "mosaïquage", "secoueurs", "sérielles", "interpoler",
  // Chiffres isolés, laissés par la normalisation des noms qui en portent
  "0", "2", "3", "5", "5b",
  // ═══ ONZE MOTS RELEVÉS LE 2026-10-26, EN LANÇANT LA DICTÉE ET EN LISANT LA CONSOLE ═══
  //
  // C'est la méthode que cet en-tête décrit, suivie pour de bon : modèle chargé, grammaire bâtie,
  // et le moteur écrit sa ligne par mot jeté. Elle a confirmé que cette liste était incomplète, ce
  // qu'elle annonçait, ET QUE TROIS DES NOMS PARLÉS ÉCRITS LE MÊME JOUR étaient inutiles :
  // « atténuateur », « inharmonique » et « résonants » ne se prononcent pas davantage que les mots
  // qu'ils remplaçaient. Un nom parlé vérifié contre une liste incomplète peut être muet, et seule
  // la console le dit.
  //
  // LES HUIT AUTRES ÉTAIENT DANS LA GRAMMAIRE DEPUIS TOUJOURS, et y entraient amputés : c'est le
  // défaut que cette liste existe pour empêcher, et il durait sur neuf composants.
  "apparier", "atténuateur", "bytebeat", "granulaire", "granulation", "inharmonique",
  "isomorphe", "résonants", "schaefferiens", "trémolo", "vosim",
  // ═══ UN MOT RELEVÉ LE 2026-11-01 PAR LE GARDE `tests-e2e/lexique-dictee.spec.ts` ═══
  //
  // « Correction du pleurage » est entré au catalogue le 2026-10-31, et le garde du lexique, lancé
  // après lui, a vu le moteur jeter « pleurage » : le nom entrait amputé, « correction du »
  // concurrençant les autres corrections. Le composant se dit désormais par son nom parlé.
  "pleurage",
  // ═══ UN MOT RELEVÉ LE 2026-11-15 PAR LE MÊME GARDE ═══
  //
  // « Filtre TB-303 » : le moteur jette « 303 », et le nom entrait amputé en « filtre tb ». « tb »
  // est gardé par le moteur. Le composant se dit par son nom parlé, « filtre à diodes ».
  "303",
  // ═══ UN MOT RELEVÉ LE 2026-11-22 PAR LE MÊME GARDE ═══
  //
  // « Harmoniser (Coconet) » : le moteur jette « coconet », et le nom entrait amputé en
  // « harmoniser », qui concurrençait « Harmoniser à quatre voix ». Le composant se dit par son nom
  // parlé, « harmoniser par le réseau ».
  "coconet",
  // « Dither » est entré au catalogue le 2026-11-15, et le garde, lancé après lui, a vu le moteur
  // jeter « dither », le seul mot de son nom : le composant ne pouvait pas se dire. Il se dit par
  // son nom parlé, « arrondi avec bruit », choisi par Fabien.
  "dither",
  // ═══ DEUX MOTS RELEVÉS LE 2026-11-28 PAR LE MÊME GARDE ═══
  //
  // « Composer à la SoundHelix » : le moteur jette « soundhelix », et le nom entrait amputé en
  // « composer à la ». Le composant se dit par son nom parlé, « composer un morceau ».
  "soundhelix",
  // « Corde de Karplus-Strong » est entrée au catalogue le 2026-11-27, et le garde, lancé après
  // elle, a vu le moteur jeter « karplus » : le nom entrait amputé en « corde de strong ». Le
  // composant se dit par son nom parlé, « corde numérique », choisi par Fabien.
  "karplus",
  // ═══ DEUX MOTS RELEVÉS LE 2026-12-04 PAR LE MÊME GARDE ═══
  //
  // Les nœuds du chantier « Les sons d'Attic dans le SoundFont » : le moteur jette « soundfont » et
  // « sf2 », et « Lire un SoundFont », « Fusion de SoundFont », « Preset SoundFont » et « Export SF2 »
  // entraient amputés en « lire un », « fusion de », « preset » et « export ».
  "soundfont", "sf2",
]);

/**
 * Les mots du catalogue absents du lexique du modèle VOSK ANGLAIS, `vosk-model-small-en-us-0.15`.
 *
 * ═══ QUATRE-VINGT-ONZE MOTS, DONT QUATRE-VINGT-DIX RELEVÉS PAR LE GARDE `tests-e2e/lexique-dictee.spec.ts` ═══
 *
 * La liste était vide « faute de mesure », et ce commentaire disait « flanger » et « vocoder » des
 * mots anglais ordinaires, que le modèle anglais aurait donc. C'était faux : il jette l'un et
 * l'autre. Lancée dans l'interface anglaise le 2026-11-28, la dictée a vu le moteur jeter
 * quatre-vingt-sept mots, et cent douze composants entraient amputés dans la grammaire anglaise :
 * « phase vocoder pitch » y devenait « phase pitch », « csound score » y devenait « score ».
 * Relancée le 2026-12-07 sur le catalogue d'alors, elle en a vu jeter trois de plus, « sf2 »,
 * « soundfont » et « soundhelix », portés par cinq composants venus entre-temps. Le quatre-vingt-
 * onzième, « qwen3 », ajouté le 2026-12-17 avec « Qwen3-ASR », rend le nom affiché indicible pour
 * que son nom parlé « audio transcription » entre dans la grammaire.
 *
 * LE MÊME RELEVÉ SE FAIT SANS LANCER LA DICTÉE, et il a été fait pour le contre-vérifier. Le
 * modèle n'a pas de `words.txt` : sa table de mots est dans `graph/Gr.fst`, 152 217 entrées
 * triées, chacune un entier de longueur, les octets du mot et sa clé. Croisée avec la grammaire,
 * elle a prédit, les deux fois, exactement les mots que le moteur a jetés, ni plus ni moins.
 *
 * UN DICTIONNAIRE ANGLAIS NE DIT PAS CE QUE CE MODÈLE A. « tremolo », « torus », « quantize »,
 * « tritone », « exciter » et « palindrome » sont des mots anglais, et ce petit modèle ne les a
 * pas ; « granular », « looper » et « reverb », qui manquent au modèle français, il les a. Seule
 * la mesure tranche, ce que la liste vide disait déjà.
 */
const HORS_LEXIQUE_EN: ReadonlySet<string> = new Set([
  // Noms propres, marques et mots qu'on en a tirés
  "coconet", "colorsynth", "csound", "distilgpt", "gendyn", "karplus", "kokoro", "lucier",
  "meyda", "möbius", "nancarrow", "nørgård", "ollama", "paulstretch", "pixeltone", "quadrafuzz",
  "qwen2", "qwen3", "skytnt", "midigenai", "risset", "songsee", "soundtouch", "speecht5", "tonnetz", "vexflow", "vosim", "vosk",
  "bitcrusher", "bytebeat", "schaefferian", "soundfont", "soundhelix",
  // Sigles
  "adsr", "ddsp", "fof", "lstm", "lufs", "mp3", "musicxml", "pghi", "sf2", "sfz", "stn", "zcr",
  // Termes techniques que le lexique du modèle n'a pas
  "aligner", "ambisonic", "arpeggiator", "arpeggio", "attractor", "brassage", "centroid",
  "classifier", "declipper", "denoise", "dereverb", "exciter", "expander", "flanger",
  "glissando", "harmonizer", "inpainting", "isomorphic", "micromontage", "mosaicing",
  "multiband", "normalizer", "octaver", "palindrome", "panner", "quantize", "quantizer",
  "renderer", "rolloff", "sinusoids", "spatialiser", "spatialization", "torus", "transposer",
  "tremolo", "tritone", "varispeed", "visualizer", "vocoder", "voicings", "wavelets",
  "wavesets", "wavetable",
  // Chiffres isolés, laissés par la normalisation des noms qui en portent
  "0", "2", "5", "5b", "303",
]);

export const horsLexique = (en: boolean): ReadonlySet<string> =>
  (en ? HORS_LEXIQUE_EN : HORS_LEXIQUE_FR);

/**
 * Ce nom peut-il être rendu par le moteur ?
 *
 * Le nom est attendu DÉJÀ NORMALISÉ, en minuscules et sans ponctuation, tel que la liste de
 * dictée le fabrique : comparer autre chose ferait passer « MP3 → WAV » pour dicible.
 */
export function estDicible(nom: string, en = false): boolean {
  const absents = horsLexique(en);
  if (absents.size === 0) return true;
  return !nom.split(" ").some((mot) => absents.has(mot));
}

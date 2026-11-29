// audio/programmes-gm.ts — Les 128 programmes du General MIDI, par leur numéro, nommés en français et en
// anglais.
//
// POURQUOI CETTE TABLE, le 2026-11-29. Fabien a demandé le choix de l'instrument de chaque voix de
// « Composer à la SoundHelix » parmi tout le General MIDI : le nœud en offrait 57, recopiés à la main. Les
// 57 noms d'alors sont repris tels quels, pour qu'aucun libellé ne change à l'écran ; les 71 autres suivent
// les noms usuels du standard.
//
// CE QU'ELLE NE CONTIENT PAS : les sons de batterie. Sur le canal 10, le programme choisit un kit, et c'est
// la note qui choisit le son (`audio/batterie-midi.ts`). Les programmes 112 à 119 sont des percussions
// MÉLODIQUES, jouées à une hauteur comme un piano.

/** Un programme du General MIDI : son numéro, de 0 à 127, et son nom dans les deux langues. */
export interface ProgrammeGm { programme: number; fr: string; en: string }

/** Les 128 programmes, dans l'ordre du standard. */
export const PROGRAMMES_GM: readonly ProgrammeGm[] = ([
  [0, "Piano", "Piano"], [1, "Piano clair", "Bright piano"], [2, "Piano électrique à queue", "Electric grand piano"],
  [3, "Piano bastringue", "Honky-tonk piano"], [4, "Piano électrique", "Electric piano"], [5, "Piano électrique 2", "Electric piano 2"],
  [6, "Clavecin", "Harpsichord"], [7, "Clavinet", "Clavinet"], [8, "Célesta", "Celesta"], [9, "Glockenspiel", "Glockenspiel"],
  [10, "Boîte à musique", "Music box"], [11, "Vibraphone", "Vibraphone"], [12, "Marimba", "Marimba"],
  [13, "Xylophone", "Xylophone"], [14, "Cloches tubulaires", "Tubular bells"], [15, "Tympanon", "Dulcimer"],
  [16, "Orgue électrique", "Drawbar organ"], [17, "Orgue percussif", "Percussive organ"], [18, "Orgue rock", "Rock organ"],
  [19, "Orgue d'église", "Church organ"], [20, "Harmonium", "Reed organ"], [21, "Accordéon", "Accordion"],
  [22, "Harmonica", "Harmonica"], [23, "Bandonéon", "Bandoneon"], [24, "Guitare nylon", "Nylon guitar"],
  [25, "Guitare acoustique", "Acoustic guitar"], [26, "Guitare jazz", "Jazz guitar"], [27, "Guitare électrique", "Electric guitar"],
  [28, "Guitare étouffée", "Muted guitar"], [29, "Guitare saturée", "Overdriven guitar"], [30, "Guitare distorsion", "Distortion guitar"],
  [31, "Harmoniques de guitare", "Guitar harmonics"], [32, "Basse acoustique", "Acoustic bass"], [33, "Basse électrique", "Electric bass"],
  [34, "Basse au médiator", "Picked bass"], [35, "Basse fretless", "Fretless bass"], [36, "Basse slap", "Slap bass"],
  [37, "Basse slap 2", "Slap bass 2"], [38, "Basse synthé", "Synth bass"], [39, "Basse synthé 2", "Synth bass 2"],
  [40, "Violon", "Violin"], [41, "Alto", "Viola"], [42, "Violoncelle", "Cello"], [43, "Contrebasse", "Contrabass"],
  [44, "Cordes en trémolo", "Tremolo strings"], [45, "Pizzicato", "Pizzicato"], [46, "Harpe", "Harp"], [47, "Timbales", "Timpani"],
  [48, "Cordes", "Strings"], [49, "Cordes lentes", "Slow strings"], [50, "Cordes synthé", "Synth strings"],
  [51, "Cordes synthé 2", "Synth strings 2"], [52, "Chœur", "Choir"], [53, "Voix humaine", "Voice"], [54, "Chœur synthé", "Synth choir"],
  [55, "Coup d'orchestre", "Orchestra hit"], [56, "Trompette", "Trumpet"], [57, "Trombone", "Trombone"], [58, "Tuba", "Tuba"],
  [59, "Trompette bouchée", "Muted trumpet"], [60, "Cor", "Horn"], [61, "Cuivres", "Brass"], [62, "Cuivres synthé", "Synth brass"],
  [63, "Cuivres synthé 2", "Synth brass 2"], [64, "Saxophone soprano", "Soprano sax"], [65, "Saxophone alto", "Alto sax"],
  [66, "Saxophone ténor", "Tenor sax"], [67, "Saxophone baryton", "Baritone sax"], [68, "Hautbois", "Oboe"],
  [69, "Cor anglais", "English horn"], [70, "Basson", "Bassoon"], [71, "Clarinette", "Clarinet"], [72, "Piccolo", "Piccolo"],
  [73, "Flûte", "Flute"], [74, "Flûte à bec", "Recorder"], [75, "Flûte de pan", "Pan flute"], [76, "Bouteille soufflée", "Blown bottle"],
  [77, "Shakuhachi", "Shakuhachi"], [78, "Sifflet", "Whistle"], [79, "Ocarina", "Ocarina"], [80, "Synthé carré", "Square lead"],
  [81, "Synthé en dent de scie", "Sawtooth lead"], [82, "Synthé calliope", "Calliope lead"], [83, "Synthé chiff", "Chiff lead"],
  [84, "Synthé charang", "Charang lead"], [85, "Synthé voix", "Voice lead"], [86, "Synthé en quintes", "Fifths lead"],
  [87, "Synthé basse et mélodie", "Bass and lead"], [88, "Nappe new age", "New age pad"], [89, "Nappe chaude", "Warm pad"],
  [90, "Polysynthé", "Polysynth"], [91, "Nappe chorale", "Choir pad"], [92, "Nappe à l'archet", "Bowed pad"],
  [93, "Nappe métallique", "Metallic pad"], [94, "Nappe halo", "Halo pad"], [95, "Nappe balayée", "Sweep pad"],
  [96, "Effet pluie", "Rain effect"], [97, "Effet bande originale", "Soundtrack effect"], [98, "Effet cristal", "Crystal effect"],
  [99, "Effet atmosphère", "Atmosphere effect"], [100, "Effet brillance", "Brightness effect"], [101, "Effet gobelins", "Goblins effect"],
  [102, "Effet échos", "Echoes effect"], [103, "Effet science-fiction", "Sci-fi effect"], [104, "Sitar", "Sitar"],
  [105, "Banjo", "Banjo"], [106, "Shamisen", "Shamisen"], [107, "Koto", "Koto"], [108, "Kalimba", "Kalimba"],
  [109, "Cornemuse", "Bagpipe"], [110, "Violon folk", "Fiddle"], [111, "Shehnai", "Shanai"], [112, "Clochette", "Tinkle bell"],
  [113, "Agogo", "Agogo"], [114, "Steel drum", "Steel drum"], [115, "Bloc de bois", "Woodblock"], [116, "Taiko", "Taiko drum"],
  [117, "Tom mélodique", "Melodic tom"], [118, "Batterie synthé", "Synth drum"], [119, "Cymbale inversée", "Reverse cymbal"],
  [120, "Bruit de frette", "Guitar fret noise"], [121, "Souffle", "Breath noise"], [122, "Bord de mer", "Seashore"],
  [123, "Chant d'oiseau", "Bird tweet"], [124, "Sonnerie de téléphone", "Telephone ring"], [125, "Hélicoptère", "Helicopter"],
  [126, "Applaudissements", "Applause"], [127, "Coup de feu", "Gunshot"],
] as const).map(([programme, fr, en]) => ({ programme, fr, en }));

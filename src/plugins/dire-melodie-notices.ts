// plugins/dire-melodie-notices.ts — Les notices du composant « Dire une mélodie ».
//
// Séparées de la fiche pour rester lisibles : la notice dit les entrées, la répartition du texte, chaque
// réglage et la sortie.

export const NOTICE_DIRE_MELODIE = [
  "Ce composant dit un texte français d'une voix parlée dont le rythme et l'intonation sont ceux d'une mélodie. La voix est Siwis, du modèle Kokoro-82M.",
  "L'entrée « Séquence » porte une mélodie d'une seule voix. Une séquence qui porte plusieurs voix, ou dont deux notes se chevauchent de plus de 60 ms, est refusée. L'entrée « Texte » porte le texte à dire.",
  "Les silences de la mélodie la séparent en phrases ; une suite de plus de seize notes sans silence se sépare encore après ses notes longues. Le texte se répartit entre ces phrases :\n• une coupe tombe de préférence à un retour à la ligne, puis à une ponctuation, puis entre deux mots ;\n• dans chaque phrase, chaque syllabe reçoit une note, et sa voyelle commence avec elle ;\n• quand les syllabes sont plus nombreuses que les notes, les notes les plus longues en portent plusieurs, à la même hauteur ;\n• quand elles sont moins nombreuses, les notes les plus courtes se joignent à la syllabe qui précède, et la voix glisse de l'une à l'autre ;\n• quand le texte est plus court que la mélodie, la voix se tait sur les dernières phrases.\nUn texte de plus de huit syllabes par seconde de mélodie est refusé.",
  "La mélodie se déplace par octaves entières vers le registre de la voix, de la note MIDI 36 à la note MIDI 67. Une note qui en sort encore change seule d'octave.",
  "« Rythme de la musique » règle l'instant des syllabes. À 100 %, chaque voyelle commence sur sa note ; à 0 %, la voix garde son débit et seul le début de chaque phrase suit la musique ; entre les deux, l'instant est intermédiaire.",
  "« Intervalles » règle l'étendue de l'intonation. À 100 %, la voix parcourt les intervalles de la mélodie ; en dessous, ils se resserrent autour de sa hauteur médiane ; à 0 %, la voix reste sur une seule hauteur.",
  "La sortie « Audio » rend la voix en mono à 24 000 Hz. Son début est celui de la séquence, et sa durée est au moins la sienne. Quand la mélodie commence sans silence, la première voyelle attend que les consonnes qui la précèdent soient dites. Le message donne le nombre de syllabes, de notes et de phrases, le déplacement en octaves et, au-delà de 150 ms, le plus grand retard de la voix sur la musique.",
  "Le modèle et ses voix, 121 Mo, se récupèrent par l'icône « Récupérer les modèles IA » de la barre d'outils. Sans eux, le composant prend chez Hugging Face, au premier usage, le modèle (92 Mo) et la voix, et les garde en cache.",
].join("\n\n");

export const NOTICE_DIRE_MELODIE_EN = [
  "This component says a French text in a spoken voice whose rhythm and intonation are those of a melody. The voice is Siwis, from the Kokoro-82M model.",
  "The « Sequence » input carries a melody with a single voice. A sequence carrying several voices, or whose two notes overlap by more than 60 ms, is refused. The « Text » input carries the text to say.",
  "The rests of the melody divide it into phrases; a run of more than sixteen notes without a rest is further divided after its long notes. The text is shared among these phrases:\n• a cut falls preferably at a line break, then at a punctuation mark, then between two words;\n• in each phrase, each syllable receives a note, and its vowel starts with it;\n• when there are more syllables than notes, the longest notes carry several of them, at the same pitch;\n• when there are fewer, the shortest notes join the syllable before them, and the voice glides from one to the next;\n• when the text is shorter than the melody, the voice is silent over the last phrases.\nA text of more than eight syllables per second of melody is refused.",
  "The melody moves by whole octaves to the range of the voice, from MIDI note 36 to MIDI note 67. A note that is still outside it changes octave on its own.",
  "« Rhythm of the music » sets when the syllables fall. At 100%, each vowel starts on its note; at 0%, the voice keeps its own pace and only the start of each phrase follows the music; in between, the instant is intermediate.",
  "« Intervals » sets the extent of the intonation. At 100%, the voice covers the intervals of the melody; below that, they narrow around its median pitch; at 0%, the voice stays on a single pitch.",
  "The « Audio » output returns the voice in mono at 24,000 Hz. It starts with the sequence, and lasts at least as long. When the melody starts without a rest, the first vowel waits for the consonants before it to be said. The message gives the number of syllables, notes and phrases, the shift in octaves and, above 150 ms, the largest delay of the voice behind the music.",
  "The model and its voices, 121 MB, are fetched with the « Fetch the AI models » icon of the toolbar. Without them, the component takes the model (92 MB) and the voice from Hugging Face on first use, and keeps them cached.",
].join("\n\n");

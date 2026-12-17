// plugins/chanter-melodie-notices.ts — Les notices du composant « Chanter une mélodie ».
//
// Séparées de la fiche pour rester lisibles : la notice dit l'entrée, chaque réglage et chaque
// sortie, sans nommer le paquet ni la licence, qui vivent dans le manifeste des modèles, dans
// THIRD_PARTY.md et dans la sortie « Phonèmes ».

export const NOTICE_CHANTER_MELODIE = [
  "Ce composant chante une mélodie reçue sur l'entrée « Séquence », avec les paroles reçues sur l'entrée « Paroles », et rend le son sur la sortie « Audio ». La voix est CHiAKi v1.8.1, dont le crédit requis pour un rendu publié est « Vocal: CHiAKi (DiffSinger) ».",
  "L'entrée « Séquence » porte une seule voix, en secondes, avec son tempo. Le premier son est placé au début de la partition, les silences entre deux notes sont conservés, et un silence initial n'est pas repris. Une séquence qui porte plusieurs voix, ou dont deux notes se chevauchent, est refusée ; une hauteur qui ne tombe pas sur un demi-ton est arrondie au demi-ton le plus proche.",
  "L'entrée « Paroles » donne un mot ou une syllabe par note, séparés par des espaces ; une indication phonétique entre crochets, comme `mot[p h o n e m e s]`, reste entière. Le signe `+` prolonge la syllabe précédente. Quand il y a moins de paroles que de notes, les dernières notes portent `+` ; quand il y en a plus, le composant refuse le rendu.",
  "« Langue » choisit le phonémiseur, « Français » ou « Anglais ».",
  "« Étapes acoustiques » fixe le nombre d'étapes de diffusion du modèle acoustique, de 1 à 100 ; il allonge le calcul. « Étapes de variance » fixe le nombre d'étapes du modèle de variance, de 1 à 100, qui règle l'énergie et la respiration ; il allonge le calcul. « Étapes de hauteur » fixe le nombre d'étapes du modèle de hauteur, de 1 à 100 ; il allonge le calcul.",
  "« Charger la hauteur chantée » : coché, la courbe de hauteur prédite par la voix est chargée avant le rendu ; décoché, chaque note est chantée sur sa hauteur écrite, sans cette courbe.",
  "« Graine » fixe les tirages du modèle et du vocodeur : la même graine et les mêmes réglages rendent le même son sur la même machine. À zéro, une graine est tirée à chaque exécution et le message la donne.",
  "La sortie « Audio » rend le chant en mono à 44 100 Hz, à partir du premier phonème chanté. La sortie « Phonèmes » rend une ligne par phonème, avec ses instants en millisecondes et le numéro de sa note. Une indication phonétique dont le phonémiseur ne reconnaît pas un phonème arrête le rendu, et le message nomme la parole fautive. Le message donne le nombre de notes, la durée et la graine.",
].join("\n\n");

export const NOTICE_CHANTER_MELODIE_EN = [
  "This component sings a melody received on the « Sequence » input, with the lyrics received on the « Lyrics » input, and returns the sound on the « Audio » output. The voice is CHiAKi v1.8.1, whose required credit for a published render is « Vocal: CHiAKi (DiffSinger) ».",
  "The « Sequence » input carries a single voice, in seconds, with its tempo. The first sound is placed at the start of the score, rests between two notes are kept, and an initial rest is not carried over. A sequence carrying several voices, or whose two notes overlap, is refused; a pitch that does not fall on a semitone is rounded to the nearest semitone.",
  "The « Lyrics » input gives one word or syllable per note, separated by spaces; a phonetic hint in brackets, such as `mot[p h o n e m e s]`, stays whole. The sign `+` extends the previous syllable. When there are fewer lyrics than notes, the last notes carry `+`; when there are more, the component refuses the render.",
  "« Language » chooses the phonemizer, « French » or « English ».",
  "« Acoustic steps » sets the number of diffusion steps of the acoustic model, from 1 to 100; it lengthens the computation. « Variance steps » sets the number of steps of the variance model, from 1 to 100, which sets energy and breathiness; it lengthens the computation. « Pitch steps » sets the number of steps of the pitch model, from 1 to 100; it lengthens the computation.",
  "« Load sung pitch »: checked, the pitch curve predicted by the voice is loaded before the render; unchecked, each note is sung at its written pitch, without that curve.",
  "« Seed » fixes the draws of the model and the vocoder: the same seed and settings return the same sound on the same machine. At zero, a seed is drawn at each run and the message gives it.",
  "The « Audio » output returns the singing in mono at 44,100 Hz, starting at the first sung phoneme. The « Phonemes » output returns one line per phoneme, with its instants in milliseconds and the number of its note. A phonetic hint carrying a phoneme the phonemizer does not recognize stops the render, and the message names the offending lyric. The message gives the number of notes, the duration and the seed.",
].join("\n\n");

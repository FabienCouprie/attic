// audio/csound-formules-en.ts — Les commentaires des formules Csound, en anglais.
//
// Les formules écrivaient leurs commentaires en français, interface anglaise comprise : « ; Le même
// la, avec un indice de plus en plus fort… » partait tel quel dans l'orchestre et la partition.
// Décision de Fabien du 2026-11-22, « The interface language », revue des notations en texte : chaque
// commentaire suit maintenant la langue de l'interface.
//
// LA TABLE VA LIGNE POUR LIGNE, la ligne française pour clé, indentation et « ; » compris. Les
// formules gardent ainsi leur texte d'un seul tenant, et le garde de `plugins/points-ouverts.test.ts`
// tombe sur un commentaire neuf que cette table n'aurait pas.

export const COMMENTAIRES_EN: Readonly<Record<string, string>> = {
  // FM
  "  ; L'INDICE DÉCROÎT PENDANT LA NOTE : c'est ce qui fait la cloche de Chowning — beaucoup de":
    "  ; THE INDEX FALLS DURING THE NOTE: this is what makes Chowning's bell, many partials",
  "  ; partiels à l'attaque, un son presque pur à la fin.":
    "  ; at the attack, an almost pure sound at the end.",
  "  ; p6 porte le numéro de note dans une partition tirée d'un MIDI, et n'est pas lu. Un indice ou":
    "  ; p6 carries the note number in a score drawn from a MIDI file, and is not read. A zero index or",
  "  ; un rapport nul, ce que valent p7 et p8 quand elle ne les écrit pas, ne module plus rien :":
    "  ; ratio, which is what p7 and p8 are when such a score does not write them, modulates nothing:",
  "  ; zéro ou moins vaut alors 5 pour l'indice, 1 pour le rapport.":
    "  ; zero or less then means 5 for the index, 1 for the ratio.",
  "; Le même la, avec un indice de plus en plus fort : le timbre s'enrichit sans changer de note.":
    "; The same A, with a stronger and stronger index: the timbre grows richer without changing pitch.",
  "; Puis un rapport non entier : la cloche, inharmonique.":
    "; Then a non-integer ratio: the bell, inharmonic.",
  // Soustractive
  "  ; Le filtre BALAIE de p7 à p8 fois la fréquence de la note : c'est le geste du synthétiseur":
    "  ; The filter SWEEPS from p7 to p8 times the note's frequency: the gesture of the analog",
  "  ; analogique, et la raison d'être de l'échelle de Moog.":
    "  ; synthesizer, and the reason for the Moog ladder.",
  "  ; p6 porte le numéro de note dans une partition tirée d'un MIDI, et n'est pas lu. Une coupure":
    "  ; p6 carries the note number in a score drawn from a MIDI file, and is not read. A zero cutoff,",
  "  ; nulle, ce que valent p7 et p8 quand elle ne les écrit pas, est refusée par expseg : zéro ou":
    "  ; which is what p7 and p8 are when such a score does not write them, is refused by expseg: zero or",
  "  ; moins vaut alors 16 au départ et 1 à la fin, le balayage qui descend.":
    "  ; less then means 16 at onset and 1 at the end, the falling sweep.",
  "; Un balayage qui descend, puis un qui monte, puis le même très résonant.":
    "; A sweep going down, then one going up, then the same one very resonant.",
  // Additive
  "  ; `gbuzz` empile p7 harmoniques dont l'amplitude décroît d'un facteur p8 à chaque rang.":
    "  ; `gbuzz` stacks p7 harmonics whose amplitude falls by a factor p8 at each rank.",
  "  ; C'est la synthèse additive d'avant les ordinateurs rapides : une seule formule pour une":
    "  ; This is additive synthesis from before fast computers: a single formula for a",
  "  ; somme d'harmoniques.":
    "  ; sum of harmonics.",
  "  ; p6 porte le numéro de note dans une partition tirée d'un MIDI, et n'est pas lu. Aucun":
    "  ; p6 carries the note number in a score drawn from a MIDI file, and is not read. No harmonic",
  "  ; harmonique ou une décroissance nulle, ce que valent p7 et p8 quand elle ne les écrit pas,":
    "  ; or a zero roll-off, which is what p7 and p8 are when such a score does not write them,",
  "  ; ne laissent qu'un sinus : zéro ou moins vaut alors 30 harmoniques et 0,8 par rang.":
    "  ; leave only a sine: zero or less then means 30 harmonics and 0.8 per rank.",
  "; Le spectre se vide pendant la note : trente harmoniques au départ, un seul à la fin.":
    "; The spectrum empties during the note: thirty harmonics at the start, a single one at the end.",
  // Karplus-Strong
  "  ; Une ligne à retard remplie de bruit, lissée à chaque tour : la corde s'éteint d'elle-même.":
    "  ; A delay line filled with noise, smoothed at each pass: the string dies away by itself.",
  "  ; p7 choisit le lissage, comme le manuel de pluck les numérote : 1 la moyenne de deux":
    "  ; p7 picks the smoothing, numbered as in the pluck manual: 1 the average of two",
  "  ; échantillons voisins ; 6 un filtre récursif du premier ordre, plus sombre ; 3 le tambour,":
    "  ; neighbouring samples; 6 a first-order recursive filter, darker; 3 the drum,",
  "  ; la même moyenne dont le signe s'inverse au hasard, avec la probabilité p8.":
    "  ; the same average whose sign flips at random, with probability p8.",
  "  ; p6 porte le numéro de note dans une partition tirée d'un MIDI : la méthode n'y est pas lue,":
    "  ; p6 carries the note number in a score drawn from a MIDI file: the method is not read there,",
  "  ; et toute autre valeur de p7, zéro compris, prend la moyenne.":
    "  ; and any other value of p7, zero included, takes the average.",
  "  ; LA LONGUEUR DE TABLE ET LE PAS SONT CHOISIS POUR LA NOTE. pluck lit sa table à un pas tronqué":
    "  ; THE TABLE LENGTH AND THE STEP ARE CHOSEN FOR THE NOTE. pluck reads its table at a step truncated",
  "  ; au 256e de point, et ne compense qu'un demi-point de retard par passage : la note sortait":
    "  ; to 1/256 of a point, and compensates only half a point of delay per pass: the note came out",
  "  ; jusqu'à 6,8 cents trop basse, et près de 18 avec le filtre récursif, qui retarde d'un point.":
    "  ; up to 6.8 cents flat, and nearly 18 with the recursive filter, which delays by one point.",
  "  ; Parmi les dix-sept longueurs autour de la période, on garde celle dont le pas entier tombe le":
    "  ; Among the seventeen lengths around the period, the one whose integer step falls closest",
  "  ; plus près de la note.":
    "  ; to the note is kept.",
  "  ; icps donne la longueur de table, kcps le pas, que pluck tronque : d'où le demi de plus.":
    "  ; icps sets the table length, kcps the step, which pluck truncates: hence the extra half.",
  "  ; LA FIN DE LA NOTE ÉTOUFFE LA CORDE en 0,1 s, comme la main : sans ce relâchement, elle se":
    "  ; THE END OF THE NOTE DAMPS THE STRING in 0.1 s, like the hand: without this release, it was",
  "  ; coupait net, à 22 dB environ sous sa crête.":
    "  ; cut off sharply, about 22 dB below its peak.",
  "; Les trois méthodes sur le même la : la moyenne, le filtre récursif, plus sombre, puis le tambour.":
    "; The three methods on the same A: the average, the recursive filter, darker, then the drum.",
  "; Chaque note se tait 0,1 s avant la suivante, le temps que la corde s'étouffe.":
    "; Each note stops 0.1 s before the next one, the time it takes the string to be damped.",
  // Anneau
  "  ; Deux sinus multipliés : il ne reste que la somme et la différence de leurs fréquences.":
    "  ; Two sines multiplied: only the sum and the difference of their frequencies remain.",
  "  ; Avec p7 non entier, plus aucun harmonique n'est en rapport simple — le son de cloche fêlée.":
    "  ; With a non-integer p7, no harmonic is in a simple ratio any more: the cracked bell sound.",
  "  ; p6 porte le numéro de note dans une partition tirée d'un MIDI, et n'est pas lu. Un rapport":
    "  ; p6 carries the note number in a score drawn from a MIDI file, and is not read. A zero ratio,",
  "  ; nul, ce que vaut p7 quand elle ne l'écrit pas, fait taire la modulante : zéro ou moins vaut":
    "  ; which is what p7 is when such a score does not write it, silences the modulator: zero or less",
  "  ; alors 2, qui garde la fondamentale à la note jouée.":
    "  ; then means 2, which keeps the fundamental at the note played.",
  "; Rapport entier, puis quinte, puis irrationnel : le dernier n'a plus de fondamentale.":
    "; Integer ratio, then a fifth, then irrational: the last one has no fundamental left.",
  // Granulaire
  "  ; Des centaines de grains par seconde, chacun d'une durée de p8, dispersés en hauteur de p9.":
    "  ; Hundreds of grains per second, each lasting p8, scattered in pitch by p9.",
  "  ; La densité est en p7 : au-delà de quelques dizaines, les grains fusionnent en une texture.":
    "  ; The density is in p7: beyond a few dozen, the grains merge into a texture.",
  "  ; p6 porte le numéro de note dans une partition tirée d'un MIDI, et n'est pas lu. Quand elle":
    "  ; p6 carries the note number in a score drawn from a MIDI file, and is not read. When such a",
  "  ; n'écrit ni p7 ni p8, ils valent zéro : une densité nulle ne lance qu'un grain, et grain":
    "  ; score writes neither p7 nor p8, they are zero: a zero density launches a single grain, and grain",
  "  ; refuse une durée nulle. Zéro ou moins vaut alors 8 grains par seconde et 0,08 s.":
    "  ; refuses a zero duration. Zero or less then means 8 grains per second and 0.08 s.",
  "; Le même nuage de plus en plus dense : on passe d'un pointillé à une texture continue.":
    "; The same cloud, denser and denser: from a stipple to a continuous texture.",
  "; L'AMPLITUDE BAISSE QUAND LA DENSITÉ MONTE, en raison inverse de sa racine : des grains qui":
    "; THE AMPLITUDE FALLS AS THE DENSITY RISES, inversely to its square root: overlapping grains",
  "; se recouvrent s'additionnent, et à quatre cents par seconde l'amplitude 0,4 saturait — crête":
    "; add up, and at four hundred per second an amplitude of 0.4 saturated, with a peak",
  "; mesurée à 0,95, c'est-à-dire le limiteur.":
    "; measured at 0.95, that is, the limiter.",
  // Bus et réverbération
  "; LE BUS : une variable globale audio, que les instruments alimentent et que la réverbération":
    "; THE BUS: a global audio variable that the instruments feed and the reverb",
  "; lit. C'est la structure qu'un orchestre à un seul instrument ne peut pas montrer, et celle de":
    "; reads. This is the structure a one-instrument orchestra cannot show, and that of",
  "; presque toutes les pièces sérieuses.":
    "; almost every serious piece.",
  "; LA RÉVERBÉRATION SE LANCE ICI, et non dans la partition : une durée négative la tient du temps":
    "; THE REVERB IS LAUNCHED HERE, not in the score: a negative duration holds it from time zero to",
  "; zéro à la fin de la pièce. Une partition tirée d'un MIDI n'a pas de ligne pour elle, et le bus":
    "; the end of the piece. A score drawn from a MIDI file has no line for it, and the bus",
  "; n'y serait jamais lu.":
    "; would never be read there.",
  "  ; CHAQUE NOTE TIENT LA PIÈCE OUVERTE TROIS SECONDES APRÈS SA FIN : une partition tirée d'un MIDI":
    "  ; EACH NOTE KEEPS THE PIECE OPEN THREE SECONDS AFTER ITS END: a score drawn from a MIDI file",
  "  ; s'arrête à sa dernière note, et la queue, qui met 2,5 s environ à perdre 60 dB, y serait coupée.":
    "  ; stops at its last note, and the tail, which takes about 2.5 s to lose 60 dB, would be cut there.",
  "  ; p7 décide de la part envoyée à la réverbération, de presque sec à 1, noyé. p6 porte le":
    "  ; p7 decides the share sent to the reverb, from almost dry to 1, drowned. p6 carries the",
  "  ; numéro de note dans une partition tirée d'un MIDI, et n'est pas lu. Une part nulle, ce que":
    "  ; note number in a score drawn from a MIDI file, and is not read. A zero share, which is what",
  "  ; vaut p7 quand elle ne l'écrit pas, ne ferait rien entendre du bus : zéro ou moins vaut 0,3.":
    "  ; p7 is when such a score does not write it, would let nothing of the bus be heard: zero or less means 0.3.",
  "  ; La réverbération tourne pendant TOUTE la pièce, lancée par schedule. La fin de la pièce":
    "  ; The reverb runs for the WHOLE piece, launched by schedule. The end of the piece",
  "  ; l'arrête : le xtratim de l'instrument 1, ou un f0 plus lointain, laisse sa queue s'éteindre.":
    "  ; stops it: the xtratim of instrument 1, or a later f0, lets its tail die away.",
  "; La réverbération n'a pas de ligne : l'orchestre la lance. Ce f0 tient la pièce ouverte":
    "; The reverb has no line: the orchestra launches it. This f0 keeps the piece open",
  "; jusqu'à 8 s, pour que sa queue s'éteigne.":
    "; until 8 s, so that its tail can die away.",
  "; Puis des notes de plus en plus noyées, la première presque sèche, une part nulle valant 0,3.":
    "; Then notes more and more drowned, the first one almost dry, a zero share meaning 0.3.",
};

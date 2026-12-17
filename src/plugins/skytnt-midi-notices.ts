// plugins/skytnt-midi-notices.ts — Les notices des deux composants midi-model de SkyTNT.
//
// Sorties des fiches pour que celles-ci restent lisibles : chaque notice dit l'entrée, chaque
// réglage et la sortie. Elles ne nomment ni le paquet ni la licence, qui vivent dans le manifeste
// des modèles et dans THIRD_PARTY.md.

export const NOTICE_COMPOSER_SKYTNT = [
  "Le composant « Composer un MIDI (SkyTNT) » écrit un morceau MIDI à plusieurs pistes à partir des réglages qui suivent, avec le modèle midi-model de SkyTNT, variante tv2o-medium. Il ne reçoit aucune entrée et rend le morceau sur la sortie « MIDI ».",
  "« Instrument 1 » à « Instrument 15 » imposent chacun un instrument du General MIDI sur son propre canal ; tant que les quinze restent à « Aucun », le modèle choisit ses instruments et peut en employer plusieurs, et dès que l'un est choisi, il n'emploie que ceux-là. « Batterie » ajoute un kit de percussion sur le canal 10 quand un kit est choisi ; à « Aucune », aucune batterie n'est imposée.",
  "« Tempo » inscrit le tempo en battements par minute dans le morceau ; à zéro, le modèle le choisit. « Écrire la mesure » : à « Oui », la mesure choisie dans « Mesure » s'inscrit dans le morceau ; à « Non », le modèle la choisit. « Mesure » choisit cette mesure parmi les trente signatures de la table commune ; sans effet quand « Écrire la mesure » vaut « Non ». « Tonalité » inscrit l'armure choisie ; à « Automatique », le modèle la choisit.",
  "« Événements » est le nombre maximal d'événements MIDI que le modèle écrit. La génération s'arrête plus tôt quand le modèle termine le morceau.",
  "« Température » règle l'écart au choix préféré du modèle : basse, il suit son choix ; haute, il s'en écarte. « Top-k » borne à chaque jeton le tirage aux k choix les plus probables. « Top-p » borne le tirage cumulé aux choix qui réunissent cette probabilité.",
  "« Contrôles » : à « Oui », le modèle peut écrire des changements de contrôle ; à « Non », il ne peut pas. « Graine » fixe le tirage : à zéro, une graine est tirée à chaque exécution, et le message dit laquelle ; la même graine et les mêmes réglages rendent le même fichier.",
  "La sortie « MIDI » rend un fichier MIDI à plusieurs pistes. Le message donne les événements écrits, le nombre de notes, la graine et la durée du calcul. Le modèle demande l'application de bureau ; ses fichiers se téléchargent à la première exécution.",
].join("\n\n");

export const NOTICE_COMPOSER_SKYTNT_EN = [
  "The « Compose a MIDI (SkyTNT) » component writes a multi-track MIDI piece from the settings below, with SkyTNT's midi-model, tv2o-medium variant. It has no input and returns the piece on the « MIDI » output.",
  "« Instrument 1 » to « Instrument 15 » each impose a General MIDI instrument on its own channel; while all fifteen stay at « None », the model chooses its instruments and may use several, and as soon as one is chosen, it uses only those. « Drums » adds a percussion kit on channel 10 when a kit is chosen; at « None », no drums are imposed.",
  "« Tempo » writes the tempo in beats per minute into the piece; at zero, the model chooses it. « Write time signature »: at « Yes », the time signature chosen in « Time signature » is written into the piece; at « No », the model chooses it. « Time signature » chooses that time signature among the thirty signatures of the common table; without effect when « Write time signature » is « No ». « Key » writes the chosen key signature; at « Automatic », the model chooses it.",
  "« Events » is the maximum number of MIDI events the model writes. Generation stops earlier when the model finishes the piece.",
  "« Temperature » sets how far the model strays from its preferred choice: low, it follows that choice; high, it strays from it. « Top-k » bounds each token draw to the k most probable choices. « Top-p » bounds the cumulative draw to the choices that gather that probability.",
  "« Controls »: at « Yes », the model may write controller changes; at « No », it cannot. « Seed » fixes the draw: at zero, a seed is drawn at each run, and the message gives it; the same seed and settings return the same file.",
  "The « MIDI » output returns a multi-track MIDI file. The message gives the events written, the number of notes, the seed and the computing time. The model requires the desktop application; its files are downloaded on the first run.",
].join("\n\n");

export const NOTICE_CONTINUER_SKYTNT = [
  "Le composant « Continuer un MIDI (SkyTNT) » reçoit un fichier MIDI sur l'entrée « MIDI » et rend un fichier MIDI qui contient le morceau reçu suivi de la suite écrite par le modèle midi-model de SkyTNT, variante tv2o-medium.",
  "« Amorce » est le nombre d'événements du début du morceau reçu qui servent de départ au modèle ; le reste du fichier n'est pas lu. « Événements » est le nombre maximal d'événements MIDI que le modèle écrit au-delà de l'amorce.",
  "« Température » règle l'écart au choix préféré du modèle : basse, il suit son choix ; haute, il s'en écarte. « Top-k » borne à chaque jeton le tirage aux k choix les plus probables. « Top-p » borne le tirage cumulé aux choix qui réunissent cette probabilité.",
  "« Contrôles » : à « Oui », le modèle peut écrire des changements de contrôle ; à « Non », il ne peut pas. « Graine » fixe le tirage : à zéro, une graine est tirée à chaque exécution, et le message dit laquelle ; la même graine et les mêmes réglages rendent le même fichier.",
  "La sortie « MIDI » rend le morceau reçu suivi de la suite. Le message donne le nombre d'événements d'amorce et d'événements écrits, le nombre de notes, la graine et la durée du calcul. Le modèle demande l'application de bureau ; ses fichiers se téléchargent à la première exécution.",
].join("\n\n");

export const NOTICE_CONTINUER_SKYTNT_EN = [
  "The « Continue a MIDI (SkyTNT) » component takes a MIDI file on the « MIDI » input and returns a MIDI file holding the received piece followed by the continuation written by SkyTNT's midi-model, tv2o-medium variant.",
  "« Prompt » is the number of events at the start of the received piece that serve as the model's starting point; the rest of the file is not read. « Events » is the maximum number of MIDI events the model writes past the prompt.",
  "« Temperature » sets how far the model strays from its preferred choice: low, it follows that choice; high, it strays from it. « Top-k » bounds each token draw to the k most probable choices. « Top-p » bounds the cumulative draw to the choices that gather that probability.",
  "« Controls »: at « Yes », the model may write controller changes; at « No », it cannot. « Seed » fixes the draw: at zero, a seed is drawn at each run, and the message gives it; the same seed and settings return the same file.",
  "The « MIDI » output returns the received piece followed by the continuation. The message gives the number of prompt events and written events, the number of notes, the seed and the computing time. The model requires the desktop application; its files are downloaded on the first run.",
].join("\n\n");

// plugins/lire-soundfont-notice.ts — La notice de « Lire un SoundFont », dans les deux langues.

export const NOTICE_LIRE_SF2 = [
  "Ce composant pose un fichier SoundFont 2 sur la sortie « SoundFont », tel qu'il est : ses presets, ses instruments, ses échantillons, ses modulateurs et chacun de ses générateurs voyagent sans être relus ni réécrits.",
  "« Source » dit d'où vient le fichier. « Fichier .sf2 » lit celui que désigne « Fichier », choisi par le sélecteur de fichiers ; la lecture demande l'application de bureau. « SoundFont chargé » pose le SoundFont chargé par la barre d'outils, sans le recopier ; c'est ainsi qu'il entre dans une fusion.",
  "La sortie « SoundFont » se branche sur une fusion de SoundFont, sur un point d'écoute MIDI, qui joue ses presets, ou sur un export. Le message donne le nom du fichier, son nombre de presets et son poids. Un fichier qui n'est pas un SoundFont 2 lisible est refusé, et le message dit pourquoi.",
].join("\n\n");

export const NOTICE_LIRE_SF2_EN = [
  "This node puts a SoundFont 2 file on the « SoundFont » output, as it is: its presets, instruments, samples, modulators and every one of its generators travel without being reread or rewritten.",
  "« Source » says where the file comes from. « SF2 file » reads the one « File » designates, chosen with the file selector; reading requires the desktop application. « Loaded SoundFont » puts the SoundFont loaded from the toolbar, without copying it; that is how it enters a merge.",
  "The « SoundFont » output connects to a SoundFont merge, to a MIDI listening point, which plays its presets, or to an export. The message gives the file's name, its number of presets and its size. A file that is not a readable SoundFont 2 is refused, and the message says why.",
].join("\n\n");

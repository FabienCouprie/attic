// plugins/fusion-soundfont-notice.ts — La notice de « Fusion de SoundFont », dans les deux langues.

export const NOTICE_FUSION_SF2 = [
  "Ce composant réunit les presets reçus sur « SoundFont 1 » et sur « SoundFont 2 » en un seul SoundFont, rendu sur la sortie « SoundFont ». Les presets de « SoundFont 1 » viennent d'abord, puis ceux de « SoundFont 2 », chacun avec sa banque, son programme et son nom.",
  "« En cas de doublon » dit ce que devient un preset que les deux entrées portent à la même banque et au même programme. « SoundFont 1 l'emporte » garde celui de « SoundFont 1 », « SoundFont 2 l'emporte » celui de « SoundFont 2 », et le message nomme le preset écarté. « Refuser » ne rend rien, et le message nomme la banque et le programme en double.",
  "Le SoundFont chargé n'entre pas dans le résultat : le point d'écoute MIDI qui reçoit la sortie l'ajoute à son rendu. La sortie « SoundFont » rend les presets réunis ; le message donne leur nombre et l'entrée d'où ils viennent.",
].join("\n\n");

export const NOTICE_FUSION_SF2_EN = [
  "This node joins the presets received on « SoundFont 1 » and on « SoundFont 2 » into a single SoundFont, returned on the « SoundFont » output. The presets of « SoundFont 1 » come first, then those of « SoundFont 2 », each with its bank, program and name.",
  "« On duplicate » says what becomes of a preset both inputs carry at the same bank and program. « SoundFont 1 wins » keeps the one from « SoundFont 1 », « SoundFont 2 wins » the one from « SoundFont 2 », and the message names the discarded preset. « Refuse » returns nothing, and the message names the duplicated bank and program.",
  "The loaded SoundFont does not enter the result: the MIDI listening point that receives the output adds it to its rendering. The « SoundFont » output returns the joined presets; the message gives their number and the input they come from.",
].join("\n\n");

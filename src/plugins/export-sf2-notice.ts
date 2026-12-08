// plugins/export-sf2-notice.ts — La notice de « Export SF2 », dans les deux langues.

export const NOTICE_EXPORT_SF2 = [
  "Ce composant écrit les presets reçus sur l'entrée « SoundFont » en un fichier SoundFont 2, dans le répertoire de travail. Le fichier se lit par un lecteur SoundFont ou un éditeur de banques, et se charge aussi comme SoundFont par la barre d'outils.",
  "Chaque preset y garde sa banque, son programme et son nom ; chacun a son instrument, et chaque zone son échantillon, sur vingt-quatre bits, avec sa plage de touches et de vélocités, sa touche d'origine, son accord, sa boucle et son relâchement. Un son stéréo y est une paire d'échantillons liés, gauche et droite. Le fichier porte la liste d'information que la norme SoundFont demande : sa version, 2.04, celle des fichiers sur vingt-quatre bits, le moteur visé et le nom de la banque.",
  "L'entrée reçoit aussi un fichier SoundFont 2 tel qu'il est. Il n'est pas réécrit : sa liste d'information prend le nom de la banque, en gardant sa date, son auteur, son copyright et son commentaire, et ses presets, ses instruments, ses modulateurs et ses échantillons sont recopiés tels quels, sur vingt-quatre bits s'il en porte.",
  "« Nom » est le nom du fichier ; « .sf2 » est ajouté s'il manque. Sans son extension, c'est aussi le nom de la banque. Le composant relit le fichier avant de l'écrire, et refuse de l'écrire s'il y manque un preset reçu.",
  "La sortie « Chemin » rend le chemin du fichier écrit. Le message donne le nom du fichier, le nombre de presets et leur banque et programme, le nombre d'échantillons et le poids du fichier. L'écriture demande l'application de bureau et un répertoire de travail.",
].join("\n\n");

export const NOTICE_EXPORT_SF2_EN = [
  "This node writes the presets received on the « SoundFont » input as a SoundFont 2 file, in the working directory. The file is read by a SoundFont player or a bank editor, and can also be loaded as the SoundFont from the toolbar.",
  "Each preset keeps its bank, program and name in it; each has its instrument, and each zone its sample, in twenty-four bits, with its key and velocity ranges, its root key, its tuning, its loop and its release. A stereo sound is a pair of linked samples there, left and right. The file carries the information list the SoundFont standard requires: its version, 2.04, the one of twenty-four-bit files, the target engine and the bank's name.",
  "The input also receives a SoundFont 2 file as it is. It is not rewritten: its information list takes the bank's name, keeping its date, author, copyright and comment, and its presets, instruments, modulators and samples are copied as they are, in twenty-four bits if it carries them.",
  "« Name » is the file's name; « .sf2 » is added if missing. Without its extension, it is also the bank's name. The node reads the file back before writing it, and refuses to write it if a received preset is missing from it.",
  "The « Path » output returns the path of the written file. The message gives the file's name, the number of presets and their bank and program, the number of samples and the file's size. Writing requires the desktop application and a working directory.",
].join("\n\n");

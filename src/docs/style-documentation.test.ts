// docs/style-documentation.test.ts — Le ton des documentations montrées par l'inspecteur.
//
// CE QUE CE TEST TIENT. Les notices et les documentations de paramètres sont lues dans un panneau
// étroit, à côté d'un curseur qu'on est en train de régler. Un mot en capitales y est une voix qui
// monte : sur une phrase c'est une insistance, sur trois cents c'est un texte qui crie, et le
// lecteur cesse de distinguer ce qui compte vraiment de ce qui est simplement écrit en gras.
//
// La règle est donc simple et vérifiable : DANS UNE DOCUMENTATION, un mot ne s'écrit pas en
// capitales — sauf s'il n'existe qu'ainsi. `MIDI`, `SFZ`, `RT60` sont des noms ; `PAS`, `DEUX`,
// `MÊME` sont des haussements de ton. La liste des premiers est explicite ci-dessous : un sigle
// nouveau s'y ajoute en une ligne, et ce geste est ce qui empêche la liste de tout absoudre.
//
// Ce test ne dit rien du style démonstratif, qui ne se mesure pas. Il tient le seul symptôme qui
// se mesure, et c'est déjà ce qui se voit en premier.
import { describe, expect, it } from "vitest";
import { toutesLesFiches } from "../plugins/catalogue-pret";

/** Ce qui n'existe qu'en capitales : des noms, pas des insistances. */
const SIGLES = new Set([
  // Formats et fichiers. BWF — « Broadcast Wave Format », EBU Tech 3285 — est un WAV qui porte en
  // plus un bloc `bext` disant qui a enregistré, quand, et à quelle heure de la journée commence
  // le premier échantillon. Il se cite par son sigle comme les autres formats.
  "MIDI", "SF2", "SFZ", "WAV", "BWF", "AIFF", "MP3", "OGG", "FLAC", "AAC", "M4A", "WMA", "PNG", "JPG", "SVG",
  // Conteneurs vidéo : ceux qu'on lit, et ceux qu'on ne lit pas et qu'il faut pouvoir nommer.
  "MOV", "MKV", "M4V", "WMV", "AVI", "ASF",
  "PDF", "JSON", "CSV", "TXT", "XML", "YAML", "HTML", "CSS", "ZIP", "GIF", "WEBP", "BMP", "ASCII", "UTF",
  // APIC : l'identifiant de la trame ID3v2 qui porte l'image de couverture, écrit ainsi dans la
  // norme. La notice de « Sortie audio » dit où la pochette s'inscrit, et doit pouvoir la nommer.
  "APIC",
  // Ce que « Effacer les métadonnées » dit garder ou retirer, nommé comme le fichier l'écrit : PCM, le
  // codage d'un WAV non compressé ; XMP, la norme ISO 16684 des métadonnées d'Adobe ; VBRI, la trame
  // d'en-tête de l'encodeur de Fraunhofer ; LAME, l'encodeur dont l'en-tête porte ces quatre lettres.
  "PCM", "XMP", "VBRI", "LAME",
  // Audio, traitement du signal
  "FFT", "IFFT", "STFT", "DSP", "LFO", "ADSR", "RMS", "EQ", "BPF", "LPF", "HPF", "FIR", "IIR",
  "RT60", "FDN", "PGHI", "ZCR", "MFCC", "YIN", "HPSS", "STN", "SNR", "THD", "DC", "AM", "FM",
  "PM", "PWM", "CV", "BPM", "GM", "IR", "VST", "DAW", "OSC", "SMS", "MMS",
  // Programmes historiques : le « Sound Synthesis Program » de Koenig s'écrit ainsi.
  "SSP",
  // Organismes de normalisation, dont les normes se citent par leur sigle.
  "DIN",
  // Spatialisation : l'ordre des canaux ambisoniques, et l'Union internationale des télécommunications.
  "ACN", "UIT", "ITU",
  // HTK : le « Hidden Markov Model Toolkit » de Cambridge, dont la formule de l'échelle des mels
  // porte le nom. Une notice qui dit quelle échelle elle emploie doit pouvoir la nommer.
  "HTK",
  // Groupe de recherches musicales (Schaeffer, 1958), dont les GRM Tools.
  "GRM",
  // Apprentissage automatique
  "ONNX", "LLM", "RNN", "VAE", "GAN", "CNN", "PCA", "TTS", "ASR", "STT", "VAD", "DDSP", "SA3",
  "SDXS", "GTCRN", "MDX", "UVR", "WASM", "CPU", "GPU", "RAM",
  // MOSS-Image, d'OpenMOSS : le nom du modèle s'écrit ainsi, comme SDXS.
  "MOSS",
  // FLUX.2, de Black Forest Labs : le nom du modèle s'écrit en capitales.
  "FLUX",
  // AMAAI Lab, le laboratoire qui publie text2midi (« Composer un MIDI ») : son nom s'écrit ainsi.
  "AMAAI",
  // RPN et NRPN : les paramètres enregistrés et non enregistrés du protocole MIDI, nommés ainsi dans
  // sa spécification. La notice de « Extraire zones MIDI (sélecteur) » dit qu'elle les réémet.
  "RPN", "NRPN",
  // SMPTE : la Society of Motion Picture and Television Engineers, dont un fichier MIDI peut compter les
  // images au lieu des noires. « Jointure MIDI » et « Boucle MIDI » disent qu'elles refusent ces fichiers.
  "SMPTE",
  // Musique et notation
  "ABC", "BWV", "IPA", "MEI", "I", "II", "III", "IV", "V", "VI", "VII",
  // DADGAD : l'accordage de guitare se nomme par ses six cordes, comme « Partition guitare » l'offre.
  "DADGAD",
  // Divers
  "API", "URL", "URI", "ID", "UI", "IA", "SHA", "IEEE", "ISO", "UTC", "LSB", "MSB", "HZ", "KHZ",
  "DB", "MS", "NSIS", "ENV", "PID", "TCP", "UDP", "HTTP", "HTTPS", "OK", "USB", "HRTF",
  "LPC", "MSE", "NRT", "SSB", "PLL", "LSTM", "GRU", "SIMD", "GTZAN", "NSGT", "CQT", "EMD", "IFS", "ACM", "AES", "ARIMA", "AWB", "BDL", "CCRMA", "CDN", "CLB", "CMU",
  "DTW", "GMM", "GPT", "GUI", "HSL", "IBM", "ICA", "ICASSP", "ISMIR", "NIPS", "IRCAM", "ITU", "JMK", "KSP",
  "LRA", "LUFS", "LVA", "MIT", "NLP", "OCR", "RGB", "RRGGBB", "SDK", "SLT", "TAESD", "TASLP",
  "OPUS", "EVY", "PLPLPL", "CPS", "PCH", "OCT", "FOF", "ARGS", "PPCM", "JPEG",
  // SMIL : le langage d'animation du W3C, nom d'une norme et non une insistance.
  "SMIL",
  // SRT : le format de sous-titres de SubRip, nom d'un format de fichier et non une insistance.
  "SRT",
  // ISRC : le code international normalisé d'enregistrement, nom d'un identifiant et non une insistance.
  "ISRC",
  // EBU : l'Union europeenne de radio-television, dont la norme R 128 fixe la sonie de diffusion.
  "EBU",
  // GRAIN : le nom d'une famille de programmes du Composers Desktop Project, ecrit ainsi dans sa
  // documentation. Ce n'est pas le mot « grain » mais le nom du logiciel qui les regroupe.
  "GRAIN",
  // VOSIM : le nom du systeme de synthese de Kaegi et Tempelaars, ecrit ainsi dans le titre de
  // leur article de 1978. C'est un sigle, non un mot ordinaire : la notice le cite.
  "VOSIM",
  // INA : l'Institut national de l'audiovisuel, dont le Groupe de recherches musicales a publie le
  // « Guide des objets sonores » de Chion. C'est le sigle de l'editeur, dans une reference.
  "INA",
  // RLP, LPR, LPL : les compositions neo-riemanniennes de N, S et H, que le Tonnetz lit. Ce sont des
  // suites d'operations, comme PLPLPL, et non des mots.
  "RLP", "LPR", "LPL",
  // DCW : « Differential Correction in Wavelet domain », la correction du debruitage que quatre rendus
  // de chanson offrent. C'est le nom du reglage a l'ecran, « Correction DCW », tel que l'article de Yu
  // et al. (2026) et le moteur l'ecrivent : la notice ne peut pas nommer son reglage autrement.
  "DCW",
  // SFT : « Supervised Fine-Tuning », le troisieme debruiteur d'ACE-Step que quatre rendus de
  // chanson offrent. C'est le nom du choix a l'ecran, « SFT », tel que le fichier de modele
  // (`acestep-v15-sft`) et la carte officielle d'ACE-Step 1.5 l'ecrivent.
  "SFT",
]);

/**
 * Un mot de trois lettres ou plus, tout en capitales.
 *
 * PAS DE `\b` : en JavaScript, la limite de mot se définit sur `[A-Za-z0-9_]`, si bien qu'il n'y
 * en a pas entre une espace et un « É ». « ÉVÉNEMENT » se faisait ainsi relever comme
 * « VÉNEMENT », et « L'IR » comme un mot entier. Les bornes sont donc posées à la main, sur la
 * lettre accentuée comme sur l'apostrophe. La ligature « Œ » est ajoutée aux classes pour la même
 * raison : hors de la plage « À-ÿ », elle coupait « NŒUD » en deux morceaux trop courts pour compter.
 */
const MOT_CRIE = /(?<![A-Za-zÀ-ÿŒœŸ])[A-ZÀ-ÖØ-ÞŒŸ]{3,}(?![A-Za-zÀ-ÿŒœŸ])/g;

/** Un chiffre romain — un siècle, un degré — n'est pas un mot crié. */
const ROMAIN = /^[IVXLCDM]+$/;

/**
 * Un nom de variable d'environnement : des capitales reliées par des soulignés.
 *
 * `ATTIC_OUTPUT_PATH` N'EST PAS UN CRI, C'EST UN IDENTIFIANT, et il ne s'écrit pas autrement :
 * une documentation qui le mettrait en minuscules donnerait un nom que le système ne connaît pas.
 * Le relevé le coupait en six mots ordinaires, ATTIC, OUTPUT, PATH, SAMPLE, RATE, CHANNELS, qu'il
 * aurait fallu autoriser un par un, ce qui aurait rendu le contrôle aveugle sur de vrais cris.
 * Une forme reliée par des soulignés ne s'écrit jamais en prose : c'est elle qu'on écarte, et non
 * les mots qui la composent.
 */
const IDENTIFIANT = /(?<![A-Za-z0-9_])[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+(?![A-Za-z0-9_])/g;

/** Les mots criés d'un texte, sigles, chiffres romains et identifiants écartés. */
function crie(texte: string | undefined): string[] {
  if (!texte) return [];
  const sansIdentifiants = texte.replace(IDENTIFIANT, " ");
  return [...sansIdentifiants.matchAll(MOT_CRIE)].map((m) => m[0])
    .filter((m) => !SIGLES.has(m) && !ROMAIN.test(m));
}

/** Toutes les documentations qu'un inspecteur peut montrer, avec de quoi les retrouver. */
function documentations(): { ou: string; texte: string }[] {
  const out: { ou: string; texte: string }[] = [];
  for (const f of toutesLesFiches) {
    for (const [champ, texte] of [["notice", f.notice], ["noticeEn", (f as any).noticeEn]] as const) {
      if (texte) out.push({ ou: `${f.id} · ${champ}`, texte });
    }
    for (const p of f.parametres ?? []) {
      for (const [champ, texte] of [["doc", p.doc], ["docEn", p.docEn]] as const) {
        if (texte) out.push({ ou: `${f.id} · ${p.nom} · ${champ}`, texte });
      }
    }
  }
  return out;
}

describe("le ton des documentations", () => {
  const docs = documentations();

  it("en trouve assez pour que le contrôle ait un sens", () => {
    expect(docs.length).toBeGreaterThan(500);
  });

  it("L'EXEMPTION DES IDENTIFIANTS EST ÉTROITE : elle ne couvre pas les cris qui les entourent", () => {
    // Écarter un nom de variable ne doit pas écarter les mots ordinaires de la même phrase, sans
    // quoi il suffirait d'en glisser un pour crier tout le reste.
    expect(crie("Écrit dans ATTIC_OUTPUT_PATH, et c'est IMPORTANT.")).toEqual(["IMPORTANT"]);
    expect(crie("ATTIC_SAMPLE_RATE et ATTIC_CHANNELS.")).toEqual([]);
    expect(crie("ATTENTION au réglage.")).toEqual(["ATTENTION"]);
  });

  it("n'écrit aucun mot ordinaire en capitales — une documentation ne hausse pas la voix", () => {
    const fautives = docs
      .map((d) => ({ ...d, mots: [...new Set(crie(d.texte))] }))
      .filter((d) => d.mots.length > 0);
    const rapport = fautives.slice(0, 40)
      .map((d) => `  ${d.ou} — ${d.mots.join(", ")}`)
      .join("\n");
    expect(fautives.map((d) => d.ou), fautives.length === 0 ? "" :
      `${fautives.length} documentation(s) écrivent en capitales :\n${rapport}`
      + (fautives.length > 40 ? `\n  … et ${fautives.length - 40} autres` : "")).toEqual([]);
  });
});

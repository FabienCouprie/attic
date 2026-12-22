// electron/type-d-image.cjs — Le type d'une image, lu dans ses octets et jamais dans ce qu'on en dit.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// `mp3:extraire-pochette` rendait à la page le type MIME tel que la trame APIC d'un MP3 le déclare :
// quatre-vingts caractères au plus, écrits par qui a étiqueté le fichier. « Galerie d'exposition »
// en faisait une adresse `data:` posée dans un attribut `src="…"` de la page qu'elle écrit. Un type
// déclaré `x" onerror="…` fermait l'attribut, et le script logé dans la pochette s'exécutait chez
// quiconque ouvrait la galerie.
//
// LE TYPE DÉCLARÉ N'EST DONC PLUS LU. Une image dit elle-même ce qu'elle est par ses premiers
// octets, et ce module ne rend que quatre réponses, toutes écrites ici : aucun texte venu du
// fichier n'atteint plus la page. Une pochette d'un autre format n'est pas rendue, et la galerie
// dessine la sienne.
"use strict";

/** Les quatre formats qu'une page montre partout, et que les étiquettes portent. */
const TYPES_D_IMAGE = /** @type {const} */ (["image/jpeg", "image/png", "image/gif", "image/webp"]);

/**
 * @param {Uint8Array} octets
 * @param {number} debut
 * @param {string} texte  en ASCII.
 */
function porte(octets, debut, texte) {
  if (octets.length < debut + texte.length) return false;
  for (let i = 0; i < texte.length; i++) if (octets[debut + i] !== texte.charCodeAt(i)) return false;
  return true;
}

/**
 * Le type MIME d'une image d'après sa signature, ou `null` si ce n'est aucune des quatre.
 *
 * @param {unknown} octets
 * @returns {typeof TYPES_D_IMAGE[number] | null}
 */
function typeDImage(octets) {
  if (!(octets instanceof Uint8Array)) return null;
  if (octets.length >= 3 && octets[0] === 0xff && octets[1] === 0xd8 && octets[2] === 0xff) return "image/jpeg";
  if (porte(octets, 0, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (porte(octets, 0, "GIF87a") || porte(octets, 0, "GIF89a")) return "image/gif";
  if (porte(octets, 0, "RIFF") && porte(octets, 8, "WEBP")) return "image/webp";
  return null;
}

module.exports = { typeDImage, TYPES_D_IMAGE };

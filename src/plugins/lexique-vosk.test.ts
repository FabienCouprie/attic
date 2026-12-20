// plugins/lexique-vosk.test.ts — Ce qu'un nom doit avoir pour entrer dans la grammaire.
import { describe, expect, it } from "vitest";
import { estDicible, horsLexique } from "./lexique-vosk";

describe("les noms que le moteur sait prononcer", () => {
  it("UN NOM DONT UN MOT MANQUE AU LEXIQUE EST ÉCARTÉ, et c'est le cas relevé", () => {
    expect(estDicible("réverbération à convolution")).toBe(false);
    expect(estDicible("réverbération")).toBe(true);
  });

  it("et le mot est cherché ENTIER, non en morceau de mot", () => {
    // UN PLANTAGE A IMPOSÉ CE TÉMOIN. Mes premiers cas ne portaient aucun mot interdit en
    // morceau, de sorte que chercher une sous-chaîne au lieu d'un mot entier ne faisait rien
    // tomber. Le discriminant est un mot qui CONTIENT un mot interdit sans en être un :
    // « convolutions » n'est pas « convolution », et la liste porte par ailleurs des chiffres
    // isolés, qu'une recherche en morceau ferait tirer sur tout nom qui en contient un.
    expect(horsLexique(false).has("convolution")).toBe(true);
    expect(estDicible("convolution")).toBe(false);
    expect(estDicible("convolutions")).toBe(true);
    expect(horsLexique(false).has("3")).toBe(true);
    expect(estDicible("filtre 300 hertz")).toBe(true);
  });

  it("un nom dont tous les mots sont au lexique passe, quelle que soit sa longueur", () => {
    expect(estDicible("entrée audio")).toBe(true);
    expect(estDicible("sortie audio")).toBe(true);
    expect(estDicible("compresseur")).toBe(true);
  });

  it("LA LISTE ANGLAISE EST CELLE QUE LE MODÈLE ANGLAIS A JETÉE, et non une copie de la française", () => {
    // Elle était vide faute de mesure, et ce cas disait « flanger » et « vocoder » des mots anglais
    // ordinaires. Mesuré le 2026-11-28 : le modèle anglais jette l'un et l'autre, et quatre-vingt-
    // cinq autres mots ; le quatre-vingt-onzième, « qwen3 », est entré le 2026-12-17 avec
    // « Qwen3-ASR », le quatre-vingt-douzième, « skytnt », avec les deux composants SkyTNT du même
    // jour, et le quatre-vingt-treizième, « midigenai », avec les trois composants de ce nom. Les deux listes n'ont pas les mêmes manques, et c'est ce que les deux côtés
    // de ce cas tiennent : ce que l'anglais n'a pas, et ce qu'il a quand le français ne l'a pas.
    for (const mot of ["flanger", "vocoder", "tremolo", "csound", "mp3"]) {
      expect(horsLexique(true).has(mot), mot).toBe(true);
    }
    for (const mot of ["granular", "looper", "convolution"]) {
      expect(horsLexique(false).has(mot), `${mot} manque au français`).toBe(true);
      expect(horsLexique(true).has(mot), `${mot} est au lexique anglais`).toBe(false);
    }
    expect(horsLexique(true).size).toBe(93);
    expect(estDicible("convolution reverb", true)).toBe(true);
    expect(estDicible("phase vocoder pitch", true)).toBe(false);
  });

  it("la liste française porte des noms propres, des sigles et des mots anglais", () => {
    // Les trois familles sont là pour que le relevé ne se réduise pas à l'une d'elles : un mot
    // retiré de l'une des trois ferait tomber ce cas plutôt que de passer inaperçu.
    for (const mot of ["xenakis", "lufs", "flanger", "convolution"]) {
      expect(horsLexique(false).has(mot), mot).toBe(true);
    }
    expect(horsLexique(false).size).toBeGreaterThan(80);
  });
});

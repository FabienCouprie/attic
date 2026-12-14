// audio/fichier-disparu.test.ts — Un fichier choisi puis effacé dit sa cause, et non le texte de
// Chromium (D28-B, décidée par Fabien le 2026-12-13).
//
// MESURÉ le 2026-12-13 sur une instance jetable : un son choisi par le sélecteur d'une « Entrée audio »,
// effacé du disque, puis le nœud relancé : erreur, avec pour seule cause « A requested file or directory
// could not be found at the time an operation was processed. ». La lecture reste au calcul ; ces cas
// tiennent la cause qui se dit à la place.
import { afterEach, describe, expect, it, vi } from "vitest";
import { decoderFichier } from "./io";
import { estFichierDisparu, FichierDisparu, messageLisibleDeLAudio } from "./echecs-lisibles";

/** Le refus de Chromium, mot pour mot, relevé dans l'application. */
const INTROUVABLE = () => new DOMException("A requested file or directory could not be found at the time an operation was processed.", "NotFoundError");
/** Le refus de `getUserMedia` sans micro : une `NotFoundError` aussi, qui n'est pas celle-ci. */
const SANS_MICRO = () => new DOMException("Requested device not found", "NotFoundError");

/** Un fichier choisi dont la lecture rejette `erreur`, comme un `File` dont le disque a perdu la cible. */
const choisi = (nom: string, erreur: unknown) => ({ name: nom, arrayBuffer: () => Promise.reject(erreur) }) as unknown as File;
const CTX = {} as BaseAudioContext;

async function echecDe(fichier: File): Promise<unknown> {
  try {
    await decoderFichier(fichier, CTX);
  } catch (e) {
    return e;
  }
  throw new Error("le décodage n'a pas échoué");
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("un fichier choisi qui a disparu du disque (D28-B)", () => {
  it("SE RECONNAÎT À SON NOM ET À SES MOTS : le micro absent n'en est pas un", () => {
    expect(estFichierDisparu(INTROUVABLE())).toBe(true);
    for (const e of [SANS_MICRO(), new DOMException("x", "NotReadableError"), new Error("file or directory could not be found"), null, "texte"]) {
      expect(estFichierDisparu(e)).toBe(false);
    }
    expect(messageLisibleDeLAudio(SANS_MICRO())).toBeNull();
  });

  it("LU PAR LE DÉCODEUR, IL SE DÉSIGNE PAR SON CHEMIN, que le pont connaît", async () => {
    const cheminFichier = vi.fn(() => "E:\\projet\\voix.wav");
    vi.stubGlobal("api", { cheminFichier });
    const f = choisi("voix.wav", INTROUVABLE());
    const e = await echecDe(f);
    expect(e).toBeInstanceOf(FichierDisparu);
    expect((e as FichierDisparu).designation).toBe("E:\\projet\\voix.wav");
    expect(cheminFichier).toHaveBeenCalledWith(f);
    expect(messageLisibleDeLAudio(e)).toBe("Le fichier « E:\\projet\\voix.wav » n'est plus là où il a été choisi : il a été "
      + "déplacé, renommé ou supprimé depuis, ou son disque n'est plus branché. Rebranchez ce disque, ou choisissez le "
      + "fichier de nouveau, puis relancez.");
  });

  it("SANS CHEMIN, PAR SON NOM : hors d'Electron, un chemin vide, ou un pont qui lève", async () => {
    expect(((await echecDe(choisi("voix.wav", INTROUVABLE()))) as FichierDisparu).designation).toBe("voix.wav");
    vi.stubGlobal("api", { cheminFichier: () => "" });
    expect(((await echecDe(choisi("a.wav", INTROUVABLE()))) as FichierDisparu).designation).toBe("a.wav");
    vi.stubGlobal("api", { cheminFichier: () => { throw new Error("pont"); } });
    expect(((await echecDe(choisi("b.wav", INTROUVABLE()))) as FichierDisparu).designation).toBe("b.wav");
  });

  it("UNE AUTRE ERREUR DE LECTURE PASSE TELLE QUELLE", async () => {
    const autre = new DOMException("x", "NotReadableError");
    expect(await echecDe(choisi("voix.wav", autre))).toBe(autre);
  });

  it("LU AILLEURS QUE PAR LE DÉCODEUR, IL DIT QUE C'EST LE FICHIER DU NŒUD", () => {
    expect(messageLisibleDeLAudio(INTROUVABLE())).toBe("Le fichier de ce nœud n'est plus là où il a été choisi : il a été "
      + "déplacé, renommé ou supprimé depuis, ou son disque n'est plus branché. Rebranchez ce disque, ou choisissez le "
      + "fichier de nouveau, puis relancez.");
  });

  it("C'EST LA RÉPONSE QUE LE MOTEUR LIT, et elle se dit en anglais aussi", async () => {
    await import("./adaptateur");
    const { servicesDomaine } = await import("../core/services-domaine");
    expect(servicesDomaine().messageDEchec(new FichierDisparu("voix.wav"))).toContain("« voix.wav » n'est plus là où il a été choisi");
    expect(servicesDomaine().messageDEchec(INTROUVABLE())).toContain("Le fichier de ce nœud n'est plus là");
    vi.stubGlobal("localStorage", { getItem: () => "en" });
    expect(messageLisibleDeLAudio(new FichierDisparu("voix.wav"))).toBe("The file « voix.wav » is no longer where it was chosen: "
      + "it has been moved, renamed or deleted since, or its drive is no longer plugged in. Plug that drive back in, or "
      + "choose the file again, then run again.");
    expect(messageLisibleDeLAudio(INTROUVABLE())).toBe("This node's file is no longer where it was chosen: it has been moved, "
      + "renamed or deleted since, or its drive is no longer plugged in. Plug that drive back in, or choose the file "
      + "again, then run again.");
  });
});

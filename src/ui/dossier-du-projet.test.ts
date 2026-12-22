// ui/dossier-du-projet.test.ts — Le refus d'écrire un projet dit sa vraie cause quand c'est son dossier
// (D27-A, décidée par Fabien le 2026-12-13).
//
// MESURÉ le 2026-12-13 : un projet dont le dossier avait été remplacé par un fichier recevait « disque
// plein, fichier verrouillé, ou dossier non autorisé ». Ces cas tiennent la question posée au pont et
// le choix du message.
import { afterEach, describe, expect, it, vi } from "vitest";
import { traduire } from "../i18n";
import { causeDuRefus, cheminDans, dossierDe, messageDuRefus, SANS_CREER_DOSSIER } from "./dossier-du-projet";

const t = (cle: string) => traduire(cle);
const AUTO = { general: "persistance.sauvegardeAutoRefusee", sansDossier: "persistance.sauvegardeAutoSansDossier" };

/** Un pont qui répond `nature` sur le chemin qu'on lui demande, et note ce chemin. */
function pont(nature: unknown) {
  const demandes: string[] = [];
  return { demandes, api: { natureDuChemin: async (c: string) => { demandes.push(c); return nature; } } };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("le dossier d'un chemin", () => {
  it("SOUS WINDOWS COMME AILLEURS, tout ce qui précède le dernier séparateur", () => {
    expect(dossierDe("E:\\musique\\projet\\projet.json")).toBe("E:\\musique\\projet");
    expect(dossierDe("C:/p/projet.json")).toBe("C:/p");
    expect(dossierDe("C:\\a/b\\projet.json")).toBe("C:\\a/b");
    expect(dossierDe("/projet.json")).toBe("/projet.json");
    expect(dossierDe("projet.json")).toBe("projet.json");
  });

  // RELEVÉ PAR UNE REVUE LE 2026-12-22 : le chemin proposé au dialogue d'enregistrement était joint
  // par « \ » écrit en dur, et « /home/moi/Attic\projet.json » est, hors de Windows, un nom de
  // fichier d'un seul tenant. Le premier cas est celui qui tombait.
  it("UN NOM SE JOINT À SON DOSSIER PAR LE SÉPARATEUR DE CE DOSSIER, sans le doubler", () => {
    expect(cheminDans("/home/moi/Attic", "projet.json")).toBe("/home/moi/Attic/projet.json");
    expect(cheminDans("/Users/moi/Attic/", "projet.json")).toBe("/Users/moi/Attic/projet.json");
    expect(cheminDans("/", "projet.json")).toBe("/projet.json");
    expect(cheminDans("E:\\musique\\projet", "projet.json")).toBe("E:\\musique\\projet\\projet.json");
    expect(cheminDans("E:\\musique\\projet\\", "projet.json")).toBe("E:\\musique\\projet\\projet.json");
    expect(cheminDans("E:\\", "projet.json")).toBe("E:\\projet.json");
    expect(cheminDans("\\\\serveur\\partage", "projet.json")).toBe("\\\\serveur\\partage\\projet.json");
    // UN LECTEUR ÉCRIT AVEC DES BARRES OBLIQUES reste de Windows, qui lit les deux.
    expect(cheminDans("C:/p", "projet.json")).toBe("C:/p\\projet.json");
    // ET UNE BARRE INVERSE DANS UN NOM DE DOSSIER, permise hors de Windows, n'en fait pas un chemin de Windows.
    expect(cheminDans("/home/moi/a\\b", "projet.json")).toBe("/home/moi/a\\b/projet.json");
    // SANS SÉPARATEUR, la barre oblique : Windows la lit, et l'inverse n'est pas vrai.
    expect(cheminDans("projets", "projet.json")).toBe("projets/projet.json");
  });

  it("L'OPTION DES ÉCRITURES D'UN PROJET demande au pont de ne pas recréer le dossier", () => {
    expect(SANS_CREER_DOSSIER).toEqual({ sansCreerDossier: true });
  });
});

describe("la cause d'un refus", () => {
  it("UN DOSSIER ABSENT SE DIT, avec son chemin, et c'est bien le dossier que l'on demande au pont", async () => {
    const { api, demandes } = pont("absent");
    expect(await causeDuRefus(api, "E:\\m\\projet\\projet.json", t)).toBe(
      "son dossier, « E:\\m\\projet », n'existe plus : il a été déplacé, renommé ou supprimé, ou son disque n'est plus branché. Attic ne le recrée pas");
    expect(demandes).toEqual(["E:\\m\\projet"]);
  });

  it("UN FICHIER À LA PLACE DU DOSSIER SE DIT AUSSI", async () => {
    expect(await causeDuRefus(pont("fichier").api, "C:/p/projet.json", t))
      .toBe("son dossier, « C:/p », n'en est plus un : un fichier porte maintenant ce nom");
  });

  it("SANS RIEN DE SÛR, RIEN N'EST DIT : un dossier présent, une réponse inconnue, un pont muet ou qui lève", async () => {
    for (const r of ["dossier", null, undefined, "autre", 3]) expect(await causeDuRefus(pont(r).api, "C:/p/x.json", t)).toBeNull();
    expect(await causeDuRefus(undefined, "C:/p/x.json", t)).toBeNull();
    expect(await causeDuRefus({}, "C:/p/x.json", t)).toBeNull();
    expect(await causeDuRefus({ natureDuChemin: async () => { throw new Error("pont"); } }, "C:/p/x.json", t)).toBeNull();
  });
});

describe("le message d'un refus", () => {
  it("LA VRAIE CAUSE QUAND C'EST LE DOSSIER, sans les trois causes générales", async () => {
    const m = await messageDuRefus(pont("absent").api, "C:/p/projet.json", AUTO, t);
    expect(m).toBe("La sauvegarde automatique n'a pas écrit « C:/p/projet.json » : son dossier, « C:/p », n'existe plus : il a été "
      + "déplacé, renommé ou supprimé, ou son disque n'est plus branché. Attic ne le recrée pas. Elle réessaiera toutes les 30 "
      + "secondes, et l'écrira dès que ce dossier sera de retour. Ctrl+S ouvrira le dialogue d'enregistrement pour choisir un autre emplacement.");
    expect(m).not.toContain("disque plein");
  });

  it("LE MESSAGE GÉNÉRAL SINON, tel qu'il était", async () => {
    expect(await messageDuRefus(pont("dossier").api, "C:/p/projet.json", AUTO, t))
      .toBe(traduire("persistance.sauvegardeAutoRefusee").replace("{chemin}", "C:/p/projet.json"));
  });

  it("UN CHEMIN QUI PORTE `$&` OU `$'` EST RECOPIÉ TEL QUEL", async () => {
    const chemin = "C:/a$&b/c$'d/projet.json";
    const m = await messageDuRefus(pont("absent").api, chemin, AUTO, t);
    expect(m).toContain(`« ${chemin} »`);
    expect(m).toContain("« C:/a$&b/c$'d »");
  });

  it("LES DEUX AUTRES REFUS, Ctrl+S et « Garder cette fenêtre », disent la même cause", async () => {
    const api = pont("fichier").api;
    expect(await messageDuRefus(api, "C:/p/projet.json", { general: "persistance.ecritureRefusee", sansDossier: "persistance.ecritureSansDossier" }, t))
      .toBe("Le projet n'a pas été enregistré dans « C:/p/projet.json » : son dossier, « C:/p », n'en est plus un : un fichier porte "
        + "maintenant ce nom. Le dialogue d'enregistrement a été fermé sans choisir d'autre emplacement.");
    expect(await messageDuRefus(api, "C:/p/projet.json", { general: "persistance.changeAilleurs.refuse", sansDossier: "persistance.changeAilleurs.sansDossier" }, t))
      .toBe("« C:/p/projet.json » n'a pas été remplacé : son dossier, « C:/p », n'en est plus un : un fichier porte maintenant ce nom. "
        + "« Enregistrer sous… » permet d'écrire ce projet ailleurs.");
  });

  it("EN ANGLAIS aussi", async () => {
    vi.stubGlobal("localStorage", { getItem: () => "en" });
    expect(await messageDuRefus(pont("absent").api, "C:/p/projet.json", AUTO, t))
      .toBe("The autosave did not write « C:/p/projet.json »: its folder, « C:/p », no longer exists: it was moved, renamed or "
        + "deleted, or its drive is no longer connected. Attic does not recreate it. It will retry every 30 seconds, and write it "
        + "as soon as that folder is back. Ctrl+S will open the save dialog to choose another location.");
  });
});

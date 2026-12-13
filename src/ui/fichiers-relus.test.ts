// ui/fichiers-relus.test.ts — Où un fichier garde son chemin, et ce qu'une ouverture dit de ceux qu'elle n'a pas retrouvés.
//
// CE QUE CES CAS GARDENT, décidé par Fabien le 2026-12-12. V3 : tout fichier qu'un nœud nomme sans le
// porter se dit à l'ouverture et à la reprise, et non plus la seule prise au micro. V1 : le chemin se
// pose là où la fiche le garde, et le Sampler personnalisé ne reçoit plus de réglage « Chemin » qu'il
// ne déclare pas. Sur l'ancien code, le relevé ne voyait que les prises : les cas de l'IR, du
// modèle, du patch, du PDF et de l'échantillon y sont rouges.
import { describe, expect, it } from "vitest";

import {
  FICHES_AU_CHEMIN, HERITAGES_DU_CHEMIN, NOMS_AU_REGLAGE, avecLeCheminHerite, cheminAPoser, cheminDuFichier, fichiersIntrouvables,
  rapportDeLaSeance,
} from "./fichiers-relus";
import { GENRES_DE_SAISIE } from "../core/saisies";
import { toutesLesFiches } from "../plugins/catalogue-pret";

const prise = () => new Blob([new Uint8Array(4)], { type: "audio/webm" });

describe("les fichiers qu'une ouverture n'a pas retrouvés", () => {
  it("UNE PRISE : un chemin sans sa prise est une perte ; une prise présente, ou pas de chemin, n'en est pas une", () => {
    expect(fichiersIntrouvables([
      { id: "r", data: { ficheId: "enregistreur-audio", enregistrementChemin: "D:/prises/a.webm" } },
      { id: "s", data: { ficheId: "enregistreur-audio", enregistrementChemin: "D:/prises/b.webm", enregistrementBlob: prise() } },
      { id: "t", data: { ficheId: "enregistreur-audio" } },
      { id: "u", data: { ficheId: "capture-systeme-audio", enregistrementChemin: "D:/prises/c.webm" } },
    ])).toEqual({ medias: ["r (enregistreur-audio) · D:/prises/a.webm", "u (capture-systeme-audio) · D:/prises/c.webm"], nomsSeuls: [] });
  });

  it("TOUT FICHIER NOMMÉ ET NON PORTÉ SE DIT, par son chemin, ou à part par son nom quand le projet n'a que lui (R2)", () => {
    expect(fichiersIntrouvables([
      { id: "rv", data: { ficheId: "reverbe-convolution", irNom: "salle.wav", irChemin: "D:/ir/salle.wav" } },
      { id: "cg", data: { ficheId: "classificateur-genre", modeleNom: "genre.onnx", modeleChemin: "D:/m/genre.onnx" } },
      { id: "pd", data: { ficheId: "pure-data", pureDataNom: "synth.pd" } },
      { id: "p", data: { ficheId: "entree-pdf", parametres: { Chemin: "D:/doc/partition.pdf" }, pdfNom: "partition.pdf" } },
      { id: "sm", data: { ficheId: "sampler-midi", audioNom: "piano.wav", audioChemin: "D:/s/piano.wav" } },
      { id: "c", data: { ficheId: "capture-midi", midiNom: "transcription.mid", midiChemin: "D:/t/prises/p.mid" } },
    ])).toEqual({
      medias: [
        "rv (reverbe-convolution) · D:/ir/salle.wav",
        "cg (classificateur-genre) · D:/m/genre.onnx",
        "p (entree-pdf) · D:/doc/partition.pdf",
        "sm (sampler-midi) · D:/s/piano.wav",
        "c (capture-midi) · D:/t/prises/p.mid",
      ],
      nomsSeuls: ["pd (pure-data) · synth.pd"],
    });
  });

  // H3, décidé par Fabien le 2026-12-13 : mesuré dans l'application, l'ouverture d'un tel projet ne
  // nommait pas son patch.
  it("UN PROJET PURE DATA D'AVANT SE DIT PAR SON RÉGLAGE « PATCH », et ni un Pure Data vierge, ni un « Patch » d'une autre fiche", () => {
    expect(fichiersIntrouvables([
      { id: "pd", data: { ficheId: "pure-data", parametres: { Patch: "synth.pd@1797120000000" } } },
      { id: "vierge", data: { ficheId: "pure-data", parametres: { Patch: "" } } },
      { id: "porte", data: { ficheId: "pure-data", parametres: { Patch: "a.pd@1" }, pureDataFichier: new File([], "a.pd") } },
      { id: "autre", data: { ficheId: "gain", parametres: { Patch: "Cuivres" } } },
    ])).toEqual({ medias: [], nomsSeuls: ["pd (pure-data) · synth.pd"] });
  });

  it("UN FICHIER PORTÉ N'EST PAS UNE PERTE, ni un réglage « Chemin » qui n'est pas celui d'un fichier", () => {
    expect(fichiersIntrouvables([
      { id: "rv", data: { ficheId: "reverbe-convolution", irNom: "salle.wav", irChemin: "D:/ir/salle.wav", irFichier: new File([], "salle.wav") } },
      { id: "e", data: { ficheId: "explorateur-musique", parametres: { Chemin: "D:/musique" } } },
      { id: "g", data: { ficheId: "gain", parametres: { Chemin: "D:/x" } } },
    ])).toEqual({ medias: [], nomsSeuls: [] });
  });

  it("LE RAPPORT DE LA SÉANCE REPRISE LES NOMME, et ne dit rien quand rien ne manque", () => {
    expect(rapportDeLaSeance([{ id: "t", data: { ficheId: "enregistreur-audio" } }])).toBe("");
    const rapport = rapportDeLaSeance([
      { id: "r", data: { ficheId: "enregistreur-audio", enregistrementChemin: "D:/prises/a.webm" } },
      { id: "rv", data: { ficheId: "reverbe-convolution", irNom: "salle.wav", irChemin: "D:/ir/salle.wav" } },
    ]);
    expect(rapport).toContain("r (enregistreur-audio) · D:/prises/a.webm");
    expect(rapport).toContain("rv (reverbe-convolution) · D:/ir/salle.wav");
    expect(rapport).toMatch(/^La séance précédente|^The previous session/);
    expect(rapport).toContain("2 ");
  });

  it("ET CEUX QUE LE PROJET NE CONNAÎT QUE PAR LEUR NOM SE DISENT À PART, sans demander de les replacer à un chemin (R2)", () => {
    const rapport = rapportDeLaSeance([
      { id: "rv", data: { ficheId: "reverbe-convolution", irNom: "salle.wav", irChemin: "D:/ir/salle.wav" } },
      { id: "r5", data: { ficheId: "reverbe-convolution", irNom: "cave.wav" } },
    ]);
    const lignes = rapport.split("\n");
    const i = lignes.indexOf("  • r5 (reverbe-convolution) · cave.wav");
    expect(i, "la ligne sans chemin est dans le rapport").toBeGreaterThan(0);
    expect(lignes, "et celle à son chemin aussi").toContain("  • rv (reverbe-convolution) · D:/ir/salle.wav");
    // Le titre de son groupe : la dernière ligne au-dessus d'elle qui n'est pas un élément.
    const titre = lignes.slice(0, i).reverse().find((l) => !l.startsWith("  ")) ?? "";
    expect(titre).toMatch(/ne garde que le nom|only knows by name/);
    expect(titre).not.toMatch(/Replacez|Put each file back/);
  });

  // H4, décidé par Fabien le 2026-12-13 : mesuré dans l'application, un outil qui avait perdu l'IR ou le
  // son de ses sous-nœuds échouait au lancement sans qu'aucun rapport ne paraisse.
  it("LES SOUS-NŒUDS D'UN OUTIL SE DISENT, par le nœud de l'outil puis le sous-nœud, à chaque niveau et une fois par chemin", () => {
    const outils: Record<string, { sousNoeuds: { id: string; data: Record<string, unknown> }[] }> = {
      "meta-salle": { sousNoeuds: [
        { id: "ea", data: { ficheId: "entree-audio", parametres: { Chemin: "D:/s/voix.wav" }, audioNom: "voix.wav" } },
        { id: "rv", data: { ficheId: "reverbe-convolution", irNom: "salle.wav", irChemin: "D:/ir/salle.wav" } },
        { id: "ok", data: { ficheId: "reverbe-convolution", irNom: "cave.wav", irChemin: "D:/ir/cave.wav", irFichier: new File([], "cave.wav") } },
      ] },
      "meta-double": { sousNoeuds: [
        { id: "in", data: { ficheId: "meta-salle" } },
        { id: "moi", data: { ficheId: "meta-double" } },
      ] },
    };
    expect(fichiersIntrouvables([
      { id: "noeud-1", data: { ficheId: "meta-salle" } },
      { id: "noeud-2", data: { ficheId: "meta-double" } },
      { id: "g", data: { ficheId: "gain" } },
    ], (id) => outils[id]).medias).toEqual([
      "noeud-1 › ea (entree-audio) · D:/s/voix.wav",
      "noeud-1 › rv (reverbe-convolution) · D:/ir/salle.wav",
      "noeud-2 › in › ea (entree-audio) · D:/s/voix.wav",
      "noeud-2 › in › rv (reverbe-convolution) · D:/ir/salle.wav",
    ]);
  });
});

describe("où le chemin d'un fichier choisi se pose", () => {
  it("DANS LE RÉGLAGE « CHEMIN » DES FICHES QUI EN ONT UN, et dans le champ du genre pour les autres", () => {
    expect(cheminAPoser({ ficheId: "entree-audio", parametres: { Gain: 1 } }, "audio", "D:/a.wav"))
      .toEqual({ parametres: { Gain: 1, Chemin: "D:/a.wav" } });
    expect(cheminAPoser({ ficheId: "sampler-personnalise", parametres: { Volume: 80 } }, "audio", "D:/a.wav"),
      "le Sampler personnalisé ne déclare pas de « Chemin » : il n'en reçoit plus").toEqual({ audioChemin: "D:/a.wav" });
    expect(cheminAPoser({ ficheId: "sampler-personnalise" }, "audio", ""), "sans chemin, en mode web, celui d'avant s'efface")
      .toEqual({ audioChemin: undefined });
  });

  it("ET SE RELIT DU MÊME ENDROIT", () => {
    expect(cheminDuFichier({ ficheId: "entree-pdf", parametres: { Chemin: "D:/p.pdf" } }, "pdf")).toBe("D:/p.pdf");
    expect(cheminDuFichier({ ficheId: "sampler-midi", audioChemin: "D:/s.wav", parametres: { Chemin: "D:/autre" } }, "audio")).toBe("D:/s.wav");
    expect(cheminDuFichier({ ficheId: "gain", parametres: { Chemin: "D:/x" } }, "audio")).toBe("");
  });

  it("UN PROJET ANCIEN : le « Chemin » non déclaré passe dans le champ du genre, et seulement là où il faut", () => {
    const ancien = { id: "sp", data: { ficheId: "sampler-personnalise", parametres: { Volume: 80, Chemin: "D:/s.wav" }, audioNom: "s.wav" } };
    expect(avecLeCheminHerite(ancien).data).toEqual({ ficheId: "sampler-personnalise", parametres: { Volume: 80 }, audioNom: "s.wav", audioChemin: "D:/s.wav" });
    const recent = { id: "sp", data: { ficheId: "sampler-personnalise", parametres: { Chemin: "D:/vieux.wav" }, audioChemin: "D:/s.wav" } };
    expect(avecLeCheminHerite(recent), "un chemin déjà à sa place n'est pas écrasé").toBe(recent);
    const entree = { id: "a", data: { ficheId: "entree-audio", parametres: { Chemin: "D:/a.wav" } } };
    expect(avecLeCheminHerite(entree)).toBe(entree);
  });
});

describe("la table des fiches au chemin suit le catalogue", () => {
  /** Les fiches dont un réglage « Chemin » caché est un chemin de fichier, posé par leur bouton. */
  const cheminsCaches = toutesLesFiches.filter((f) =>
    f.parametres.some((p: any) => p.nom === "Chemin" && p.hidden && (p.type ?? "texte") === "texte"));

  it("TOUTE FICHE À « CHEMIN » CACHÉ EST DANS LA TABLE, et la table ne nomme que des fiches qui existent", () => {
    // Une fiche à fichier ajoutée sans entrer ici verrait son chemin écrit sous le champ du genre, et
    // l'ouverture ne le relirait pas de son réglage : le relevé la dirait perdue à chaque fois.
    expect(cheminsCaches.map((f) => f.id).sort()).toEqual(Object.keys(FICHES_AU_CHEMIN).sort());
  });

  it("UNE FICHE QUI HÉRITE D'UN « CHEMIN » NE LE DÉCLARE PAS, sans quoi la migration lui volerait son réglage", () => {
    for (const id of Object.keys(HERITAGES_DU_CHEMIN)) {
      const f = toutesLesFiches.find((x) => x.id === id);
      expect(f, id).toBeDefined();
      expect(f!.parametres.some((p: any) => p.nom === "Chemin"), id).toBe(false);
    }
  });

  it("CHAQUE RÉGLAGE QUI NOMMAIT UN FICHIER EST DÉCLARÉ PAR SA FICHE, d'un genre qui garde un fichier", () => {
    for (const [id, { genre, reglage }] of Object.entries(NOMS_AU_REGLAGE)) {
      const f = toutesLesFiches.find((x) => x.id === id);
      expect(f, id).toBeDefined();
      expect(f!.parametres.map((p: any) => p.nom), `${id} déclare « ${reglage} »`).toContain(reglage);
      expect(GENRES_DE_SAISIE[genre]?.fichier, `${genre} garde un fichier`).toBeTruthy();
    }
  });
});

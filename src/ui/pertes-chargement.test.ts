// ui/pertes-chargement.test.ts — Un rapport de chargement qui ne se trompe pas.
//
// ═══ POURQUOI CES CAS ═══
//
// UN FAUX RAPPORT EST PIRE QUE PAS DE RAPPORT. Trois sortes de nœuds n'ont légitimement pas de fiche
// au registre — une note, un cadre, une bulle repliée —, un méta porté par le fichier lui-même
// vient d'être enregistré, et un réglage retiré de sa fiche peut être encore lu par l'exécuteur.
// Cinq exemptions, donc cinq occasions d'annoncer une perte qui n'a pas eu lieu, et d'envoyer
// chercher une panne qui n'existe pas.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import {
  pertesDesNoeuds, traduireNomsHerites, type FicheMinimale, type NoeudCharge,
} from "./pertes-chargement";
import { toutesLesFiches } from "../plugins/catalogue-pret";

const FICHES: Record<string, FicheMinimale> = {
  "reponse-filtre": { parametres: [{ nom: "Type" }, { nom: "Fréquence de coupure" }, { nom: "Résonance" }] },
  "oscillateur": { parametres: [{ nom: "Forme" }, { nom: "Fréquence" }] },
};
const trouver = (id: string) => FICHES[id];

const noeud = (id: string, ficheId: string, parametres?: Record<string, unknown>): NoeudCharge =>
  ({ id, data: { ficheId, parametres } });

describe("les pertes d'un chargement", () => {
  it("UN RÉGLAGE QUE LA FICHE NE DÉCLARE PLUS EST SIGNALÉ, c'est une valeur que personne ne lit", () => {
    const p = pertesDesNoeuds(
      [noeud("n-1", "reponse-filtre", { Type: "Passe-bas", Fréquence: 600, Q: 4 })],
      trouver, new Set(),
    );
    expect(p.reglages).toEqual(["n-1 (reponse-filtre) · Fréquence", "n-1 (reponse-filtre) · Q"]);
    expect(p.fiches).toEqual([]);
  });

  it("et un réglage déclaré ne l'est pas, même avec une valeur inattendue", () => {
    const p = pertesDesNoeuds(
      [noeud("n-1", "reponse-filtre", { Type: "n'importe quoi", "Fréquence de coupure": -5 })],
      trouver, new Set(),
    );
    expect(p.reglages, "ce rapport parle des CLÉS, et jamais des valeurs").toEqual([]);
  });

  it("UNE FICHE INTROUVABLE EST SIGNALÉE, ses câbles étant retirés derrière elle", () => {
    const p = pertesDesNoeuds([noeud("n-1", "composant-parti", { X: 1 })], trouver, new Set());
    expect(p.fiches).toEqual(["n-1 (composant-parti)"]);
    expect(p.reglages, "on ne compte pas les réglages d'une fiche absente : tout est perdu, non un peu")
      .toEqual([]);
  });

  it("MAIS UN MÉTA PORTÉ PAR LE FICHIER N'EST PAS UNE PERTE : il vient d'être enregistré", () => {
    const p = pertesDesNoeuds(
      [noeud("n-1", "meta-a-moi")], trouver, new Set(["meta-a-moi"]),
    );
    expect(p.fiches).toEqual([]);
  });

  it("ET NI NOTE, NI CADRE, NI BULLE REPLIÉE : aucun des trois n'a de fiche au registre", () => {
    const p = pertesDesNoeuds([
      noeud("c-1", "comment", { Texte: "une note" }),
      noeud("f-1", "frame"),
      noeud("b-1", "bulle::abc", { quoi: 1 }),
    ], trouver, new Set());
    expect(p.fiches).toEqual([]);
    expect(p.reglages, "leurs champs ne sont pas des réglages de fiche").toEqual([]);
  });

  it("un nœud sans fiche du tout est ignoré plutôt que compté", () => {
    const p = pertesDesNoeuds([{ id: "n-1" }, { id: "n-2", data: {} }], trouver, new Set());
    expect(p.fiches).toEqual([]);
    expect(p.reglages).toEqual([]);
  });

  // ═══ LA TRADUCTION DES NOMS D'AVANT ═══
  //
  // Un projet enregistre ses réglages par LIBELLÉ : renommer un réglage rendait injoignable la
  // valeur d'un fichier déjà écrit, qui retombait en silence sur le défaut. Le rapport le signalait
  // depuis le 2026-10-25 ; `nomsHerites` le RÉCUPÈRE.
  describe("un réglage renommé", () => {
    const AVEC_HERITAGE: Record<string, FicheMinimale> = {
      "reponse-filtre": {
        parametres: [
          { nom: "Type" },
          { nom: "Fréquence de coupure", nomsHerites: ["Fréquence", "Coupure"] },
          { nom: "Résonance", nomsHerites: ["Q"] },
        ],
      },
      // DEUX RÉGLAGES QUI REVENDIQUENT LE MÊME ANCIEN NOM : le premier déclarant l'emporte, pour
      // que le résultat ne dépende pas de l'ordre d'itération d'un objet.
      "deux-pretendants": {
        parametres: [{ nom: "A", nomsHerites: ["Vieux"] }, { nom: "B", nomsHerites: ["Vieux"] }],
      },
      // UN NOM HÉRITÉ QUI EST AUSSI UN NOM VIVANT : il volerait la valeur du réglage en service.
      // Un garde du catalogue le refuse ; ici l'on vérifie que le chargement n'en pâtit pas.
      "heritage-fautif": {
        parametres: [{ nom: "Gain" }, { nom: "Niveau", nomsHerites: ["Gain"] }],
      },
    };
    const avec = (id: string) => AVEC_HERITAGE[id];

    it("RETROUVE SA VALEUR SOUS SON NOM D'AUJOURD'HUI, au lieu de retomber sur le défaut", () => {
      const n = noeud("n-1", "reponse-filtre", { Type: "Passe-bas", Fréquence: 600, Q: 4 });
      expect(traduireNomsHerites([n], avec), "deux réglages traduits").toBe(2);
      expect(n.data!.parametres).toEqual({ Type: "Passe-bas", "Fréquence de coupure": 600, Résonance: 4 });
    });

    it("ET LE RAPPORT NE L'ANNONCE PLUS PERDU, ce qui est tout l'objet de l'ordre des deux", () => {
      const n = noeud("n-1", "reponse-filtre", { Type: "Passe-bas", Fréquence: 600, Q: 4 });
      traduireNomsHerites([n], avec);
      expect(pertesDesNoeuds([n], avec, new Set()).reglages).toEqual([]);
    });

    it("mais un nom qui n'est déclaré nulle part reste une perte", () => {
      const n = noeud("n-1", "reponse-filtre", { Inconnu: 1 });
      expect(traduireNomsHerites([n], avec)).toBe(0);
      expect(pertesDesNoeuds([n], avec, new Set()).reglages).toEqual(["n-1 (reponse-filtre) · Inconnu"]);
    });

    it("UN NOM VIVANT NE SE FAIT PAS VOLER : la valeur la plus récente l'emporte", () => {
      // Le fichier porte les deux. Écraser le nom d'aujourd'hui par la valeur d'hier ferait
      // RECULER le réglage — un défaut muet, et le pire des deux.
      const n = noeud("n-1", "reponse-filtre", { "Fréquence de coupure": 800, Fréquence: 600 });
      expect(traduireNomsHerites([n], avec), "rien n'est traduit, l'actuel existe déjà").toBe(0);
      expect(n.data!.parametres).toEqual({ "Fréquence de coupure": 800 });
    });

    it("et deux prétendants au même ancien nom se départagent par l'ordre de déclaration", () => {
      const n = noeud("n-1", "deux-pretendants", { Vieux: 7 });
      traduireNomsHerites([n], avec);
      expect(n.data!.parametres).toEqual({ A: 7 });
    });

    it("UN HÉRITAGE QUI RÉCLAME UN NOM EN SERVICE EST IGNORÉ, et le réglage vivant garde sa valeur", () => {
      const n = noeud("n-1", "heritage-fautif", { Gain: 3 });
      expect(traduireNomsHerites([n], avec)).toBe(0);
      expect(n.data!.parametres, "« Gain » est vivant : il ne part pas chez « Niveau »").toEqual({ Gain: 3 });
    });

    it("UNE VALEUR HÉRITÉE D'UNE FICHE FUSIONNÉE EST POSÉE si le fichier ne l'a pas, jamais par-dessus sa valeur", () => {
      const def: FicheMinimale = {
        parametres: [{ nom: "Mode" }, { nom: "Durée" }],
        reglagesHerites: { "ancienne-fiche": { Mode: 1 } },
      };
      const fusion: Record<string, FicheMinimale> = { "ancienne-fiche": def, "nouvelle-fiche": def };
      const ancien = noeud("n-1", "ancienne-fiche", { Durée: 9 });
      expect(traduireNomsHerites([ancien], (id) => fusion[id])).toBe(1);
      expect(ancien.data!.parametres).toEqual({ Durée: 9, Mode: 1 });
      const choisi = noeud("n-2", "ancienne-fiche", { Durée: 9, Mode: 0 });
      expect(traduireNomsHerites([choisi], (id) => fusion[id])).toBe(0);
      expect(choisi.data!.parametres, "la valeur du fichier l'emporte").toEqual({ Durée: 9, Mode: 0 });
    });

    it("et une note, un cadre ou une bulle n'ont rien à traduire", () => {
      const n = noeud("n-1", "comment", { Vieux: 1 });
      expect(traduireNomsHerites([n], avec)).toBe(0);
    });
  });

  // ═══ LE PARTAGE D'UN ANCIEN RÉGLAGE ═══
  //
  // Un ancien réglage remplacé par plusieurs se partage entre eux, chacun recevant sa part. C'est le
  // « Fondu » unique du masque de zones, devenu deux fondus d'une moitié chacun ; le cas réel est
  // éprouvé, par le chemin du moteur, dans `plugins/montage.test.ts`.
  describe("un réglage scindé", () => {
    const SCINDEES: Record<string, FicheMinimale> = {
      "masque": {
        parametres: [{ nom: "Entrée" }, { nom: "Sortie" }],
        reglagesScindes: [{ ancien: "Fondu", vers: { Entrée: 0.5, Sortie: 0.5 } }],
      },
      // DEUX FAUTES DE DÉCLARATION, qu'un garde du catalogue refuse : l'ancien nom est vivant, et une
      // destination n'est pas un réglage. Le chargement n'en pâtit pas.
      "scission-fautive": {
        parametres: [{ nom: "Gain" }, { nom: "Niveau" }],
        reglagesScindes: [{ ancien: "Gain", vers: { Niveau: 2 } }, { ancien: "Vieux", vers: { Niveau: 3, Absent: 3 } }],
      },
    };
    const avec = (id: string) => SCINDEES[id];

    it("CHAQUE RÉGLAGE D'AUJOURD'HUI REÇOIT SA PART, et l'ancienne clé disparaît du rapport", () => {
      const n = noeud("n-1", "masque", { Fondu: 40 });
      expect(traduireNomsHerites([n], avec), "deux valeurs écrites").toBe(2);
      expect(n.data!.parametres).toEqual({ Entrée: 20, Sortie: 20 });
      expect(pertesDesNoeuds([n], avec, new Set()).reglages).toEqual([]);
    });

    it("UN RÉGLAGE QUE LE FICHIER PORTE DÉJÀ GARDE SA VALEUR, et seul l'autre côté reçoit sa part", () => {
      const n = noeud("n-1", "masque", { Fondu: 40, Entrée: 5 });
      expect(traduireNomsHerites([n], avec)).toBe(1);
      expect(n.data!.parametres).toEqual({ Entrée: 5, Sortie: 20 });
    });

    it("UNE VALEUR QUI N'EST PAS UN NOMBRE RESTE EN PLACE, et le rapport la dit perdue", () => {
      const n = noeud("n-1", "masque", { Fondu: "long" });
      expect(traduireNomsHerites([n], avec)).toBe(0);
      expect(n.data!.parametres).toEqual({ Fondu: "long" });
      expect(pertesDesNoeuds([n], avec, new Set()).reglages).toEqual(["n-1 (masque) · Fondu"]);
    });

    it("et un nombre écrit en texte, dans un fichier fait à la main, se partage comme un nombre", () => {
      const n = noeud("n-1", "masque", { Fondu: "30" });
      traduireNomsHerites([n], avec);
      expect(n.data!.parametres).toEqual({ Entrée: 15, Sortie: 15 });
    });

    it("UN ANCIEN NOM VIVANT N'EST PAS PARTAGÉ, et une destination qui n'est pas un réglage ne reçoit rien", () => {
      const n = noeud("n-1", "scission-fautive", { Gain: 3, Vieux: 1 });
      expect(traduireNomsHerites([n], avec)).toBe(1);
      expect(n.data!.parametres).toEqual({ Gain: 3, Niveau: 3 });
    });
  });

  // ═══ UN RÉGLAGE QUI A CHANGÉ D'UNITÉ EN CHANGEANT DE NOM ═══
  //
  // Le fichier n'enregistre que le nombre. Des secondes devenues des millisecondes se déclarent par
  // `facteurHerite: 1000`, et la valeur arrive multipliée sous le nom d'aujourd'hui.
  describe("un réglage renommé qui a changé d'unité", () => {
    const CONVERTIS: Record<string, FicheMinimale> = {
      "silence-ms": {
        parametres: [
          { nom: "Silence avant", nomsHerites: ["Avant"], facteurHerite: 1000 },
          { nom: "Silence après", nomsHerites: ["Après"], facteurHerite: 1000 },
        ],
      },
    };
    const avec = (id: string) => CONVERTIS[id];

    it("ARRIVE MULTIPLIÉE PAR SON FACTEUR : une seconde enregistrée devient mille millisecondes", () => {
      const n = noeud("n-1", "silence-ms", { Avant: 1, Après: 2.5 });
      expect(traduireNomsHerites([n], avec)).toBe(2);
      expect(n.data!.parametres).toEqual({ "Silence avant": 1000, "Silence après": 2500 });
      expect(pertesDesNoeuds([n], avec, new Set()).reglages, "rien n'est perdu").toEqual([]);
    });

    it("SANS LE BRUIT DE LA VIRGULE FLOTTANTE : 1,1 s se relit 1100 ms, et non 1100,0000000000002", () => {
      const n = noeud("n-1", "silence-ms", { Avant: 1.1, Après: 0.3 });
      traduireNomsHerites([n], avec);
      expect(n.data!.parametres).toEqual({ "Silence avant": 1100, "Silence après": 300 });
    });

    it("UNE VALEUR DÉJÀ SOUS LE NOM D'AUJOURD'HUI EST DANS L'UNITÉ D'AUJOURD'HUI, et ne se touche pas", () => {
      const n = noeud("n-1", "silence-ms", { "Silence avant": 250, Avant: 4 });
      traduireNomsHerites([n], avec);
      expect(n.data!.parametres).toEqual({ "Silence avant": 250 });
    });

    it("et une valeur qui n'est pas un nombre passe telle quelle, sans devenir NaN", () => {
      const n = noeud("n-1", "silence-ms", { Avant: "2" });
      traduireNomsHerites([n], avec);
      expect(n.data!.parametres).toEqual({ "Silence avant": "2" });
    });
  });

  // ═══ UN RÉGLAGE RETIRÉ QUE L'EXÉCUTEUR LIT ENCORE ═══
  //
  // La fiche ne le déclare plus et ne le montre pas, mais elle le nomme dans `anciensReglages` :
  // un projet enregistré avant le remplacement le porte, et l'exécuteur s'en sert. Le dire perdu
  // enverrait chercher une valeur qui agit. Mesuré sur la vraie fiche, et non sur une fiche du cas.
  describe("un ancien réglage encore lu", () => {
    const groove = toutesLesFiches.find((f) => f.id === "boite-groove")!;
    const avec = (id: string) => (id === groove.id ? groove : undefined);

    it("« INSTRUMENT » DE LA BOÎTE À GROOVE N'EST PAS UNE PERTE : l'exécuteur le lit en repli des trois cases", () => {
      expect(groove.anciensReglages, "la fiche déclare le réglage remplacé").toContain("Instrument");
      const n = noeud("n-1", "boite-groove", { Instrument: 24, "Instrument basse": 33 });
      expect(pertesDesNoeuds([n], avec, new Set()).reglages).toEqual([]);
    });

    it("mais sur la même fiche, une clé ni déclarée ni ancienne reste une perte", () => {
      const n = noeud("n-1", "boite-groove", { Instrument: 24, Inconnu: 1 });
      expect(pertesDesNoeuds([n], avec, new Set()).reglages).toEqual(["n-1 (boite-groove) · Inconnu"]);
    });
  });

  it("et un graphe sain ne dit rien du tout", () => {
    const p = pertesDesNoeuds([
      noeud("n-1", "oscillateur", { Forme: "Sinus", Fréquence: 440 }),
      noeud("n-2", "reponse-filtre", { Type: "Passe-bas", "Fréquence de coupure": 600, Résonance: 4 }),
    ], trouver, new Set());
    expect(p.fiches).toEqual([]);
    expect(p.reglages).toEqual([]);
  });
});

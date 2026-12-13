// ui/fichier-change-ailleurs.test.ts — L'empreinte du disque, et ce qu'on en conclut (D20-A).
//
// CE QUI PEUT SE TROMPER ICI EST DANS LES DEUX SENS. Une empreinte qui ne voit pas un changement
// laisse écraser le travail d'un autre ; une relecture qui en voit un à tort arrête la sauvegarde
// automatique d'un projet que personne d'autre n'a touché. Le fil entre la relecture et l'écriture
// est éprouvé dans `hooks/usePersistance-change-ailleurs.test.ts`.
import { describe, expect, it } from "vitest";
import { changeSurLeDisque, empreinteDeLEnCours, empreinteTexte } from "./fichier-change-ailleurs";

const pont = (disque: unknown) => ({ lireTexte: async () => disque });

describe("l'empreinte d'un texte", () => {
  it("EST LA MÊME POUR LE MÊME TEXTE, et change avec un seul caractère", () => {
    const projet = JSON.stringify({ nodes: [{ id: "a", position: { x: 60, y: 300 } }] });
    expect(empreinteTexte(projet)).toBe(empreinteTexte(`${projet}`));
    expect(empreinteTexte(projet)).not.toBe(empreinteTexte(projet.replace("300", "301")));
    // UN ÉCHANGE DE DEUX CARACTÈRES garde la longueur : c'est le hachage qui le voit.
    expect(empreinteTexte("ab")).not.toBe(empreinteTexte("ba"));
  });

  it("DISTINGUE UN TEXTE VIDE, et ne lève sur aucun caractère", () => {
    expect(empreinteTexte("")).toMatch(/^0:/);
    expect(empreinteTexte("\uFEFF{}")).not.toBe(empreinteTexte("{}"));
    expect(() => empreinteTexte("« é » 😀")).not.toThrow();
  });
});

describe("le disque a-t-il changé ?", () => {
  const connu = "{\"nodes\":[]}";

  it("NON, QUAND IL PORTE CE QUE LA FENÊTRE CONNAÎT", async () => {
    expect(await changeSurLeDisque(pont(connu), "C:/p/projet.json", empreinteTexte(connu))).toBe(false);
  });

  it("OUI, QUAND UN AUTRE L'A ÉCRIT", async () => {
    expect(await changeSurLeDisque(pont("{\"nodes\":[1]}"), "C:/p/projet.json", empreinteTexte(connu))).toBe(true);
  });

  it("NON, QUAND ON NE PEUT PAS LE SAVOIR : l'écriture se fait alors comme avant", async () => {
    const e = empreinteTexte(connu);
    expect(await changeSurLeDisque(pont("autre"), "C:/p/projet.json", null), "sans empreinte connue").toBe(false);
    expect(await changeSurLeDisque(pont("autre"), null, e), "sans fichier courant").toBe(false);
    expect(await changeSurLeDisque({}, "C:/p/projet.json", e), "sans pont qui lise").toBe(false);
    expect(await changeSurLeDisque(undefined, "C:/p/projet.json", e), "sans pont").toBe(false);
    expect(await changeSurLeDisque(pont(null), "C:/p/projet.json", e), "fichier absent : rien à écraser").toBe(false);
    const leve = { lireTexte: async () => { throw new Error("EACCES"); } };
    expect(await changeSurLeDisque(leve, "C:/p/projet.json", e), "lecture qui lève").toBe(false);
  });
});

describe("l'empreinte que l'en-cours garde de son fichier", () => {
  it("SE RELIT QUAND L'EN-COURS REPREND UN FICHIER", () => {
    expect(empreinteDeLEnCours(JSON.stringify({ nodes: [], empreinteDisque: "12:abc" }), "C:/p/projet.json")).toBe("12:abc");
  });

  it("MANQUE SANS FICHIER, SANS EMPREINTE, OU SUR UN EN-COURS ILLISIBLE", () => {
    expect(empreinteDeLEnCours(JSON.stringify({ empreinteDisque: "12:abc" }), null)).toBeNull();
    expect(empreinteDeLEnCours(JSON.stringify({ nodes: [] }), "C:/p/projet.json")).toBeNull();
    expect(empreinteDeLEnCours("{pas du json", "C:/p/projet.json")).toBeNull();
    expect(empreinteDeLEnCours(null, "C:/p/projet.json")).toBeNull();
  });
});

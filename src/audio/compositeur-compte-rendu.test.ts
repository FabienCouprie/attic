// audio/compositeur-compte-rendu.test.ts — La Lecture se relit comme une grille, et redonne ce que la
// phrase avait posé ; le message compte juste, dans les deux langues ; la demande au moteur garde le
// graphe bâti, et sa signature ne dépend que de lui.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { lireGrille } from "./compositeur-grille";
import { grilleParDefaut } from "./compositeur-grille-defaut";
import { lirePhrase } from "./compositeur-lecture";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { A_DROITE_DU_DEMANDEUR, versDemande } from "./compositeur-ecriture";
import { ecrireLecture, messageDeLecture } from "./compositeur-compte-rendu";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };
const GRILLE = lireGrille(grilleParDefaut("fr"));
const lire = (phrase: string) => {
  const lecture = lirePhrase(phrase, GRILLE);
  return { lecture, g: batirGraphe(lecture, CATALOGUE, phrase) };
};
const VALSE = "une valse lente et sombre en sol mineur, la mélodie au violon entre tard";

/**
 * La Lecture recopiée dans une grille : une grille déclare ses rôles, et la Lecture n'en déclare que ceux
 * que la phrase nomme. Les autres se déclarent ici sous des mots qu'aucune phrase ne porte.
 */
const dansUneGrille = (lecture: string) => `[voix]\n${GRILLE.roles.map((r) => `__${r}__ => voix=${r}`).join("\n")}\n${lecture}`;

describe("la Lecture", () => {
  for (const phrase of [VALSE, "un rock rapide, la batterie forte, la basse électrique", "a slow waltz in d minor, the melody on the flute comes in late"]) {
    it(`« ${phrase} » : ses mots lus, recopiés dans une grille, posent les mêmes réglages`, () => {
      const { lecture, g } = lire(phrase);
      const relue = lireGrille(dansUneGrille(ecrireLecture(lecture, g, "fr")));
      // LES MOTS DE LIAISON ET LES MOTS VIDES ne posent rien et ne sont pas dans la Lecture : relue par
      // elle, la phrase les ignore. Seuls les mots lus se comparent.
      expect(lirePhrase(phrase, relue).reconnus.map((r) => [r.mots, r.affectations]))
        .toEqual(lecture.reconnus.map((r) => [r.mots, r.affectations]));
    });
  }

  it("UNE VALEUR SUR PLUSIEURS LIGNES PASSE PAR UN BLOC, cité par @nom, et se relit à l'identique", () => {
    const { lecture, g } = lire(VALSE);
    const texte = ecrireLecture(lecture, g, "fr");
    const sombre = lecture.reconnus.find((r) => r.mots === "sombre")!;
    const accords = sombre.affectations.find((a) => a.reglage === "Motifs d'accords")!;
    expect(accords.valeur).toContain("\n");
    const k = /^sombre => .*harmonie\.Motifs d'accords=@lecture-(\d+)/m.exec(texte)?.[1];
    expect(k).toBeDefined();
    expect(texte).toContain(`[bloc lecture-${k}]\n${accords.valeur}`);
    expect(lirePhrase("sombre", lireGrille(dansUneGrille(texte))).affectations.find((a) => a.reglage === "Motifs d'accords")?.valeur)
      .toBe(accords.valeur);
  });

  it("dit ce qui s'est déduit, et seulement cela, en commentaire", () => {
    const { lecture, g } = lire("une valse avec les claves");
    const texte = ecrireLecture(lecture, g, "fr");
    expect(texte).toMatch(/^# matrice\.Voix =\n# {3}nappe /m);
    expect(texte).toMatch(/^# claves\.euclide\.Tempo = 150$/m);
    expect(g.deduits.some((d) => d.cle === "harmonie" && d.reglage === "Tempo")).toBe(false);
    // UN RÉGLAGE ÉCRIT PUIS RETOUCHÉ est dit aussi : la matrice de sept voix bornée à deux.
    const deux = lire("seulement la basse et la mélodie").g;
    expect(deux.deduits).toContainEqual({ cle: "matrice", reglage: "Voix actives max", valeur: 2 });
  });

  it("dit les remplacements, les replis, les ignorés et le tableau des voix", () => {
    const { lecture, g } = lire(`${VALSE}, zorglub`);
    const texte = ecrireLecture(lecture, g, "fr");
    expect(texte).toContain("# « lente » remplace « valse » : harmonie.Tempo 150 → 72");
    expect(texte).toMatch(/^# zorglub$/m);
    expect(texte).toMatch(/^# rôle +genre +nœud +instrument +transposition$/m);
    expect(texte).toMatch(/^# melodie +melodie +melodie-harmonie +40 +-2$/m);
    expect(texte).toMatch(/^# batterie +batterie +batterie-motifs +— +—$/m);
  });

  it("en anglais, les titres sont anglais et les mots lus restent recopiables", () => {
    const { lecture, g } = lire(VALSE);
    const texte = ecrireLecture(lecture, g, "en");
    expect(texte).toContain("# ─── Words read ───");
    expect(texte).toContain("# ─── Derived settings ───");
    expect(texte).not.toMatch(/Mots lus|Réglages déduits|remplace|ignorés|Écarts/);
    expect(() => lireGrille(dansUneGrille(texte))).not.toThrow();
  });
});

describe("le message", () => {
  it("compte les mots lus, les ignorés, les remplacements, les nœuds et les câbles", () => {
    const { lecture, g } = lire(`${VALSE}, zorglub`);
    const r = lecture.remplacements.length;
    expect(messageDeLecture(lecture, g, "fr")).toBe(
      `${lecture.reconnus.length} mots lus · 1 ignoré (zorglub) · ${r} remplacés · ${g.noeuds.length} nœuds, ${g.aretes.length} câbles demandés`);
    expect(messageDeLecture(lecture, g, "en")).toBe(
      `${lecture.reconnus.length} words read · 1 ignored (zorglub) · ${r} replaced · ${g.noeuds.length} nodes, ${g.aretes.length} cables requested`);
  });

  it("tait ce qui vaut zéro, et dit les écarts", () => {
    const sans = lire("une valse");
    expect(messageDeLecture(sans.lecture, sans.g, "fr")).toMatch(/^1 mot lu · \d+ nœuds, \d+ câbles demandés$/);
    const g = { ...sans.g, ecarts: [{ fr: "x", en: "x" }, { fr: "y", en: "y" }] };
    expect(messageDeLecture(sans.lecture, g, "fr")).toContain(" · 2 écarts · ");
    expect(messageDeLecture(sans.lecture, g, "en")).toContain(" · 2 deviations · ");
  });
});

describe("la demande au moteur", () => {
  it("garde chaque nœud, ses réglages, ses ports et sa place, comptée depuis le demandeur", () => {
    const { g } = lire(VALSE);
    const d = versDemande(g);
    expect(d.nodes).toHaveLength(g.noeuds.length);
    expect(d.edges).toHaveLength(g.aretes.length);
    g.noeuds.forEach((n, i) => {
      expect(d.nodes[i]).toMatchObject({ ficheId: n.ficheId, parametres: n.parametres,
        position: { x: n.position.x + A_DROITE_DU_DEMANDEUR.x, y: n.position.y + A_DROITE_DU_DEMANDEUR.y } });
    });
    g.aretes.forEach((a, i) => {
      const e = d.edges[i];
      expect([g.noeuds[e.source].cle, e.sortie, g.noeuds[e.target].cle, e.entree]).toEqual([a.de, a.sortie, a.vers, a.entree]);
    });
    expect(d.nodes[0]).toMatchObject({ ficheId: "comment", nom: expect.stringContaining(VALSE) });
  });

  it("LA SIGNATURE NE DÉPEND QUE DU GRAPHE : la même phrase la redonne, une autre en donne une autre", () => {
    const s = (p: string) => versDemande(lire(p).g).signature;
    expect(s(VALSE)).toMatch(/^grille-[0-9a-f]{8}$/);
    expect(s(VALSE)).toBe(s(VALSE));
    expect(s(VALSE)).not.toBe(s(`${VALSE}, graine 2`));
    expect(s("une valse")).not.toBe(s("une marche"));
  });
});

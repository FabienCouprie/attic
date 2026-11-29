// audio/compositeur-grille-defaut.test.ts — La grille par défaut se lit dans les deux langues, et chaque
// réglage qu'elle nomme existe dans la fiche de sa cible.

import { describe, expect, it } from "vitest";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { lireGrille, plierCle } from "./compositeur-grille";
import { grilleParDefaut } from "./compositeur-grille-defaut";
import { CONTRAINTES, PSEUDO_ROLE, SORTES, ficheDeCible } from "./compositeur-roles";

const fiches = new Map((toutesLesFiches as { id: string; parametres: { nom: string; nomEn?: string }[] }[]).map((f) => [f.id, f]));
const reglages = (ficheId: string) => new Set((fiches.get(ficheId)?.parametres ?? []).map((p) => plierCle(p.nom)));

describe("la grille par défaut", () => {
  const fr = lireGrille(grilleParDefaut("fr"));
  const en = lireGrille(grilleParDefaut("en"));

  it("se lit sans faute en français et en anglais, aux titres de section près", () => {
    expect(en.entrees.map((e) => [e.motifs, e.affectations])).toEqual(fr.entrees.map((e) => [e.motifs, e.affectations]));
    expect(en.toujours.map(({ ligne: _l, ...a }) => a)).toEqual(fr.toujours.map(({ ligne: _l, ...a }) => a));
    expect(fr.entrees.length).toBeGreaterThan(100);
  });

  it("donne à chaque rôle déclaré une sorte connue", () => {
    const genres = new Map(fr.toujours.filter((a) => plierCle(a.reglage) === "genre").map((a) => [a.cible!, plierCle(a.valeur)]));
    expect([...genres.keys()].sort()).toEqual([...fr.roles].sort());
    for (const [role, genre] of genres) expect(SORTES[genre], role).toBeDefined();
  });

  it("ne nomme que des réglages qui existent dans la fiche de leur cible", () => {
    const genres = new Map(fr.toujours.filter((a) => plierCle(a.reglage) === "genre").map((a) => [a.cible!, plierCle(a.valeur)]));
    const principales = [...new Set([...genres.values()].map((g) => SORTES[g].noeuds[0].ficheId))];
    const fautes: string[] = [];
    const affectations = [...fr.toujours, ...fr.entrees.flatMap((e) => e.affectations.map((a) => ({ ...a, ligne: e.ligne })))];
    for (const a of affectations) {
      if (a.cible === null) continue;
      const pli = plierCle(a.reglage);
      const [tete, ...reste] = a.cible.split(".");
      const surRole = tete === "{voix}" || genres.has(tete);
      if (surRole && reste.length === 0 && (PSEUDO_ROLE.has(pli) || pli in CONTRAINTES)) continue;
      if (surRole && reste.length > 0 && pli === "present") continue;
      if (tete === "{voix}") {
        // {VOIX} VISE N'IMPORTE QUELLE VOIX : le réglage doit exister sur l'une au moins.
        if (!principales.some((f) => reglages(f).has(pli))) fautes.push(`ligne ${a.ligne} : ${a.cible}.${a.reglage}`);
        continue;
      }
      const fiche = ficheDeCible(a.cible, (r) => genres.get(r));
      if (!fiche || !reglages(fiche).has(pli)) fautes.push(`ligne ${a.ligne} : ${a.cible}.${a.reglage} (${fiche ?? "aucune fiche"})`);
    }
    expect(fautes).toEqual([]);
  });
});

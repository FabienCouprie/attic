// electron/reprise-des-fenetres.test.ts — Ce que la fermeture d'une fenêtre veut dire, et la relance qui
// rouvre chaque fenêtre (D59-A, D60-A), côté processus principal.
//
// MESURÉ LE 2026-12-14, deux fenêtres ouvertes : fermer la seconde ne demandait rien et perdait son
// graphe sans fichier ; quitter n'en rouvrait qu'une. La page ne sait pas si elle part seule : le
// principal le lui dit à la fermeture, et rouvre à la relance les fenêtres qu'elle lui nomme.
import { describe, it, expect } from "vitest";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { identifiantAuHasard } from "../src/ui/fenetre";
import { PARAMETRE_REPRISE as PARAMETRE_RENDU, VALEUR_REPRISE as VALEUR_RENDU } from "../src/ui/reprise-des-fenetres";

const require_ = createRequire(import.meta.url);
const { suivreLaSortie, registreDesReprises, FORME_ID } = require_("./reprise-des-fenetres.cjs");
const {
  PARAMETRE_FENETRE, PARAMETRE_REPRISE, VALEUR_REPRISE, requeteDeFenetre, adresseDeDeveloppement,
} = require_("./fenetres.cjs");

function montage(...fenetres: object[]) {
  const app = new EventEmitter(), ipcMain = new EventEmitter();
  const ouvertes = [...fenetres];
  const sortie = suivreLaSortie({ app, ipcMain, ateliers: { ouverts: () => ouvertes } });
  return { app, ipcMain, ouvertes, sortie };
}

describe("ce que la fermeture d'une fenêtre veut dire (D59-A, D60-A)", () => {
  it("D'AUTRES FENÊTRES RESTENT : elle part seule ; LA DERNIÈRE : la séance finit", () => {
    const f1 = { id: 1 }, f2 = { id: 2 };
    const m = montage(f1, f2);
    expect(m.sortie.motif(f2)).toBe("fenetre");
    m.ouvertes.splice(1, 1);
    expect(m.sortie.motif(f1)).toBe("seance");
  });

  it("ATTIC QUITTE : chaque fenêtre finit la séance ; une fermeture annulée arrête la sortie", () => {
    const f1 = { id: 1 }, f2 = { id: 2 };
    const m = montage(f1, f2);
    m.app.emit("before-quit");
    expect([m.sortie.motif(f1), m.sortie.motif(f2)]).toEqual(["seance", "seance"]);
    m.ipcMain.emit("fermeture:annulee");
    expect(m.sortie.motif(f2), "Electron ne quitte plus : la fenêtre fermée ensuite part seule").toBe("fenetre");
  });
});

describe("la relance qui rouvre chaque fenêtre (D60-A)", () => {
  it("UNE REPRISE SE ROUVRE UNE FOIS PAR PROCESSUS, et seulement sous la forme d'un identifiant de fenêtre", () => {
    const r = registreDesReprises();
    expect(r.prendre({ reprise: "mxmjumal-1ymmb161x10k2d" })).toBe("mxmjumal-1ymmb161x10k2d");
    expect(r.prendre({ reprise: "mxmjumal-1ymmb161x10k2d" }), "déjà rouverte").toBeNull();
    for (const mauvaise of [undefined, {}, { reprise: 42 }, { reprise: "../x" }, { reprise: "a b-c" }, { reprise: "x&fenetre=nouvelle" }]) {
      expect(r.prendre(mauvaise)).toBeNull();
    }
  });

  it("LA FORME ADMISE EST CELLE QUE LA PAGE TIRE", () => {
    for (let i = 0; i < 50; i++) expect(identifiantAuHasard()).toMatch(FORME_ID);
  });

  it("L'ADRESSE D'UNE FENÊTRE ROUVERTE porte sa reprise, sous les noms que la page lit", () => {
    expect(PARAMETRE_REPRISE).toBe(PARAMETRE_RENDU);
    expect(VALEUR_REPRISE).toBe(VALEUR_RENDU);
    expect(requeteDeFenetre(true, "fa-1")).toEqual({ [PARAMETRE_FENETRE]: VALEUR_REPRISE, [PARAMETRE_REPRISE]: "fa-1" });
    expect(adresseDeDeveloppement("http://localhost:5175", true, "fa-1"))
      .toBe(`http://localhost:5175/?${PARAMETRE_FENETRE}=${VALEUR_REPRISE}&${PARAMETRE_REPRISE}=fa-1`);
  });
});

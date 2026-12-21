// @vitest-environment jsdom
// ui/SaisieChoix.test.ts — La liste d'un choix : la même qu'avant, plus ce que la machine y ajoute.
//
// CE QUE CE FICHIER TIENT. La liste déroulante a quitté l'inspecteur pour faire place aux valeurs de
// la machine (`prefixeMachine`) : un choix ordinaire doit s'y rendre exactement comme avant, et une
// valeur de la machine doit s'y voir pour ce qu'elle est — offerte, ou absente de cette machine. Le
// cas de l'absente est celui qui compte : affichée comme le défaut, elle ferait croire à un réglage
// que l'exécution ne suivrait pas, puisque le nœud la refuse.
import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

import type { ParametreDef } from "../core/types";
import { SaisieChoix } from "./SaisieChoix";
import { declarerOptionsMachine } from "./options-machine";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const COULEUR = {
  nom: "Couleur", type: "choix", options: ["Bleu", "Rouge"], optionsEn: ["Blue", "Red"], optionIds: ["bleu", "rouge"], defaut: "Bleu",
} as ParametreDef & { options: string[] };

const avecPrefixe = (prefixe: string) => ({
  nom: "Calcul", type: "choix", options: ["Automatique", "Processeur"], optionIds: ["auto", "processeur"],
  prefixeMachine: prefixe, defaut: "Automatique",
}) as ParametreDef & { options: string[] };

/** Monte la liste, laisse la machine répondre, et rend ce que le DOM montre. */
async function monter(p: ParametreDef & { options: string[] }, brut: unknown, lang = "fr") {
  const hote = document.createElement("div");
  const racine = createRoot(hote);
  const changes: string[] = [];
  await act(async () => {
    racine.render(createElement(SaisieChoix, { p, brut, lang, inerte: false, onChanger: (v: string) => changes.push(v) }));
  });
  await act(async () => {});
  const select = hote.querySelector("select")!;
  const options = [...select.querySelectorAll("option")].map((o) => [o.value, o.textContent]);
  return { select, options, changes, demonter: () => act(() => racine.unmount()) };
}

describe("la liste d'un choix", () => {
  it("UN CHOIX ORDINAIRE SE REND COMME DANS L'INSPECTEUR : identifiants, libellés, défaut pour l'inconnu", async () => {
    const a = await monter(COULEUR, undefined);
    expect([a.select.value, a.options]).toEqual(["bleu", [["bleu", "Bleu"], ["rouge", "Rouge"]]]);
    const b = await monter(COULEUR, "Rouge");
    expect(b.select.value).toBe("rouge");
    const c = await monter(COULEUR, "vert");
    expect(c.select.value).toBe("bleu");
    const d = await monter(COULEUR, "rouge", "en");
    expect(d.options.map((o) => o[1])).toEqual(["Blue", "Red"]);
    for (const m of [a, b, c, d]) await m.demonter();
  });

  it("LES VALEURS DE LA MACHINE SUIVENT LA LISTE DE LA FICHE, et seules celles du préfixe", async () => {
    declarerOptionsMachine({ "essai:": async () => [{ valeur: "essai:Carte A", libelle: "Carte A" }, { valeur: "autre:B", libelle: "B" }] });
    const m = await monter(avecPrefixe("essai:"), undefined);
    expect(m.options).toEqual([["auto", "Automatique"], ["processeur", "Processeur"], ["essai:Carte A", "Carte A"]]);
    const choisie = await monter(avecPrefixe("essai:"), "essai:Carte A");
    expect(choisie.select.value).toBe("essai:Carte A");
    await m.demonter();
    await choisie.demonter();
  });

  it("UNE VALEUR ENREGISTRÉE QUE LA MACHINE N'OFFRE PAS RESTE AFFICHÉE, NOMMÉE ABSENTE, et non comme le défaut", async () => {
    declarerOptionsMachine({ "absente:": async () => [{ valeur: "absente:Carte A", libelle: "Carte A" }] });
    const m = await monter(avecPrefixe("absente:"), "absente:Carte Z");
    expect(m.select.value).toBe("absente:Carte Z");
    expect(m.options.at(-1)).toEqual(["absente:Carte Z", "Carte Z — introuvable sur cette machine"]);
    await m.demonter();
  });

  it("UNE LISTE VIVANTE SE REDEMANDE À CHAQUE OUVERTURE, et les autres une seule fois", async () => {
    let appels = 0;
    const compter = (prefixe: string) => async () => [{ valeur: `${prefixe}${++appels}`, libelle: String(appels) }];
    declarerOptionsMachine({ "vive:": compter("vive:") }, { vivantes: true });
    declarerOptionsMachine({ "fixe:": compter("fixe:") });
    const vues = [];
    for (const prefixe of ["vive:", "vive:", "fixe:", "fixe:"]) {
      const m = await monter(avecPrefixe(prefixe), undefined);
      vues.push(m.options.at(-1)![0]);
      await m.demonter();
    }
    expect(vues).toEqual(["vive:1", "vive:2", "fixe:3", "fixe:3"]);
  });

  it("UNE SOURCE QUI ÉCHOUE N'AJOUTE RIEN, et ne fait pas tomber la liste", async () => {
    declarerOptionsMachine({ "panne:": async () => { throw new Error("pas d'application de bureau"); } });
    const m = await monter(avecPrefixe("panne:"), undefined);
    expect(m.options).toEqual([["auto", "Automatique"], ["processeur", "Processeur"]]);
    await m.demonter();
  });
});

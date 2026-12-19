// @vitest-environment jsdom
// ui/partages-refuses.test.ts — Un dossier réseau qu'Attic n'a pas joint se dit une fois, avec son nom (D18-A).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { direLesPartagesRefuses } from "./partages-refuses";
import { fermerUnAvis, lireLesAvis, oublierLesAvis } from "./rejets-non-tenus";

type Rappel = (refus: { dossier: string }) => void;
let refuser: Rappel;
const seDesabonner = vi.fn();

beforeEach(() => {
  oublierLesAvis();
  localStorage.clear();
  vi.stubGlobal("api", { surPartageRefuse: (r: Rappel) => { refuser = r; return seDesabonner; } });
});
afterEach(() => { oublierLesAvis(); vi.unstubAllGlobals(); seDesabonner.mockClear(); });

describe("les dossiers réseau refusés", () => {
  it("L'AVIS NOMME LE DOSSIER ET LE GESTE QUI L'OUVRE", () => {
    direLesPartagesRefuses();
    refuser({ dossier: "\\\\nas\\sons\\$&" });
    expect(lireLesAvis()).toHaveLength(1);
    expect(lireLesAvis()[0].message).toContain("\\\\nas\\sons\\$&");
    expect(lireLesAvis()[0].message).toContain("Parcourir");
  });

  it("UN SEUL AVIS PAR DOSSIER TANT QU'IL EST AFFICHÉ, sans compte ; fermé, il revient", () => {
    direLesPartagesRefuses();
    for (let i = 0; i < 4; i++) refuser({ dossier: "\\\\nas\\sons\\" });
    expect(lireLesAvis().map((a) => a.fois)).toEqual([1]);
    refuser({ dossier: "\\\\nas\\voix\\" });
    expect(lireLesAvis()).toHaveLength(2);
    fermerUnAvis(lireLesAvis()[0].id);
    refuser({ dossier: "\\\\nas\\sons\\" });
    expect(lireLesAvis()).toHaveLength(2);
  });

  it("rend de quoi se désabonner, et ne fait rien hors d'Electron", () => {
    direLesPartagesRefuses()();
    expect(seDesabonner).toHaveBeenCalledTimes(1);
    vi.stubGlobal("api", undefined);
    expect(() => direLesPartagesRefuses()()).not.toThrow();
  });
});

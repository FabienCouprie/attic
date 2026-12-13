// ui/principal-occupe.test.ts — La page sait quand le principal ne lui répond plus (D31-A).
//
// La mesure tourne ici sur une horloge et une minuterie à la main, et un pouls dont on décide quand il
// répond. Ce qui est tenu : un principal tenu se dit au-delà de 3 s, et cesse de se dire dès qu'il
// répond ; une page elle-même occupée ne le fait pas croire ; un seul pouls en vol à la fois.
import { describe, expect, it } from "vitest";
import { PERIODE_MS, RETARD_DE_LA_PAGE_MS, SEUIL_MS, surveillerLePrincipal } from "./principal-occupe";

function montage(pouls?: () => Promise<unknown>) {
  let t = 0;
  let rappel: () => void = () => {};
  const etats: (number | null)[] = [];
  const envois: { tenir: () => void; rompre: () => void }[] = [];
  const arretes: unknown[] = [];
  const minuteur = {};
  const arreter = surveillerLePrincipal({
    pouls: pouls ?? (() => new Promise((tenir, rompre) => envois.push({ tenir: () => tenir(true), rompre: () => rompre(new Error("x")) }))),
    surEtat: (e) => etats.push(e),
    horloge: () => t,
    repeter: (f, ms) => { expect(ms).toBe(PERIODE_MS); rappel = f; return minuteur; },
    arreter: (m) => arretes.push(m),
  });
  /** Avance l'horloge de `ms`, fait revenir la minuterie, et laisse passer les réponses. */
  const tour = async (ms = PERIODE_MS) => { t += ms; rappel(); await Promise.resolve(); await Promise.resolve(); };
  return { etats, envois, arretes, minuteur, arreter, tour };
}

describe("surveillerLePrincipal", () => {
  it("se tait tant que le principal répond", async () => {
    const m = montage();
    for (let i = 0; i < 20; i++) {
      await m.tour();
      m.envois.at(-1)?.tenir();
      await Promise.resolve();
    }
    expect(m.etats).toEqual([]);
    expect(m.envois.length).toBeGreaterThan(5);
  });

  it("UN PRINCIPAL TENU SE DIT au-delà de 3 s, avec la durée, et cesse de se dire dès qu'il répond", async () => {
    const m = montage();
    await m.tour(); // le pouls part
    for (let i = 0; i < 5; i++) await m.tour(); // 2,5 s
    expect(m.etats).toEqual([]);
    await m.tour(); // 3 s
    await m.tour(); // 3,5 s
    expect(m.etats).toEqual([SEUIL_MS, SEUIL_MS + PERIODE_MS]);
    // Un seul pouls en vol pendant tout ce temps.
    expect(m.envois).toHaveLength(1);
    m.envois[0].tenir();
    await Promise.resolve();
    expect(m.etats.at(-1)).toBeNull();
    await m.tour();
    expect(m.envois).toHaveLength(2);
  });

  it("UNE PAGE ELLE-MÊME OCCUPÉE ne fait pas croire le principal tenu : la mesure repart de zéro", async () => {
    const m = montage();
    await m.tour(); // le pouls part
    // La page a calculé 5 s d'un tenant : sa minuterie revient en retard, le pouls n'a pas encore
    // été vu répondre.
    await m.tour(PERIODE_MS + RETARD_DE_LA_PAGE_MS + 4000);
    expect(m.etats).toEqual([]);
    // La réponse arrivée pendant le calcul passe au tour suivant.
    m.envois[0].tenir();
    await m.tour();
    expect(m.etats).toEqual([]);
  });

  it("un pouls qui échoue, ou qui lève, compte comme une réponse", async () => {
    const m = montage();
    await m.tour();
    m.envois[0].rompre();
    await Promise.resolve(); await Promise.resolve();
    await m.tour();
    expect(m.envois).toHaveLength(2);
    const n = montage(() => { throw new Error("pont absent"); });
    for (let i = 0; i < 10; i++) await n.tour();
    expect(n.etats).toEqual([]);
  });

  it("s'arrête", () => {
    const m = montage();
    m.arreter();
    expect(m.arretes).toEqual([m.minuteur]);
  });
});

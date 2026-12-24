import { describe, expect, it } from "vitest";
import { complementZones, fusionnerZones, zonesValides } from "./zones";

describe("zones { debut, duree }", () => {
  it("ne garde que les zones bien formees", () => {
    expect(zonesValides(null)).toEqual([]);
    expect(zonesValides([{ debut: 1, duree: 2 }, { debut: 1, fin: 2 }, null, { debut: "1", duree: 2 }]))
      .toEqual([{ debut: 1, duree: 2 }]);
  });

  it("fusionne celles qui se touchent ou se recouvrent, triees par debut", () => {
    expect(fusionnerZones([{ debut: 5, duree: 1 }, { debut: 0, duree: 2 }, { debut: 2, duree: 1 }, { debut: 1, duree: 0.5 }]))
      .toEqual([{ debut: 0, duree: 3 }, { debut: 5, duree: 1 }]);
    expect(fusionnerZones([])).toEqual([]);
  });

  // Les zones reçues sont celles d'un autre nœud : « Extraire zones » y écrivait, et tout ce qui était branché sur le même
  // sélecteur lisait ensuite des zones qu'il n'avait pas rendues.
  it("FUSIONNER NE TOUCHE PAS AUX ZONES REÇUES", () => {
    const recues = [{ debut: 0, duree: 2 }, { debut: 1, duree: 2 }];
    expect(fusionnerZones(recues)).toEqual([{ debut: 0, duree: 3 }]);
    expect(recues).toEqual([{ debut: 0, duree: 2 }, { debut: 1, duree: 2 }]);
  });

  it("rend le complement entre zero et la duree totale", () => {
    expect(complementZones([{ debut: 1, duree: 1 }, { debut: 3, duree: 1 }], 6))
      .toEqual([{ debut: 0, duree: 1 }, { debut: 2, duree: 1 }, { debut: 4, duree: 2 }]);
    expect(complementZones([], 4)).toEqual([{ debut: 0, duree: 4 }]);
    expect(complementZones([{ debut: 0, duree: 6 }], 6)).toEqual([]);
  });
});

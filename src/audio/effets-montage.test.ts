// audio/effets-montage.test.ts
import { describe, it, expect } from "vitest";
import { extraireZone, reinsererZone } from "./effets-montage";

const SR = 44100;

// Signal constant à 1 : n'importe quel écart à 1 dans le résultat vient donc
// exclusivement du fondu, ce qui rend l'assertion sans ambiguïté.
function constant(dureeS: number, valeur = 1): AudioBuffer {
  const n = Math.floor(SR * dureeS);
  const b = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: SR });
  b.getChannelData(0).fill(valeur);
  return b;
}

describe("extraireZone — paramètre Fondu", () => {
  it("sans fondu, l'extrait est une copie brute (bords à pleine amplitude)", () => {
    const out = extraireZone(constant(2), 0.5, 1, 0);
    const d = out.getChannelData(0);
    expect(d[0]).toBe(1);
    expect(d[d.length - 1]).toBe(1);
  });

  // C'est le cœur du bug : le paramètre existait dans l'interface mais n'était
  // ni lu par le nœud, ni accepté par extraireZone — il ne changeait rien.
  it("avec fondu, les bords sont atténués et le milieu reste intact", () => {
    const fonduMs = 10;
    const out = extraireZone(constant(2), 0.5, 1, fonduMs);
    const d = out.getChannelData(0);
    const milieu = Math.floor(d.length / 2);
    expect(d[0]).toBe(0);                       // début du fondu d'entrée
    expect(d[d.length - 1]).toBe(0);            // fin du fondu de sortie
    expect(d[milieu]).toBe(1);                  // partie centrale non touchée
    // Progression monotone sur la rampe d'entrée.
    const n = Math.floor((fonduMs / 1000) * SR);
    expect(d[Math.floor(n / 2)]).toBeGreaterThan(0);
    expect(d[Math.floor(n / 2)]).toBeLessThan(1);
    expect(d[n]).toBe(1);                       // rampe terminée
  });

  it("un fondu plus long produit une atténuation plus étendue", () => {
    const court = extraireZone(constant(2), 0.5, 1, 5).getChannelData(0);
    const long = extraireZone(constant(2), 0.5, 1, 50).getChannelData(0);
    const sonde = Math.floor((20 / 1000) * SR);   // 20 ms après le début
    expect(court[sonde]).toBe(1);                 // fondu de 5 ms déjà terminé
    expect(long[sonde]).toBeLessThan(1);          // fondu de 50 ms encore en cours
  });

  // Garde-fou : sur une zone plus courte que 2× le fondu demandé, les deux
  // rampes se chevaucheraient et le signal pourrait s'annuler entièrement.
  it("le fondu est plafonné à la moitié de l'extrait", () => {
    const out = extraireZone(constant(2), 0, 0.01, 100);   // 10 ms extraits, 100 ms de fondu
    const d = out.getChannelData(0);
    const pic = Math.max(...Array.from(d));
    expect(pic).toBeGreaterThan(0);        // le signal n'est pas annulé
    expect(d.length).toBe(Math.floor(0.01 * SR));
  });

  it("applique le fondu sur tous les canaux", () => {
    const n = Math.floor(SR * 2);
    const b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: SR });
    b.getChannelData(0).fill(1);
    b.getChannelData(1).fill(1);
    const out = extraireZone(b, 0.5, 1, 10);
    expect(out.getChannelData(0)[0]).toBe(0);
    expect(out.getChannelData(1)[0]).toBe(0);
  });
});

// ═══ UNE ZONE COURTE RÉINSÉRÉE CLAQUAIT (revue du 2026-12-24) ═══
//
// Le fondu n'était pas borné à la moitié de la zone, au contraire d'`extraireZone`. Sur une consonne de 120 ms et un
// fondu de 100 ms, le poids de la zone montait jusqu'à 1, puis tombait d'un coup à 0,2 ; sur 80 ms, la zone s'arrêtait
// à 0,8. La piste vaut 0 et la zone 1 : ce qui sort est le poids lui-même, et un claquement est un saut entre deux
// échantillons.
describe("reinsererZone — le fondu d'une zone courte", () => {
  /** Le poids de la zone, échantillon par échantillon, et son plus grand saut, bords compris. */
  const poids = (zoneMs: number, fonduMs: number) => {
    const d = reinsererZone(constant(1, 0), constant(zoneMs / 1000), 0.5, fonduMs).getChannelData(0);
    let saut = 0;
    for (let i = 1; i < d.length; i++) saut = Math.max(saut, Math.abs(d[i] - d[i - 1]));
    return { saut, sommet: d.reduce((m, x) => Math.max(m, x), 0) };
  };

  for (const [zoneMs, fonduMs] of [[120, 100], [80, 100], [30, 100], [25, 15]] as const) {
    it(`${zoneMs} ms sous un fondu de ${fonduMs} ms : la zone monte puis redescend sans un saut`, () => {
      const { saut, sommet } = poids(zoneMs, fonduMs);
      const moitie = Math.floor((zoneMs / 1000) * SR / 2);
      expect(saut, "un saut entre deux échantillons s'entend comme un claquement").toBeLessThan(1.01 / moitie);
      expect(sommet).toBeGreaterThan(0.99);
    });
  }

  it("UNE ZONE ASSEZ LONGUE GARDE LE FONDU DEMANDÉ, à l'échantillon près", () => {
    const d = reinsererZone(constant(1, 0), constant(0.3), 0.5, 100).getChannelData(0);
    const debut = Math.round(0.5 * SR);
    const fondu = Math.round(0.1 * SR);
    expect(d[debut + fondu / 2]).toBeCloseTo(0.5, 6);
    expect(d[debut + fondu]).toBe(1);
    expect(d[debut + Math.floor(0.3 * SR) - fondu - 1]).toBe(1);
  });

  it("UNE ZONE D'UN OU DEUX ÉCHANTILLONS ne casse rien", () => {
    for (const n of [1, 2]) {
      const zone = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: SR });
      zone.getChannelData(0).fill(1);
      const d = reinsererZone(constant(0.1, 0.25), zone, 0.05, 15).getChannelData(0);
      expect(d.every((x) => x === 0.25)).toBe(true);
    }
  });
});

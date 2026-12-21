// electron/instruction-absente.test.ts — Un moteur mort d'une instruction absente du processeur le dit.
//
// LE DÉFAUT : l'`audiocpp_cli.exe` livré employait l'AVX-512. Sur un processeur qui ne l'a pas, le nœud
// montrait la fin de la liste des cartes graphiques, et rien n'y parlait du processeur.
//
// LE CAS QUI LANCE UN PROCESSUS MEURT POUR DE VRAI, de la façon du système où il tourne : le code de
// Windows, ou le signal de Linux. La CI est sous Linux, et la machine de développement sous Windows.
import { afterEach, describe, expect, it, vi } from "vitest";
import path from "node:path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { instructionAbsente, journalDeFin, poserLangueDesMoteurs } = require("./instruction-absente.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { lancerTravail } = require("./travaux.cjs");

/** Ce que les nœuds montrent du journal d'un moteur : `(r.journal ?? "").slice(-240)`. */
const MONTRE = 240;
const CARTES = "ggml_vulkan: 1 = NVIDIA GeForce RTX 2060 | uma: 0 | fp16: 1 | bf16: 0 | warp size: 32";

afterEach(() => {
  poserLangueDesMoteurs(() => "fr");
  vi.restoreAllMocks();
});

describe("un moteur mort d'une instruction que le processeur n'a pas", () => {
  it("SE RECONNAÎT AU CODE SOUS WINDOWS ET AU SIGNAL SOUS LINUX, et à rien d'autre", () => {
    expect(instructionAbsente(3221225501, null)).toBe(true);
    expect(instructionAbsente(null, "SIGILL")).toBe(true);
    expect(instructionAbsente(0, null)).toBe(false);
    expect(instructionAbsente(1, null)).toBe(false);
    // Un accès mémoire interdit, et un arrêt demandé : deux autres morts.
    expect(instructionAbsente(0xC0000005, null)).toBe(false);
    expect(instructionAbsente(null, "SIGTERM")).toBe(false);
  });

  it("LAISSE INTACT LE JOURNAL DE TOUTE AUTRE FIN", () => {
    expect(journalDeFin("audiocpp_cli", { code: 1, signal: null, journal: CARTES })).toBe(CARTES);
    expect(journalDeFin("audiocpp_cli", { code: 0, signal: null, journal: CARTES })).toBe(CARTES);
  });

  it.each([
    ["fr", /ce processeur n'a pas/],
    ["en", /this processor does not have/],
  ])("LE DIT DANS LA LANGUE DE L'INTERFACE (%s), entier dans ce que le nœud montre", (langue, attendu) => {
    const console_ = vi.spyOn(console, "warn").mockImplementation(() => {});
    poserLangueDesMoteurs(() => langue);
    const rendu = journalDeFin(path.join("bin", "audiocpp", "audiocpp_cli.exe"), { code: 3221225501, signal: null, journal: CARTES });
    expect(rendu).toMatch(attendu);
    expect(rendu.startsWith("audiocpp_cli.exe")).toBe(true);
    expect(rendu.length).toBeLessThanOrEqual(MONTRE);
    expect(rendu).not.toContain("NVIDIA");
    // La sortie du moteur n'est pas perdue : la console du principal va au journal d'Attic.
    expect(console_.mock.calls[0][0]).toContain(CARTES);
  });

  it("ET `lancerTravail` LE REND, le processus mort pour de vrai", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const mourir = process.platform === "win32" ? "process.exit(0xC000001D)" : "process.kill(process.pid, 'SIGILL')";
    const r = await lancerTravail(process.execPath, ["-e", `console.log('liste des cartes'); ${mourir}; setTimeout(() => {}, 5000);`]);
    expect(r.code).not.toBe(0);
    expect(r.journal).toMatch(/ce processeur n'a pas/);
    expect(r.journal).not.toContain("liste des cartes");
  });
});

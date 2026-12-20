// electron/moteurs-hors-du-principal.test.ts — Le principal ne charge aucun moteur ONNX.
//
// LE DÉFAUT (mesuré le 2026-12-19) : les six moteurs d'`onnxruntime-node` calculaient dans le processus qui
// tient la fenêtre, et chacun de leurs pas bloquait les clics jusqu'à sa fin, dix-sept secondes pour le plus
// long. Un seul `require` de trop, depuis n'importe lequel de ses modules, l'y ramènerait sans que rien ne le
// dise : les calculs rendraient la même chose.
//
// LA GARDE SUIT LES `require` DEPUIS `main.cjs`, et depuis le programme d'un processus de calcul, où
// `onnxruntime-node` doit au contraire se trouver : sans ce témoin, elle serait verte pour ne rien lire.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";

const ici = (f: string) => resolve(__dirname, f);
const { OPERATIONS } = createRequire(import.meta.url)("./operations-des-moteurs.cjs");

/** Les modules du dépôt qu'un module atteint par `require`, et pour chacun ceux d'ailleurs qu'il charge. */
function atteints(depart: string): Map<string, string[]> {
  const vus = new Map<string, string[]>();
  const file = [ici(depart)];
  while (file.length) {
    const f = file.pop()!;
    if (vus.has(f)) continue;
    const ailleurs: string[] = [];
    vus.set(f, ailleurs);
    // UN `import("./x.cjs").Type` DE COMMENTAIRE NE CHARGE RIEN, et n'est pas un `require`.
    for (const [, nom] of readFileSync(f, "utf8").matchAll(/\brequire\(["']([^"']+)["']\)/g)) {
      if (!nom.startsWith(".")) { ailleurs.push(nom); continue; }
      const cible = resolve(dirname(f), nom);
      if (cible.endsWith(".cjs") && existsSync(cible)) file.push(cible);
    }
  }
  return vus;
}

const quiCharge = (depart: string) =>
  [...atteints(depart)].filter(([, ailleurs]) => ailleurs.includes("onnxruntime-node")).map(([f]) => f.split(/[\\/]/).pop()!).sort();

describe("le principal et les moteurs ONNX", () => {
  it("LE PROCESSUS DE CALCUL LES CHARGE, sinon cette garde ne lit rien", () => {
    expect(quiCharge("calcul-enfant.cjs")).toEqual([
      "demucs.cjs", "esthetique.cjs", "midigenai.cjs", "sdxs-image.cjs", "skytnt.cjs", "stable-audio-3.cjs", "text2midi.cjs",
    ]);
  });

  it("LE PRINCIPAL N'EN CHARGE AUCUN, ni directement ni par un autre de ses modules", () => {
    const vus = atteints("main.cjs");
    expect(vus.size, "le graphe du principal n'est plus suivi").toBeGreaterThan(40);
    expect([...vus.keys()].some((f) => f.endsWith("ipc-moteurs.cjs"))).toBe(true);
    expect(quiCharge("main.cjs"), "ce module ferait calculer dans la fenêtre : passer par `calculs.demander`").toEqual([]);
  });

  it("CHAQUE OPÉRATION EST DEMANDÉE SOUS LE NOM DE SON CANAL : le journal et l'arrêt le lisent", () => {
    const canaux = readFileSync(ici("ipc-moteurs.cjs"), "utf8");
    const demandes = [...canaux.matchAll(/calculs\.demander\("([^"]+)"/g)].map((m) => m[1]);
    expect([...new Set(demandes)].sort()).toEqual(Object.keys(OPERATIONS).sort());
    for (const nom of demandes) expect(canaux, nom).toContain(`ipcMain.handle("${nom}"`);
  });
});

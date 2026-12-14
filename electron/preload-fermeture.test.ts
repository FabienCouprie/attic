// electron/preload-fermeture.test.ts — L'écoute de la demande de fermeture se retire (D4-B).
//
// Elle ne se retirait pas : `fermetureDemandeSauvegarde` rendait ce que rend `ipcRenderer.on`, et non de
// quoi se désabonner, si bien qu'un atelier tombé laissait derrière lui une écoute qui réécrivait le
// projet avec le graphe d'un rendu périmé. Mesuré dans Electron le 2026-12-13 : 7 nœuds devenus 0.
// Le côté de la fenêtre est tenu par `src/ui/fermeture-apres-chute.test.ts`.
//
// Le préchargement n'est chargé que par Electron. Il est chargé ici sur un faux « electron », le seul
// module qu'il requiert (`preload-bac-a-sable.test.ts`), posé dans le cache de `require`.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const exiger = createRequire(import.meta.url);

type Ecouteur = (...args: unknown[]) => unknown;

/** Charge le préchargement sur un faux « electron » ; rend l'api exposée et les écoutes posées. */
function chargerLePont() {
  const ecoutes = new Map<string, Set<Ecouteur>>();
  const envois: string[] = [];
  const ipcRenderer = {
    on(canal: string, f: Ecouteur) {
      if (!ecoutes.has(canal)) ecoutes.set(canal, new Set());
      ecoutes.get(canal)!.add(f);
      return ipcRenderer;
    },
    removeListener(canal: string, f: Ecouteur) { ecoutes.get(canal)?.delete(f); return ipcRenderer; },
    send(canal: string) { envois.push(canal); },
    invoke: async () => undefined,
    sendSync: () => undefined,
  };
  let api: Record<string, (...args: unknown[]) => unknown> = {};
  const electron = {
    contextBridge: { exposeInMainWorld: (_nom: string, a: typeof api) => { api = a; } },
    ipcRenderer,
    webUtils: {},
  };
  const cheminElectron = exiger.resolve("electron");
  const cheminPont = exiger.resolve("./preload.cjs");
  const avant = exiger.cache[cheminElectron];
  exiger.cache[cheminElectron] = { id: cheminElectron, filename: cheminElectron, loaded: true, exports: electron } as unknown as NodeJS.Module;
  delete exiger.cache[cheminPont];
  try {
    exiger(cheminPont);
  } finally {
    if (avant) exiger.cache[cheminElectron] = avant; else delete exiger.cache[cheminElectron];
    delete exiger.cache[cheminPont];
  }
  return { api, ecoutes, envois };
}

describe("préchargement : la demande de sauvegarde à la fermeture", () => {
  it("REND DE QUOI SE DÉSABONNER, et l'écoute retirée n'est plus appelée", () => {
    const { api, ecoutes } = chargerLePont();
    let appels = 0;
    const retirer = api.fermetureDemandeSauvegarde(() => { appels++; });
    expect(typeof retirer, "l'écoute ne peut pas se retirer").toBe("function");
    for (const f of ecoutes.get("fermeture:sauvegarder") ?? []) f({});
    expect(appels).toBe(1);
    (retirer as () => void)();
    expect(ecoutes.get("fermeture:sauvegarder")?.size ?? 0).toBe(0);
  });

  it("« PRÊTE » PART SUR SON CANAL", () => {
    const { api, envois } = chargerLePont();
    api.fermeturePrete();
    expect(envois).toEqual(["fermeture:prete"]);
  });

  it("D50-A : « RETENUE » ET « ANNULÉE » PARTENT SUR LEURS CANAUX", () => {
    const { api, envois } = chargerLePont();
    api.fermetureRetenue();
    api.fermetureAnnulee();
    expect(envois).toEqual(["fermeture:retenir", "fermeture:annulee"]);
  });
});

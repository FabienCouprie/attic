// ui/configuration.ts — La configuration lue au démarrage, telle que l'interface la reçoit.
//
// POURQUOI CE MODULE. Pièce C0 du plan du fichier de configuration (2026-11-19). Le processus
// principal lit `config.json` avant que l'application ne soit prête (`electron/configuration.cjs`),
// et l'interface en reçoit une copie par `configuration:lire`, en lecture seule : aucun canal ne
// l'écrit.
//
// PAR UN CANAL ORDINAIRE, ET NON SYNCHRONE. Le dépôt n'accepte qu'un appel bloquant au pont, lu avant
// le premier rendu (`electron/pont-canaux.test.ts`) ; la configuration se demande donc une fois, de
// façon asynchrone, et la promesse est gardée.
//
// SANS LE PONT, RIEN : le serveur de développement et les specs tournent sans Electron. Le lecteur
// d'une clé garde alors son propre défaut, celui que le schéma déclare.
import type { ConfigurationLue } from "../../types/canaux-de-l-application";

/** Ce que le principal a lu, ou `sans-pont` hors d'Electron : ni chemin ni système alors. */
export interface ConfigurationRecue extends Pick<ConfigurationLue, "valeurs" | "sources" | "problemes"> {
  fichier: ConfigurationLue["fichier"] | "sans-pont";
  chemin?: string;
  systeme?: ConfigurationLue["systeme"];
}

const SANS_PONT: ConfigurationRecue = Object.freeze({
  fichier: "sans-pont", valeurs: Object.freeze({}), sources: Object.freeze({}), problemes: Object.freeze([]),
});

let promesse: Promise<ConfigurationRecue> | null = null;

/** La configuration du démarrage, demandée une fois au processus principal. */
export function configurationRecue(): Promise<ConfigurationRecue> {
  promesse ??= (async () => {
    const api = (globalThis as unknown as Window).api;
    if (typeof api?.configuration !== "function") return SANS_PONT;
    try {
      return Object.freeze(await api.configuration());
    } catch {
      return SANS_PONT;
    }
  })();
  return promesse;
}

/** Oublie la configuration demandée. Pour un test seulement. */
export function oublierConfigurationRecue(): void {
  promesse = null;
}

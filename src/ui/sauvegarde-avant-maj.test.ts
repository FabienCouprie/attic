// ui/sauvegarde-avant-maj.test.ts — La sauvegarde d'avant une mise à jour ne recouvre pas un travail plus récent.
//
// LE DÉFAUT, MESURÉ DANS ELECTRON LE 2026-12-19. La sauvegarde est prise quand la mise à jour a fini de se
// TÉLÉCHARGER, et l'installation vient quand on quitte. La relance la remettait sans rien regarder : sur un
// stockage laissé par la 5.1.3, le graphe fait entre les deux n'était plus dans aucune clé, et celui d'avant
// s'affichait sous le nom du fichier du suivant.
//
// LE STOCKAGE DE LA 5.1.3 EST REJOUÉ TEL QU'ELLE LE LAISSE : un en-cours signé, le chemin du fichier, les
// méta-composants, et aucune reprise par fenêtre, que D60-A a apportée après elle.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CLE_LISTE_NODES, PREFIXE_NODE_INSTALLE } from "../core/nodes-installes";
import { CLE_ENCOURS, CLE_FICHIER, lireDemarrage } from "./fenetre";
import { CLE_LISTE_METAS, PREFIXE_META } from "./metasLocaux";
import { CLE_REPRISE } from "./reprise-des-fenetres";
import { CLE_TEMOIN, instantaneAvantMiseAJour, rendreLaSauvegarde } from "./sauvegarde-avant-maj";

class Memoire {
  m = new Map<string, string>();
  constructor(depart: Record<string, string> = {}) { for (const [c, v] of Object.entries(depart)) this.m.set(c, v); }
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  get contenu() { return Object.fromEntries(this.m); }
}

const graphe = (...ids: string[]) => JSON.stringify({ nodes: ids.map((id) => ({ id })), edges: [], fenetre: "f-5-1-3" });
const AVANT = graphe("a1");
const APRES = graphe("b1", "b2", "b3");
const SAUVEGARDE = { metas: '[{"id":"m1"}]', encours: AVANT, lang: "fr", nodesInstalles: '[{"manifest":{"id":"n1"}}]' };
const DE_LA_5_1_3 = {
  [CLE_ENCOURS]: APRES, [CLE_FICHIER]: "C:\\projets\\B.json", "attic-lang": "en", [PREFIXE_META + "meta-synth-soustractif"]: "{}",
};
const lancement = (s: Memoire) => lireDemarrage({ recherche: "", navigation: "navigate", partage: s, propre: new Memoire() });

describe("la sauvegarde d'avant une mise à jour, au lancement suivant", () => {
  it("UN TRAVAIL FAIT APRÈS LE TÉLÉCHARGEMENT RESTE : rien n'est recouvert, et la relance le rend avec son fichier", () => {
    const s = new Memoire(DE_LA_5_1_3);
    expect(rendreLaSauvegarde(SAUVEGARDE, s)).toBe(false);
    expect(s.contenu).toEqual(DE_LA_5_1_3);
    expect(lancement(s)).toMatchObject({ encours: APRES, fichier: "C:\\projets\\B.json" });
  });

  it("UN STOCKAGE QUI A TOUT PERDU LA REÇOIT ENTIÈRE", () => {
    const s = new Memoire();
    expect(rendreLaSauvegarde(SAUVEGARDE, s)).toBe(true);
    expect(s.contenu).toEqual({
      [CLE_LISTE_METAS]: SAUVEGARDE.metas, [CLE_ENCOURS]: AVANT, "attic-lang": "fr", [CLE_LISTE_NODES]: SAUVEGARDE.nodesInstalles,
    });
    expect(lancement(s)).toMatchObject({ encours: AVANT, fichier: null });
  });

  it.each([CLE_TEMOIN, CLE_ENCOURS, "attic-lang", CLE_LISTE_METAS, CLE_LISTE_NODES, CLE_REPRISE + "f", PREFIXE_META + "m", PREFIXE_NODE_INSTALLE + "n"])(
    "UNE SEULE CLÉ DE CE QU'ELLE GARDE SUFFIT À DIRE LE STOCKAGE VIVANT : %s", (cle) => {
      // Un graphe fermé sans l'enregistrer (D64-A) laisse un stockage vivant SANS en-cours : il ne doit pas revenir.
      const s = new Memoire({ "attic-palette-ouverte": "true", [cle]: "x" });
      expect(rendreLaSauvegarde(SAUVEGARDE, s)).toBe(false);
      expect(s.contenu).toEqual({ "attic-palette-ouverte": "true", [cle]: "x" });
    });

  it("une préférence seule ne dit rien : elle peut s'écrire avant la restauration", () => {
    const s = new Memoire({ "attic-palette-ouverte": "true" });
    expect(rendreLaSauvegarde(SAUVEGARDE, s)).toBe(true);
    expect(s.getItem(CLE_ENCOURS)).toBe(AVANT);
  });

  it("ce qui manquait à la sauvegarde n'écrit aucune clé", () => {
    const s = new Memoire();
    rendreLaSauvegarde({ metas: null, encours: null, lang: null, nodesInstalles: null }, s);
    expect(s.contenu).toEqual({});
  });
});

describe("le démarrage de l'atelier", () => {
  let s: Memoire;
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  /** Un lancement : le stockage, et ce que le principal rend de la sauvegarde. */
  async function demarrer(depart: Record<string, string>, sauvegarde: unknown) {
    s = new Memoire(depart);
    vi.stubGlobal("localStorage", s);
    vi.stubGlobal("window", { api: { majRestaurerBackupSync: () => sauvegarde } });
    const { configurerRegistreUI } = await import("./registre-actif");
    configurerRegistreUI({ tousLesPlugins: () => [], trouverDef: () => undefined } as never);
    (await import("./demarrage-atelier")).demarrerAtelier();
  }

  it("LAISSE LE TRAVAIL PLUS RÉCENT, ET REND CELUI D'UN STOCKAGE PERDU", async () => {
    await demarrer(DE_LA_5_1_3, SAUVEGARDE);
    expect([s.getItem(CLE_ENCOURS), s.getItem("attic-lang")]).toEqual([APRES, "en"]);
    vi.resetModules();
    await demarrer({}, SAUVEGARDE);
    expect([s.getItem(CLE_ENCOURS), s.getItem("attic-lang")]).toEqual([AVANT, "fr"]);
    // Les chargeurs ont migré la liste vers une clé par méta, comme au temps où elle venait seule.
    expect(s.getItem(PREFIXE_META + "m1")).toBe('{"id":"m1"}');
  });

  it("sans sauvegarde, n'écrit rien de tel", async () => {
    await demarrer({}, null);
    expect(s.getItem(CLE_ENCOURS)).toBeNull();
  });

  it("CE QUE LA FENÊTRE CONFIE EST CE QU'ELLE REPREND : l'aller-retour rend l'en-cours et la langue", () => {
    vi.stubGlobal("localStorage", new Memoire(DE_LA_5_1_3));
    const prise = instantaneAvantMiseAJour();
    const neuf = new Memoire();
    rendreLaSauvegarde(prise, neuf);
    expect([neuf.getItem(CLE_ENCOURS), neuf.getItem("attic-lang")]).toEqual([APRES, "en"]);
  });
});

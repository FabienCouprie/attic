// @vitest-environment jsdom
// vues-domaine/fichiers-choisis.test.ts — Un fichier qu'une vue va lire elle-même : il passe par son geste, et le dernier
// choisi l'emporte.
//
// DEUX DÉFAUTS QUE CES CAS TIENNENT FERMÉS (revue du 2026-12-24).
//   · Une banque SFZ choisie s'écrivait sur le nœud sans rien dire au moteur : le Lancer suivant resservait la précédente,
//     gardée au cache.
//   · Une lecture finie en retard prenait la place de la dernière demandée. Le lecteur de musique jouait alors une piste
//     sous le nom d'une autre.
//
// LES LECTURES SE TERMINENT À LA MAIN, dans l'ordre inverse des choix : la première demandée finit la dernière.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type FunctionComponent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import { FournisseurDeGestes, gestesDelegues, type GestesNoeud } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { chargerSfz } from "../audio/sfz";
import { ClavierSfz, VueBanqueSfz } from "./vues-claviers";
import { VueExplorateur } from "./vues-explorateur";
import { VueLecteurMusique } from "./vues-lecteur";

vi.mock("../audio/sfz", async (original) => ({ ...(await original<typeof import("../audio/sfz")>()), chargerSfz: vi.fn() }));
vi.mock("./hooks/useContexteDeClavier", () => ({ useContexteDeClavier: () => () => ({}) }));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let demonter: (() => void) | null = null;
beforeEach(() => {
  // Ce que jsdom n'a pas : les URL d'objets, la mesure des boîtes, et une lecture qui rende une promesse.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.assign(URL, { createObjectURL: () => "blob:essai", revokeObjectURL: () => {} });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
});
afterEach(() => {
  demonter?.(); demonter = null;
  delete (window as { api?: unknown }).api;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Des lectures qu'on termine à la main, par leur nom. */
function lectures<T>(rendre: (nom: string) => T) {
  const enCours = new Map<string, () => void>();
  return {
    lire: (chemin: string) => new Promise<T>((ok) => { enCours.set(chemin, () => ok(rendre(chemin))); }),
    finir: (chemin: string) => act(async () => { enCours.get(chemin)!(); }),
  };
}

function monter(vue: FunctionComponent<VueProps>, ficheId: string, api: Record<string, unknown>, parametres: Record<string, unknown> = {}) {
  (window as { api?: unknown }).api = api;
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const poses: unknown[] = [], regles: unknown[] = [];
  const gestes = gestesDelegues(() => ({
    onPoserFichierLocal: (id: string, champs: Record<string, unknown>) => { poses.push([id, champs]); },
    onChangerParametre: (_id: string, nom: string, v: string | number) => { regles.push([nom, v]); },
  }) as Partial<GestesNoeud>);
  const racine: Root = createRoot(hote);
  const data = Object.freeze({ ficheId, parametres }) as unknown as VueProps["data"];
  act(() => {
    racine.render(createElement(ReactFlowProvider, null, createElement(FournisseurDeGestes, { value: gestes },
      createElement(vue, { id: "n1", data }))));
  });
  demonter = () => act(() => { racine.unmount(); hote.remove(); });
  return {
    poses, regles, hote,
    cliquer: (texte: string) => act(async () => {
      [...hote.querySelectorAll("button")].find((b) => b.textContent!.includes(texte))!.click();
    }),
  };
}

const PISTES = ["une.wav", "deux.wav", "trois.wav"].map((nom) => ({ nom, chemin: `music collection/${nom}` }));
const contenu = (chemin: string) => ({ nom: chemin.split("/").pop()!, url: "", donnees: new Uint8Array(4) });

describe("une banque SFZ choisie sur un nœud", () => {
  it("« BANQUE SFZ » LA POSE PAR SON GESTE, qui purge le cache du nœud", async () => {
    const v = monter(VueBanqueSfz, "banque-sfz", {
      ouvrirFichier: async () => ({ chemin: "C:/sons/kit.sfz", nom: "kit.sfz", contenu: "" }) }, { Source: "fichier" });
    await v.cliquer("📂");
    expect(v.poses).toEqual([["n1", { sfzChemin: "C:/sons/kit.sfz", sfzNom: "kit.sfz" }]]);
  });

  it("LE CLAVIER GARDE LA DERNIÈRE CHOISIE, même si la première finit de se charger après elle", async () => {
    const choix = ["C:/sons/grand-piano.sfz", "C:/sons/petit.sfz"];
    const l = lectures((nom) => ({ banque: { zones: [{}], noteBasse: 60, noteHaute: nom.includes("petit") ? 61 : 72 } }));
    vi.mocked(chargerSfz).mockImplementation(((texte: string) => l.lire(texte)) as never);
    const v = monter(ClavierSfz, "clavier-sfz", {
      ouvrirFichier: async () => { const chemin = choix.shift()!; return { chemin, nom: chemin.split("/").pop(), contenu: chemin }; } });
    await v.cliquer("📂");
    await v.cliquer("📂");
    await l.finir("C:/sons/petit.sfz");
    await l.finir("C:/sons/grand-piano.sfz");
    expect(v.poses).toEqual([["n1", { sfzChemin: "C:/sons/petit.sfz", sfzNom: "petit.sfz" }]]);
    expect(v.hote.querySelector('[data-role="sfz-etat"]')!.textContent).toContain("petit.sfz");
  });
});

describe("une piste choisie", () => {
  it("L'EXPLORATEUR GARDE LA DERNIÈRE DEMANDÉE, et la pose par son geste", async () => {
    const l = lectures(contenu);
    const v = monter(VueExplorateur, "explorateur-musique", { lireDossier: async () => PISTES, lireFichierAudio: l.lire });
    await v.cliquer("⟳");
    const liste = v.hote.querySelector("select")!;
    const choisir = (i: number) => act(async () => { liste.selectedIndex = i; liste.dispatchEvent(new Event("change", { bubbles: true })); });
    await choisir(2);
    await choisir(0);
    await l.finir("music collection/une.wav");
    await l.finir("music collection/trois.wav");
    expect(v.poses.map((p) => (p as [string, { audioChemin: string }])[1].audioChemin)).toEqual(["music collection/une.wav"]);
    expect(liste.selectedIndex).toBe(0);
  });

  it("LE LECTEUR JOUE CELLE QU'IL NOMME, deux « suivant » rapprochés compris", async () => {
    const l = lectures(contenu);
    const v = monter(VueLecteurMusique, "collection-lecteur-musique", { lireDossier: async () => PISTES, lireFichierAudio: l.lire });
    await v.cliquer("⟳");
    await v.cliquer("⏭");
    await v.cliquer("⏭");
    await l.finir("music collection/deux.wav");
    await l.finir("music collection/une.wav");
    expect(v.regles.filter(([nom]: any) => nom === "Piste")).toEqual([["Piste", "deux.wav"]]);
  });

  it("ET UNE LECTURE EN COURS N'AIDE PLUS PERSONNE une fois le dossier relu", async () => {
    const l = lectures(contenu);
    const v = monter(VueLecteurMusique, "collection-lecteur-musique", { lireDossier: async () => PISTES, lireFichierAudio: l.lire });
    await v.cliquer("⟳");
    await v.cliquer("⏭");
    await v.cliquer("⟳");
    await l.finir("music collection/une.wav");
    expect(v.regles).toEqual([]);
  });
});

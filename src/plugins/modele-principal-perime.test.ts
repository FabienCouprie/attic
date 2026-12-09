// plugins/modele-principal-perime.test.ts — Un rendu refusé par un processus principal plus vieux que la page.
//
// LE CAS, RELEVÉ PAR FABIEN LE 2026-12-09 : « "reprendre une chanson " ne fonctionne pas avec le
// modèle sft ». Son application de développement avait démarré à 01:07:31 ; le SFT est arrivé dans
// `E:\attic` à 02:02:45. La page offrait « SFT », le panneau l'avait fait prendre, et le processus
// principal, qui n'avait chargé `electron/acestep-plan.cjs` qu'au démarrage, répondait « Modèle
// inconnu : « sft ». ». Le nœud montrait ce refus brut, qui ne dit pas quoi faire.
//
// LE REFUS DU PONT FACTICE EST CELUI DU VRAI PROCESSUS PRINCIPAL : il est tiré d'`appliquerTache`, sur
// un identifiant que sa table ne porte pas, puis rapporté à l'identifiant éprouvé. Un changement de sa
// phrase arrive donc ici, et la reconnaissance doit le suivre.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";

import { MODELES_RENDU, messageRefusRendu } from "./chanson-aides";
import { toutesLesFiches } from "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";
import { langueCourante, traduire } from "../i18n";

const { appliquerTache } = createRequire(import.meta.url)("../../electron/acestep-plan.cjs") as {
  appliquerTache: (plan: unknown, options?: Record<string, unknown>) => { ok: boolean; erreur?: string };
};

const PLAN = JSON.stringify({ caption: "une ballade", lyrics: "[Instrumental]", duration: 4 });
const ABSENT = "identifiant-absent-de-la-table";

/** Ce que répond un processus principal dont la table ne porte pas cet identifiant. */
function refusDuPrincipal(id: string): string {
  const r = appliquerTache(JSON.parse(PLAN), { tache: "text2music", modele: ABSENT });
  expect(r.ok, "le processus principal doit refuser un identifiant que sa table ne porte pas").toBe(false);
  return r.erreur!.replace(ABSENT, id);
}

const attendu = (m: (typeof MODELES_RENDU)[number]) =>
  traduire("msg.chanson.modelePrincipalPerime", langueCourante() === "en" ? m.en : m.fr);

describe("le refus d'un processus principal plus vieux que la page", () => {
  const RENDUS = ["rendre-chanson", "reprendre-chanson", "retoucher-chanson", "prolonger-chanson"];
  let reponse = "";
  (globalThis as unknown as { api?: unknown }).api = {
    acestepRendre: async () => ({ ok: false, journal: reponse }),
  };
  afterEach(() => { reponse = ""; });

  const audio = () => new AudioBuffer({ length: 4800, numberOfChannels: 1, sampleRate: 48000 });
  const lancer = (id: string, modele: string) =>
    (toutesLesFiches.find((f) => f.id === id) as unknown as {
      executer: (ctx: unknown) => Promise<{ erreur?: boolean; message?: string }>;
    }).executer(ctxDEssai([PLAN, id === "rendre-chanson" ? null : audio()], { "Modèle": modele }));

  it("chaque rendu dit de relancer l'application, pour chaque débruiteur que la page offre", async () => {
    for (const id of RENDUS) {
      for (const m of MODELES_RENDU) {
        reponse = refusDuPrincipal(m.id);
        const r = await lancer(id, m.id);
        expect(r.erreur, `${id} sur « ${m.id} »`).toBe(true);
        expect(r.message, `${id} sur « ${m.id} »`).toBe(attendu(m));
      }
    }
  });

  it("le message nomme le choix tel que la page l'écrit, et dit qu'un rechargement ne suffit pas", () => {
    const sft = MODELES_RENDU.find((m) => m.id === "sft")!;
    expect(messageRefusRendu(refusDuPrincipal("sft"), "sft")).toBe(attendu(sft));
    expect(attendu(sft)).toContain(`« ${langueCourante() === "en" ? sft.en : sft.fr} »`);
  });

  it("garde le refus brut pour un identifiant que la page n'offre pas non plus", async () => {
    // UN GRAPHE D'UNE AUTRE VERSION peut porter un choix que ni la page ni le processus principal ne
    // connaissent : il n'y a là aucun processus à relancer.
    reponse = refusDuPrincipal("xl-turbo");
    const r = await lancer("reprendre-chanson", "xl-turbo");
    expect(r.message).toBe(reponse);
  });

  it("garde tout autre refus tel quel", async () => {
    reponse = "Le débruiteur « acestep-v15-sft-Q6_K.gguf » n'est pas sur le disque : le prendre depuis le panneau des modèles.";
    expect((await lancer("reprendre-chanson", "sft")).message).toBe(reponse);
    reponse = refusDuPrincipal("base");
    expect((await lancer("reprendre-chanson", "sft")).message, "le refus d'un autre choix que celui du nœud").toBe(reponse);
  });
});

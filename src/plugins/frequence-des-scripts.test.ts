// plugins/frequence-des-scripts.test.ts — La fréquence que les nœuds de script annoncent au script.
//
// LE GARDE DES 44 100 EN DUR NE PEUT PAS LE VOIR. `docs/contrat-frequence-de-travail.test.ts` admet le
// nombre dans ces deux fichiers, parce que le code Python et le code Julia qu'ils livrent le portent en
// défaut ; son exception vaut pour le fichier entier. « Julia Processor » annonçait ainsi 44 100 Hz à un
// script sans son d'entrée, quelle que soit la fréquence du projet (décision T13-A). Ici, c'est la valeur
// envoyée au processus principal qui est lue.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FREQUENCE_DEFAUT, FREQUENCES_DE_TRAVAIL, publierFrequenceDeTravail } from "../audio/frequence-de-travail";
import type { ContexteAudio, FicheAudio } from "../audio/types-domaine";
import { fiches as fichesJulia } from "./julia-processor";
import { fiches as fichesPython } from "./python-processor";

/** Lance le nœud devant un pont témoin, et rend l'environnement que le script aurait reçu. */
async function environnementDuScript(fiche: FicheAudio, son: AudioBuffer | null): Promise<Record<string, string>> {
  const envois: Record<string, string>[] = [];
  const executer = async (demande: { env: Record<string, string> }) => {
    envois.push(demande.env);
    return { ok: true, stdout: "", stderr: "" };
  };
  const info = async () => ({ disponible: true, chemin: "interprete", version: "1" });
  vi.stubGlobal("window", {
    api: {
      pythonInfo: info, juliaInfo: info, pythonExecuter: executer, juliaExecuter: executer,
      scriptsEcritIci: async () => ({ ok: true }),
      ecrireFichier: async (chemin: string) => chemin,
      lireBinaire: async () => null, lireTexte: async () => null, supprimerFichier: async () => true,
    },
  });
  await fiche.executer({
    entree: (i: number) => (i === 0 ? son : null),
    paramTexte: (_nom: string, defaut: string) => defaut,
    paramNombre: (_nom: string, defaut: number) => defaut,
    repertoireTravail: "C:/travail",
    onProgress: () => {},
  } as unknown as ContexteAudio);
  expect(envois, "le script n'a pas été lancé").toHaveLength(1);
  return envois[0];
}

afterEach(() => {
  vi.unstubAllGlobals();
  publierFrequenceDeTravail(FREQUENCE_DEFAUT);
});

describe.each([["Python Processor", fichesPython[0]], ["Julia Processor", fichesJulia[0]]])("%s", (_nom, fiche) => {
  it.each(FREQUENCES_DE_TRAVAIL.map((f) => f.valeur))("sans son d'entrée, le script reçoit la fréquence du projet : %i Hz", async (frequence) => {
    publierFrequenceDeTravail(frequence);
    expect((await environnementDuScript(fiche, null)).ATTIC_SAMPLE_RATE).toBe(String(frequence));
  });

  it("avec un son d'entrée, il reçoit celle de ce son, et non celle du projet", async () => {
    publierFrequenceDeTravail(96000);
    const son = new AudioBuffer({ length: 64, numberOfChannels: 1, sampleRate: 48000 });
    const env = await environnementDuScript(fiche, son);
    expect(env.ATTIC_SAMPLE_RATE).toBe("48000");
    expect(env.ATTIC_CHANNELS).toBe("1");
  });
});

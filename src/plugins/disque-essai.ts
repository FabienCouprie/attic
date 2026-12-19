// plugins/disque-essai.ts — Un disque en mémoire et le pont qui le lit et l'écrit, pour les essais de lot.
//
// SORTI DE `boucles-de-collection.test.ts` LE 2026-12-19, qui dépassait la norme de 400 lignes de code. Seul le
// disque est simulé dans ces essais : le pont suit les règles des canaux réels (`electron/lister-dossier.cjs`
// pour la lecture d'un dossier), et ce qui est jugé est ce qui s'y trouve à la fin.

export const ENTREE = "C:\\entree";
export const SORTIE = "C:\\sortie";
const nomDe = (c: string) => c.slice(c.lastIndexOf("\\") + 1);

/** Un disque qui porte les fichiers donnés par leur chemin, et ce que le pont a dit de chaque appel. */
export function disque(depart: Record<string, Uint8Array> = {}) {
  const fichiers = new Map(Object.entries(depart));
  const lots = new Map<string, { cible: string; travail: string }>();
  const dits: { lectures: string[]; passes: number[]; clotures: string[]; ecrits: string[] } = { lectures: [], passes: [], clotures: [], ecrits: [] };
  const surEcriture: { f: (chemin: string) => void } = { f: () => {} };
  const api = {
    // SANS OPTION, le pont rend l'audio et le MIDI ; avec, ce qu'on lui demande (`electron/lister-dossier.cjs`).
    lireDossier: async (d: string, o?: { extensions?: string[] }) => {
      dits.lectures.push(`${d} ${o?.extensions?.join(",") ?? "par défaut"}`);
      const voulues = o?.extensions ?? [".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".wma", ".mid", ".midi"];
      return [...fichiers.keys()].filter((c) => c.startsWith(`${d}\\`) && voulues.some((x) => c.toLowerCase().endsWith(x)))
        .map((c) => ({ nom: nomDe(c), chemin: c }));
    },
    lireBinaire: async (c: string) => fichiers.get(c) ?? null,
    lireTexte: async (c: string) => (fichiers.has(c) ? new TextDecoder().decode(fichiers.get(c)) : null),
    lireFichierAudio: async (c: string) => (fichiers.has(c) ? { url: `data:audio/wav;base64,${Buffer.from(fichiers.get(c)!).toString("base64")}` } : null),
    ecrireFichier: async (c: string, o: ArrayBuffer | Uint8Array) => {
      fichiers.set(c, new Uint8Array(o as ArrayBuffer).slice()); dits.ecrits.push(nomDe(c)); surEcriture.f(c); return c;
    },
    ajouterAuFichier: async (c: string, o: Uint8Array) => {
      const f = fichiers.get(c);
      if (!f) return null;
      const g = new Uint8Array(f.length + o.length); g.set(f); g.set(o, f.length); fichiers.set(c, g);
      return c;
    },
    reecrireDansFichier: async (c: string, p: number, o: Uint8Array) => { fichiers.get(c)!.set(o, p); return c; },
    ouvrirLot: async (cible: string) => {
      const travail = cible.replace(/(\.[^.]+)$/, ".attic-lot$1");
      const id = `lot${lots.size + 1}`;
      lots.set(id, { cible, travail });
      return { id, travail };
    },
    avancerLot: async (_id: string, passes: number) => { dits.passes.push(passes); return true; },
    cloreLot: async (id: string, achever: boolean) => {
      const l = lots.get(id)!;
      const etat = !fichiers.has(l.travail) ? "vide" : achever ? "acheve" : "arrete";
      if (etat === "acheve") { fichiers.set(l.cible, fichiers.get(l.travail)!); fichiers.delete(l.travail); }
      dits.clotures.push(etat);
      return { etat };
    },
  };
  return { fichiers, api, dits, surEcriture, sortis: () => [...fichiers.keys()].filter((c) => c.startsWith(SORTIE)).map(nomDe).sort(), lire: (nom: string) => fichiers.get(`${SORTIE}\\${nom}`)! };
}
export type Disque = ReturnType<typeof disque>;

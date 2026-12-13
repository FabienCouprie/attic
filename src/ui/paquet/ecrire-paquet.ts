// ui/paquet/ecrire-paquet.ts — Le projet, son cache et ses médias, écrits en un paquet `.attic`.
//
// LE PROJET EST LE TEXTE MÊME D'UN EXPORT `.json`, et ce module ne le recalcule pas : il le reçoit de
// `ui/projet-a-ecrire.ts`, que les trois sauvegardes appellent déjà. Un `projet.json` extrait d'un
// paquet est donc le fichier qu'« Exporter » aurait écrit à cet instant.
//
// LE CACHE EST CELUI DU MOTEUR, entrée par entrée, sous l'identifiant qu'il porte — aplati pour un
// membre de méta, recopié pour un tour de boucle. Une entrée est emportée entière ou pas du tout, et
// elle ne l'est pas quand :
//   — sa fiche refuse le cache (`jamaisCache`) : le moteur la recalculerait de toute façon ;
//   — une de ses valeurs ne s'écrit pas, ou nomme un chemin absolu (voir `valeurs-paquet.ts`) ;
//   — elle ferait dépasser le plafond du paquet, ou le nombre d'entrées qu'un zip sait porter.
// Chaque écart est rendu avec sa raison : l'appelant le dit, et le nœud se recalculera.
//
// LES MÉDIAS sont les fichiers qu'on a chargés sur un nœud, ceux que `core/saisies.ts` déclare
// `dansLePaquet`. Sans eux, un projet rouvert sur une autre machine ne retrouverait pas son son
// d'entrée, son nœud source se recalculerait sur rien, et tout l'aval après lui. ET CEUX DES SOUS-NŒUDS
// DES OUTILS QUE LE GRAPHE EMPLOIE depuis le 2026-12-13 (H5), qui font passer le paquet au format 2.
//
// LE MODÈLE CHARGÉ SUR UN NŒUD N'EN EST PAS, ET CELA SE DIT depuis le 2026-12-13 (décision V8 de
// Fabien) : il est rendu parmi les écarts, code `horsPaquet`. Il ne revient que par son chemin, et la
// personne qui emporte le paquet sur une autre machine doit le savoir avant de partir.
import { CHAMPS_DU_PAQUET, CHAMPS_FICHIER } from "../../core/saisies";
import { ecrireZip, type EntreeAEcrire } from "./zip";
import { EncodeurDePaquet, NonSerialisable, contientUnCheminAbsolu, type OptionsEncodeur } from "./valeurs-paquet";
import {
  EMPREINTES_DU_CACHE, EMPREINTES_DU_PROJET, FORMAT_PAQUET, NOM_DONNEES, NOM_MANIFESTE, NOM_PROJET,
  PLAFOND_PAQUET, VERSION_PAQUET, VERSION_SANS_OUTIL, nomDesOctets, sha256, type Ecarte, type Manifeste,
} from "./format-paquet";

type NoeudAEmporter = { id: string; data?: Record<string, unknown> };

/** Ce que le paquet reçoit de l'atelier. */
export interface PaquetAEcrire {
  /** Le texte du fichier de projet, tel que `projetAEcrire` le rend. */
  projet: string;
  /** Le cache du moteur, `cacheExec`. */
  cache: ReadonlyMap<string, unknown>;
  /** Les nœuds du graphe racine, avec leurs médias. */
  noeuds: readonly NoeudAEmporter[];
  /**
   * Les outils que le graphe emploie, avec les fichiers de leurs sous-nœuds (H5). Un fichier de
   * sous-nœud fait passer le paquet au format 2 : voir `format-paquet.ts`.
   */
  outils?: readonly { id: string; nom: string; sousNoeuds: readonly NoeudAEmporter[] }[];
  /** Vrai pour un nœud dont la fiche refuse le cache. */
  jamaisCache?: (id: string) => boolean;
  /** La version d'Attic qui écrit. */
  application: string;
  plafond?: number;
  lireUrl?: OptionsEncodeur["lireUrl"];
}

export interface PaquetEcrit {
  octets: Uint8Array;
  /** Les identifiants des entrées de cache emportées, dans l'ordre du cache. */
  cache: string[];
  medias: number;
  ecartes: Ecarte[];
}

/** La marge que le JSON du cache peut prendre sous le plafond, au-delà des octets des atomes. */
const MARGE_JSON = 32 * 1024 ** 2;
/** Le zip sans zip64 porte 65 534 entrées ; trois sont au manifeste, au projet et aux données. */
const ATOMES_MAX = 65_534 - 3;

const ecartDe = (id: string, champ: string | undefined, e: unknown): Ecarte => (e instanceof NonSerialisable
  ? { id, champ, code: e.code, detail: e.detail || undefined }
  : { id, champ, code: "echec", detail: String((e as Error)?.message ?? e) });

export async function ecrirePaquet(p: PaquetAEcrire): Promise<PaquetEcrit> {
  const texte = new TextEncoder();
  const projet = texte.encode(p.projet);
  const plafond = p.plafond ?? PLAFOND_PAQUET;
  const budget = plafond - projet.length - MARGE_JSON;
  const enc = new EncodeurDePaquet({ lireUrl: p.lireUrl });
  const ecartes: Ecarte[] = [];

  /** Encode une entrée, tout ou rien, et l'écarte si elle fait déborder le paquet. */
  const tenter = async (id: string, champ: string | undefined, f: () => Promise<unknown>) => {
    const avant = enc.marque();
    try {
      const encode = await enc.transaction(f);
      if (enc.poids > budget || enc.octets.length > ATOMES_MAX) {
        enc.annulerJusqua(avant);
        ecartes.push({ id, champ, code: "plafond" });
        return undefined;
      }
      return encode;
    } catch (e) {
      ecartes.push(ecartDe(id, champ, e));
      return undefined;
    }
  };

  let nbMedias = 0;
  /** Les fichiers d'une liste de nœuds, par nœud ; `qui` nomme le nœud dans les écarts. */
  const fichiersDe = async (noeuds: readonly NoeudAEmporter[], qui: (n: NoeudAEmporter) => string) => {
    const paires: [string, Record<string, unknown>][] = [];
    for (const n of noeuds) {
      const champs: Record<string, unknown> = {};
      for (const champ of CHAMPS_FICHIER) {
        const v = n.data?.[champ];
        if (!(typeof Blob !== "undefined" && v instanceof Blob)) continue;
        if (!CHAMPS_DU_PAQUET.has(champ)) {
          ecartes.push({ id: qui(n), champ, code: "horsPaquet", detail: (v as File).name || undefined });
          continue;
        }
        const encode = await tenter(qui(n), champ, () => enc.encoder(v));
        if (encode !== undefined) { champs[champ] = encode; nbMedias++; }
      }
      if (Object.keys(champs).length) paires.push([n.id, champs]);
    }
    return paires;
  };
  const medias = await fichiersDe(p.noeuds, (n) => n.id);
  // LES SOUS-NŒUDS D'UN OUTIL, sous les mêmes règles qu'un nœud du canevas (H5) : le PDF part, le
  // modèle non, et l'écart le dit, nommé « outil › sous-nœud » par le nom que l'outil montre.
  const outils: [string, [string, Record<string, unknown>][]][] = [];
  for (const o of p.outils ?? []) {
    const paires = await fichiersDe(o.sousNoeuds, (n) => `${o.nom} › ${n.id}`);
    if (paires.length) outils.push([o.id, paires]);
  }

  const cache: [string, { empreintes: Record<string, string>; reste: unknown }][] = [];
  for (const [id, brute] of p.cache) {
    if (p.jamaisCache?.(id)) continue;
    const entree = brute as Record<string, unknown>;
    const encode = await tenter(id, undefined, async () => {
      const empreintes: Record<string, string> = {};
      const reste: Record<string, unknown> = { ...entree };
      for (const cle of EMPREINTES_DU_CACHE) {
        const v = entree[cle];
        delete reste[cle];
        if (v === undefined) continue;
        if (typeof v !== "string") throw new NonSerialisable("type", `${cle} : ${typeof v}`);
        if (!EMPREINTES_DU_PROJET.has(cle) && contientUnCheminAbsolu(v)) throw new NonSerialisable("chemin");
        empreintes[cle] = v;
      }
      return { empreintes, reste: await enc.encoder(reste) };
    });
    if (encode !== undefined) cache.push([id, encode as { empreintes: Record<string, string>; reste: unknown }]);
  }

  // SANS FICHIER D'OUTIL, `donnees.json` EST CELUI DU FORMAT 1, au caractère près.
  const donnees = texte.encode(JSON.stringify(outils.length
    ? { cache, medias, outils, partages: enc.partages }
    : { cache, medias, partages: enc.partages }));
  const entrees: EntreeAEcrire[] = [
    { nom: NOM_PROJET, octets: projet, compresser: true },
    { nom: NOM_DONNEES, octets: donnees, compresser: true },
    ...enc.octets.map((o, k) => ({ nom: nomDesOctets(k), octets: o })),
  ];
  const total = entrees.reduce((s, e) => s + e.octets.length, 0);
  if (total > plafond) throw new RangeError(`le paquet ferait ${total} octets, au-delà du plafond de ${plafond}`);
  const manifeste: Manifeste = {
    format: FORMAT_PAQUET, version: outils.length ? VERSION_PAQUET : VERSION_SANS_OUTIL, application: p.application,
    entrees: await Promise.all(entrees.map(async (e) => ({ nom: e.nom, octets: e.octets.length, sha256: await sha256(e.octets) }))),
  };
  const octets = await ecrireZip([
    { nom: NOM_MANIFESTE, octets: texte.encode(JSON.stringify(manifeste, null, 2)), compresser: true },
    ...entrees,
  ]);
  return { octets, cache: cache.map(([id]) => id), medias: nbMedias, ecartes };
}

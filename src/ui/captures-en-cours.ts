// ui/captures-en-cours.ts — Les prises en cours, tenues hors de l'inspecteur qui les montre.
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION LE 2026-12-13. La prise vivait dans le panneau de l'inspecteur.
// Choisir pendant qu'on enregistre un nœud d'une autre sorte démontait le panneau : la prise
// continuait, le micro restait ouvert, et revenu sur l'enregistreur on ne voyait plus que
// « Enregistrer » ; aucun bouton ne l'arrêtait plus, et son son était perdu. Choisir un autre
// enregistreur lui prêtait le panneau : il montrait « Arrêter » et le compteur du premier, et
// l'arrêt donnait la prise au premier.
//
// CE QUE FABIEN A DÉCIDÉ (D21-C, pour les trois captures : micro, son du système, MIDI) : la prise
// vit ici, une par nœud, et le panneau ne fait que la montrer. Revenir sur le nœud la retrouve, avec
// « Arrêter » ; un autre nœud montre la sienne, ou aucune. Une prise dont le nœud a quitté le graphe
// est abandonnée (`abandonnerLesCapturesParties`) : rien ne la montrerait plus, et le micro
// resterait ouvert. Un enregistreur qui s'arrête de lui-même, micro débranché ou partage d'écran fermé, rend sa
// prise comme un arrêt cliqué. La fermeture arrête tout et attend l'écriture (`arreterLesCaptures`).
import type { EcrivainDePrise } from "./prise-au-fil";
import type { Note } from "../audio/note";

export type SorteDeCapture = "micro" | "systeme" | "midi";

export interface CaptureEnCours {
  readonly id: string;
  readonly sorte: SorteDeCapture;
  /** `Date.now()` au départ : le panneau en tire la durée. */
  readonly debut: number;
  /** Les notes closes d'une capture MIDI ; 0 pour le son. */
  readonly notes: number;
  /** Le disque refuse la prise, qui ne continue qu'en mémoire (D47-A) ; le registre prévient quand
   *  cela change, et le panneau le dit. */
  readonly ecritureInterrompue: boolean;
  /** Arrête la prise et la rend à son nœud ; le même appel rend la même promesse. */
  arreter(): Promise<void>;
  /** Arrête la prise sans la rendre ; son fichier reste sur le disque. */
  abandonner(): Promise<void>;
}

/** L'enregistreur rend un morceau par seconde, écrit aussitôt : une mort ne perd que la dernière. */
export const TRANCHE_MS = 1000;

const captures = new Map<string, CaptureEnCours>();
const abonnes = new Set<() => void>();
let version = 0;

function prevenir() {
  version++;
  for (const f of [...abonnes]) f();
}

export function abonnerAuxCaptures(f: () => void): () => void {
  abonnes.add(f);
  return () => { abonnes.delete(f); };
}

/** Change à chaque prise commencée, arrêtée, et à chaque note close : de quoi redessiner. */
export const versionDesCaptures = (): number => version;
export const captureDuNoeud = (id: string): CaptureEnCours | undefined => captures.get(id);
/** Les prises qui tournent, toutes fenêtres du graphe confondues : ouvrir un projet les refuse (D35-B). */
export const capturesEnCours = (): CaptureEnCours[] => [...captures.values()];

function poser(c: CaptureEnCours) { captures.set(c.id, c); prevenir(); }

/** Le registre redessine quand l'écriture de la prise s'interrompt ou reprend ; rend le désabonnement. */
const suivreLEcriture = (e: EcrivainDePrise): (() => void) => e.observer?.(prevenir) ?? (() => {});
function retirer(c: CaptureEnCours) {
  if (captures.get(c.id) === c) { captures.delete(c.id); prevenir(); }
}

/** La fermeture : chaque prise arrêtée et écrite, sans attendre plus que `borneMs`. */
export async function arreterLesCaptures(borneMs = 1500): Promise<void> {
  const toutes = [...captures.values()].map((c) => c.arreter().catch(() => {}));
  if (!toutes.length) return;
  await Promise.race([Promise.all(toutes), new Promise((r) => setTimeout(r, borneMs))]);
}

/** Le graphe affiché : ses nœuds, et le niveau de méta où il se trouve (vide à la racine). */
export interface GrapheAffiche { ids: ReadonlySet<string>; niveau: string }

/**
 * Abandonne les prises des nœuds partis du graphe affiché SANS CHANGEMENT DE NIVEAU : un nœud
 * supprimé, un graphe fermé. Entrer dans un méta ou en sortir ne retire aucun nœud, et n'abandonne
 * aucune prise.
 *
 * LE DIFF, ET NON LA PRÉSENCE DANS UN GRAPHE DE RÉFÉRENCE. Mesuré dans l'application le 2026-12-13 :
 * la règle d'avant gardait toute prise dont le nœud figurait dans `grapheRacineRef`. Or chaque
 * sauvegarde y range, à la racine, un instantané du graphe (`sauvegarderContexteCourant`). Un nœud
 * supprimé y restait, et sa prise continuait, micro ouvert, sans panneau.
 */
export function abandonnerLesCapturesParties(avant: GrapheAffiche | null, apres: GrapheAffiche): void {
  if (!avant || avant.niveau !== apres.niveau) return;
  for (const c of [...captures.values()]) {
    if (avant.ids.has(c.id) && !apres.ids.has(c.id)) void c.abandonner().catch(() => {});
  }
}

export interface OptionsCaptureSon {
  id: string;
  sorte: "micro" | "systeme";
  flux: MediaStream;
  ecrivain: EcrivainDePrise;
  /** Rend la prise au nœud : son `Blob`, et le chemin où elle est tout entière écrite, ou `null`. */
  livrer: (blob: Blob, ecrite: string | null) => void;
  Enregistreur?: typeof MediaRecorder;
}

/** Commence une prise de son ; si le nœud en a déjà une, c'est elle qui est rendue. */
export function commencerCaptureSon(o: OptionsCaptureSon): CaptureEnCours {
  const deja = captures.get(o.id);
  if (deja) { o.flux.getTracks().forEach((t) => t.stop()); return deja; }
  const mr = new (o.Enregistreur ?? MediaRecorder)(o.flux);
  const morceaux: Blob[] = [];
  let arrete = () => {};
  const arret = new Promise<void>((ok) => { arrete = ok; });
  let fin: Promise<void> | null = null;
  const nePlusSuivre = suivreLEcriture(o.ecrivain);
  const conclure = async (rendre: boolean) => {
    if (mr.state !== "inactive") mr.stop();
    await arret;
    o.flux.getTracks().forEach((t) => t.stop());
    nePlusSuivre();
    retirer(capture);
    if (!rendre) return o.ecrivain.abandonner();
    const ecrite = await o.ecrivain.terminer();
    o.livrer(new Blob(morceaux, { type: "audio/webm" }), ecrite);
  };
  const capture: CaptureEnCours = {
    id: o.id, sorte: o.sorte, debut: Date.now(), notes: 0,
    get ecritureInterrompue() { return o.ecrivain.interrompue === true; },
    arreter: () => (fin ??= conclure(true)),
    abandonner: () => (fin ??= conclure(false)),
  };
  mr.ondataavailable = (e) => {
    if (e.data.size > 0) { morceaux.push(e.data); o.ecrivain.ajouter(e.data); }
  };
  mr.onstop = () => { arrete(); void capture.arreter().catch(() => {}); };
  mr.start(TRANCHE_MS);
  poser(capture);
  return capture;
}

/** Une note jouée : la note canonique, ses temps en secondes depuis le départ de la prise. */
export type NoteCapturee = Note;

export interface EntreeMidi { onmidimessage: ((e: { data: Uint8Array }) => void) | null }

export interface OptionsCaptureMidi {
  id: string;
  entree: EntreeMidi;
  ecrivain: EcrivainDePrise;
  /** Les notes en fichier .mid : la même écriture au fil qu'à l'arrêt. */
  versFichier: (notes: NoteCapturee[]) => Promise<File>;
  livrer: (fichier: File, ecrite: string | null) => void;
  /** En millisecondes ; `performance.now` par défaut. */
  horloge?: () => number;
  /** Une note close attend au plus ce délai avant que le fichier soit réécrit. */
  delaiEcritureMs?: number;
}

/** Commence une capture MIDI ; si le nœud en a déjà une, c'est elle qui est rendue. */
export function commencerCaptureMidi(o: OptionsCaptureMidi): CaptureEnCours {
  const deja = captures.get(o.id);
  if (deja) return deja;
  const horloge = o.horloge ?? (() => performance.now());
  const t0 = horloge();
  const temps = () => (horloge() - t0) / 1000;
  const ouvertes = new Map<number, { debut: number; velocite: number }>();
  const closes: NoteCapturee[] = [];
  // LES NOTES ENCORE TENUES se closent au temps présent, à l'arrêt comme dans la copie au fil.
  const jusquIci = (): NoteCapturee[] => {
    const t = temps();
    return [...closes, ...[...ouvertes].map(([note, x]) => ({ note, velocite: x.velocite, debut: x.debut, fin: t }))];
  };
  let ecriture: Promise<void> = Promise.resolve();
  const reecrire = (notes: NoteCapturee[]) => {
    ecriture = ecriture.then(async () => { o.ecrivain.remplacer(await o.versFichier(notes)); }).catch(() => {});
    return ecriture;
  };
  let minuteur: ReturnType<typeof setTimeout> | null = null;
  let fin: Promise<void> | null = null;
  const nePlusSuivre = suivreLEcriture(o.ecrivain);
  const conclure = async (rendre: boolean) => {
    o.entree.onmidimessage = null;
    if (minuteur) clearTimeout(minuteur);
    const notes = jusquIci();
    nePlusSuivre();
    retirer(capture);
    if (!rendre || notes.length === 0) return o.ecrivain.abandonner();
    const fichier = await o.versFichier(notes);
    await (ecriture = ecriture.then(() => o.ecrivain.remplacer(fichier)));
    const ecrite = await o.ecrivain.terminer();
    o.livrer(fichier, ecrite);
  };
  const capture = {
    id: o.id, sorte: "midi" as const, debut: Date.now(), notes: 0,
    get ecritureInterrompue() { return o.ecrivain.interrompue === true; },
    arreter: () => (fin ??= conclure(true)),
    abandonner: () => (fin ??= conclure(false)),
  };
  const clore = (note: number) => {
    const o2 = ouvertes.get(note);
    if (!o2) return;
    closes.push({ note, velocite: o2.velocite, debut: o2.debut, fin: temps() });
    ouvertes.delete(note);
    capture.notes = closes.length;
    prevenir();
    minuteur ??= setTimeout(() => { minuteur = null; void reecrire(jusquIci()); }, o.delaiEcritureMs ?? TRANCHE_MS);
  };
  o.entree.onmidimessage = (e) => {
    const [statut, note, velocite] = e.data;
    const type = statut & 0xf0;
    if (type === 0x90 && velocite > 0) {
      // REPRISE AVANT SON RELÂCHEMENT, LA NOTE PRÉCÉDENTE SE CLÔT ICI : deux canaux, ou deux claviers réunis, tiennent la même
      // hauteur à la fois, et la seconde frappe effaçait la première de la prise (seconde revue du 2026-12-24).
      clore(note);
      ouvertes.set(note, { debut: temps(), velocite });
    } else if (type === 0x80 || (type === 0x90 && velocite === 0)) {
      clore(note);
    }
  };
  poser(capture);
  return capture;
}

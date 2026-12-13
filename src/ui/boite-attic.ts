// ui/boite-attic.ts — Les alertes et les questions de la page, dites dans la boîte d'Attic (D41-A).
//
// DÉCISION DE FABIEN DU 2026-12-13 : « les nouveaux messages d'alerte de l'application en cas de panne
// ne sont pas en accord avec l'esthétique de l'application », et « je parle avant tout des box type
// windows sur fond gris clair habituelles ». Sous Electron, `alert()` et `confirm()` ouvrent une boîte
// du système : fond gris clair, titre « attic » en minuscules, sans icône, et des boutons dans la
// langue de Windows plutôt que dans celle de l'interface. `alerter` et `demander` disent le même texte
// dans une boîte aux couleurs du thème, posée par `BoiteAttic.tsx` hors de la frontière globale : elle
// reste lisible quand l'atelier est tombé.
//
// ELLES NE BLOQUENT PAS LA PAGE, à la différence des boîtes du système : `demander` rend une promesse,
// et le code qu'une question garde l'attend. Les messages posés pendant qu'une boîte est ouverte
// attendent leur tour, dans l'ordre où ils sont venus.
//
// SANS BOÎTE MONTÉE, LA BOÎTE DU SYSTÈME REVIENT : quand la boîte d'Attic est tombée elle-même, et dans
// les tests, qui n'en montent pas. Un message n'est jamais perdu faute de boîte, et une question
// posée là où le système n'en pose pas (hors d'un navigateur) vaut accord, comme l'ouverture d'un
// projet le faisait déjà.

export type GenreBoite = "alerte" | "question";
export interface DemandeBoite { readonly id: number; readonly genre: GenreBoite; readonly message: string }
interface EnAttente extends DemandeBoite { readonly repondre: (oui: boolean) => void }

const file: EnAttente[] = [];
const abonnes = new Set<() => void>();
let montees = 0;
let prochainId = 1;

function prevenir(): void { for (const f of abonnes) f(); }

function parLeSysteme(genre: GenreBoite, message: string): boolean {
  if (genre === "alerte") {
    if (typeof alert === "function") alert(message);
    return true;
  }
  return typeof confirm === "function" ? confirm(message) : true;
}

function poser(genre: GenreBoite, message: string): Promise<boolean> {
  if (montees === 0) return Promise.resolve(parLeSysteme(genre, message));
  return new Promise((repondre) => {
    file.push({ id: prochainId++, genre, message, repondre });
    prevenir();
  });
}

/** Dit un message ; la promesse se tient quand on l'a fermé. */
export function alerter(message: string): Promise<void> {
  return poser("alerte", message).then(() => undefined);
}

/** Pose une question ; la promesse rend `true` pour « OK », `false` pour « Annuler » ou Échap. */
export function demander(message: string): Promise<boolean> {
  return poser("question", message);
}

export function abonnerALaBoite(f: () => void): () => void {
  abonnes.add(f);
  return () => { abonnes.delete(f); };
}

/** Le message à l'écran : le premier de la file, le même objet tant qu'on n'y a pas répondu. */
export function boiteOuverte(): DemandeBoite | null {
  return file[0] ?? null;
}

/** La réponse au message à l'écran ; une réponse à un message déjà fermé ne fait rien. */
export function repondreALaBoite(id: number, oui: boolean): void {
  if (file[0]?.id !== id) return;
  const d = file.shift()!;
  prevenir();
  d.repondre(d.genre === "question" ? oui : true);
}

/** Tenu par `BoiteAttic` tant qu'elle est montée ; rend la file au système quand plus aucune ne l'est. */
export function monterLaBoite(): () => void {
  montees++;
  return () => {
    montees--;
    // UN TOUR D'ATTENTE AVANT DE RENDRE LA FILE : React démonte puis remonte chaque effet au montage,
    // en mode strict, et une boîte qui revient aussitôt reprend sa file.
    setTimeout(() => { if (montees === 0) rendreAuSysteme(); }, 0);
  };
}

function rendreAuSysteme(): void {
  const restes = file.splice(0);
  if (restes.length) prevenir();
  for (const d of restes) d.repondre(parLeSysteme(d.genre, d.message));
}

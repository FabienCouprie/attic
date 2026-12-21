// audio/note.ts — Une note, déclarée une fois.
//
// POURQUOI CE MODULE EXISTE. Le même enregistrement était déclaré dix-neuf fois sous dix-neuf noms,
// `NoteCanon`, `NoteJouee`, `NoteL`, `NoteMarkov`, `Frappe`, `NoteSimple`, et ainsi de suite, en
// trois orthographes : avec `canal` et sans, `velocite` bien écrit et la même en faute. TypeScript étant
// structurel, rien ne s'en plaignait : deux types de mêmes champs sont interchangeables, et la
// division ne se voit qu'au moment où l'on ajoute un champ quelque part et qu'il n'arrive jamais
// ailleurs.
//
// CE QUE CELA A COÛTÉ, MESURÉ. Renommer le champ du type canonique pour compter ses appelants n'a
// fait sortir que trente erreurs, quand `.note` est lu trois cent quarante-six fois : le type ne
// gouvernait pas le code. La faute d'orthographe y était pour beaucoup, puisqu'elle empêchait le
// type canonique de se confondre avec les dix-sept autres, qui écrivaient `velocite` correctement.
//
// AUCUN IMPORT ICI, ET C'EST VOULU. Le type vivait dans `midi.ts`, qui tire la SoundFont, les
// traductions et la bibliothèque MIDI derrière lui. Un module de types n'a rien à faire porter :
// `midi-ordre.ts` existe pour la même raison, afin que le worker Magenta ne tire pas `i18n`.
//
// `audio/formes-note.test.ts` lit les sources et refuse qu'une forme nouvelle paraisse sans
// décision, ou qu'une note soit redéclarée au lieu d'être aliasée.

/**
 * Une note, telle qu'elle circule dans le graphe.
 *
 * Les temps sont en secondes depuis le début, et non en tics : une note ne sait rien du tempo qui
 * l'a produite. La nuance va de zéro à cent vingt-sept, comme en MIDI.
 *
 * LA HAUTEUR EST UN DEMI-TON ENTIER PAR CONVENTION, ET RIEN NE L'IMPOSE. Le champ est un nombre :
 * une fraction y entre sans obstacle, et la conversion en fréquence comme la lecture d'un
 * échantillon la portent jusqu'au son. `audio/microtons.test.ts` sonde ce que chaque chemin en
 * fait, et tient les endroits qui arrondissent. Voir `COMPOSITION-ASSISTEE.md` pour ce que
 * coûterait le passage aux midicents, et pourquoi il se fera dans un type de flux séparé plutôt
 * qu'en changeant celui-ci.
 */
export interface Note {
  /** Le numéro de note MIDI, do central à 60. */
  note: number;
  /** La nuance, de 0 à 127. */
  velocite: number;
  /** Le début, en secondes. */
  debut: number;
  /** La fin, en secondes. */
  fin: number;
  /**
   * Le canal MIDI, de 0 à 15, le dix étant la batterie.
   *
   * FACULTATIF ICI, ET EXIGÉ PAR `NoteMidi`. Le canal n'a de sens qu'au bord, là où l'on écrit un
   * fichier ou l'on choisit un instrument ; une note qui circule entre deux traitements n'en a
   * pas. Les deux cas existaient déjà dans le dépôt, sept types l'exigeaient et cinq le laissaient
   * facultatif : le rendre facultatif ici réunit les douze sans rien casser, et `NoteMidi` reste
   * là pour les fonctions qui ne sauraient pas quoi faire d'une note sans canal.
   */
  canal?: number;
  /**
   * La voix à laquelle la note appartient, zéro pour la première.
   *
   * CE N'EST PAS LE CANAL, ET LES CONFONDRE ÉCRIRAIT MAL. Le canal désigne un instrument ; les deux
   * mains d'un piano en partagent un et n'en forment pas moins deux portées, et deux voix d'un
   * choeur peuvent tenir sur la même. La voix désigne la ligne, c'est-à-dire ce qui se grave sur
   * une portée et se lit d'un seul tenant.
   *
   * LE CHAMP EST SUR LA NOTE, ET NON SUR LA SÉQUENCE. Un découpage gardé à côté des notes,
   * par listes d'indices ou par copies, se désaccorde à la première transformation qui trie ou
   * recopie ; porté par la note, il suit partout où elle va sans que rien n'ait à le savoir.
   * Absent, la séquence est d'une seule voix, ce qu'elle était jusqu'ici.
   */
  voix?: number;
  /**
   * L'écart de hauteur, en demi-tons, que le pitch bend de son canal porte au départ de la note.
   *
   * LA TOUCHE RESTE `note`, ET LA HAUTEUR JOUÉE EST `note + ecart` (`hauteurJouee`). Une note lue
   * dans un fichier MIDI garde son numéro entier, qui choisit la zone d'un échantillon et le tambour
   * d'un kit ; l'écart ne déplace que la fréquence. C'est ce que fait un synthétiseur : le bend ne
   * change pas de touche. Absent, il vaut zéro, et toute note qui ne vient pas d'un fichier MIDI en
   * est là. Lu par `analyserMidi` depuis le 2026-12-05, à la demande de Fabien (`midi-pitch-bend.ts`).
   */
  ecart?: number;
  /**
   * Les changements de cet écart après l'attaque, dans l'ordre du temps : la molette qui bouge pendant
   * que la note sonne, glissando, vibrato ou retour au centre.
   *
   * `ecart` RESTE CELUI DE L'ATTAQUE, et chaque changement pose l'écart en vigueur à partir de son
   * instant, compté en secondes depuis le début de la note, sur la même touche (`ecartA`). La courbe
   * couvre la tenue et une seconde de relâchement, que le synthétiseur fait entendre aussi. Absente
   * quand la molette ne bouge pas : une note sans elle sonne exactement comme avant. Lue par
   * `analyserMidi` depuis le 2026-12-20, décision de Fabien (`midi-pitch-bend.ts`).
   */
  molette?: readonly ChangementEcart[];
}

/** Un changement de l'écart d'une note : son instant, en secondes depuis l'attaque, et l'écart qu'il pose. */
export interface ChangementEcart {
  instant: number;
  ecart: number;
}

/** La hauteur qu'une note fait entendre à son attaque, en demi-tons : sa touche, plus l'écart du pitch bend. */
export function hauteurJouee(n: { note: number; ecart?: number }): number {
  return n.note + (n.ecart ?? 0);
}

/**
 * L'écart d'une note à un instant compté depuis son attaque : le dernier changement de sa molette à
 * cet instant ou avant, ou l'écart d'attaque. Un changement posé à l'instant même s'applique.
 */
export function ecartA(n: { ecart?: number; molette?: readonly ChangementEcart[] }, instant: number): number {
  const m = n.molette;
  if (!m || m.length === 0 || m[0].instant > instant) return n.ecart ?? 0;
  let bas = 0, haut = m.length - 1;
  while (bas < haut) {
    const milieu = (bas + haut + 1) >> 1;
    if (m[milieu].instant <= instant) bas = milieu; else haut = milieu - 1;
  }
  return m[bas].ecart;
}

/**
 * L'écart d'une note et sa molette, à étaler dans une note recopiée champ par champ : `{ ...ecartDe(n) }`.
 *
 * UNE RECOPIE QUI NOMME SES CHAMPS PERD CELUI QU'ELLE NE NOMME PAS, et c'est ainsi qu'un pitch bend
 * lu disparaîtrait avant le rendu. Rien n'est ajouté quand l'écart est nul et que la molette ne bouge
 * pas : la note recopiée reste alors exactement celle d'avant.
 */
export function ecartDe(n: { ecart?: number; molette?: readonly ChangementEcart[] }): { ecart?: number; molette?: readonly ChangementEcart[] } {
  return {
    ...(n.ecart ? { ecart: n.ecart } : {}),
    ...(n.molette && n.molette.length > 0 ? { molette: n.molette } : {}),
  };
}

/** Une note dont le canal est connu : ce qui part vers un fichier MIDI ou un instrument. */
export interface NoteMidi extends Note {
  canal: number;
}

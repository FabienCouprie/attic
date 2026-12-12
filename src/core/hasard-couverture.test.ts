// core/hasard-couverture.test.ts — Où en est la reproductibilité des nœuds ?
//
// La convention du projet : un nœud qui tire au sort porte un paramètre
// « Graine », et n'appelle `Math.random` que pour tirer cette graine quand le
// champ vaut 0. Rien à l'exécution ne signale un nœud qui s'en écarte — le son
// est simplement différent à chaque fois, et on ne s'en aperçoit qu'en voulant
// garder un rendu.
//
// Ce test tient donc l'inventaire, en trois catégories. Il échoue si un fichier
// NOUVEAU appelle `Math.random()` sans y figurer, et si un fichier listé n'en
// appelle plus — de sorte que l'inventaire ne peut ni grossir en douce ni
// rester périmé. Migrer un fichier, c'est le déplacer de SANS_GRAINE vers
// CONFORME.
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const RACINE = join(__dirname, "..");

// 1. Hasard qui ne touche PAS au rendu : identifiants de messages vers un
//    worker, identifiants d'éléments DOM, position d'un nœud déposé sur le
//    canevas, navigation dans une vue. Rien de tout cela n'a à être rejouable.
const HORS_RENDU = new Set([
  "core/hasard.ts",                    // c'est lui qui tire la graine d'un nœud
  "plugins/legende-image.ts",
  "plugins/sherpa-asr.ts",
  "plugins/speech-to-text.ts",
  "plugins/tts-francais.ts",
  "plugins/tts-kokoro.ts",
  "plugins/tts-piper.ts",
  "plugins/tts.ts",
  // Le tirage vivait dans `plugins/vexflow.ts` avant que les aides de notation en soient sorties ;
  // il est dans celles-ci, et n'a pas bougé d'une ligne.
  "plugins/vexflow-notation.ts",
  // La place au hasard d'un nœud posé sans position (boutons « ➕ » de la barre des méta-composants)
  // vivait dans `ui/App.tsx` avec `ajouterNoeud` ; elle l'a suivi dans ce crochet, sans changer.
  "ui/hooks/usePoseDeNoeud.ts",
  // Le tirage vivait dans `ui/vues.tsx` avant que ce fichier soit découpé par domaine ; il est dans
  // la vue du lecteur de musique, et n'a pas bougé d'une ligne.
  "vues-domaine/vues-lecteur.tsx",
  // Le bouton « Nouveau tour » du quiz tire une graine et l'ÉCRIT dans le paramètre « Graine » du
  // nœud, qui reste visible et se sauvegarde avec le projet. Le tirage est donc exactement ce que la
  // convention demande — retrouvable —, simplement fait depuis la vue plutôt qu'à l'exécution.
  "vues-domaine/Quiz.tsx",
]);

// 2. Conformes à la convention : le nœud porte une graine, et `Math.random`
//    ne sert qu'à en tirer une quand le champ vaut 0. Vérifié structurellement
//    plus bas, pas seulement déclaré ici.
const CONFORME = new Set([
  "audio/multi-reservoir.ts",
  "audio/reservoir.ts",
  "plugins/bruitage-ia.ts",
  "plugins/carte-sonore.ts",
  "plugins/coordonnees-sur-carte.ts",
  "plugins/couleur-suno-ia.ts",
  "plugins/galerie-exposition.ts",
  "plugins/generateur-paroles.ts",
  "plugins/pochette-svg.ts",
  "plugins/texte-image.ts",
  "plugins/textgen.ts",
]);

// 3. La dette : le hasard s'entend (ou se voit) et aucune graine ne le tient.
//    Chaque entrée ici est un nœud qui rend un résultat différent à chaque
//    exécution, sans aucun moyen de retrouver le précédent.
//
//    VIDE — les neuf fichiers qui s'y trouvaient (batterie, camelot, couleurs,
//    effets-temporel, generation, griffin-lim, midi, palette-harmonique,
//    magenta-helpers) ont reçu une graine sur les nœuds qui les appellent. La
//    catégorie reste déclarée : c'est là qu'atterrit un nouveau nœud qui tire
//    au sort sans paramètre, plutôt que de passer inaperçu.
const SANS_GRAINE = new Set<string>([]);

// 4. La substitution BORNÉE de `Math.random`, le temps d'un rendu, puis restaurée.
//
//    POURQUOI CETTE CATÉGORIE EXISTE, ET CE QU'ELLE A COÛTÉ DE NE PAS EXISTER. « Boîte à groove »
//    annonçait « graine 4242 » dans son propre message et rendait deux sons différents sur deux
//    passes du banc : 0,172357839 puis 0,170609203. Sa génération MIDI était bien semée ; son rendu
//    de batterie ne l'était pas. La cause, instrumentée dans l'application : **441 001 appels à
//    `Math.random` pendant un seul rendu**, tous dans Tone — 441 000 pour remplir le tampon de bruit
//    blanc, et un pour choisir le décalage de départ de la frappe dans ce tampon. Tone n'expose
//    aucune graine, et ses voix à bruit sont la caisse claire et le clap.
//
//    LES DEUX AUTRES VOIES ONT ÉTÉ PESÉES. Réécrire ces deux voix avec notre propre bruit respectait
//    ce garde sans exception, mais déplaçait toutes les empreintes d'un rendu contenant une batterie
//    pour un changement que personne n'entend, un bruit blanc valant statistiquement n'importe quel
//    autre. Laisser le défaut gardait un composant qui ment sur son propre message.
//
//    CE QUI REND L'EXCEPTION TENABLE, et sans quoi elle ne serait qu'une tolérance : la fenêtre est
//    SYNCHRONE — Tone consomme son hasard dans le rappel de `Offline`, non pendant l'attente du
//    rendu —, chaque échantillon REPART d'une graine propre, et la restauration est exigée
//    structurellement ci-dessous ET éprouvée sur le chemin d'exception par
//    `audio/hasard-borne.test.ts`.
const SUBSTITUTION_BORNEE = new Set<string>([
  "audio/tone-synths.ts",
]);

function fichiersSource(dossier: string, acc: string[] = []): string[] {
  for (const entree of readdirSync(dossier)) {
    const chemin = join(dossier, entree);
    if (statSync(chemin).isDirectory()) { fichiersSource(chemin, acc); continue; }
    if (!/\.tsx?$/.test(entree) || /\.test\.tsx?$/.test(entree)) continue;
    acc.push(chemin);
  }
  return acc;
}

/** Les lignes appelant `Math.random()`, fichier par fichier (chemins relatifs à src/). */
function lignesAvecMathRandom(): Map<string, string[]> {
  const par = new Map<string, string[]>();
  for (const chemin of fichiersSource(RACINE)) {
    // `Math.random()` avec ses parenthèses : la forme `= Math.random` est au
    // contraire le repli attendu d'un module DSP dont l'appelant n'a pas
    // fourni de générateur.
    const lignes = readFileSync(chemin, "utf8").split("\n").filter((l) => l.includes("Math.random()"));
    if (lignes.length) par.set(relative(RACINE, chemin).split(sep).join("/"), lignes);
  }
  return par;
}

describe("couverture des graines", () => {
  it("aucun fichier n'appelle Math.random() en dehors de l'inventaire", () => {
    const connus = new Set([...HORS_RENDU, ...CONFORME, ...SANS_GRAINE, ...SUBSTITUTION_BORNEE]);
    const inattendus = [...lignesAvecMathRandom().keys()].filter((f) => !connus.has(f)).sort();
    expect(inattendus, [
      "Ces fichiers appellent Math.random() sans figurer dans l'inventaire.",
      "La convention du projet est une graine PAR NŒUD :",
      '    { nom: "Graine", nomEn: "Seed", plage: [0, 999999], pas: 1, defaut: 0 }',
      '    const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));',
      "puis afficher `graine` dans le message du nœud, sans quoi un rendu tiré",
      "au sort ne peut plus être retrouvé.",
      "Si le tirage ne touche pas au rendu (identifiant, position), ajoutez le",
      "fichier à HORS_RENDU en disant pourquoi.",
    ].join("\n")).toEqual([]);
  });

  it("l'inventaire ne contient pas de fichier déjà migré ou disparu", () => {
    // Sans ce garde-fou l'inventaire ne se vide jamais : on migre un fichier,
    // on oublie de l'en retirer, et il reste « autorisé » indéfiniment.
    const restants = new Set(lignesAvecMathRandom().keys());
    const perimes = [...HORS_RENDU, ...CONFORME, ...SANS_GRAINE].filter((f) => !restants.has(f)).sort();
    expect(perimes, "Fichiers inventoriés qui n'appellent plus Math.random() : à retirer.").toEqual([]);
  });

  it("les fichiers dits conformes le sont vraiment", () => {
    // Vérification STRUCTURELLE et non déclarative : dans un fichier conforme,
    // chaque appel doit soit servir à tirer une graine (la ligne parle de
    // graine/seed), soit fabriquer un identifiant unique (`toString(36)`).
    // Un tirage qui touche au rendu sans passer par une graine échoue ici.
    const par = lignesAvecMathRandom();
    const fautives: string[] = [];
    for (const f of CONFORME) {
      for (const ligne of par.get(f) ?? []) {
        const tireUneGraine = /graine|seed/i.test(ligne);
        const fabriqueUnId = ligne.includes("toString(36)");
        if (!tireUneGraine && !fabriqueUnId) fautives.push(`${f} : ${ligne.trim()}`);
      }
    }
    expect(fautives, "Appels qui ne tirent pas une graine dans un fichier dit conforme.").toEqual([]);
  });

  it("aucun nœud ne remplace Math.random globalement", () => {
    // Le générateur de script IA le faisait, sans jamais le restaurer : après
    // une exécution, tout le reste de l'application tirait sur son générateur
    // congruentiel. Une graine par nœud n'a de sens que si un nœud ne peut pas
    // détourner le hasard des autres.
    const coupables = fichiersSource(RACINE)
      .filter((c) => /Math\.random\s*=/.test(readFileSync(c, "utf8")))
      .map((c) => relative(RACINE, c).split(sep).join("/"))
      .filter((f) => !SUBSTITUTION_BORNEE.has(f));
    expect(coupables).toEqual([]);
  });

  it("une substitution déclarée bornée RESTAURE dans un finally", () => {
    // CE QUI SÉPARE UNE SUBSTITUTION BORNÉE D'UN DÉTOURNEMENT est la restauration, et c'est
    // exactement ce que le fichier fautif d'origine n'avait pas. L'inscrire dans un inventaire ne
    // suffit donc pas : on l'exige dans le texte. Le comportement, lui, est éprouvé sur le chemin
    // d'exception par `audio/hasard-borne.test.ts` — une forme ne prouve pas un comportement, mais
    // elle attrape la relecture distraite qui déplacerait l'affectation hors du `try`.
    const sansFilet: string[] = [];
    for (const f of SUBSTITUTION_BORNEE) {
      const source = readFileSync(join(RACINE, f), "utf8");
      if (!/finally\s*\{[^}]*Math\.random\s*=/.test(source)) sansFilet.push(f);
    }
    expect(sansFilet, [
      "Un fichier déclaré « substitution bornée » ne restaure pas Math.random dans un finally.",
      "Sans restauration garantie, une exception laisse toute l'application sur le générateur semé.",
    ].join("\n")).toEqual([]);
  });

  it("les modules DSP migrés acceptent une source de hasard", () => {
    // Attrape la régression la plus probable : quelqu'un rétablit
    // `Math.random()` dans un module migré, et sa sortie redevient
    // silencieusement irreproductible.
    for (const f of ["audio/bruit.ts", "audio/convolution.ts", "audio/random-slice.ts"]) {
      const source = readFileSync(join(RACINE, f), "utf8");
      expect(source, f).toContain("hasard");
      expect(source.includes("Math.random()"), `${f} rappelle Math.random()`).toBe(false);
    }
  });
});

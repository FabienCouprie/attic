// audio/compositeur-grille-defaut.ts — La grille de vocabulaire que porte le compositeur avant toute
// retouche : les rôles, leurs réglages, et les mots d'une phrase qui les changent.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 3 (plan du 2026-11-28). ÉCRITE POUR ATTIC (décision D8) :
// rien n'y vient des XML de SoundHelix. Les réglages des rôles sont ceux de l'exemple « Un morceau à
// la SoundHelix » ; ceux de la valse, ceux de l'exemple « Une valse à la SoundHelix » ; le reste est
// écrit ici. Les noms de réglages sont les noms français des nœuds, dans les deux langues, pour qu'on
// les retrouve dans l'inspecteur ; seuls les titres de section changent avec la langue.

/** Une section : son titre dans les deux langues, et ses lignes. */
interface Section { fr: string; en: string; lignes: string[] }

const ENTETE_FR = [
  "# Grille du compositeur : une ligne par entrée.",
  "#   mot | synonyme | synonym => cible.Réglage=valeur ; autre=valeur",
  "# {voix} vise le rôle nommé dans la même proposition ; {n} prend un nombre, {note} un nom de note.",
  "# [toujours] se pose avant la phrase ; [bloc nom] porte des lignes qu'une valeur @nom cite.",
];
const ENTETE_EN = [
  "# The composer's grid: one entry per line.",
  "#   word | synonym => target.Setting=value ; other=value",
  "# {voix} targets the role named in the same clause; {n} takes a number, {note} a note name.",
  "# [always] applies before the phrase; [block name] holds lines that a value @name cites.",
];

const SECTIONS: Section[] = [
  { fr: "voix", en: "voices", lignes: [
    "la mélodie | mélodie | le thème | thème | le chant | melody | the melody | tune | theme => voix=melodie",
    "la basse | basse | bass | the bass | bassline => voix=basse",
    "l'accompagnement | accompagnement | les accords | accords | accompaniment | chords | comp => voix=accomp",
    "l'arpège | arpège | les arpèges | arpèges | arpeggio | arpeggios => voix=arpege",
    "la nappe | nappe | le fond | pad | the pad => voix=nappe",
    "le contrechant | contrechant | contre chant | countermelody | counter melody => voix=contre",
    "la batterie | batterie | les percussions | percussions | drums | the drums => voix=batterie",
    "les claves | claves | clave => voix=claves",
  ] },
  { fr: "liaisons", en: "links", lignes: [
    "et | puis | mais | ensuite | and | then | but => liaison=efface",
    "avec | with => liaison=ouvre",
    "sans | without | no => liaison=coupe ; {voix}.present=non",
  ] },
  { fr: "mots vides", en: "stop words", lignes: [
    "un | une | le | la | les | l | des | de | du | d | au | aux | à | qui | est | sont | très | bien =>",
    "a | an | the | of | in | at | to | on | for | is | are | very =>",
  ] },
  { fr: "toujours", en: "always", lignes: [
    "=> ensemble=nappe,basse,arpege,accomp,contre,melodie,batterie ; voix-principale=melodie ; graine=1 ; mode=mineur",
    "=> harmonie.Mesures=64",
    "=> nappe.genre=nappe ; nappe.part=50-90 ; nappe.longueur=2- ; nappe.Vélocité=45 ; nappe.Instrument=91",
    "=> basse.genre=accord ; basse.part=50-90 ; basse.entree=1-3 ; basse.longueur=2- ; basse.Motif=0/3,0/1,-/2,0/2,+/4,0/2,-/2 ; basse.Transposition=-12 ; basse.Vélocité=90 ; basse.Instrument=39",
    "=> arpege.genre=arpege ; arpege.part=30-70 ; arpege.longueur=2- ; arpege.Transposition=12 ; arpege.Vélocité=70 ; arpege.Instrument=0",
    "=> accomp.genre=accord ; accomp.part=30-70 ; accomp.longueur=2- ; accomp.Motif=-/2,0/2,-/2,0~/2,-/2,0/2,-/2,0/2 ; accomp.Voix parallèles=0,1,2 ; accomp.Vélocité=75 ; accomp.Instrument=0",
    "=> contre.genre=accord-hasard ; contre.part=10-40 ; contre.entree=5- ; contre.longueur=2- ; contre.muette ; contre.Transposition=-12 ; contre.Vélocité=75 ; contre.Instrument=39",
    "=> contre.hasard.Plan=A1,A2,A1,B1 ; contre.hasard.Décalages=0,1,2,3 ; contre.hasard.Probabilité de liaison=15",
    "=> melodie.genre=melodie ; melodie.part=20-50 ; melodie.entree=5- ; melodie.sortie=3- ; melodie.segments=1-3 ; melodie.longueur=2- ; melodie.Transposition=12 ; melodie.Hauteur min=0 ; melodie.Hauteur max=12 ; melodie.Instrument=1",
    "=> batterie.genre=batterie ; batterie.part=40-80 ; batterie.entree=3- ; batterie.longueur=2- ; batterie.Lignes=@batterie-binaire ; batterie.Vélocité=85",
    "=> batterie.fragments.Plan=A1,A2,A1,B1 ; batterie.crescendo.Vélocité min=150 ; batterie.crescendo.Vélocité max=950 ; batterie.crescendo.Exposant=2",
    "=> batterie.roulement.Percussions visées=38 ; batterie.roulement.Mode=remplacer ; batterie.cymbale.Percussions visées=49 ; batterie.cymbale.Mode=ajouter",
    "=> claves.genre=claves ; claves.part=20-50 ; claves.entree=5- ; claves.longueur=2- ; claves.euclide.Pas=16 ; claves.euclide.Frappes=5 ; claves.euclide.Percussion=75 ; claves.euclide.Vélocité=70 ; claves.euclide.Accent=15",
    // LE NIVEAU D'UNE VOIX JOUÉE PAR UN SON (lot 5) : le mélangeur audio additionne sans borner, et deux
    // samplers à 80 % portaient la crête de « Une valse à deux sons, composée » à 0,983.
    "=> nappe.sampler.Volume=50 ; basse.sampler.Volume=50 ; arpege.sampler.Volume=50 ; accomp.sampler.Volume=50 ; contre.sampler.Volume=50 ; melodie.sampler.Volume=50",
  ] },
  { fr: "mesure et genre", en: "metre and genre", lignes: [
    "valse | waltz | valse viennoise | viennese waltz => harmonie.Temps par mesure=3 ; harmonie.Tempo=150 ; harmonie.Motifs d'accords=@accords-valse ; harmonie.Tables d'accords=@tables-valse ; groove.Groove=90,90,110,110,100,100 ; groove.Tics par temps=2 ; accomp.Motif=-/4,0/3,-/1,0/3,-/1 ; basse.Motif=0/4,-/8,2/4,-/4,+/4 ; arpege.Motif=@arpege-valse ; melodie.Motif=#/4,+/4,+/4,#/8,-/4,+/4,+/2,+/2,+/4,#/12 ; melodie.Mélodies par section=1,2 ; batterie.Lignes=@batterie-valse ; batterie.fragments.Fragments=@fragments-valse ; claves.euclide.Pas=12 ; claves.euclide.Durée d'un pas=croche",
    "marche | march => harmonie.Temps par mesure=2 ; harmonie.Tempo=112 ; groove.Groove=100 ; batterie.Lignes=@batterie-marche ; batterie.part=60-90",
    "ballade | ballad => harmonie.Tempo=72 ; batterie.Vélocité=60 ; nappe.Vélocité=55",
    "berceuse | lullaby => harmonie.Tempo=66 ; harmonie.Temps par mesure=3 ; batterie.present=non ; groove.Groove=100 ; accomp.Motif=-/4,0/3,-/1,0/3,-/1",
    "menuet | minuet => harmonie.Temps par mesure=3 ; harmonie.Tempo=108 ; groove.Groove=100 ; batterie.Lignes=@batterie-valse",
    "hymne | choral | hymn | chorale => harmonie.Tempo=80 ; batterie.present=non ; accomp.Motif=0/16 ; groove.Groove=100",
    "chanson | song => harmonie.Tempo=104 ; groove.Groove=104,96",
    "rock | binaire => harmonie.Temps par mesure=4 ; harmonie.Tempo=120 ; groove.Groove=100 ; batterie.Lignes=@batterie-binaire",
    "en {n} temps | à {n} temps | {n} temps | in {n} beats => harmonie.Temps par mesure={n}",
  ] },
  { fr: "tempo", en: "tempo", lignes: [
    "très lent | très lente | very slow => harmonie.Tempo=56",
    "lent | lente | slow => harmonie.Tempo=72",
    "modéré | modérée | moderate => harmonie.Tempo=96",
    "allant | allante | allègre | flowing => harmonie.Tempo=112",
    "vif | vive | lively => harmonie.Tempo=132",
    "rapide | fast | quick => harmonie.Tempo=150",
    "très rapide | very fast => harmonie.Tempo=172",
    "{n} bpm | tempo {n} | à {n} => harmonie.Tempo={n}",
  ] },
  { fr: "couleur", en: "colour", lignes: [
    "sombre | mineur | triste | mélancolique | dark | minor | sad => mode=mineur ; harmonie.Motifs d'accords=@accords-sombres ; harmonie.Registre=1",
    "lumineux | lumineuse | majeur | joyeux | joyeuse | gai | bright | major | happy | joyful => mode=majeur ; harmonie.Motifs d'accords=@accords-lumineux ; harmonie.Registre=5",
  ] },
  { fr: "densité", en: "density", lignes: [
    "dépouillé | dépouillée | sobre | intime | sparse | intimate => matrice.Voix actives min=1 ; matrice.Voix actives max=3",
    "dense | plein | pleine | riche | full | rich => matrice.Voix actives min=4 ; matrice.Voix actives max=7",
    "seulement | uniquement | rien que | only | just => seulement",
    "tutti | toutes les voix | tout l'orchestre | everyone | all voices => ensemble=nappe,basse,arpege,accomp,contre,melodie,batterie,claves ; matrice.Voix actives max=8",
  ] },
  { fr: "forme", en: "form", lignes: [
    "entrée progressive | qui s'ouvre peu à peu | gradual entry | builds up => matrice.Entrée=1,2,3,4",
    "tous dès le début | toutes dès le début | all from the start => matrice.Entrée=8",
    "fin en fondu | qui s'éteint | fade out | fades out => matrice.Sortie=3,2,1",
    "fin nette | fin brusque | abrupt ending | clean ending => matrice.Sortie=",
    "court | courte | short => harmonie.Mesures=32",
    "long | longue => harmonie.Mesures=128",
    "{n} mesures | {n} bars => harmonie.Mesures={n}",
    "entre tard | entrent tard | arrive tard | comes in late | come in late => {voix}.entree=6-",
    "entre tôt | entrent tôt | dès le début | comes in early | come in early | from the start => {voix}.entree=1-2",
    "sort tôt | sortent tôt | se tait tôt | leaves early | leave early => {voix}.sortie=4-",
    "discret | discrète | discrets | discrètes | discreet | in the background => {voix}.part=10-30 ; {voix}.Vélocité=55",
    "omniprésent | omniprésente | partout | everywhere => {voix}.part=80-100",
  ] },
  { fr: "instruments", en: "instruments", lignes: [
    "piano => {voix}.Instrument=0", "piano clair | bright piano => {voix}.Instrument=1",
    "piano électrique | electric piano => {voix}.Instrument=4", "clavecin | harpsichord => {voix}.Instrument=6",
    "célesta | celesta => {voix}.Instrument=8", "glockenspiel => {voix}.Instrument=9",
    "boîte à musique | music box => {voix}.Instrument=10", "vibraphone => {voix}.Instrument=11",
    "marimba => {voix}.Instrument=12", "xylophone => {voix}.Instrument=13",
    "orgue | organ => {voix}.Instrument=19", "orgue électrique | drawbar organ => {voix}.Instrument=16",
    "accordéon | accordion => {voix}.Instrument=21", "harmonica => {voix}.Instrument=22",
    "guitare | guitar => {voix}.Instrument=24", "guitare acoustique | acoustic guitar => {voix}.Instrument=25",
    "guitare électrique | electric guitar => {voix}.Instrument=27", "guitare saturée | overdriven guitar => {voix}.Instrument=29",
    "la basse acoustique | basse acoustique | acoustic bass => voix=basse ; {voix}.Instrument=32",
    "la basse électrique | basse électrique | electric bass => voix=basse ; {voix}.Instrument=33",
    "la basse fretless | basse fretless | fretless bass => voix=basse ; {voix}.Instrument=35",
    "la basse synthé | basse synthé | synth bass => voix=basse ; {voix}.Instrument=39",
    "violon | violin => {voix}.Instrument=40", "alto | viola => {voix}.Instrument=41",
    "violoncelle | cello => {voix}.Instrument=42", "contrebasse | double bass | contrabass => {voix}.Instrument=43",
    "pizzicato => {voix}.Instrument=45", "harpe | harp => {voix}.Instrument=46",
    "cordes | strings => {voix}.Instrument=48", "cordes lentes | slow strings => {voix}.Instrument=49",
    "chœur | choeur | choir => {voix}.Instrument=52", "voix humaine | voice => {voix}.Instrument=53",
    "trompette | trumpet => {voix}.Instrument=56", "trombone => {voix}.Instrument=57",
    "tuba => {voix}.Instrument=58", "cor | horn | french horn => {voix}.Instrument=60",
    "cuivres | brass => {voix}.Instrument=61", "saxophone | sax => {voix}.Instrument=65",
    "hautbois | oboe => {voix}.Instrument=68", "cor anglais | english horn => {voix}.Instrument=69",
    "basson | bassoon => {voix}.Instrument=70", "clarinette | clarinet => {voix}.Instrument=71",
    "piccolo => {voix}.Instrument=72", "flûte | flute => {voix}.Instrument=73",
    "flûte à bec | recorder => {voix}.Instrument=74", "flûte de pan | pan flute => {voix}.Instrument=75",
    "la nappe chaude | nappe chaude | warm pad => voix=nappe ; {voix}.Instrument=89",
    "la nappe chorale | nappe chorale | choir pad => voix=nappe ; {voix}.Instrument=91",
    "synthé | synthétiseur | synth => {voix}.Instrument=80",
  ] },
  { fr: "groove", en: "groove", lignes: [
    "droit | carré | straight => groove.Groove=100",
    "swing léger | légèrement balancé | light swing => groove.Groove=110,90",
    "swing | swingué | balancé | swung => groove.Groove=120,80",
    "shuffle | ternaire => groove.Groove=133,67",
    "viennois | viennoise | viennese => groove.Groove=90,90,110,110,100,100 ; groove.Tics par temps=2",
    "humain | souple | human | loose => groove.Groove=104,96,102,98",
  ] },
  { fr: "batterie", en: "drums", lignes: [
    "la batterie légère | batterie légère | light drums => voix=batterie ; batterie.Vélocité=60",
    "la batterie forte | batterie forte | loud drums => voix=batterie ; batterie.Vélocité=100",
    "sans roulement | no fill | no fills => batterie.roulement.present=non",
    "sans cymbale | no cymbal => batterie.cymbale.present=non",
    "cymbale à chaque entrée | cymbal on every entry => batterie.cymbale.Avant=-{voix} ; batterie.cymbale.Après=+{voix}",
  ] },
  { fr: "tonalité", en: "key", lignes: [
    "en {note} mineur | in {note} minor => tonalite={note} ; mode=mineur",
    "en {note} majeur | in {note} major => tonalite={note} ; mode=majeur",
    "en {note} => tonalite={note}",
  ] },
  { fr: "variante", en: "variation", lignes: [
    "graine {n} | variante {n} | seed {n} | variation {n} => graine={n}",
  ] },
  // LES SONS (lot 5) : une voix jouée par le son branché sur l'entrée « Son {n} » du compositeur.
  { fr: "sons", en: "sounds", lignes: [
    "au son {n} | sur le son {n} | joue le son {n} | with sound {n} | on sound {n} | plays sound {n} => {voix}.son={n}",
  ] },
  { fr: "bloc batterie-binaire", en: "block batterie-binaire", lignes: [
    "36  {voix}  0,-,-,-,-,-,0,-,0,-,-,-,-,-,-,-", "38  {voix}  -/4,0/4:900,-/4,0/4:900",
    "42  {voix}  E(5,8,0:550,-)", "46  {voix}  -/6,0/2:650",
  ] },
  { fr: "bloc batterie-valse", en: "block batterie-valse", lignes: [
    "36  {voix}  0/4,-/8", "42  {voix}  -/4,0/4:550,0/4:550", "38  {voix}  -/12,-/8,0/4:500",
  ] },
  { fr: "bloc batterie-marche", en: "block batterie-marche", lignes: [
    "36  {voix}  0/4,-/4", "38  {voix}  -/4,0/2:850,0/1:550,0/1:550", "42  {voix}  (0/2:450)*4",
  ] },
  { fr: "bloc fragments-valse", en: "block fragments-valse", lignes: [
    "A : 0/4,-/8 | 0/4,-/4,-/2,0/2", "B : 0/4,-/8 | 0/2,0/2,-/8",
  ] },
  { fr: "bloc accords-valse", en: "block accords-valse", lignes: [
    "Am/6,E7/6,+Am/6,Dm/3,E/3,+F/6,C/6,+Dm/6,E7/6",
    "Am/6,E7/6,+Am/6,Dm/3,E/3,+1/6,1!5/6,+0/6,E7/6",
    "Am/3,G/3,F/3,E/3,+Am/3,G/3,F/3,E7/3,+F/6,G/6,+Am/6,E7/6",
  ] },
  { fr: "bloc tables-valse", en: "block tables-valse", lignes: ["Dm,Dm,F", "F,C,G,Dm"] },
  { fr: "bloc arpege-valse", en: "block arpege-valse", lignes: [
    "0,1,2,3,2,1", "0,1,2,3,4,3,2,1,2,3,2,1", "0/2,1,2,3/2,4,5,6/2,5,4,3/2,2,1,0/2,1,2,3/2,2,1",
  ] },
  { fr: "bloc accords-sombres", en: "block accords-sombres", lignes: [
    "Am/4,Dm/4,F/4,E/4", "Am/8,Dm/4,E7/4", "Am/4,G/4,F/4,E7/4",
  ] },
  { fr: "bloc accords-lumineux", en: "block accords-lumineux", lignes: [
    "C/4,G/4,Am/4,F/4", "C/8,F/4,G/4", "F/4,G/4,Em/4,Am/4",
  ] },
];

/** La grille par défaut, ses titres et ses commentaires dans la langue dite. */
export function grilleParDefaut(langue: "fr" | "en"): string {
  const entete = langue === "en" ? ENTETE_EN : ENTETE_FR;
  return [entete.join("\n"), ...SECTIONS.map((s) => `[${langue === "en" ? s.en : s.fr}]\n${s.lignes.join("\n")}`)].join("\n\n");
}

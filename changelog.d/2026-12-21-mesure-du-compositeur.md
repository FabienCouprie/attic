### Added

- **« HARMONIE PAR MOTIFS » A UN RÉGLAGE « DIVISION DU TEMPS », QUI ÉCRIT LE 6/8 ET LE 12/8.** À Binaire, le défaut, le
  temps est une noire, et le fichier rendu est celui d'avant, à l'octet près. À Ternaire, le temps est une noire pointée :
  deux temps s'écrivent 6/8, trois 9/8, quatre 12/8, et une grille qui n'est pas un multiple de trois est triplée. Les voix,
  la batterie et la matrice qui relisent l'harmonie y retrouvent leurs temps. Voir « Fixed ».

### Fixed

- **« COMPOSER À LA SOUNDHELIX » DIT LA MESURE QU'IL REFUSE, ET ÉCRIT SON 6/8 ET SON 12/8 SOUS LEUR NOM.** Demande de Fabien
  du 2026-12-21 (« Vérifie si les mesure tempo mode gamme de la mélodie de soundhelix sortent bien ce qu'il doivent
  sortir », puis « Oui, corrige les trois »). Les quatre réglages arrivent au bon nœud, relevé sur les vingt styles et 874
  câbles. Le tempo, le mode et la gamme sortent juste ; la mesure avait deux défauts.
  - **Une mesure refusée se lit dans le message.** Un style n'écrit des motifs que pour quelques mesures : 23 des 120
    couples de style et de mesure. Un tango en 3/4 restait en 4/4 sous « 1 écart ». Le message dit maintenant « Tango n'a
    pas de motifs en 3/4 : il garde 4/4 », dans les deux langues.
  - **Le 6/8 s'annonçait 2/4, et le 12/8, 4/4.** Le rythme était ternaire, mais l'harmonie, les voix, la batterie et le
    morceau mêlé écrivaient des noires là où le temps est une noire pointée. Ils écrivent 6/8 et 12/8, avec le tempo et la
    résolution qui vont avec (`src/audio/soundhelix-mesure.ts`). Le blues, en 12/8 par défaut, est concerné, comme la
    marche en 6/8, la ballade et le rock en 12/8.
  - **Le son est le même.** Vingt morceaux joués jusqu'au groove, avant et après : mêmes notes, mêmes hauteurs, mêmes
    canaux. Plus grand écart de départ : 0 en 2/4, 3/4 et 4/4, 0,26 ms en 6/8 et 12/8, 1,4 ms sous « Shuffle ».
  - **« Groove » compte ses pas par noire**, et sa notice le dit. Le compositeur écrit donc le swing d'un temps ternaire en
    doubles croches, 120,120,120,80,80,80 pour 120,80, et chaque note se pose où elle se posait.
  - **Un 6/8 venu d'ailleurs se lit comme avant**, quand sa signature compte vingt-quatre horloges par battement. Un graphe
    déjà posé garde ses réglages : il s'annonce sous sa mesure une fois recomposé.
- **« MIDI VERS ABC » GARDE LES TRIOLETS ET LES DOUBLES CROCHES D'UN FICHIER À PEU DE TICKS PAR NOIRE.** Relevé le
  2026-12-21 sur les voix du compositeur, qui en ont quatre ou six. La tolérance d'un tick y valait une double croche : la
  partition fondait ces notes en accords et annonçait « grille exacte », aucune note déplacée. La tolérance reste d'un tick,
  et ne dépasse plus un quatre-vingt-seizième de noire ; à 96 ticks par noire et plus, rien ne change.

### Fixed

- **« MIDI À L'ENVERS » GARDE À CHAQUE NOTE SON INSTRUMENT.** Dans 119 des 4 428 fichiers lus du Lakh MIDI
  Dataset (un sur quarante), 21 032 notes sur 17,3 millions changeaient d'instrument une fois le fichier
  retourné, alors que la notice promet le contraire. Le défaut a été vu en corrigeant le rendu au
  SoundFont, qui jouait un seul instrument par canal et le cachait.
  - **Quatre causes**, relevées canal par canal :
    - deux passages au même programme et à deux banques (61 canaux, 9 282 notes) : la banque était
      réémise seule, et une banque n'agit qu'avec le programme qui la suit ;
    - une banque écrite après le dernier programme du canal (21 canaux, 10 001 notes) : la lecture
      l'applique à ce programme, le fichier retourné ne le faisait pas ;
    - des notes placées avant le premier programme (57 canaux, 1 571 notes) : elles passaient au piano,
      au lieu de jouer ce premier programme ;
    - des notes d'un même canal qui finissent ensemble avec deux instruments (26 canaux, 178 notes).
  - **La correction** (`src/audio/midi-envers.ts`) : l'instrument de chaque note vient de la règle de
    lecture elle-même (`src/audio/midi-programmes.ts`), et le programme se réécrit dès que la banque
    change. Un canal sans programme n'en reçoit toujours pas.
  - **Ce qui reste** : 185 notes au même compte, 217 en suivant chaque note, dans 23 fichiers, dont 20 en
    ont quatre ou moins. Des notes qui finissaient ensemble partent ensemble dans le retourné, et un canal
    ne joue qu'un instrument à la fois : elles jouent toutes celui du plus grand nombre. La notice le dit.
  - **Retourner deux fois rend le morceau de départ**, instruments compris, à ces notes près. L'épreuve
    d'avant comparait les réglages écrits, et ne pouvait pas voir le défaut ; elle compare maintenant
    l'instrument que la lecture donne à chaque note. Six fichiers coupés, dont une piste n'a pas de fin,
    rendent en plus les notes que la lecture y abandonne ouvertes ; c'était déjà le cas.
  - **Éprouvé dans l'application**, SoundFont FluidR3 chargé, sur deux vrais fichiers, avec l'ancien module
    puis le nouveau. Dans l'un, 204 notes de « Slow Violin » passaient au violon ordinaire et le gardent
    maintenant ; le son du composant ne change que de 55,7 s à 155,5 s, là où elles jouent. Dans l'autre,
    133 notes de guitare passaient au piano et restent à la guitare. Le son a été mesuré, pas écouté.

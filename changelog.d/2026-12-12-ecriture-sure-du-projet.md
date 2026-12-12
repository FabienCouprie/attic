### Fixed

- **UNE MORT D'ATTIC PENDANT L'ENREGISTREMENT NE LAISSE PLUS UN PROJET COUPÉ ET ILLISIBLE : L'ANCIEN FICHIER RESTE ENTIER.** Décision D18-A de Fabien du 2026-12-12, prise sur la mesure du même jour. Ctrl+S, la sauvegarde automatique, celle de la fermeture et « Enregistrer sous » vidaient le fichier, puis le réécrivaient.
  - **Ce qui se passait, mesuré dans l'application** (Electron, profil jetable). Le principal a été abattu, comme par un `taskkill /F`, pendant l'écriture d'un projet de 20 Mo par `fichier:ecrire`. Le projet d'avant, 2 752 octets qui se relisaient, est devenu 2,5 Mio de JSON coupé : ni l'ancien, ni le neuf.
  - **Ce qui change** (`electron/ecriture-sure.cjs`, neuf). `fichier:ecrire` et `fichier:sauvegarder` écrivent d'abord un temporaire à côté de la cible (`<nom>.<…>.attic-tmp`), le poussent sur le disque, le ferment, puis le renomment par-dessus la cible.
    - Mesuré sous Windows le même jour : renommer par-dessus un fichier qu'un autre programme tient ouvert échoue (EPERM), même quand il partage tout. Un renommage refusé (EPERM, EBUSY, EACCES) s'écrit donc en place, comme avant, et le journal du principal le dit (« en place »).
    - Une écriture du temporaire qui échoue, un disque plein par exemple, ne se replie pas : elle viderait aussi la cible. L'échec remonte, et l'ancien fichier reste entier.
    - Un lien symbolique s'écrit au travers, comme avant.
  - **Éprouvé dans l'application**, Electron sur la branche, avec un profil jetable.
    - Le principal a été abattu dès que le temporaire d'un projet de 20 Mo avait des octets (1 Mio). Le projet est resté à 2 752 octets et se relit. Le temporaire inachevé reste à côté du projet.
    - Un projet tenu par un autre programme qui partage l'écriture s'écrit en place (11,2 ms pour 1 Mo). Verrouillé en lecture seule, il est refusé (EBUSY) et reste entier, comme avant.
    - L'écriture prend plus de temps, surtout pour pousser le contenu sur le disque : 8,4 ms pour 1 Mo, 73,5 ms pour 20 Mo et 369 ms pour 100 Mo, contre 5,4, 51 et 226 ms avant, aller-retour par le pont compris.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` propre sur les trois fichiers touchés. Vitest sur `electron/` et `src/docs` : 98 fichiers et 1 590 cas verts.
  - **Tenu par** `electron/ecriture-sure.test.ts` (11 cas, neuf), dont un qui arrête l'écriture du temporaire à mi-chemin, l'instant d'une mort. Quatre séries de défauts plantés ont toutes fait tomber des cas : pas de `sync`, le canal rebranché en place, un repli sur toute erreur, l'écriture faite sur la cible.

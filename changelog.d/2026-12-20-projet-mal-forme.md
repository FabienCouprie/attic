### Fixed

- **UN FICHIER QUI N'EST PAS UN PROJET D'ATTIC N'EST PLUS OUVERT, NI RÉÉCRIT.** Choisir par erreur un
  `package.json`, un fichier de réglages ou le flux d'un autre logiciel ouvrait un canevas vide, sans un mot, et
  ce fichier devenait le fichier courant : la sauvegarde automatique le remplaçait par un projet d'Attic.
  - **Mesuré dans Electron**, sur un profil jetable : cinq fichiers étrangers essayés sur six étaient réécrits
    24 s après le premier nœud posé. Les six sont maintenant refusés, avec un message, et restent intacts.
- **UNE SÉANCE ABÎMÉE NE VIDE PLUS LE CANEVAS, ET NE COÛTE PLUS SON PROJET.** Un seul câble sans port dans la
  séance à reprendre ouvrait un canevas vide sous le titre du projet ; rien ne le disait, et le premier nœud posé
  remplaçait ceux du fichier.
  - **Mesuré** : un projet de huit nœuds n'en avait plus qu'un, 27 s après ce geste. Les huit reviennent
    désormais, et un message nomme le câble perdu.
  - **Si la reprise échoue quand même**, la fenêtre se détache du projet, qui reste tel quel sur le disque ; un
    message dit la cause et le chemin, et offre d'enregistrer le graphe de la séance dans un fichier.
- **UN NŒUD ABÎMÉ NE FAIT PLUS REFUSER TOUT LE PROJET.** L'ouverture s'arrêtait sur un message du moteur, en
  anglais. Un nœud sans identifiant ou sans composant est écarté et nommé ; une position, une taille, des réglages
  ou l'identifiant d'un câble illisibles sont réparés. Un projet sain s'ouvre exactement comme avant. Le nœud
  écarté disparaît du fichier à l'enregistrement suivant, sauvegarde automatique comprise.

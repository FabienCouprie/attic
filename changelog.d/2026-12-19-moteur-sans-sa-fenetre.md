### Fixed

- **FERMER UNE FENÊTRE ARRÊTE LE MOTEUR QU'ELLE FAISAIT CALCULER.** Demande de Fabien du 2026-12-19, sur FLUX.2
  [klein], MOSS-Image et OpenUtau. Quand une autre fenêtre restait ouverte, le moteur allait au bout pour personne,
  la carte graphique prise.
  - **Ce qui change.** Le moteur s'arrête quand sa fenêtre se ferme, se recharge, ou que son rendu tombe. Il ne part
    pas non plus si la fenêtre s'est fermée pendant que son modèle descendait.
  - **Tous les moteurs du même lanceur en profitent** : la génération de chanson, les transcriptions, les voix et les
    séparations qui passent par un programme à part.
  - **Ce qui va au bout, fenêtre fermée** : un script de l'utilisateur, qui peut écrire des fichiers, et le modèle en
    cours de téléchargement, qui sert à la fenêtre qui reste.
  - **Vérifié** dans Electron avec les vrais modèles, la fenêtre fermée en plein calcul et une autre ouverte. Le
    programme s'arrêtait 65 s après la fermeture pour OpenUtau, 174 s pour Klein et 280 s pour MOSS ; il s'arrête en
    0,3 s, 1,1 s et 1,6 s.
  - **Gardes** : `electron/moteur-sans-sa-page.test.ts`, et un cas de
    `tests-e2e/arret-des-travaux-dans-application.spec.ts` qui ferme une vraie fenêtre.

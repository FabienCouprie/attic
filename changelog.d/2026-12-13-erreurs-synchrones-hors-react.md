### Fixed

- **UNE ERREUR SYNCHRONE QUE RIEN N'ATTRAPE SE DIT À L'ÉCRAN.** Décision D51-A de Fabien du
  2026-12-13.
  - **Avant, mesuré dans Electron** sur l'application construite, profil jetable, fautes plantées
    puis retirées. Le filet de D29-C n'écoutait que les promesses rejetées. React 19 rend l'erreur
    d'un gestionnaire d'événement par `reportError` : elle va, comme celle d'un minuteur ou d'une
    écoute posée sur la fenêtre, à l'événement `error` de la fenêtre, et aucune frontière ne la voit.
    Une faute dans le clic du bouton du thème, dans l'écoute de Ctrl+A ou dans un minuteur ne
    laissait aucun avis : le clic ne faisait rien, sans un mot, et seule la pastille du journal
    montait. Dans le navigateur, sans journal, rien du tout. Ces chemins sont nombreux : 232
    `onClick`, dont 7 tenus par `tenirGeste`, 27 écoutes de la fenêtre ou du document, 48 minuteurs.
  - **Le correctif.** `poserLeFilet` (`ui/rejets-non-tenus.ts`) écoute aussi l'événement `error` de
    la fenêtre : l'erreur devient le même avis qu'un rejet (« Une action n'a pas abouti. »), qui ne
    bloque rien. Elle n'est ni retenue ni réécrite : la ligne « Uncaught » de Chromium reste celle que
    le journal d'Electron compte, avec le fichier et la ligne. Un événement sans objet d'erreur (la
    boucle de ResizeObserver, « Script error. ») passe sans avis. Comme pour les rejets, l'avis dit
    quoi, et non où.
  - **Après, mesuré par la même sonde** sur l'application construite avec le correctif. Le minuteur,
    Ctrl+A et le clic du thème font chacun l'avis « Une action n'a pas abouti. » avec leur message ;
    la pastille du journal monte d'une erreur par cas, comme avant, sans compte double. Sans faute, le
    thème change et aucun avis ne paraît.
  - **Tenu par** `src/ui/rejets-non-tenus.test.ts` (5 cas de plus) : l'erreur devient un avis sans
    être retenue ni réécrite ; l'événement sans objet passe ; ce qui est levé sans être une erreur se
    dit ; le filet retiré n'écoute plus ; un vrai clic de React qui lève s'affiche.
  - **Preuve rouge.** Sans l'écoute, les trois cas visés tombent, et le clic de React sur son avis,
    non sur son témoin ; sans l'écart des erreurs sans objet, puis avec une retenue et une ligne de
    plus, chacun son cas. Fautes retirées, vérifié.

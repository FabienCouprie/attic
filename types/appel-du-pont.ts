// types/appel-du-pont.ts — Un canal de l'IPC, vu de la page.
//
// Les familles de canaux (`canaux-*.ts`) déclarent chaque canal sous la forme d'une fonction : ce que la page
// envoie, et la réponse attendue. De cette seule déclaration se tirent la forme du gestionnaire, dans le
// principal (`ipc-du-principal.ts`), et celle de la fonction du pont, ici.

/** Un canal vu de la page : la même demande, et la réponse promise. */
export type AppelDe<Canal> = Canal extends (...demande: infer D) => infer R ? (...demande: D) => Promise<R> : never;

/** S'abonner à une annonce du principal ; la fonction rendue en désabonne. */
export type AbonnementA<Annonce> = (rappel: (etat: Annonce) => void) => () => void;

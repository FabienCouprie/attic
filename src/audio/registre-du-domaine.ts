// audio/registre-du-domaine.ts — Le registre du domaine audio, et rien d'autre.
//
// IL VIVAIT DANS `adaptateur.ts`, et c'est ce qui a cassé « Composer à la SoundHelix » en dev le
// 2026-12-08. Quatre fiches lisent le registre par un `import()` de l'adaptateur, au run, parce
// qu'un import statique fermerait un cycle (l'adaptateur importe `plugins/index`, qui les importe).
// Or, sous Vite en dev, un module est une ADRESSE : quand une mise à jour à chaud remonte jusqu'à
// l'adaptateur, Vite lui pose un horodatage, et tout module transformé ensuite l'importe sous
// `adaptateur.ts?t=…`. Si la page ne se recharge pas — la mise à jour est arrivée pendant son premier
// chargement —, elle garde l'adaptateur de l'adresse nue, rempli par `main.tsx`, et le nœud en
// charge un SECOND, sous l'adresse horodatée, avec un registre neuf et vide. Le compositeur a bâti
// ses graphes sur un catalogue vide : aucun réglage posé, des comptes NaN dans la matrice. Rejoués
// hors de l'application sur un catalogue vide, les trois graphes que Fabien avait posés ce soir-là
// sortent identiques, nœud pour nœud et réglage pour réglage.
//
// ICI, LE REGISTRE NE DÉPEND PLUS DE CE QUE LE HMR TOUCHE. Ce module n'importe que le cœur du
// registre et la table des alias, et rien qui mène à un plugin : une mise à jour d'un plugin ne lui
// pose pas d'horodatage. Un second adaptateur, s'il s'en charge un, importe donc le MÊME module, et
// réexporte le même registre, celui que `chargerLeDomaine` a rempli. `registre-du-domaine.test.ts`
// charge l'adaptateur sous une seconde adresse et le tient.
//
// `../core/registre` ET NON `../core` : le point d'entrée du cœur réexporte le metastore, les nœuds
// installés et le moteur, et chacun élargirait ce que le HMR peut atteindre.
import { creerRegistre } from "../core/registre";
import type { ValeurAudio, RuntimeAudio } from "./types-domaine";
import { ALIAS } from "./alias";

// LES ANCIENS IDENTIFIANTS DU DOMAINE SONT REMIS AU REGISTRE, et non lus par le cœur dans une table à
// lui : voir `audio/alias.ts`, et `OptionsDuRegistre` de `core/registre.ts`.
export const registre = creerRegistre<ValeurAudio, RuntimeAudio>({ alias: ALIAS });

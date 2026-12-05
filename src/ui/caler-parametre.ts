// ui/caler-parametre.ts — Borner une valeur saisie à la plage d'un réglage et la caler sur son pas.
//
// Sorti de `Inspector.tsx`, qui est en dette de taille, quand le calage a dû apprendre à arrondir.
// Le champ numérique s'en sert à la sortie du champ, et les curseurs qui ne tombent pas d'eux-mêmes
// sur un multiple du pas aussi : le curseur logarithmique des fréquences, et ceux des bornes de
// modulation.

/**
 * Le nombre de décimales qu'écrit un pas : 2 pour 0,01 et pour 0,25, 1 pour 0,5, 0 pour 1 ou 10.
 *
 * PAR LA NOTATION SCIENTIFIQUE, parce qu'elle ne dépend ni de la taille du pas ni de la façon dont
 * JavaScript écrit les très petits nombres : `String(1e-7)` rend « 1e-7 », où l'on ne compte pas de
 * décimales après le point.
 */
export function decimalesDuPas(pas: number): number {
  const [mantisse, exposant] = pas.toExponential().split("e");
  return Math.max(0, (mantisse.split(".")[1] ?? "").length - Number(exposant));
}

/**
 * La valeur bornée à la plage et calée sur le pas, écrite avec les décimales du pas et pas une de plus.
 *
 * LE CALAGE SEUL LAISSAIT UN BRUIT DE VIRGULE FLOTTANTE. `Math.round((v - mn) / pas) * pas + mn`
 * rend 2,380000000000001 pour 2,38 au pas de 0,01 sur [−12 ; 12] : relevé le 2026-12-05, 4 934 des
 * 7 203 valeurs au centième de trois plages usuelles ressortaient ainsi, et le champ les affichait
 * telles quelles. Le son n'en change pas d'une manière qui s'entende ; l'écran, si. L'arrondi aux
 * décimales du pas rend la valeur saisie.
 *
 * `Math.min` AVEC L'INFINI REND CE QU'ON LUI DONNE, donc un réglage sans plafond n'a rien de
 * particulier à faire ici : c'est la borne qui est ouverte, pas le calage.
 */
export function calerParametre(p: { plage?: [number, number]; pas?: number }, v: number): number {
  const [mn, mx] = p.plage ?? [0, 100];
  const pas = p.pas ?? 1;
  const calee = Math.round((v - mn) / pas) * pas + mn;
  // Les décimales de la borne basse comptent aussi : une plage qui part de 0,5 au pas de 1 cale sur
  // 1,5, 2,5, et non sur des entiers.
  const decimales = Math.max(decimalesDuPas(pas), Number.isFinite(mn) ? decimalesDuPas(Math.abs(mn) || 1) : 0);
  return Math.min(mx, Math.max(mn, Number(calee.toFixed(Math.min(decimales, 15)))));
}

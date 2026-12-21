// vues-domaine/VueModele.tsx — Les courbes d'« Apprentissage » et de « Modèle appris », et le bilan
// d'« Éprouver un modèle ».
//
// LES COURBES SE DESSINENT PENDANT LE CALCUL : ce que le nœud voit en route arrive par `ui/en-direct.ts`, et
// cède la place à son résultat quand il a fini.
//
// L'ÉCHELLE DES PERTES EST LOGARITHMIQUE. Une perte part de 6 et finit sous 1 : sur une échelle ordinaire,
// la validation qui remonte de 0,43 à 0,47, tout l'enjeu du dessin, tiendrait dans l'épaisseur du trait.
//
// LES COULEURS SONT CELLES DES PARTS (`VueCorpus.tsx`) : la validation est ocre d'un nœud à l'autre.

import { useState } from "react";
import { useI18n } from "../i18n";
import { useEnDirect } from "../ui/en-direct";
import type { VueProps } from "../ui/registre-vues";
import { PAS_PAR_NOIRE } from "../audio/apprentissage/grille";
import type { AffichageDeLApprentissage, AffichageDuBilan } from "../plugins/formes-des-canaux";
import { affichageDe } from "./lire-canaux";
import { COULEUR_DE_PART } from "./VueCorpus";
import "./vues-modele.css";

const L = 320, H = 168, GAUCHE = 34, DROITE = 8, HAUT = 8, BAS = 24;
const SERIES = ["apprentissage", "validation"] as const;

/** Des graduations rondes entre deux pertes, sur une échelle logarithmique : 0,5 · 1 · 2 · 5. */
function graduations(bas: number, haut: number): number[] {
  const toutes: number[] = [];
  for (let d = -3; d <= 2; d++) for (const m of [1, 2, 5]) toutes.push(m * 10 ** d);
  const l = toutes.filter((x) => x >= bas * 0.999 && x <= haut * 1.001);
  return l.length ? l : [bas, haut];
}

/** Au plus six graduations entières de zéro au nombre de passes. */
function passesMontrees(n: number): number[] {
  const pas = [1, 2, 5, 10, 20, 50, 100].find((p) => n / p <= 6) ?? 100;
  return Array.from({ length: Math.floor(n / pas) + 1 }, (_, i) => i * pas);
}

function Courbes({ a }: { a: AffichageDeLApprentissage }) {
  const { t, lang } = useI18n(), [vise, setVise] = useState<number | null>(null);
  const ecrire = (x: number, d: number) => { const s = x.toFixed(d); return lang === "en" ? s : s.replace(".", ","); };
  const { courbe } = a, valeurs = courbe.flatMap((p) => [p.apprentissage, p.validation]).filter((x) => x > 0);
  const bas = Math.min(...valeurs) * 0.92, haut = Math.max(...valeurs) * 1.05, fin = Math.max(a.passes, courbe.at(-1)!.passe);
  const x = (passe: number) => GAUCHE + (passe / fin) * (L - GAUCHE - DROITE);
  const y = (perte: number) => HAUT + (1 - Math.log(Math.max(perte, bas) / bas) / Math.log(haut / bas)) * (H - HAUT - BAS);
  const trace = (s: (typeof SERIES)[number]) => courbe.map((p, i) => `${i ? "L" : "M"}${x(p.passe).toFixed(1)} ${y(p[s]).toFixed(1)}`).join("");
  const garde: AffichageDeLApprentissage["courbe"][number] | undefined = courbe[a.meilleur], regarde = vise === null ? undefined : courbe[Math.min(vise, courbe.length - 1)];
  const viser = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), passe = (((e.clientX - r.left) / r.width) * L - GAUCHE) / (L - GAUCHE - DROITE) * fin;
    setVise(courbe.reduce((m, p, i) => (Math.abs(p.passe - passe) < Math.abs(courbe[m].passe - passe) ? i : m), 0));
  };
  const lu = regarde ?? courbe.at(-1)!;
  return (
    <>
      <div className="attic-modele-legende">
        {SERIES.map((s) => <span key={s}><i style={{ background: COULEUR_DE_PART[s] }} />{t(`modele.part.${s}`)} <b>{ecrire(lu[s], 3)}</b></span>)}
        <span className="attic-modele-note">{t("modele.passe")} {ecrire(lu.passe, 1)}</span>
        {lu.jeu && <span className="attic-modele-note">{t("modele.jeu")} : {t("modele.jeu.precision").replace("{__VAR_0__}", String(Math.round(lu.jeu.force))).replace("{__VAR_1__}", ecrire((lu.jeu.retard * 100) / PAS_PAR_NOIRE, 1))}</span>}
      </div>
      <svg viewBox={`0 0 ${L} ${H}`} className="attic-modele-courbes" role="img" onPointerMove={viser} onPointerLeave={() => setVise(null)}
        aria-label={SERIES.map((s) => `${t(`modele.part.${s}`)} ${ecrire(courbe.at(-1)![s], 3)}`).join(", ")}>
        {graduations(bas, haut).map((g) => (
          <g key={g}>
            <line x1={GAUCHE} x2={L - DROITE} y1={y(g)} y2={y(g)} className="attic-modele-grille" />
            <text x={GAUCHE - 5} y={y(g) + 3} textAnchor="end">{ecrire(g, g < 0.1 ? 2 : g < 1 ? 1 : 0)}</text>
          </g>
        ))}
        {passesMontrees(fin).map((p) => <text key={p} x={x(p)} y={H - BAS + 13} textAnchor="middle">{p}</text>)}
        <text x={L - DROITE} y={H - 2} textAnchor="end">{t("modele.passe")}</text>
        <text x={2} y={H - 2}>{t("modele.perte")}</text>
        {garde && (
          <g>
            <line x1={x(garde.passe)} x2={x(garde.passe)} y1={HAUT} y2={H - BAS} className="attic-modele-repere" />
            <text x={x(garde.passe) + (x(garde.passe) > L - 60 ? -5 : 5)} y={HAUT + 8} textAnchor={x(garde.passe) > L - 60 ? "end" : "start"}>{t("modele.garde")}</text>
          </g>
        )}
        {SERIES.map((s) => <path key={s} d={trace(s)} fill="none" stroke={COULEUR_DE_PART[s]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {garde && <circle cx={x(garde.passe)} cy={y(garde.validation)} r={4.5} fill={COULEUR_DE_PART.validation} className="attic-modele-point" />}
        {regarde && (
          <g>
            <line x1={x(regarde.passe)} x2={x(regarde.passe)} y1={HAUT} y2={H - BAS} className="attic-modele-reticule" />
            {SERIES.map((s) => <circle key={s} cx={x(regarde.passe)} cy={y(regarde[s])} r={4} fill={COULEUR_DE_PART[s]} className="attic-modele-point" />)}
          </g>
        )}
      </svg>
    </>
  );
}

const HI = 62;
/** Ce que l'idée d'une pièce apprend de ses notes, en bits, passe après passe : à zéro, le modèle se passe d'elle. */
function CourbeDeLIdee({ a }: { a: AffichageDeLApprentissage }) {
  const { t, lang } = useI18n(), points = a.courbe.filter((p) => p.idee !== undefined);
  if (!points.length) return null;
  const haut = Math.max(10, ...points.map((p) => p.idee!)) * 1.1, fin = Math.max(a.passes, a.courbe.at(-1)!.passe), dernier = points.at(-1)!.idee!.toFixed(1);
  const x = (passe: number) => GAUCHE + (passe / fin) * (L - GAUCHE - DROITE), y = (bits: number) => 6 + (1 - Math.max(0, bits) / haut) * (HI - 12);
  const milieu = Math.round(haut / 2 / 5) * 5 || 5;
  return (
    <section>
      <h4>{t("modele.idee")} <span className="attic-modele-note">{t("modele.idee.bits").replace("{__VAR_0__}", lang === "en" ? dernier : dernier.replace(".", ","))}</span></h4>
      <svg viewBox={`0 0 ${L} ${HI}`} className="attic-modele-courbes" role="img" aria-label={`${t("modele.idee")} ${dernier}`}>
        {[0, milieu].map((g) => (
          <g key={g}>
            <line x1={GAUCHE} x2={L - DROITE} y1={y(g)} y2={y(g)} className="attic-modele-grille" />
            <text x={GAUCHE - 5} y={y(g) + 3} textAnchor="end">{g}</text>
          </g>
        ))}
        <path d={points.map((p, i) => `${i ? "L" : "M"}${x(p.passe).toFixed(1)} ${y(p.idee!).toFixed(1)}`).join("")} className="attic-modele-idee" />
      </svg>
    </section>
  );
}

const duree = (s: number) => (s < 60 ? `${Math.ceil(s)} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, "0")} s`);

export function VueCourbesDuModele({ id, data }: VueProps) {
  const { t } = useI18n(), direct = useEnDirect<AffichageDeLApprentissage>(id), a = direct ?? affichageDe<AffichageDeLApprentissage>(data);
  if (!a?.courbe) return null;
  return (
    <div className="attic-modele nodrag nowheel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="attic-modele-etat">
        {t(`modele.etat.${a.etat}`)}{a.restantes ? ` · ${t("modele.reste")} ${duree(a.restantes)}` : ""}
      </div>
      {a.courbe.length > 0 && <Courbes a={a} />}
      <CourbeDeLIdee a={a} />
    </div>
  );
}

export function VueBilanDuModele({ data }: VueProps) {
  const { t, lang } = useI18n(), b = affichageDe<AffichageDuBilan>(data);
  if (!b?.lignes) return null;
  const pour = (x: number) => `${Math.round(x * 100)} %`, perte = (x: number) => { const s = x.toFixed(3); return lang === "en" ? s : s.replace(".", ","); };
  return (
    <div className="attic-modele nodrag nowheel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="attic-modele-tete"><b>{b.entieres}/{b.demandes}</b> {t("modele.demandes.tenues")}</div>
      {b.fuites > 0 && <div className="attic-modele-note">⚠ {b.fuites} {t("modele.fuites")}</div>}
      <section>
        <h4>{t("modele.demandes.jouees")}</h4>
        {b.lignes.map((l) => (
          <div key={l.cle} className="attic-modele-ligne" title={[
            `${t("modele.comprises")} : ${l.comprises}/${l.dites}`, `${t("modele.demandes.jouees")} : ${l.jouees}/${l.dites}`,
            `${t("modele.hasard")} : ${pour(l.hasard)}`, ...(l.relecture === null ? [] : [`${t("modele.relecture")} : ${pour(l.relecture)}`]),
          ].join("\n")}>
            <span className="attic-modele-nom">{l.cle}</span>
            <span className="attic-modele-piste attic-modele-jauge">
              <i style={{ width: pour(l.jouees / l.dites).replace(" ", ""), background: COULEUR_DE_PART.test }} />
              <em style={{ left: pour(l.hasard).replace(" ", "") }} />
            </span>
            <span className="attic-modele-nombre">{l.jouees}/{l.dites}</span>
          </div>
        ))}
        <div className="attic-modele-legende attic-modele-note"><span><em />{t("modele.hasard")}</span></div>
      </section>
      <section>
        <h4>{t("modele.perte")}</h4>
        <div className="attic-modele-legende">
          <span><i style={{ background: COULEUR_DE_PART.validation }} />{t("modele.part.validation")} <b>{perte(b.perteDeValidation)}</b></span>
          <span><i style={{ background: COULEUR_DE_PART.test }} />{t("modele.part.test")} <b>{perte(b.perte)}</b></span>
        </div>
      </section>
    </div>
  );
}

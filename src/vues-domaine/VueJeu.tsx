// vues-domaine/VueJeu.tsx — Le jeu d'une pièce composée par « Composer avec un modèle », note par note.
//
// UN TRAIT ET UN POINT PAR NOTE. Le trait est la loi normale que le modèle a rendue, d'un écart sous la moyenne
// à un écart au-dessus ; le point est ce qui y a été tiré. Un trait court dit un modèle sûr de lui, un trait long
// un modèle qui hésite.
//
// UN TRANSFORMEUR SIMPLE N'A PAS DE TRAIT : ses points s'alignent sur huit forces, et sur zéro pour le placement.
// Le même dessin pour les deux montre ce que le probabiliste ajoute.

import { useState } from "react";
import { useI18n } from "../i18n";
import type { VueProps } from "../ui/registre-vues";
import type { AffichageDuJeu } from "../plugins/formes-des-canaux";
import { affichageDe } from "./lire-canaux";
import "./vues-modele.css";

const L = 320, H = 92, GAUCHE = 30, DROITE = 6, HAUT = 6, BAS = 6;
type Note = AffichageDuJeu["voix"][number]["notes"][number];
type Quoi = "force" | "retard";

/** Les bornes d'une bande : tout ce qu'elle montre, et zéro au milieu pour le placement. */
function bornes(notes: readonly Note[], quoi: Quoi): [number, number] {
  const tout = notes.flatMap((n) => { const [m, e] = n.lois?.[quoi] ?? [n[quoi], 0]; return [n[quoi], m - e, m + e]; });
  if (quoi === "retard") { const x = Math.max(5, ...tout.map(Math.abs)) * 1.08; return [-x, x]; }
  const bas = Math.max(0, Math.min(...tout) - 6), haut = Math.min(127, Math.max(...tout) + 6);
  return haut - bas < 24 ? [Math.max(0, bas - 12), Math.min(127, haut + 12)] : [bas, haut];
}

function Bande({ notes, quoi, fin, vise }: { notes: readonly Note[]; quoi: Quoi; fin: number; vise: Note | null }) {
  const [bas, haut] = bornes(notes, quoi);
  const x = (t: number) => GAUCHE + 4 + (t / fin) * (L - GAUCHE - DROITE - 8), y = (v: number) => HAUT + (1 - (Math.max(bas, Math.min(haut, v)) - bas) / (haut - bas)) * (H - HAUT - BAS);
  const reperes = quoi === "force" ? [bas, (bas + haut) / 2, haut] : [bas, 0, haut], signe = (v: number) => (quoi === "retard" && v > 0 ? `+${Math.round(v)}` : String(Math.round(v)));
  return (
    <>
      {reperes.map((v) => (
        <g key={v}>
          <line x1={GAUCHE} x2={L - DROITE} y1={y(v)} y2={y(v)} className="attic-modele-grille" />
          <text x={GAUCHE - 4} y={y(v) + 3} textAnchor="end">{signe(v)}</text>
        </g>
      ))}
      {vise && <line x1={x(vise.t)} x2={x(vise.t)} y1={HAUT} y2={H - BAS} className="attic-modele-reticule" />}
      {notes.map((n, i) => n.lois && <line key={i} x1={x(n.t)} x2={x(n.t)} y1={y(n.lois[quoi][0] - n.lois[quoi][1])} y2={y(n.lois[quoi][0] + n.lois[quoi][1])} className="attic-modele-loi" />)}
      {notes.map((n, i) => <circle key={i} cx={x(n.t)} cy={y(n[quoi])} r={n === vise ? 3.5 : 2} className="attic-modele-tire" />)}
    </>
  );
}

export function VueJeuCompose({ data }: VueProps) {
  const { t } = useI18n(), a = affichageDe<AffichageDuJeu>(data), [choisie, setChoisie] = useState(0), [rang, setRang] = useState<number | null>(null);
  const voix = a?.voix?.[Math.min(choisie, (a.voix.length || 1) - 1)];
  if (!a?.voix || !voix?.notes.length) return null;
  const { notes } = voix, fin = Math.max(0.1, notes.at(-1)!.t), vise = rang === null ? null : notes[rang] ?? null, probabiliste = !!notes[0].lois;
  const viser = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), s = ((((e.clientX - r.left) / r.width) * L - GAUCHE - 4) / (L - GAUCHE - DROITE - 8)) * fin;
    setRang(notes.reduce((m, n, i) => (Math.abs(n.t - s) < Math.abs(notes[m].t - s) ? i : m), 0));
  };
  const lire = (quoi: Quoi, unite: string) => {
    if (!vise) return "";
    const loi = vise.lois?.[quoi];
    return ` ${Math.round(vise[quoi])}${unite}${loi ? ` (${Math.round(loi[0])} ± ${Math.round(loi[1])})` : ""}`;
  };
  return (
    <div className="attic-modele nodrag nowheel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="attic-modele-voix">
        {a.voix.map((v, i) => <button key={v.nom} type="button" aria-pressed={v === voix} onClick={() => { setChoisie(i); setRang(null); }}>{v.nom}</button>)}
      </div>
      {(["force", "retard"] as const).map((quoi) => (
        <section key={quoi}>
          <h4>{t(`modele.jeu.${quoi}`)}<span className="attic-modele-note">{lire(quoi, quoi === "retard" ? " ms" : "")}</span></h4>
          <svg viewBox={`0 0 ${L} ${H}`} className="attic-modele-courbes" role="img" aria-label={`${voix.nom}, ${t(`modele.jeu.${quoi}`)}`} onPointerMove={viser} onPointerLeave={() => setRang(null)}>
            <Bande notes={notes} quoi={quoi} fin={fin} vise={vise} />
          </svg>
        </section>
      ))}
      <div className="attic-modele-legende attic-modele-note">
        <span><i className="attic-modele-tire" />{t(probabiliste ? "modele.jeu.tire" : "modele.jeu.joue")}</span>
        {probabiliste && <span><em className="attic-modele-loi" />{t("modele.jeu.loi")}</span>}
      </div>
    </div>
  );
}

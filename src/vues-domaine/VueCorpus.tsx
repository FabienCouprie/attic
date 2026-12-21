// vues-domaine/VueCorpus.tsx — Ce que montrent « Décrire un corpus » et « Partager un corpus ».
//
// LES TROIS PARTS ONT CHACUNE SA COULEUR, la même ici et sur les courbes d'« Apprentissage » : l'œil suit
// la validation d'un nœud à l'autre. Les trois teintes passent les six contrôles du validateur de
// palette sur un fond sombre (bande de clarté, saturation, daltonismes, contraste), relevé du
// 2026-12-21 : au plus près, 12,8 en vision deutan ou protan, 8,8 en tritan, 20 en vision normale.
//
// LE COMPTE EST ÉCRIT à côté de chaque barre, et le rapport du nœud porte tous les nombres : la couleur
// n'est jamais seule à dire quelque chose.

import { useI18n } from "../i18n";
import type { VueProps } from "../ui/registre-vues";
import { PARTS } from "../audio/apprentissage/parts";
import type { AffichageDuCorpus, AffichageDuPartage } from "../plugins/formes-des-canaux";
import { affichageDe } from "./lire-canaux";
import "./vues-modele.css";

export const COULEUR_DE_PART = { apprentissage: "#2a9d8f", validation: "#c98500", test: "#9085e9" } as const;

/** Les valeurs montrées par étiquette ; le rapport les donne toutes. */
const VALEURS_MONTREES = 12;

export function VueDescriptionCorpus({ data }: VueProps) {
  const { t } = useI18n(), a = affichageDe<AffichageDuCorpus>(data);
  if (!a?.etiquettes) return null;
  return (
    <div className="attic-modele nodrag nowheel" onPointerDown={(e) => e.stopPropagation()}>
      {a.etiquettes.map((e) => {
        const max = Math.max(...e.valeurs.map((v) => v.n));
        return (
          <section key={e.cle}>
            <h4>{e.cle}{e.sans > 0 && <span className="attic-modele-note"> · {e.sans} {t("modele.sans")}</span>}</h4>
            {e.valeurs.slice(0, VALEURS_MONTREES).map((v) => (
              <div key={v.valeur} className="attic-modele-ligne" title={v.n < a.rare ? t("modele.rare") : undefined}>
                <span className="attic-modele-nom">{v.valeur}</span>
                <span className="attic-modele-piste"><i style={{ width: `${(v.n / max) * 100}%`, background: COULEUR_DE_PART.apprentissage }} /></span>
                <span className="attic-modele-nombre">{v.n < a.rare ? "⚠ " : ""}{v.n}</span>
              </div>
            ))}
            {e.valeurs.length > VALEURS_MONTREES && <div className="attic-modele-note">+ {e.valeurs.length - VALEURS_MONTREES} {t("modele.autres")}</div>}
          </section>
        );
      })}
    </div>
  );
}

export function VuePartageCorpus({ data }: VueProps) {
  const { t } = useI18n(), a = affichageDe<AffichageDuPartage>(data);
  if (!a?.nombres) return null;
  const total = a.nombres.reduce((s, n) => s + n, 0);
  return (
    <div className="attic-modele nodrag nowheel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="attic-modele-parts" role="img" aria-label={PARTS.map((p, i) => `${t(`modele.part.${p}`)} ${a.nombres[i]}`).join(", ")}>
        {PARTS.map((p, i) => <i key={p} style={{ flex: a.nombres[i], background: COULEUR_DE_PART[p] }} title={`${t(`modele.part.${p}`)} : ${a.nombres[i]}`} />)}
      </div>
      <div className="attic-modele-legende">
        {PARTS.map((p, i) => (
          <span key={p}><i style={{ background: COULEUR_DE_PART[p] }} />{t(`modele.part.${p}`)} <b>{a.nombres[i]}</b> ({Math.round((a.nombres[i] / total) * 100)} %)</span>
        ))}
      </div>
      {a.alliances.length > 0 && <div className="attic-modele-note" title={a.alliances.join("\n")}>{a.alliances.length} {t("modele.alliances")}</div>}
      {a.etiquettes.map((e) => (
        <section key={e.cle}>
          <h4>{e.cle}</h4>
          {e.valeurs.slice(0, VALEURS_MONTREES).map((v) => {
            const n = v.n.reduce((s, x) => s + x, 0);
            return (
              <div key={v.valeur} className="attic-modele-ligne" title={PARTS.map((p, i) => `${t(`modele.part.${p}`)} : ${v.n[i]}`).join("\n")}>
                <span className="attic-modele-nom">{v.valeur}</span>
                <span className="attic-modele-piste attic-modele-empile">
                  {PARTS.map((p, i) => v.n[i] > 0 && <i key={p} style={{ flex: v.n[i], background: COULEUR_DE_PART[p] }} />)}
                </span>
                <span className="attic-modele-nombre">{v.n[0] === 0 ? "⚠ " : ""}{n}</span>
              </div>
            );
          })}
          {e.valeurs.length > VALEURS_MONTREES && <div className="attic-modele-note">+ {e.valeurs.length - VALEURS_MONTREES} {t("modele.autres")}</div>}
        </section>
      ))}
    </div>
  );
}

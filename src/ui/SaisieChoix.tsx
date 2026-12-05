// ui/SaisieChoix.tsx — La liste déroulante d'un réglage « choix », et les valeurs que la machine y ajoute.
//
// POURQUOI ELLE A QUITTÉ L'INSPECTEUR. Elle y était écrite en ligne, et l'inspecteur est en dette de
// taille à son plafond : il ne pouvait pas prendre les lignes qu'il fallait pour les valeurs de la
// machine. Le rendu d'un choix ordinaire est celui d'avant, ligne pour ligne : la valeur se
// canonise, une valeur qu'aucune option ne reconnaît s'affiche comme le défaut.
//
// LES VALEURS DE LA MACHINE (`prefixeMachine`, `core/types.ts`). La liste de la fiche est suivie de
// celles que la machine offre pour ce préfixe, demandées une fois à `ui/options-machine.ts`. Une
// valeur enregistrée qui porte le préfixe sans que la machine l'offre — un graphe ouvert sur une
// autre machine — reste affichée, nommée absente : la montrer comme le défaut ferait croire à un
// réglage que l'exécution ne suivra pas, puisque le nœud la refusera.
import { useEffect, useState } from "react";
import type { ParametreDef } from "../core/types";
import { useI18n, valeurCanoniqueChoix, defautCanoniqueChoix } from "../i18n";
import { optionsMachine, type OptionMachine } from "./options-machine";

interface Proprietes {
  p: ParametreDef & { options: string[] };
  /** La valeur enregistrée sur le nœud, ou rien. */
  brut: unknown;
  lang: string;
  inerte: boolean;
  onChanger: (valeur: string) => void;
}

/** Les valeurs que la machine offre pour ce préfixe, ou `null` tant qu'elle n'a pas répondu. */
function useOptionsMachine(prefixe: string | undefined): readonly OptionMachine[] | null {
  const [liste, setListe] = useState<readonly OptionMachine[] | null>(null);
  useEffect(() => {
    if (!prefixe) return;
    let vivant = true;
    void optionsMachine(prefixe).then((l) => { if (vivant) setListe(l); });
    return () => { vivant = false; };
  }, [prefixe]);
  return liste;
}

export function SaisieChoix({ p, brut, lang, inerte, onChanger }: Proprietes) {
  const { t } = useI18n();
  const machine = useOptionsMachine(p.prefixeMachine);
  const defautCanonique = defautCanoniqueChoix(p);
  const raw = String(brut ?? defautCanonique);
  const candidat = String(valeurCanoniqueChoix(p, raw));
  const hasIds = p.optionIds && p.optionIds.length > 0;
  const deLaMachine = !!p.prefixeMachine && candidat.startsWith(p.prefixeMachine);
  const valeur = deLaMachine ? candidat
    : hasIds ? (p.optionIds!.includes(candidat) ? candidat : String(defautCanonique))
    : candidat;
  const optionValue = (i: number) => p.optionIds?.[i] ?? p.options[i];
  // TANT QUE LA MACHINE N'A PAS RÉPONDU, la valeur enregistrée s'affiche par son nom seul : la dire
  // absente pour la retirer un instant plus tard serait faux pendant cet instant.
  const offerte = (machine ?? []).some((m) => m.valeur === candidat);
  const nomEnregistre = deLaMachine ? candidat.slice(p.prefixeMachine!.length) : "";
  return (
    <select value={valeur} onChange={(e) => onChanger(e.target.value)} style={inerte ? { opacity: 0.4, pointerEvents: "none" } : undefined}>
      {p.options.map((o, i) => {
        const id = optionValue(i);
        const label = lang === "en" && p.optionsEn?.[i] ? p.optionsEn[i] : o;
        return <option key={id} value={id}>{label}</option>;
      })}
      {(machine ?? []).map((m) => <option key={m.valeur} value={m.valeur}>{m.libelle}</option>)}
      {deLaMachine && !offerte && (
        <option value={candidat}>{machine === null ? nomEnregistre : t("inspecteur.machine.absente").replace("{__VAR_0__}", nomEnregistre)}</option>
      )}
    </select>
  );
}

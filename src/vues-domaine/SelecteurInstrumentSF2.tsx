// ui/SelecteurInstrumentSF2.tsx — Sélecteur d'instrument : le SoundFont chargé, et les presets du graphe.
//
// Les options se composent dans `options-instrument-sf2.ts`, testé : les presets du SoundFont chargé,
// ceux que les nœuds « Preset SoundFont » du graphe déclarent, et la valeur enregistrée quand elle
// n'est ni l'un ni l'autre, montrée absente plutôt que remplacée par le premier preset.
import { useEffect, useMemo, useState } from "react";
import { useNodes } from "@xyflow/react";
import { useI18n } from "../i18n";
import { listerPresetsSF2, sf2Chargee } from "../plugins/soundfontGlobal";
import { presetsDeclares } from "../plugins/presets-declares";
import { optionsDuSelecteur, type OptionInstrument } from "./options-instrument-sf2";

interface Props {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}

function labelPreset(banque: number, programme: number, nom: string) {
  return banque === 0 ? `${programme}. ${nom}` : `${banque}.${programme}. ${nom}`;
}

export function SelecteurInstrumentSF2({ value, onChange, disabled }: Props) {
  const { t } = useI18n();
  const [chargees, setChargees] = useState<{ valeur: number; banque: number; programme: number; nom: string }[]>([]);
  const [hasSf2, setHasSf2] = useState(false);
  const noeuds = useNodes();

  useEffect(() => {
    function refresh() {
      setHasSf2(!!sf2Chargee());
      setChargees(listerPresetsSF2());
    }
    refresh();
    const id = setInterval(refresh, 1000);
    return () => clearInterval(id);
  }, []);

  const declarees = useMemo(() => presetsDeclares(noeuds), [noeuds]);
  const { options, choisie } = optionsDuSelecteur(chargees, declarees, value);
  const libelle = (o: OptionInstrument) =>
    o.origine === "suivre" ? t("inspecteur.suivreMidi")
      : o.origine === "graphe" ? `${labelPreset(o.banque, o.programme, o.nom)} · ${t("inspecteur.presetDuGraphe")}`
        : o.origine === "absent" ? labelPreset(o.banque, o.programme, t("inspecteur.presetAbsent"))
          : labelPreset(o.banque, o.programme, o.nom);
  // SANS SOUNDFONT CHARGÉ NI PRESET DU GRAPHE, le sélecteur le dit et se grise, comme avant : il n'a
  // rien à offrir, et une valeur ne peut pas y être dite absente d'une liste qui n'existe pas encore.
  const aucun = chargees.length === 0 && declarees.length === 0;
  return (
    <select
      className="inspecteur-sf2"
      value={choisie}
      disabled={disabled || aucun}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {aucun ? (
        <option value={choisie}>{t(hasSf2 ? "inspecteur.sf2AucunPreset" : "inspecteur.sf2NonCharge")}</option>
      ) : (
        options.map((o) => <option key={o.valeur} value={o.valeur}>{libelle(o)}</option>)
      )}
    </select>
  );
}

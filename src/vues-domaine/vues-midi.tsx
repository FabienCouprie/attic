// ui/vues-midi.tsx — MIDI, SoundFont, et les modeles charges depuis un fichier.
//
// Une part des vues de noeud, decoupees par domaine. Le registre qui les associe a un
// identifiant de fiche vit dans `vues.tsx`, avec le type `VueProps` que toutes recoivent.
// Aucune ligne n'a ete retouchee au passage.

import { useI18n } from "../i18n";
import type { VueProps } from "../ui/registre-vues";
import { useGestes } from "../ui/gestes-noeud";
import { fichierChoisi } from "../ui/champ-fichier";

export function VueUploadMidi({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  return (
    <div className="attic-node-fichier" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <label className="attic-node-fichier-btn">
        {data.midiNom ? t("btn.changer.midi") : t("btn.charger.midi")}
        <input type="file" accept=".mid,.midi" hidden onChange={(e) => { const f = fichierChoisi(e); if (f) gestes.onChargerMidi(id, f); }} />
      </label>
      {data.midiNom && <div className="attic-node-fichier-nom">{data.midiNom}</div>}
    </div>
  );
}

// LE SÉLECTEUR D'INSTRUMENT SOUNDFONT A ÉTÉ RETIRÉ, relevé par Fabien en cherchant les réglages sans
// effet. Il se gardait derrière `if (!data.sf2Data) return null;`, et RIEN N'ÉCRIVAIT JAMAIS
// `sf2Data` : trois occurrences dans tout l'arbre de travail, une déclaration de type, une entrée de
// liste de pertes, et ce garde. La vue rendait donc `null` en toutes circonstances, et le champ
// `sf2InstrumentIdx` qu'elle seule écrivait n'était lu par personne, tout en voyageant dans le
// fichier de projet et les méta-composants. Le choix d'instrument existe par ailleurs, et il marche :
// c'est le paramètre « Instrument » du « Lecteur MIDI », que son exécuteur lit. Un second sélecteur
// mutait de surcroît `data` sans passer par `setNodes`, donc React n'en aurait rien vu.

// LES TROIS VUES QUI SUIVENT N'ÉCRIVENT RIEN SUR `data` : elles passent le fichier à leur geste, qui
// l'écrit sur le nœud du canevas. Après un run, `data` est une copie fusionnée avec le résultat, et ce
// qu'on y écrivait se perdait. Voir `poserFichierLocal` dans `ui/hooks/useChargementMedias.ts`.

// « RETIRER », DEPUIS LE 2026-12-13 (V4) : un fichier nommé que le nœud ne porte plus le fait échouer,
// au lieu du repli muet d'avant ; ce bouton le fait oublier, et le nœud revient à l'IR générée ou au
// modèle intégré. Il n'apparaît que quand le nœud nomme un fichier.
function BoutonRetirer({ id, genre, titre }: { id: string; genre: string; titre: string }) {
  const { t } = useI18n();
  const gestes = useGestes();
  return (
    <button type="button" className="attic-node-fichier-btn" title={t(titre)} onClick={() => gestes.onRetirerFichier(id, genre)}>
      {t("btn.retirer.fichier")}
    </button>
  );
}

// ── Chargement d'un modèle ONNX ──
// SON NOM EST CELUI QUE LE NŒUD GARDE, et non celui du fichier porté : un modèle introuvable à
// l'ouverture se nomme encore, et l'erreur du nœud dit lequel.
export function VueUploadOnnx({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  const nom = data.modeleNom || data.modeleFichier?.name;
  return (
    <div className="attic-node-fichier" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <label className="attic-node-fichier-btn">
        {nom || t("btn.charger.onnx")}
        <input type="file" accept=".onnx" hidden onChange={(e) => { const f = fichierChoisi(e); if (f) gestes.onChargerModele(id, f); }} />
      </label>
      {(nom || data.modeleChemin) && <BoutonRetirer id={id} genre="modele" titre="btn.retirer.onnx" />}
    </div>
  );
}

// ── Chargement d'une réponse impulsionnelle (IR) ──
export function VueUploadIR({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  return (
    <div className="attic-node-fichier" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <label className="attic-node-fichier-btn">
        {data.irNom ? t("btn.changer.audio") : t("btn.charger.ir")}
        <input type="file" accept="audio/*" hidden onChange={(e) => { const f = fichierChoisi(e); if (f) gestes.onChargerIR(id, f); }} />
      </label>
      {(data.irNom || data.irChemin) && <BoutonRetirer id={id} genre="reponseImpulsionnelle" titre="btn.retirer.ir" />}
      {data.irNom && <div className="attic-node-fichier-nom">{data.irNom}</div>}
    </div>
  );
}

// ── Chargement d'un patch Pure Data ──
export function VueUploadPd({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  return (
    <div className="attic-node-fichier" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <label className="attic-node-fichier-btn">
        {data.pureDataNom ? t("btn.changer.pd") : t("btn.charger.pd")}
        <input type="file" accept=".pd" hidden onChange={(e) => { const f = fichierChoisi(e); if (f) gestes.onChargerPatchPd(id, f); }} />
      </label>
      {data.pureDataNom && <div className="attic-node-fichier-nom">{data.pureDataNom}</div>}
    </div>
  );
}

// ── Paramètres inline des collections (sélecteurs de dossier) ──

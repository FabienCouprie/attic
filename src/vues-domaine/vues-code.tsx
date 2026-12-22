// ui/vues-code.tsx — Les editeurs de code, et la gestion des nodes.
//
// Une part des vues de noeud, decoupees par domaine. Le registre qui les associe a un
// identifiant de fiche vit dans `vues.tsx`, avec le type `VueProps` que toutes recoivent.
// Aucune ligne n'a ete retouchee au passage.

import { useState, useEffect } from "react";
import { NodeResizer } from "@xyflow/react";
import { useI18n } from "../i18n";
import { EditeurCode } from "./EditeurCode";
import { tokenizePython, SCRIPTS_PYTHON_LIVRES } from "../plugins/python-processor";
import { tokenizeJulia, SCRIPTS_JULIA_LIVRES } from "../plugins/julia-processor";
import { COULEURS_PYTHON } from "./vues-analyse";
import type { InfoDInterprete } from "../../types/canaux-des-scripts";
import type { VueProps } from "../ui/registre-vues";
import { useGestes } from "../ui/gestes-noeud";
import { alerter } from "../ui/boite-attic";

/**
 * Un script MODIFIÉ dans l'éditeur est déclaré écrit ici, avec le texte qu'il remplace.
 *
 * SEULEMENT S'IL DIFFÈRE DU RÉGLAGE EN PLACE : l'éditeur synchronise aussi à la fermeture, frappe
 * ou non, et ouvrir puis refermer un script arrivé dans un projet reçu l'aurait déclaré écrit ici.
 * Lire n'est pas écrire.
 *
 * ET RETOUCHER N'EST PAS ÉCRIRE (revue du 2026-12-22) : le texte d'avant part avec le nouveau, et
 * le processus principal n'inscrit le script que si ce texte d'avant était vide ou déjà autorisé.
 * Corriger une ligne d'un script reçu ne l'autorise donc plus en entier : la boîte se pose au
 * Lancer suivant. `livres` nomme les scripts que l'application pose elle-même sur le nœud : ils ne
 * viennent de personne, et les retoucher, c'est écrire ici. Voir `electron/scripts-autorises.cjs`.
 *
 * Rend vrai quand une déclaration est partie ; c'est le processus principal qui décide de l'inscrire.
 */
export function declarerSiEcritIci(synchronise: string, enPlace: string, livres: readonly string[] = []): boolean {
  if (synchronise === enPlace) return false;
  void window.api?.scriptsEcritIci?.(synchronise, livres.includes(enPlace) ? "" : enPlace);
  return true;
}

export function VuePythonProcessor({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  const code = String(data.parametres?.["Code"] ?? "");
  const [pyInfo, setPyInfo] = useState<InfoDInterprete | null>(null);

  // Vérifier Python au montage
  useEffect(() => {
    const api = window.api;
    if (api?.pythonInfo) {
      api.pythonInfo().then((info) => setPyInfo(info));
    }
  }, []);

  // Configurer le chemin Python
  const configurerPython = async () => {
    const api = window.api;
    if (!api?.pythonChoisirExecutable) return;
    // LA BOÎTE NATIVE RETIENT ELLE-MÊME LE CHOIX (D10-A) : `null` si elle a été fermée.
    const result = await api.pythonChoisirExecutable();
    if (!result) return;
    if (result.ok) {
      setPyInfo({ disponible: true, chemin: result.chemin, version: result.version });
    } else {
      void alerter(`${t("msg.erreur")}: ${result?.erreur || t("msg.cheminInvalide")}`);
    }
  };

  return (
    <div className="nodrag" onPointerDown={(e) => e.stopPropagation()} style={{ padding: "4px 2px", height: "100%", display: "flex", flexDirection: "column" }}>
      <NodeResizer minWidth={350} minHeight={200} />
      {/* Barre de statut Python + bouton configurer */}
      <div style={{ fontSize: 10, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{
          width: 8, height: 8, borderRadius: "50%",
          background: pyInfo?.disponible ? "#2a9d8f" : "#e76f51",
        }} />
        <span style={{ color: pyInfo?.disponible ? "#2a9d8f" : "#e76f51" }}>
          {pyInfo?.disponible ? `Python: ${pyInfo.version}` : t("python.nonDetecte")}
        </span>
        <span style={{ flex: 1 }} />
        <button
          onClick={(e) => { e.stopPropagation(); configurerPython(); }}
          style={{
            fontSize: 10, padding: "2px 8px", cursor: "pointer",
            border: "1px solid var(--border, #333)", borderRadius: 4,
            background: "transparent", color: "var(--text-secondary)",
          }}
          title={t("python.configurerChemin")}
        >⚙ {t("btn.configurer")}</button>
      </div>
      {/* Éditeur partagé, NON-CONTRÔLÉ (voir ui/EditeurCode.tsx) */}
      <EditeurCode codeInitial={code} tokenize={tokenizePython} couleurs={COULEURS_PYTHON}
        onSync={(v) => { declarerSiEcritIci(v, code, SCRIPTS_PYTHON_LIVRES); gestes.onChangerParametre(id, "Code", v); }}
        suffixePied={t("python.requis")} titre={t("python.titre")} langage="python" />
    </div>
  );
}

// ── Julia Processor (éditeur de code avec coloration syntaxique) ──
const COULEURS_JULIA: Record<string, string> = {
  keyword: "#569cd6", string: "#ce9178", comment: "#6a9955",
  number: "#b5cea8", ident: "#d4d4d4", type: "#4ec9b0", op: "#d4d4d4",
};

export function VueJuliaProcessor({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  const code = String(data.parametres?.["Code"] ?? "");
  const [jlInfo, setJlInfo] = useState<InfoDInterprete | null>(null);

  useEffect(() => {
    const api = window.api;
    if (api?.juliaInfo) {
      api.juliaInfo().then((info) => setJlInfo(info));
    }
  }, []);

  const configurerPath = async () => {
    const api = window.api;
    if (!api?.juliaChoisirExecutable) return;
    // LA BOÎTE NATIVE RETIENT ELLE-MÊME LE CHOIX (D10-A) : `null` si elle a été fermée.
    const result = await api.juliaChoisirExecutable();
    if (!result) return;
    if (result.ok) {
      setJlInfo({ disponible: true, chemin: result.chemin, version: result.version });
    } else {
      void alerter(`${t("msg.erreur")}: ${result?.erreur || t("msg.cheminInvalide")}`);
    }
  };

  return (
    <div className="nodrag" onPointerDown={(e) => e.stopPropagation()} style={{ padding: "4px 2px", height: "100%", display: "flex", flexDirection: "column" }}>
      <NodeResizer minWidth={350} minHeight={200} />
      <div style={{ fontSize: 10, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{
          width: 8, height: 8, borderRadius: "50%",
          background: jlInfo?.disponible ? "#2a9d8f" : "#e76f51",
        }} />
        <span style={{ color: jlInfo?.disponible ? "#2a9d8f" : "#e76f51" }}>
          {jlInfo?.disponible ? `Julia: ${jlInfo.version}` : t("julia.nonDetecte")}
        </span>
        <span style={{ flex: 1 }} />
        <button
          onClick={(e) => { e.stopPropagation(); configurerPath(); }}
          style={{
            fontSize: 10, padding: "2px 8px", cursor: "pointer",
            border: "1px solid var(--border, #333)", borderRadius: 4,
            background: "transparent", color: "var(--text-secondary)",
          }}
          title={t("julia.configurerChemin")}
        >⚙ {t("btn.configurer")}</button>
      </div>
      {/* Éditeur partagé, NON-CONTRÔLÉ (voir ui/EditeurCode.tsx) */}
      <EditeurCode codeInitial={code} tokenize={tokenizeJulia} couleurs={COULEURS_JULIA}
        onSync={(v) => { declarerSiEcritIci(v, code, SCRIPTS_JULIA_LIVRES); gestes.onChangerParametre(id, "Code", v); }}
        suffixePied={t("julia.requis")} titre={t("julia.titre")} langage="julia" />
    </div>
  );
}

// ── Gestionnaire de nodes (instructions + statut) ──
export function VueGestionNodes({ data }: VueProps) {
  const { t } = useI18n();
  const p = data.parametres ?? {};
  const action = String(p["Action"] ?? "Exporter");
  const message = data.audioResultatMessage ?? "";
  const api = window.api;
  return (
    <div className="nodrag" onPointerDown={(e) => e.stopPropagation()} style={{ padding: "4px 2px", fontSize: 11, lineHeight: 1.6 }}>
      {action === "Exporter" ? (
        <div style={{ color: "var(--text-secondary)" }}>
          <p style={{ marginBottom: 6 }}>{t("gestionNodes.exporter1")}</p>
          <p style={{ marginBottom: 6 }}>{t("gestionNodes.exporter2")}</p>
          <p style={{ marginBottom: 6 }}>{t("gestionNodes.exporter3")}</p>
          {!api?.sauvegarderNodeZip && <p style={{ color: "#e76f51" }}>{t("gestionNodes.electron")}</p>}
        </div>
      ) : (
        <div style={{ color: "var(--text-secondary)" }}>
          <p style={{ marginBottom: 6 }}>{t("gestionNodes.importer1")}</p>
          <p style={{ marginBottom: 6 }}>{t("gestionNodes.importer2")}</p>
          {!api?.importerNodeZip && <p style={{ color: "#e76f51" }}>{t("gestionNodes.electron")}</p>}
        </div>
      )}
      {message && (
        <div style={{
          marginTop: 8, padding: "6px 8px", background: "#0d1117", borderRadius: 4,
          whiteSpace: "pre-wrap", color: "var(--texte, #cbd5e1)", fontSize: 10,
        }}>{message}</div>
      )}
    </div>
  );
}

// ── Couleur → Suno IA (carrés de couleur + script généré) ──

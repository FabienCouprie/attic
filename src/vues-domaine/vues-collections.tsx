// ui/vues-collections.tsx — Les collections, et l'export.
//
// Une part des vues de noeud, decoupees par domaine. Le registre qui les associe a un
// identifiant de fiche vit dans `vues.tsx`, avec le type `VueProps` que toutes recoivent.
// Aucune ligne n'a ete retouchee au passage.

import { useI18n, defautParametre, uniteParametre } from "../i18n";
import { bufferVersWavBlob } from "../audio/io";
import { decrire } from "../audio/metadonnees";
import { lireProfondeurExport } from "../ui/profondeur-export";

import type { VueProps } from "../ui/registre-vues";
import { useGestes } from "../ui/gestes-noeud";
import { useTexteEnCours } from "../ui/texte-en-cours";
import { enregistrerParLeDialogue, octetsDe } from "../ui/enregistrer-par-le-dialogue";
import { registreUI } from "../ui/registre-actif";
import { affichageDe } from "./lire-canaux";
import type { AffichageMp3, AffichagePochette } from "../plugins/formes-des-canaux";
import { pochetteDe, type Pochette } from "../audio/pochette";

/**
 * Le tampon d'un nœud s'il a plus de deux canaux : son aperçu est alors un repliement, pas le
 * fichier.
 *
 * ELLE ÉTAIT DANS `vues.tsx`, exportée pour ce seul appelant, et elle nomme `AudioBuffer` : c'est du
 * domaine, et sa place est auprès de ce qui s'en sert.
 */
const tamponMulticanal = (b: unknown): AudioBuffer | null =>
  typeof AudioBuffer !== "undefined" && b instanceof AudioBuffer && b.numberOfChannels > 2 ? b : null;

export function VueCollections({ id, data, def }: VueProps) {
  const { t, lang } = useI18n();
  const gestes = useGestes();
  if (!def || def.parametres.length === 0) return null;
  return (
    <div className="attic-node-params" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      {def.parametres.map((p) => {
        const defautP = defautParametre(p, lang);
        return (
        <div key={p.nom} className="attic-node-param">
          <label>{lang === "en" && p.nomEn ? p.nomEn : p.nom}</label>
          {p.type === "dossier" || p.type === "fichier" ? (
            <div style={{ display: "flex", gap: 4 }}>
              <input type="text" value={String(data.parametres?.[p.nom] ?? defautP)} onChange={(e) => gestes.onChangerParametre(id, p.nom, e.target.value)}
                style={{ flex: 1, fontSize: 11, background: "var(--bg-input)", border: "1px solid var(--border)", borderRadius: 3, padding: "2px 4px", color: "var(--text-title)" }} />
              <button onClick={async () => {
                const api = window.api;
                if (p.type === "fichier" && api?.choisirFichier) {
                  const filtres = p.extensions?.length
                    ? [{ name: p.nom, extensions: p.extensions }, { name: "Tous", extensions: ["*"] }]
                    : undefined;
                  const f = await api.choisirFichier({ filters: filtres });
                  if (f) gestes.onChangerParametre(id, p.nom, f);
                } else if (api?.choisirDossier) {
                  const d = await api.choisirDossier();
                  if (d) gestes.onChangerParametre(id, p.nom, d);
                } else {
                  const inp = document.createElement("input");
                  inp.type = "file";
                  // Hors application de bureau, un navigateur ne rend que le nom : le repli reste un
                  // pis-aller, et il ne doit au moins pas demander un dossier pour un fichier.
                  if (p.type === "dossier") (inp as { webkitdirectory?: boolean }).webkitdirectory = true;
                  else if (p.extensions?.length) inp.accept = p.extensions.map((e) => `.${e}`).join(",");
                  inp.onchange = () => { const f = inp.files?.[0]; if (f) gestes.onChangerParametre(id, p.nom, (f as { path?: string }).path ?? f.name); };
                  inp.click();
                }
              }} className="attic-node-fichier-btn" title={t("btn.parcourir")}>…</button>
            </div>
          ) : (
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>{data.parametres?.[p.nom] ?? defautP}{p.unite ? ` ${uniteParametre(p, lang)}` : ""}</span>
          )}
        </div>
      );
      })}
    </div>
  );
}

// ── Export / téléchargement (sorties, convertisseurs) ──
/**
 * Profondeur et bloc iXML d'un fichier multicanal refait depuis son tampon. C'est là que l'iXML sert
 * le plus : ses pistes y sont nommées d'après la disposition — L, R, C, LFE… ou ACN0 à ACN15.
 */
function optionsMulticanal(b: AudioBuffer, ficheId: unknown, pochette: Pochette | undefined) {
  const bits = lireProfondeurExport();
  const id = String(ficheId ?? "");
  // LA POCHETTE SUIT LE FICHIER REFAIT : l'aperçu replié la portait, et le multicanal enregistré
  // ne doit pas la perdre parce qu'il repart du tampon.
  return { bits, ixml: decrire(b, { noeud: registreUI().trouverDef(id)?.nom ?? id }, bits).ixml, ...(pochette ? { pochette } : {}) };
}

export function VueExport({ id, data }: VueProps) {
  const { t } = useI18n();
  const gestes = useGestes();
  // PAR SON GESTE, et non plus sur `data` : après un run, `data` est une copie fusionnée avec le résultat, et le nom tapé y
  // restait. Mesuré le 2026-12-13 : le projet gardait le nom d'avant le run, et la séance reprise le reproposait (H1).
  // `contrat-noeud.mjs` refuse désormais toute écriture sur `data` dans un composant. ET LE CHAMP SUIT LE GRAPHE dès
  // qu'on le quitte : il gardait le nom d'un projet quitté sur le nœud du suivant, quand les deux portent le même numéro.
  const nomFichier = useTexteEnCours(String(data.nomFichier ?? ""), (v) => gestes.onChangerNomFichier(id, v));
  const api = window.api;
  const mp3Url = affichageDe<AffichageMp3>(data)?.mp3Url;
  const pochette = pochetteDe(affichageDe<AffichagePochette>(data));
  const nomOu = (defaut: string) => (data.nomFichier as string)?.toString().trim() || defaut;
  return (
    <div className="attic-node-fichier" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <input className="attic-node-export-nom" type="text" placeholder={t("export.nomFichier")}
        value={nomFichier.texte} onChange={(e) => nomFichier.changer(e.target.value)}
        onFocus={nomFichier.onFocus} onBlur={nomFichier.onBlur} />
      {data.audioResultatUrl ? (
        <>
          {data.midiFichierSortie && (
            <a className="attic-node-fichier-btn" href="#" onClick={(e) => {
              e.preventDefault();
              const u = URL.createObjectURL(data.midiFichierSortie! as File);
              const a = document.createElement("a"); a.href = u; a.download = nomOu("sortie") + ".mid"; a.click(); URL.revokeObjectURL(u);
            }}>⬇ MIDI ({(data.midiFichierSortie as unknown as File).size.toLocaleString()} o)</a>
          )}
          {api ? (
            <button className="attic-node-fichier-btn" onClick={() => {
              const ext = data.ficheId === "convertisseur-audio" ? "mp3" : "wav";
              const multi = ext === "wav" ? tamponMulticanal(data.audioResultatBuffer) : null;
              // UN FICHIER MULTICANAL SE REFAIT DEPUIS LE TAMPON. Son aperçu a été replié en stéréo
              // pour ne pas peser six à huit fois une stéréo dans le processus principal ; l'enregistrer
              // tel quel livrerait un repliement à la place du 7.1.4 composé.
              const octets = multi
                ? () => bufferVersWavBlob(multi, undefined, false, optionsMulticanal(multi, data.ficheId, pochette)).arrayBuffer()
                : octetsDe(data.ficheId === "convertisseur-audio" && mp3Url ? mp3Url : data.audioResultatUrl!);
              void enregistrerParLeDialogue(api,
                { defaultPath: nomOu(`sortie.${ext}`), filters: [{ name: "Audio", extensions: [ext] }] }, octets);
            }}>💾 {t("export.sauvegarder").replace("💾 ", "")}</button>
          ) : tamponMulticanal(data.audioResultatBuffer) ? (
            <button className="attic-node-fichier-btn" onClick={() => {
              const b = tamponMulticanal(data.audioResultatBuffer)!;
              const u = URL.createObjectURL(bufferVersWavBlob(b, undefined, false, optionsMulticanal(b, data.ficheId, pochette)));
              const a = document.createElement("a"); a.href = u; a.download = nomOu((data.audioResultatNom as string) || "sortie.wav"); a.click();
              setTimeout(() => URL.revokeObjectURL(u), 1000);
            }}>💾 {t("export.sauvegarder").replace("💾 ", "")}</button>
          ) : (
            <a className="attic-node-fichier-btn" href={data.ficheId === "convertisseur-audio" && mp3Url ? mp3Url : data.audioResultatUrl}
              download={nomOu((data.audioResultatNom as string) || "sortie.wav")}>
              💾 {t("export.sauvegarder").replace("💾 ", "")}
            </a>
          )}
        </>
      ) : (
        <div className="attic-node-fichier-nom" style={{ opacity: 0.5 }}>{t("export.avantLancer")}</div>
      )}
    </div>
  );
}

// ── Clavier mélodie (instrument jouable + enregistrement de séquence) ──
// ── Clavier d'apprentissage : le MIDI reçu, montré main par main ──

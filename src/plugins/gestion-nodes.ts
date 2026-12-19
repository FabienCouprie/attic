// plugins/gestion-nodes.ts — Nœud « Gestionnaire de nodes » :
// exporte un node existant en .zip et importe un node depuis un .zip.
// Permet de partager des nodes entre installations d'Attic.

import { fiche } from "./fiche";
import type { Registre } from "../core";
import type { ValeurAudio, RuntimeAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import type { FicheAudio } from "../audio/types-domaine";
import { avecDoc } from "./notices";
import { examinerNode, installerNode } from "../core";
import { decrireFautes, type RefusDuRegistre } from "../refus-du-registre";

// Injection : l'adaptateur configure le registre au démarrage.
// Ce plugin est un outil d'administration (export/import .zip) qui accède
// au registre — ce n'est pas un plugin de traitement.
let registre: Registre<ValeurAudio, RuntimeAudio> | null = null;
export function configurerRegistreGestion(r: Registre<ValeurAudio, RuntimeAudio>): void { registre = r; }

/**
 * Ce que la personne lit quand le registre refuse le nœud reçu, dans sa langue.
 *
 * LE REFUS SE DIT ICI, et nulle part ailleurs à l'écran : le registre l'écrit à la console, que
 * personne ne lit dans l'application construite. LE DÉTAIL D'UN MANIFESTE INVALIDE AUSSI : le cœur
 * rend ses fautes par leur forme, et `refus-du-registre.ts` les compose dans la langue de la
 * personne. Le message n'en disait d'abord que le nombre, et renvoyait à la console.
 */
function messageDuRefus(id: string, refus: RefusDuRegistre): string {
  switch (refus.raison) {
    case "natif": return traduire("msg.import_refuse_natif", id);
    case "alias": return traduire("msg.import_refuse_alias", id, refus.cible);
    case "invalide": return traduire("msg.import_refuse_invalide", id, decrireFautes(refus.fautes));
    case "sans-registre": return traduire("msg.import_refuse_sans_registre", id);
  }
}

// Récupère les 5 derniers plugins au moment de l'appel (pas au chargement du module)
function getPluginsRecents(): string[] {
  return registre!.tousLesPlugins()
    .filter((p) => !p.id.startsWith("__") && !p.id.startsWith("meta-") && !p.id.startsWith("frontiere"))
    .slice(-5)
    .map((p) => `${p.id} — ${p.nom}`);
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "gestion-nodes", nomDicte: "gestionnaire de composants", nom: "Gestionnaire de nodes", nomEn: "Node Manager",
    univers: "Autres", famille: "Installation",
    resume: "Exporte un composant en .zip ou importe un composant depuis un .zip.",
    resumeEn: "Exports a node as .zip or imports a node from a .zip.",
    entrees: [],
    sorties: [],
    parametres: [
      { nom: "Action", nomEn: "Action", type: "choix",
        options: ["Exporter", "Importer"], optionIds: ["Exporter","Importer"], optionsEn: ["Export", "Import"],
        defaut: "Exporter",
        doc: "Exporter = créer un .zip d'un composant existant. Importer = installer un composant depuis un .zip.",
        docEn: "Export = create a .zip of an existing node. Import = install a node from a .zip.", defautEn: "Export" },
      { nom: "Node à exporter", nomEn: "Node to export", type: "choix",
        options: [], optionsEn: [],
        defaut: "",
        doc: "Réglages : le composant à exporter parmi les 5 derniers créés. La liste se met à jour à chaque exécution.",
        docEn: "The node to export is taken from the 5 most recently created. The list updates on each run.", defautEn: "" },
      { nom: "Exécution", nomEn: "Execution", type: "choix",
        options: ["Refuser", "Autoriser"], optionIds: ["Refuser", "Autoriser"],
        optionsEn: ["Refuse", "Authorise"],
        defaut: "Refuser", defautEn: "Refuse",
        doc: "Accorde au composant importé le droit de s'exécuter. Son code s'exécute dans un cadre isolé : il ne lit, n'écrit ni ne supprime aucun fichier, et ne joint que les adresses réseau que l'application autorise. « Refuser » refuse l'import. Avec « Autoriser », l'import montre avant l'installation le nom, les ports, les réglages et l'empreinte SHA-256 du code, et n'installe qu'après confirmation. L'autorisation est enregistrée avec le composant, et conditionne chacune de ses exécutions.",
        docEn: "Grants the imported component the right to run. Its code runs in an isolated frame: it reads, writes and deletes no file, and reaches only the network addresses the application allows. « Refuse » refuses the import. With « Authorise », the import shows the name, ports, settings and SHA-256 fingerprint of the code before installing, and installs only once confirmed. The authorisation is stored with the component, and conditions each of its runs." },
    ],
    async executer(ctx) {
      const action = ctx.paramTexte("Action", "Exporter");
      const api = window.api;

      // Mettre à jour la liste des nodes disponibles à chaque exécution
      const recents = getPluginsRecents();
      const defGestion = registre!.trouverDef("gestion-nodes");
      if (defGestion && defGestion.parametres[1]) {
        defGestion.parametres[1].options = recents.length > 0 ? recents : ["(aucun node disponible)"];
        defGestion.parametres[1].optionsEn = recents.length > 0 ? recents : ["(no node available)"];
      }

      if (action === "Exporter") {
        const selection = ctx.paramTexte("Node à exporter", "");
        const nodeId = selection.split(" — ")[0].trim();
        if (!nodeId || nodeId === "(aucun") return { valeurs: [], erreur: true, message: traduire("msg.lancez_une_premi_re_fois_pour_peupler_la_liste_puis_s_lectio") };
        const nodeDef = registre!.trouverDef(nodeId);
        if (!nodeDef) return { valeurs: [], erreur: true, message: traduire("msg.node_var_0_introuvable", nodeId) };

        // Construire le manifest
        const manifest = {
          id: nodeDef.id,
          nom: nodeDef.nom,
          nomEn: nodeDef.nomEn,
          univers: nodeDef.univers,
          famille: nodeDef.famille,
          resume: nodeDef.resume,
          resumeEn: nodeDef.resumeEn,
          entrees: nodeDef.entrees,
          sorties: nodeDef.sorties,
          // LA RAISON D'UNE INERTIE VOYAGE, LE PRÉDICAT NON. Les deux textes sont du contenu et
          // doivent suivre le node exporté, dans les deux langues — un garde l'exige pour tout champ
          // anglais, et il m'a reprise. `inerte` est une FONCTION : elle ne traverse pas un manifeste
          // JSON, et un node reçu ne déclare donc pas d'inertie conditionnelle. C'est voulu — un
          // prédicat venu d'un fichier reçu serait du code exécuté sur l'état d'un nœud.
          //
          // ET CE COMMENTAIRE EST AU-DESSUS DE LA RECOPIE, non dedans : le garde ne lit que les
          // quatre cents premiers caractères du bloc, et cinq lignes de note y auraient poussé le
          // champ hors de sa fenêtre. Il aurait alors crié sur un manifeste correct.
          parametres: nodeDef.parametres.map((p: any) => ({
            nom: p.nom, nomEn: p.nomEn, type: p.type, options: p.options, optionsEn: p.optionsEn,
            plage: p.plage, pas: p.pas, defaut: p.defaut, defautEn: p.defautEn, unite: p.unite, uniteEn: p.uniteEn, doc: p.doc, docEn: p.docEn,
            inerteRaison: p.inerteRaison, inerteRaisonEn: p.inerteRaisonEn,
            placeholder: p.placeholder, placeholderEn: p.placeholderEn, graine: p.graine,
          })),
          dependencies: [] as string[],
        };

        // Extraire le code de la fonction executer
        let fnCode = nodeDef.executer?.toString() || "";
        // Normaliser : "async function exec(ctx) {" → "async function(ctx) {"
        // ou "async exec(ctx) {" → "async function(ctx) {"
        // ou "async (ctx) => {" → "async (ctx) => {"
        fnCode = fnCode
          .replace(/^async\s+(\w+)\s*\(/, "async function(")  // async name( → async function(
          .replace(/^async\s+function\s+(\w+)\s*\(/, "async function("); // async function name( → async function(
        const executerCode = `module.exports = ${fnCode};\n`;

        // Notice
        const notice = (nodeDef.notice || nodeDef.resume) ? { fr: nodeDef.notice || nodeDef.resume, en: nodeDef.noticeEn || nodeDef.resumeEn || nodeDef.resume } : null;

        // Dépendances — analyser le code
        const imports = fnCode.match(/from\s+["']([^"']+)["']/g) || [];
        const deps = imports.map((s: string) => {
          const m = s.match(/["']([^"']+)["']/);
          return m ? m[1] : null;
        }).filter(Boolean) as string[];
        manifest.dependencies = [...new Set(deps)].filter((d: string) => !d.startsWith(".") && !d.startsWith(".."));

        // Vérifier si le code est autonome (pas d'imports internes)
        const hasInternalImports = fnCode.includes("import(") || fnCode.includes("from \"../");
        if (hasInternalImports) {
          manifest.dependencies.push("__requires_attic_internals__");
        }

        if (!api?.sauvegarderNodeZip || !api?.exporterNodeZip) {
          return { valeurs: [], erreur: true, message: traduire("msg.mode_web_l_export_zip_n_cessite_electron_node_var_0_var_1_d_", nodeId, manifest.dependencies.length, manifest.dependencies.join(", ") || "aucune") };
        }

        ctx.onProgress(traduire("progress.g_n_ration_du_zip"));
        const outputPath = await api.sauvegarderNodeZip({ defaultPath: `${nodeId}.zip` });
        if (!outputPath) return { valeurs: [], message: traduire("msg.export_annul") };

        // LES ASSETS SE PRENNENT PAR L'IDENTIFIANT, côté processus principal (D11-A) : la page ne
        // nomme plus aucun dossier à emballer.
        const res = await api.exporterNodeZip({
          manifest,
          executerCode,
          notice,
          dependencies: manifest.dependencies,
          nodeId,
          outputPath,
        });

        if (res?.ok) {
          const depsInfo = manifest.dependencies.length > 0 ? manifest.dependencies.join(", ") : "aucune (code autonome)";
          return { valeurs: [], message: traduire("msg.node_var_0_export_var_1_var_2_d_pendance_s_var_3", nodeId, res.path, manifest.dependencies.length, depsInfo) };
        } else {
          return { valeurs: [], message: traduire("msg.chec_export_var_0", res?.erreur || "erreur inconnue") };
        }

      } else {
        // Importer
        if (!api?.importerNodeZip || !api?.deplierNodeZip) {
          return { valeurs: [], erreur: true, message: traduire("msg.l_import_n_cessite_electron") };
        }

        // Sélectionner le fichier zip via dialogue Electron
        ctx.onProgress(traduire("progress.s_lection_du_fichier_zip"));
        let zipPath: string | null = null;
        if (api.selectionnerNodeZip) {
          zipPath = await api.selectionnerNodeZip();
        } else {
          // Fallback : input file web
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".zip";
          const fichier = await new Promise<File | null>((resolve) => {
            input.onchange = () => resolve(input.files?.[0] ?? null);
            input.click();
          });
          if (!fichier) return { valeurs: [], message: traduire("msg.import_annul") };
          zipPath = api.cheminFichier ? api.cheminFichier(fichier) : null;
        }

        if (!zipPath) return { valeurs: [], message: traduire("msg.import_annul") };

        // L'AUTORISATION SE DONNE AVANT DE DÉPLIER, et elle se donne par un réglage déclaré plutôt
        // que par une boîte de dialogue : elle est alors visible, documentée, et enregistrée avec
        // le graphe. Un nœud importé s'exécute avec les droits de l'application ; il ne peut pas
        // les recevoir sans qu'on les lui ait accordés. Voir `core/nodes-installes.ts`.
        if (ctx.paramTexte("Exécution", "Refuser") !== "Autoriser") {
          return { valeurs: [], erreur: true, message: traduire("msg.import_sans_autorisation") };
        }

        ctx.onProgress(traduire("progress.d_compression_du_zip"));
        const res = await api.importerNodeZip(zipPath);
        // UN REFUS À LA CONFIRMATION N'EST PAS UNE PANNE : la personne a lu ce qui allait s'installer,
        // et a dit non.
        if (res?.annule) return { valeurs: [], message: traduire("msg.import_annul") };
        if (!res?.ok) return { valeurs: [], message: traduire("msg.chec_import_var_0", res?.erreur || "erreur inconnue") };

        // Installer le node
        ctx.onProgress(traduire("progress.installation_du_node"));
        // LE MANIFESTE EST CE QUE L'ARCHIVE DÉCLARE : le principal n'en a vérifié que `id` et `nom`. Il prend
        // ici la forme qu'`examinerNode` contrôle, juste après.
        const node = {
          manifest: res.manifest as Parameters<typeof examinerNode>[0]["manifest"],
          executerCode: res.executerCode,
          notice: res.notice,
          noticeText: res.notice?.fr,
          noticeTextEn: res.notice?.en,
          consenti: new Date().toISOString(),
        };
        // LE REGISTRE DÉCIDE AVANT QUE RIEN NE S'ÉCRIVE SUR LE DISQUE. L'archive est confirmée mais pas
        // encore dépliée : un nœud refusé ne laisse aucun dossier, et un manifeste invalide n'écrase
        // pas les fichiers du même nœud qui tourne. Voir `electron/zips-confirmes.cjs`.
        const examen = examinerNode(node);
        if (!examen.inscrite) {
          // L'ARCHIVE REFUSÉE NE RESTE PAS EN MÉMOIRE : le processus principal la tenait entière, jusqu'à
          // ce que quatre imports suivants la chassent.
          await api.oublierNodeZip?.(res.jeton);
          return { valeurs: [], erreur: true, message: messageDuRefus(res.manifest.id, examen) };
        }
        const depli = await api.deplierNodeZip(res.jeton);
        if (!depli?.ok) {
          return { valeurs: [], erreur: true, message: traduire("msg.chec_import_var_0", String(depli?.erreur ?? "deplierNodeZip")) };
        }
        const installation = installerNode(node);
        // UN NŒUD QUE LE REGISTRE REFUSE N'EST PAS INSTALLÉ, et ce message l'annonçait « installé ».
        // Rien n'entre au catalogue : la palette n'a pas à se relire.
        if (!installation.inscrite) {
          return { valeurs: [], erreur: true, message: messageDuRefus(res.manifest.id, installation) };
        }

        // LA PALETTE SE RELIT PAR LE CANAL DU MOTEUR, et rien ne reste sur le nœud.
        return { valeurs: [], moteur: { paletteARelire: true }, message: traduire("msg.node_var_0_install_var_1_var_2_var_3_var_4_d_pendance_s_var_", res.manifest.id, res.manifest.nom, res.manifest.univers as string, res.manifest.famille as string, res.dependencies?.length || 0, (res.dependencies || []).join(", ") || "aucune") };
      }
    },
  }),
] as FicheAudio[]).map(avecDoc);

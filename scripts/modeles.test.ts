// scripts/modeles.test.ts — Ce que la table des modèles doit dire de chaque licence.
//
// L'audit du 2026-09-22 avait bloqué trois modèles : les poids de Demucs, donnés « pour un usage
// scientifique seulement », et un classeur de genre dont aucune licence n'a jamais été déclarée et
// dont le dépôt d'origine a disparu. Les trois sont passés rediffusables le 2026-10-08, par
// décision du propriétaire écrite dans leur entrée. Héberger un modèle restant le republier, la
// table doit porter pour chacun la licence et ce qu'elle autorise, et un refus doit s'expliquer.
//
// ET CE FICHIER TIENT DÉSORMAIS CE QUI MANQUAIT : que toute entrée du manifeste ait une adresse.
// Sans ce cas, un installeur sans modèles embarqués livrait des nœuds muets — le séparateur et le
// classeur de genre l'étaient — sans que rien ne le dise, l'interface se contentant d'un décompte
// de « modèles sans source publiée » que personne ne lisait.
import { describe, expect, it } from "vitest";
import { createRequire } from "module";
import { readFileSync } from "fs";

const script = createRequire(import.meta.url)("./modeles.cjs");

const CONNUS = script.CONNUS as Record<string, {
  id: string;
  licence?: { nom: string; credit: string; rediffusable: boolean; raison?: string; note?: string };
}>;

const rattrapage = script.rattrapageDUnAssetPresent as
  (journal: string, locaux: number, distants: number | null) => { rattrapable: boolean; raison?: string };

const entrees = Object.entries(CONNUS);

describe("table des modèles téléchargeables", () => {
  it("chaque modèle déclare sa licence et ce qu'elle autorise", () => {
    const sansLicence = entrees.filter(([, m]) => !m.licence).map(([f]) => f);
    expect(sansLicence).toEqual([]);
    for (const [fichier, m] of entrees) {
      expect(typeof m.licence!.nom, fichier).toBe("string");
      expect(m.licence!.nom.length, fichier).toBeGreaterThan(0);
      expect(typeof m.licence!.credit, fichier).toBe("string");
      expect(typeof m.licence!.rediffusable, fichier).toBe("boolean");
    }
  });

  it("un modèle qu'on ne rediffuse pas dit POURQUOI, en une phrase qu'on peut citer", () => {
    for (const [fichier, m] of entrees) {
      if (m.licence!.rediffusable) continue;
      expect(m.licence!.raison, fichier).toBeTruthy();
      expect(m.licence!.raison!.length, fichier).toBeGreaterThan(40);
    }
  });

  it("SEULS LES MODÈLES NOMMÉS ICI PEUVENT NE PAS ÊTRE REDIFFUSÉS, et chacun dit pourquoi", () => {
    // Les trois que l'audit du 2026-09-22 avait bloqués sont passés rediffusables le 2026-10-08,
    // par décision écrite dans leur entrée. Le 2026-12-17, Fabien a autorisé une exception pour la
    // voix CHiAKi : ses conditions permettent l'intégration dans une application mais interdisent
    // de distribuer le voicebank seul, donc Attic ne le publie pas sur sa release et le télécharge
    // depuis Hugging Face à une révision épinglée. La liste nomme l'unique exception admise ; un
    // modèle non rediffusable qui n'y figure pas fait tomber ce cas.
    const interdits = entrees.filter(([, m]) => !m.licence!.rediffusable).map(([, m]) => m.id).sort();
    expect(interdits).toEqual(["chiaki"]);
  });

  it("ET UN MODÈLE REDIFFUSABLE NE GARDE PAS UNE RAISON DE REFUS", () => {
    // ANGLE MORT TROUVÉ EN LEVANT LES TROIS DRAPEAUX : le cas qui exige une raison saute les
    // modèles rediffusables, de sorte qu'une raison laissée en place après coup serait devenue
    // du texte mort que rien ne signale. Ce qu'un modèle rediffusable a à dire de ses conditions
    // se dit dans `note`, lue par personne d'autre que l'humain qui relit la table.
    for (const [fichier, m] of entrees) {
      if (!m.licence!.rediffusable) continue;
      expect(m.licence!.raison, `${fichier} est rediffusable et garde une raison de refus`)
        .toBeUndefined();
    }
  });

  it("et les autres portent un crédit, qui est ce que leur licence exige", () => {
    for (const [fichier, m] of entrees) {
      if (!m.licence!.rediffusable) continue;
      expect(m.licence!.credit.length, fichier).toBeGreaterThan(3);
    }
  });
});

// LE FICHIER DE LICENCES DIT CE QUE LA TABLE DIT. Il annonçait « MIT » pour les poids de Demucs,
// ce que leur auteur contredit, et créditait le classeur de genre à quelqu'un qui n'en est pas
// l'auteur. Ces deux phrases-là sont celles que quelqu'un lit avant de décider s'il peut employer
// Attic : elles se tiennent par un test.
describe("le manifeste engendré", () => {
  const manifeste = JSON.parse(readFileSync(new URL("./modeles-manifest.json", import.meta.url), "utf8")) as {
    modeles: { id: string; source: { type?: string; url: string | null; sha256?: string; octets?: number }; fichiers?: { chemin: string }[] }[];
  };

  it("TOUTE ENTRÉE A UNE ADRESSE, sans quoi un nœud arrive muet et personne ne le sait", () => {
    const sans = manifeste.modeles.filter((m) => !m.source?.url).map((m) => m.id);
    expect(sans, "un modèle sans adresse n'est récupérable par aucun chemin de l'application")
      .toEqual([]);
  });

  it("et chacune porte une empreinte, qui est ce qui décide d'installer ou de jeter", () => {
    for (const m of manifeste.modeles) {
      expect(m.source.sha256, m.id).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("TOUTES LES ADRESSES SONT CELLES DU DÉPÔT, sauf les exceptions nommées de Hugging Face", () => {
    // Une adresse tierce qui change ou disparaît emporte le nœud avec elle : c'est arrivé au
    // classeur de genre, dont le dépôt rend 401 depuis le 2026-09-22. GTCRN était le dernier des
    // vingt à venir d'ailleurs ; il a été publié sur la release le 2026-10-08. Une installation qui
    // n'embarque plus aucun modèle ne peut pas dépendre de ce qu'un tiers garde en ligne.
    //
    // L'EXCEPTION DE TAILLE DU 2026-10-27, posée par Fabien : « Si besoin est nous hébergeons sur
    // github si le modèle est < à 2Go sinon on le tirera de hugging face exceptionnellement si la
    // fonction est pertinente. Ce mode de fonctionnement est cependant à éviter. » Elle est NOMMÉE
    // ici, paquet par paquet, et tenue à deux conditions : le fichier dépasse le plafond d'un
    // asset, sans quoi la release le prend ; et l'adresse est épinglée à un commit.
    //
    // L'EXCEPTION DE LICENCE DU 2026-12-17, décision de Fabien : la voix CHiAKi tient sous le
    // plafond (451 351 649 octets) mais ses conditions interdisent de distribuer le voicebank
    // seul. Elle est donc prise sur Hugging Face, à une révision épinglée et avec une empreinte,
    // et jamais publiée sur la release `assets`. La liste ci-dessous la nomme, et le cas vérifie
    // que son adresse est épinglée, que son archive est bien sous le plafond et que son empreinte
    // est celle de l'archive téléchargée. La décision est écrite dans THIRD_PARTY.md.
    const PAR_TAILLE: Record<string, string> = {
      "moss-image": "le transformeur de MOSS-Image, 3 327 400 800 octets",
      "moss-image-encodeur": "l'encodeur Qwen3.5 9B de MOSS-Image, 5 680 522 464 octets",
      "klein-image": "le transformeur de FLUX.2 [klein] 4B, 2 460 378 560 octets",
      "klein-image-encodeur": "l'encodeur Qwen3 4B de FLUX.2 [klein] 4B, 2 497 281 312 octets",
    };
    const PAR_LICENCE: Record<string, string> = {
      "chiaki": "la voix CHiAKi v1.8.1, 451 351 649 octets : ses conditions interdisent la redistribution du voicebank seul ; téléchargement Hugging Face épinglé à la révision 43420b48, décision de Fabien du 2026-12-17",
    };
    const PLAFOND = 2 * 1024 ** 3;
    for (const m of manifeste.modeles) {
      if (m.id in PAR_TAILLE) {
        expect(m.source.url, `${m.id} doit être épinglé à un commit`)
          .toMatch(/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\//);
        expect(m.source.octets, `${m.id} passe sous le plafond : il va sur la release`).toBeGreaterThan(PLAFOND);
        continue;
      }
      if (m.id in PAR_LICENCE) {
        expect(m.source.url, `${m.id} doit être épinglé à un commit`)
          .toMatch(/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\//);
        expect(m.source.url, m.id).toContain("chiakic/chiaki-diffsinger");
        expect(m.source.type, m.id).toBe("archive");
        expect(m.source.octets, `${m.id} reste sous le plafond : son exception tient à la licence`).toBe(451351649);
        expect(m.source.sha256, m.id).toBe("3fed3be7766f8f5c87be031fa808f74b7fdfa87a5db5fc3577839dcb84668ef8");
        continue;
      }
      expect(m.source.url, m.id).toContain("/FabienCouprie/attic/releases/download/assets/");
    }
    const presents = new Set(manifeste.modeles.map((m) => m.id));
    expect([...Object.keys(PAR_TAILLE), ...Object.keys(PAR_LICENCE)].filter((id) => !presents.has(id)),
      "une exception survit au paquet qu'elle couvrait").toEqual([]);
  });
});

describe("THIRD_PARTY.md", () => {
  const texte = readFileSync(new URL("../THIRD_PARTY.md", import.meta.url), "utf8");

  it("n'annonce pas les poids de Demucs sous licence MIT", () => {
    for (const ligne of texte.split("\n").filter((l) => l.startsWith("| `htdemucs"))) {
      expect(ligne, ligne).toMatch(/non-commercial/);
      expect(ligne.replace(/Code MIT/g, ""), ligne).not.toMatch(/\|\s*MIT\s*\|/);
    }
  });

  it("porte les trois attributions que ces poids demandent", () => {
    expect(texte).toContain("rouard2023hybrid");
    expect(texte).toContain("MUSDB18-HQ");
    expect(texte).toContain("Meta Platforms, Inc.");
  });

  it("ne crédite plus le classeur de genre au mauvais auteur, et dit son origine", () => {
    expect(texte).not.toContain("Nicklas Hansen");
    expect(texte).toContain("hubert-base-ls960");
  });

  it("porte l'exception de licence de la voix CHiAKi, sa date, son empreinte et son crédit", () => {
    expect(texte).toContain("CHiAKi voicebank (`openutau/Chiaki/`), licence exception");
    expect(texte).toContain("2026-12-17");
    expect(texte).toContain("3fed3be7766f8f5c87be031fa808f74b7fdfa87a5db5fc3577839dcb84668ef8");
    expect(texte).toContain("Vocal: CHiAKi (DiffSinger)");
  });
});

describe("aucun modèle ne part dans l'installeur", () => {
  // CE GARDE EST NÉ D'UNE CONSTRUCTION QUI N'A PAS ABOUTI. Les modèles vivent sous `public/`, et
  // Vite recopie TOUT ce dossier dans `dist/` : sans exclusion, electron-builder les emballe. Les
  // quatre racines d'alors étaient écartées une par une dans `build.files` ; deux racines neuves
  // sont arrivées, `acestep` et `audiocpp`, et personne n'a pensé à les y ajouter. Mesuré :
  // `app.asar` à 4,2 Go au lieu de 0,2, l'archive NSIS à 4 179 760 896 octets, et NSIS qui échoue
  // sur « failed creating mmap » — son plafond de programme 32 bits. L'installeur ne se construit
  // plus du tout.
  //
  // IL CHERCHE UNE FORME, NON DES NOMS : toute racine que le manifeste déclare doit être écartée.
  // Une liste de noms aurait le même défaut que celle qu'elle remplace, et la prochaine racine
  // passerait de la même façon.
  const engendre = JSON.parse(readFileSync(new URL("./modeles-manifest.json", import.meta.url), "utf8")) as {
    modeles: { fichiers?: { chemin: string }[] }[];
  };
  const racines = [...new Set(engendre.modeles.flatMap((m) =>
    (m.fichiers ?? []).map((f) => f.chemin.split("/")[0])))].filter(Boolean);

  it("le manifeste déclare bien des racines, sans quoi ce garde ne regarderait rien", () => {
    expect(racines.length).toBeGreaterThanOrEqual(2);
  });

  it("CHAQUE RACINE DE MODÈLES EST ÉCARTÉE DU PAQUET", () => {
    const fichiers = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
      .build?.files ?? []) as string[];
    const oubliees = racines.filter((r) => !fichiers.includes(`!dist/${r}/**/*`));
    expect(oubliees, [
      "Ces racines de modèles seraient emballées dans l'installeur, Vite recopiant « public/ »",
      "dans « dist/ ». Ajouter « !dist/<racine>/**/* » à build.files de package.json.",
    ].join("\n")).toEqual([]);
  });
});

// UN ENVOI RÉUSSI DOIT POUVOIR SE RATTRAPER, ET PAS N'IMPORTE LEQUEL.
//
// Écrit d'une perte, le 2026-10-21 : le manifeste avait oublié l'adresse de `chatterbox-q8_0.gguf`
// alors que l'asset était sur la release, et `--publier` ne pouvait plus l'inscrire — l'adresse ne
// s'écrivait qu'après un téléversement réussi, que `gh` refuse sur un doublon. Il a fallu écrire
// l'adresse à la main, ce qui est exactement ce que cette commande existe pour éviter.
//
// LE CAS QUI COMPTE EST LE TROISIÈME. Rattraper sur le seul message « already exists » rendrait au
// manifeste une adresse pointant vers un contenu différent du fichier local, et les installations
// vérifieraient une empreinte qui ne correspond à rien de ce qu'elles téléchargent : précisément ce
// que l'absence de `--clobber` protège. La taille tranche donc avant le nom.
describe("le rattrapage d'un asset déjà présent", () => {
  it("un échec qui ne parle pas de doublon n'est pas rattrapable", () => {
    const r = rattrapage("HTTP 500 Internal Server Error", 1000, 1000);
    expect(r.rattrapable).toBe(false);
    expect(r.raison).toContain("une autre raison");
  });

  it("MÊME NOM ET MÊME TAILLE : l'adresse s'inscrit sans nouvel envoi", () => {
    expect(rattrapage("asset under the same name already exists: [m.gguf]", 2088399204, 2088399204))
      .toEqual({ rattrapable: true });
  });

  it("MÊME NOM ET TAILLE DIFFÉRENTE : REFUSÉ, et la raison porte les deux tailles", () => {
    const r = rattrapage("asset under the same name already exists: [m.gguf]", 2088399204, 1234);
    expect(r.rattrapable).toBe(false);
    expect(r.raison).toContain("2088399204");
    expect(r.raison).toContain("1234");
    expect(r.raison).toContain("changer de nom");
  });

  it("annoncé présent mais introuvable sur la release : refusé plutôt que supposé", () => {
    const r = rattrapage("asset under the same name already exists: [m.gguf]", 1000, null);
    expect(r.rattrapable).toBe(false);
    expect(r.raison).toContain("ne le liste pas");
  });
});

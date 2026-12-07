// plugins/noms-parles.test.ts — Ce qu'un nom parlé doit être pour servir à quelque chose.
//
// ═══ LE DÉFAUT, RELEVÉ PAR FABIEN ═══
//
// « La dictée ne peut pas différencier les différents types de réverbération ; réverbération à
// convolution n'est jamais détectée. » Vérifié, et la cause n'était pas le découpage, qui trie
// bien du plus long au plus court : LE COMPOSANT N'ÉTAIT PAS DANS LA LISTE DU TOUT. Le mot
// « convolution » manque au lexique du modèle vocal français, et un nom qui en porte un est écarté
// — sans quoi il entrerait AMPUTÉ dans la grammaire, « réverbération à » concurrençant
// « Réverbération ». Voir `lexique-vosk.ts`, qui porte la mesure.
//
// MESURÉ SUR LE CATALOGUE ENTIER : **142 composants sur 504** étaient ainsi indicibles, pour 115
// mots manquants. Flanger, Vocoder, Normaliseur, Compresseur multibande, De-esser, Tremolo,
// Paulstretch, Arpégiateur MIDI, Débruitage IA, Goniomètre.
//
// ET L'AMPUTATION NE PEUT PAS SERVIR D'ALIAS, c'est mesuré aussi : retirer les mots manquants
// donnerait « réverbération à ir », « midi » pour DEUX composants différents, « de » pour le
// de-esser, et « spectral » pour deux autres. Un nom parlé est donc une décision de nomenclature,
// et c'est pourquoi il se déclare sur la fiche plutôt que de se calculer.
//
// ═══ L'ANGLAIS, MESURÉ LE 2026-11-28 ═══
//
// Ce fichier ne regardait que le français, la liste anglaise étant vide faute de mesure. Le modèle
// anglais jette quatre-vingt-sept mots de la grammaire, et **112 composants sur 535** avaient un nom
// anglais qu'il ne sait pas dire : Flanger, Vocoder, Tremolo, Csound, MP3, ADSR. Les mêmes règles
// valent donc dans les deux langues, chacune avec son nom affiché et son nom parlé. Remesuré le
// 2026-12-07 sur 547 composants : trois mots de plus, « sf2 », « soundfont » et « soundhelix », et
// quatre composants SoundFont de plus à nommer ; « Compose in the SoundHelix Way » avait déjà le sien.
import { describe, expect, it } from "vitest";

import { estDicible } from "./lexique-vosk";
import { nomsDeDictee, normaliserPourDictee } from "./prompt-graphe";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import "../composition";

/** Les fiches du catalogue, hors nœuds de service. */
const fiches = () => registre.tousLesPlugins()
  .filter((d) => !d.id.startsWith("__") && !d.id.startsWith("frontiere"));

type Fiche = ReturnType<typeof fiches>[number];

/**
 * Les composants qu'aucun nom ne permet de dire aujourd'hui, par langue.
 *
 * ILS NE PEUVENT QUE DESCENDRE : un composant neuf dont le nom porte un mot hors lexique fait
 * monter le sien, et c'est précisément ce qu'on veut voir — sans ce chiffre, la dictée perdrait
 * des composants sans que rien ne le dise, ce qui est exactement ce qui s'est passé.
 */
const INDICIBLES = { fr: 0, en: 0 };

/** Ce qu'une langue lit d'une fiche : le nom qu'elle affiche, et le nom parlé qui le remplace. */
const LANGUES = [
  { langue: "fr", en: false, champ: "nomDicte", nom: (d: Fiche) => d.nom, parle: (d: Fiche) => d.nomDicte },
  {
    langue: "en", en: true, champ: "nomDicteEn",
    nom: (d: Fiche) => d.nomEn || d.nom, parle: (d: Fiche) => d.nomDicteEn,
  },
] as const;

describe.each(LANGUES)("les noms parlés du catalogue ($langue)", ({ langue, en, champ, nom, parle }) => {
  const dicible = (s: string) => estDicible(normaliserPourDictee(s), en);

  it("UN NOM PARLÉ DÉCLARÉ DOIT LUI-MÊME SE PRONONCER, sans quoi il ne sert à rien", () => {
    // Un alias qui porte à son tour un mot hors lexique est ignoré en silence : le composant reste
    // indicible, et l'on croit l'avoir réparé.
    const fautifs = fiches()
      .filter((d) => parle(d) && !dicible(parle(d)!))
      .map((d) => `${d.id} « ${parle(d)} »`);
    expect(fautifs, [
      "",
      `UN NOM PARLÉ (\`${champ}\`) PORTE UN MOT QUE LE MOTEUR NE SAIT PAS PRONONCER.`,
      "",
      "Il sera écarté comme le nom qu'il remplace, et le composant restera indicible — en donnant",
      "l'impression d'avoir été réparé. Les mots manquants sont dans `plugins/lexique-vosk.ts`.",
      "",
    ].join("\n")).toEqual([]);
  });

  it("ET IL NE DOIT PAS DOUBLER UN NOM DÉJÀ PRIS, sans quoi il est écarté en silence", () => {
    // La règle du premier venu vaut pour l'alias comme pour le nom : un doublon ne s'ajoute pas à
    // la liste, il disparaît. C'est ce qui rendrait « midi » inutilisable comme alias, deux
    // composants le réclamant.
    const pris = new Map<string, string>();
    const doublons: string[] = [];
    for (const d of fiches()) {
      const affiche = normaliserPourDictee(nom(d));
      const alias = parle(d);
      const retenu = estDicible(affiche, en)
        ? affiche
        : (alias && dicible(alias) ? normaliserPourDictee(alias) : "");
      if (!retenu) continue;
      const deja = pris.get(retenu);
      if (deja) doublons.push(`« ${retenu} » : ${deja} et ${d.id}`);
      else pris.set(retenu, d.id);
    }
    expect(doublons, [
      "",
      "DEUX COMPOSANTS SE DISENT DU MÊME NOM.",
      "",
      "Le premier l'emporte et le second disparaît de la dictée sans un mot. Un nom parlé doit",
      "désigner un composant et un seul.",
      "",
    ].join("\n")).toEqual([]);
  });

  it("ET UN NOM PARLÉ SUR UN NOM QUI SE DIT DÉJÀ EST DU POIDS MORT", () => {
    // Il ne remplace rien : le nom de la fiche se prononce, donc c'est lui qui entre. Le déclarer
    // laisse croire qu'on peut dire l'un ou l'autre, alors que l'alias n'est jamais atteint.
    const inutiles = fiches()
      .filter((d) => parle(d) && dicible(nom(d)))
      .map((d) => `${d.id} : « ${nom(d)} » se dit déjà, « ${parle(d)} » ne servira jamais`);
    expect(inutiles).toEqual([]);
  });

  it("LE NOMBRE DE COMPOSANTS INDICIBLES NE REMONTE PAS", () => {
    // ═══ C'EST CE CHIFFRE QUI MANQUAIT, ET SON ABSENCE A COÛTÉ LA DÉCOUVERTE PAR L'USAGE ═══
    //
    // Deux composants avaient disparu de la dictée, et c'est en essayant de les dire qu'on l'a su.
    // Il descend à chaque nom parlé déclaré, et un composant neuf dont le nom porte un mot hors
    // lexique le fait monter.
    const indicibles = fiches().filter((d) => {
      const affiche = normaliserPourDictee(nom(d));
      if (!affiche || estDicible(affiche, en)) return false;
      const alias = parle(d);
      return !(alias && dicible(alias));
    });
    expect(indicibles.length, [
      "",
      `LE CATALOGUE COMPTE ${indicibles.length} COMPOSANTS QU'AUCUN NOM NE PERMET DE DIRE EN « ${langue} », CONTRE ${INDICIBLES[langue]} INSCRITS.`,
      "",
      "S'il a MONTÉ : un composant neuf porte un mot absent du lexique du moteur vocal. Lui donner",
      `un \`${champ}\` dans sa fiche, ou inscrire le nouveau chiffre en disant pourquoi on l'accepte.`,
      "",
      "S'il a DESCENDU : un nom parlé vient d'être déclaré. Abaisser le chiffre, une liste qu'on ne",
      "réduit pas finissant par décrire un état qui n'existe plus.",
      "",
      "Les premiers de la liste aujourd'hui :",
      ...indicibles.slice(0, 12).map((d) => `  ${d.id} « ${nom(d)} »`),
      "",
    ].join("\n")).toBe(INDICIBLES[langue]);
  });
});

describe("les noms parlés du catalogue, ce qui ne vaut que pour une langue", () => {
  it("UN NOM PARLÉ FRANÇAIS S'ÉCRIT EN FRANÇAIS, PARCE QUE L'INFOBULLE LE MONTRE TEL QUEL", () => {
    // ═══ POURQUOI CETTE RÈGLE A DÛ ÊTRE ÉCRITE : TREIZE NOMS L'ENFREIGNAIENT ═══
    //
    // `normaliserPourDictee` efface toute ponctuation, de sorte que « critères de l'objet sonore »
    // et « critères de l objet sonore » sont LE MÊME MOT pour la reconnaissance. Rien ne poussait
    // donc à écrire l'apostrophe, et treize noms ne l'avaient pas.
    //
    // MAIS L'INFOBULLE AFFICHE LA VALEUR BRUTE — « À la dictée, se dit : … » —, et le survol
    // montrait donc « forme de l attaque ». Un nom parlé est LU autant qu'il est DIT, et la forme
    // qui sert à reconnaître n'est pas celle qui se montre.
    const ELIDES = new Set([
      "l", "d", "j", "m", "n", "s", "t", "c",
      "qu", "jusqu", "lorsqu", "puisqu", "quoiqu", "presqu", "aujourd",
    ]);
    const fautifs = fiches()
      .filter((d) => d.nomDicte?.toLowerCase().split(" ").some((mot) => ELIDES.has(mot)))
      .map((d) => `${d.id} « ${d.nomDicte} »`);
    expect(fautifs, [
      "",
      "UN NOM PARLÉ PORTE UNE ÉLISION SANS SON APOSTROPHE.",
      "",
      "La reconnaissance n'y voit rien, la normalisation effaçant la ponctuation. Mais l'infobulle",
      "affiche la valeur telle quelle, et l'utilisateur lit « forme de l attaque ».",
      "",
    ].join("\n")).toEqual([]);
  });

  it("et les deux réverbérations relevées se disent maintenant", () => {
    // Le cas qui a ouvert ce chantier, gardé nommément : ce sont elles qu'on ne pouvait pas dire.
    for (const [id, parle] of [
      ["reverbe-convolution", "réverbération à réponse"],
      ["reverbe-reseau", "réverbération à réseau"],
    ]) {
      const d = fiches().find((x) => x.id === id);
      expect(d?.nomDicte, id).toBe(parle);
      expect(estDicible(normaliserPourDictee(parle), false), parle).toBe(true);
    }
  });

  it("EN ANGLAIS, LA GRAMMAIRE NE PREND QUE LE NOM ANGLAIS OU LE NOM PARLÉ ANGLAIS", async () => {
    // ═══ LE REPLI QUI AURAIT MIS DU FRANÇAIS DANS LA GRAMMAIRE ANGLAISE ═══
    //
    // `nomsDeDictee` prenait, en anglais, le `nomDicte` français quand la fiche n'avait pas de
    // `nomDicteEn`. Sans effet tant que la liste anglaise était vide ; mesurée, elle écarte cent
    // douze noms anglais, dont quatre-vingt-dix-neuf ont un nom parlé français. Ce cas interroge le
    // vrai chemin, et non une copie de sa règle : c'est la liste que la dictée anglaise reçoit.
    const parId = new Map(fiches().map((d) => [d.id, d]));
    const etrangers = (await nomsDeDictee(true)).filter(({ ficheId, nom }) => {
      const d = parId.get(ficheId);
      if (!d) return false;
      return nom !== normaliserPourDictee(d.nomEn || d.nom)
        && nom !== normaliserPourDictee(d.nomDicteEn ?? "");
    }).map(({ ficheId, nom }) => `${ficheId} « ${nom} »`);
    expect(etrangers, [
      "",
      "LA GRAMMAIRE ANGLAISE PORTE UN NOM QUI N'EST NI LE NOM ANGLAIS NI LE NOM PARLÉ ANGLAIS.",
      "",
      "C'est le repli sur `nomDicte` : un nom français que le modèle anglais jetterait mot à mot.",
      "",
    ].join("\n")).toEqual([]);
  });
});

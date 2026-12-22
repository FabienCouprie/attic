// @vitest-environment jsdom
// plugins/galerie-exposition.test.ts — La page que la galerie écrit ne porte que ce que la galerie y met.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// La page est écrite sur le disque, puis ouverte dans le navigateur de la personne, ou publiée. Tous
// ses attributs étaient échappés, sauf l'adresse de la pochette : `data:${mime};base64,…`, où `mime`
// était le type que l'étiquette du MP3 déclare. Un type `x" onerror="…` fermait l'attribut `src`, et
// la page portait un script que personne n'y avait mis.
//
// CE CAS LIT LA PAGE COMME UN NAVIGATEUR LA LIRAIT, par l'analyseur de jsdom et non par une
// expression : ce qui compte est l'arbre qu'elle devient. Le processus principal ne rend plus de
// type déclaré (`electron/type-d-image.test.ts`) ; la page, elle, ne doit pas dépendre de lui.
import { afterEach, describe, expect, it } from "vitest";

import type { ContexteAudio } from "../audio/types-domaine";
import { fiches } from "./galerie-exposition";

const galerie = fiches.find((f) => f.id === "galerie-exposition")!;

/** Lance la galerie devant un pont témoin, et rend la page qu'elle a écrite. */
async function pageEcrite(pochette: { mime: string; data: string } | null, noms = ["Un morceau.mp3"]): Promise<Document> {
  const ecrits: { chemin: string; contenu: string }[] = [];
  (window as unknown as { api: unknown }).api = {
    lireDossier: async () => noms.map((nom) => ({ nom, chemin: `D:/Sons/${nom}` })),
    extrairePochetteMp3: async () => (pochette ? { ok: true, ...pochette } : { ok: false }),
    ecrireFichier: async (chemin: string, contenu: string) => { ecrits.push({ chemin, contenu }); return chemin; },
    copierFichier: async (_source: string, cible: string) => cible,
  };
  const reglages: Record<string, string | number> = {
    "Titre": "Ma galerie", "Répertoire MP3": "D:/Sons", "Répertoire de sortie": "D:/Galerie", "Ordre": "dossier", "Graine visuelle": 7,
  };
  const rendu = await galerie.executer({
    entree: () => null,
    paramTexte: (nom: string, defaut: string) => String(reglages[nom] ?? defaut),
    paramNombre: (nom: string, defaut: number) => Number(reglages[nom] ?? defaut),
    onProgress: () => {},
  } as unknown as ContexteAudio);
  expect(rendu.erreur, String(rendu.message)).toBeFalsy();
  const page = ecrits.find((e) => e.chemin.endsWith("/index.html"));
  expect(page, "la galerie n'a pas écrit sa page").toBeDefined();
  return new DOMParser().parseFromString(page!.contenu, "text/html");
}

/** Tout attribut de la page qui exécuterait quelque chose : un gestionnaire, ou une adresse `javascript:`. */
function attributsQuiExecutent(page: Document): string[] {
  const trouves: string[] = [];
  for (const element of Array.from(page.querySelectorAll("*"))) {
    for (const attribut of Array.from(element.attributes)) {
      if (attribut.name.toLowerCase().startsWith("on") || /^\s*javascript:/i.test(attribut.value)) {
        trouves.push(`<${element.tagName.toLowerCase()} ${attribut.name}>`);
      }
    }
  }
  return trouves;
}

afterEach(() => { (window as unknown as { api?: unknown }).api = undefined; });

describe("la page de la galerie", () => {
  const HOSTILE = 'x" onerror="eval(atob(this.title.slice(8)))" title="';

  it("TÉMOIN : l'analyseur voit un gestionnaire quand une page en porte un", () => {
    const page = new DOMParser().parseFromString(`<img src="data:${HOSTILE};base64,AAAA">`, "text/html");
    expect(attributsQuiExecutent(page)).toEqual(["<img onerror>"]);
  });

  it("UN TYPE DE POCHETTE HOSTILE RESTE DANS L'ADRESSE DE L'IMAGE, et ne devient ni attribut ni script", async () => {
    const page = await pageEcrite({ mime: HOSTILE, data: "AAAA" });
    expect(attributsQuiExecutent(page)).toEqual([]);
    expect(page.querySelectorAll("script"), "la page de la galerie ne porte aucun script").toHaveLength(0);
    const images = Array.from(page.querySelectorAll("img"));
    expect(images).toHaveLength(1);
    expect(Array.from(images[0].attributes).map((a) => a.name).sort()).toEqual(["alt", "height", "src", "width"]);
    expect(images[0].getAttribute("src"), "l'adresse porte le texte reçu, entier et inerte").toBe(`data:${HOSTILE};base64,AAAA`);
  });

  it("UNE POCHETTE ORDINAIRE S'AFFICHE COMME AVANT, et un morceau sans pochette reçoit la sienne, dessinée", async () => {
    const avec = await pageEcrite({ mime: "image/png", data: "iVBORw0KGgo=" });
    expect(avec.querySelector("img")!.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
    const sans = await pageEcrite(null);
    expect(sans.querySelector("img")!.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/);
    expect(attributsQuiExecutent(sans)).toEqual([]);
  });

  it("ET LE NOM D'UN FICHIER NE SORT PAS DAVANTAGE DE SES ATTRIBUTS", async () => {
    const page = await pageEcrite(null, ['a" onmouseover="x.mp3', "<script>alert(1)</script>.mp3"]);
    expect(attributsQuiExecutent(page)).toEqual([]);
    expect(page.querySelectorAll("script")).toHaveLength(0);
    expect(page.querySelectorAll("img")).toHaveLength(2);
  });
});

// electron/vider-le-journal.test.ts — Vider le journal : la mémoire, le disque, et ce que le lancement
// suivant en lit (demande de Fabien du 2026-12-21).
//
// Ce que ces cas protègent : rien d'ancien ne revient, ni du fichier courant ni de la génération
// gardée ; une séance vidée puis fermée se relit finie, une séance vidée puis morte se relit morte ; un
// disque qui refuse n'efface rien de l'écran et ne fait rien tomber.
//
// SUR UN VRAI DOSSIER, et non sur une doublure : l'effacement est ce qu'on éprouve.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EntreeDuJournal } from "../types/ponts-des-pages";

const require_ = createRequire(import.meta.url);
const { creerJournal, seancePrecedente, FICHIER } = require_("./journal-plantages.cjs");
const { lignesDeBlocage } = require_("./veilleur-principal.cjs");

let dossier = "";
let chemin = "";
beforeEach(() => { dossier = fs.mkdtempSync(join(tmpdir(), "attic-vider-")); chemin = join(dossier, FICHIER); });
afterEach(() => { fs.rmSync(dossier, { recursive: true, force: true }); });

const lancer = (options: Record<string, unknown> = {}) => creerJournal({ dossier, fs, ...options });
const messages = (j: { entrees(): EntreeDuJournal[] }) => j.entrees().map((e) => e.message);
const surLeDisque = () => fs.readFileSync(chemin, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const demarrer = (j: { noter(e: object): unknown }) => j.noter({ niveau: "info", source: "principal", cle: "demarrage", message: "démarre" });
const finir = (j: { noter(e: object): unknown }) => j.noter({ niveau: "info", source: "principal", cle: "seance.fin", message: "se ferme" });

describe("vider le journal", () => {
  it("vide la mémoire, les deux réserves et les erreurs non vues, et les deux fichiers", () => {
    const j = lancer({ limiteOctets: 400 });
    demarrer(j);
    for (let i = 0; i < 12; i++) j.noter({ niveau: "erreur", source: "page", message: `panne ${i} ${"x".repeat(40)}` });
    const bavarde = j.noter({ niveau: "detail", source: "console-page", message: "bavard", ephemere: true });
    expect(fs.existsSync(`${chemin}.1`), "TÉMOIN : la génération gardée existe").toBe(true);
    expect(j.nonVues()).toBe(12);

    const { jusqua, refus } = j.vider("Journal vidé.");

    expect(refus).toBeUndefined();
    expect(jusqua, "tout ce qui porte un numéro jusqu'à celui-ci est effacé").toBeGreaterThan(bavarde.n);
    expect(j.entrees()).toEqual([]);
    expect(j.nonVues()).toBe(0);
    expect(fs.existsSync(`${chemin}.1`)).toBe(false);
    expect(fs.readFileSync(chemin, "utf8")).not.toContain("panne");
  });

  it("ne ramène aucune ancienne ligne au lancement suivant", () => {
    const j = lancer();
    demarrer(j);
    j.noter({ niveau: "erreur", source: "page", message: "ancienne" });
    j.vider("Journal vidé.");
    finir(j);
    expect(messages(lancer())).toEqual(["Journal vidé.", "se ferme"]);
  });

  it("n'arrête rien : l'entrée suivante s'affiche, s'écrit, prévient ses abonnés et compte", () => {
    const j = lancer();
    const recues: string[] = [];
    j.abonner((e: EntreeDuJournal) => recues.push(e.message));
    j.noter({ niveau: "erreur", source: "page", message: "avant" });
    const { jusqua } = j.vider("Journal vidé.");
    const e = j.noter({ niveau: "erreur", source: "page", message: "après" });
    expect(e.n).toBeGreaterThan(jusqua);
    expect(messages(j)).toEqual(["après"]);
    expect(j.nonVues()).toBe(1);
    expect(surLeDisque().map((l) => l.message)).toEqual(["Journal vidé.", "après"]);
    expect(recues, "la marque du vidage n'est pas une entrée de la fenêtre, qui montre une liste vide").toEqual(["avant", "après"]);
  });

  it("passe sans dossier ni fichier, avant toute écriture", () => {
    fs.rmSync(dossier, { recursive: true });
    const j = lancer();
    expect(j.vider("Journal vidé.").refus).toBeUndefined();
    expect(surLeDisque().map((l) => l.cle)).toEqual(["journal.vide"]);
    expect(j.etat().echecsEcriture).toBe(0);
  });
});

describe("la séance vidée, lue au lancement suivant", () => {
  const relue = () => seancePrecedente(lancer().entrees());

  it("est finie quand Attic s'est fermée après", () => {
    const j = lancer();
    demarrer(j);
    j.vider("Journal vidé.");
    finir(j);
    expect(relue()).toMatchObject({ finie: true });
  });

  it("s'est arrêtée d'un coup quand rien n'a suivi le vidage, pas même une ligne", () => {
    const j = lancer({ maintenant: () => new Date("2026-12-21T10:00:00Z") });
    demarrer(j);
    j.vider("Journal vidé.");
    expect(relue()).toEqual({ finie: false, derniere: "2026-12-21T10:00:00.000Z" });
  });

  it("n'emprunte pas la fin d'une séance d'avant, effacée avec le reste", () => {
    const avant = lancer();
    demarrer(avant);
    finir(avant);
    const j = lancer();
    demarrer(j);
    j.vider("Journal vidé.");
    j.noter({ niveau: "erreur", source: "page", message: "la chute" });
    expect(relue()).toMatchObject({ finie: false });
  });

  it("n'est dite figée que par un blocage d'après le vidage", () => {
    // LES LIGNES DU FIL VEILLEUR, qui écrit au même fichier sans passer par le journal.
    const blocage = () => fs.appendFileSync(chemin, lignesDeBlocage({
      depuis: Date.parse("2026-12-21T10:00:00Z"), maintenant: Date.parse("2026-12-21T10:00:03Z"), langue: "fr",
      cause: { cle: "principal.sanscause", valeurs: {} },
    }));
    const j = lancer();
    demarrer(j);
    blocage();
    j.vider("Journal vidé.");
    expect(relue(), "le blocage d'avant est effacé").not.toHaveProperty("figee");
    blocage();
    expect(relue()).toMatchObject({ finie: false, figee: "2026-12-21T10:00:00.000Z" });
  });
});

describe("un disque qui refuse", () => {
  it("la génération gardée : rien n'est effacé, le refus la nomme, et le journal écrit encore", () => {
    const j = lancer();
    j.noter({ niveau: "erreur", source: "page", message: "gardée" });
    // UN DOSSIER À SA PLACE est un refus véritable du système, que nul n'a à simuler.
    fs.mkdirSync(`${chemin}.1`);
    const { jusqua, refus } = j.vider("Journal vidé.");
    expect(jusqua).toBeUndefined();
    expect(refus.fichier).toBe(`${FICHIER}.1`);
    // EPERM sous Windows et macOS, EISDIR sous Linux.
    expect(refus.code).toMatch(/^E[A-Z]+$/);
    expect(messages(j)).toEqual(["gardée"]);
    expect(j.nonVues()).toBe(1);
    j.noter({ niveau: "info", source: "page", message: "suite" });
    expect(messages(lancer())).toEqual(["gardée", "suite"]);
  });

  it("le fichier courant, tenu par un autre programme : la liste reste ce que le disque porte", () => {
    const j = lancer({ fs: { ...fs, writeFileSync: () => { throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }); } } });
    j.noter({ niveau: "erreur", source: "page", message: "gardée" });
    const { jusqua, refus } = j.vider("Journal vidé.");
    expect(jusqua).toBeUndefined();
    expect(refus).toEqual({ fichier: FICHIER, code: "EBUSY" });
    expect(messages(j)).toEqual(["gardée"]);
    expect(messages(lancer())).toEqual(["gardée"]);
  });
});

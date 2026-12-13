// @vitest-environment jsdom
// ui/AvisPrincipalOccupe.test.ts — Le bandeau « Attic est occupé », monté pour de bon (D31-A).
//
// Le pouls du pont est une promesse qu'on tient quand on veut, et le temps est celui de vitest : le
// bandeau doit paraître après 3 s sans réponse, compter les secondes, et s'effacer à la réponse.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AvisPrincipalOccupe } from "./AvisPrincipalOccupe";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let hote: HTMLDivElement;
let racine: Root;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance", "Date"] });
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
});
afterEach(() => {
  act(() => racine.unmount());
  hote.remove();
  delete (window as unknown as { api?: unknown }).api;
  vi.useRealTimers();
});

const avancer = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

describe("AvisPrincipalOccupe", () => {
  it("paraît après 3 s sans réponse du principal, compte les secondes, et s'efface à la réponse", async () => {
    let tenir: (v: unknown) => void = () => {};
    const pouls = vi.fn(() => new Promise((t) => { tenir = t; }));
    (window as unknown as { api: unknown }).api = { pouls };
    act(() => racine.render(createElement(AvisPrincipalOccupe)));
    await avancer(3000);
    expect(hote.textContent).toBe("");
    await avancer(1000);
    const bandeau = hote.querySelector('[role="status"]');
    expect(bandeau?.textContent).toMatch(/Attic est occupé depuis 3 s/);
    expect(bandeau?.textContent).toMatch(/choisissez d'attendre/);
    await avancer(2000);
    expect(hote.textContent).toMatch(/depuis 5 s/);
    expect(pouls).toHaveBeenCalledTimes(1);
    await act(async () => { tenir(true); await Promise.resolve(); });
    expect(hote.textContent).toBe("");
  });

  it("est posé dans l'atelier, sous sa frontière", () => {
    const app = readFileSync(resolve(__dirname, "App.tsx"), "utf8");
    expect(app).toContain('<FrontiereLocale lieu="frontiere.avisPrincipalOccupe" forme="panneau"><AvisPrincipalOccupe /></FrontiereLocale>');
  });

  it("ne fait rien hors d'Electron, sans pont", async () => {
    act(() => racine.render(createElement(AvisPrincipalOccupe)));
    await avancer(10_000);
    expect(hote.textContent).toBe("");
  });
});

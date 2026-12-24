import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Download, type Page } from "@playwright/test";
import { playGemini, playGitHub } from "./github";

const slice = (page: Page) => page.getByRole("slider");
const bytesOf = async (download: Download) => readFile(await download.path());

test("a repository becomes a slice, a report and files to take home", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const asked = await playGitHub(page);
  await page.goto("/");
  // The first tree is saved on the site, so it grows without asking anybody.
  await expect(slice(page)).toHaveAttribute("aria-label", /expressjs\/express/);
  expect(asked).toEqual([]);

  await page.getByLabel("Address of a public repository").fill("https://github.com/kaveri/tea-timer.git");
  await page.getByRole("button", { name: "Read this repo" }).click();
  await expect(page).toHaveURL(/\/r\/kaveri\/tea-timer$/);
  await expect(page.locator(".score-line strong")).toHaveText(/^\d+$/);
  expect(asked).toHaveLength(6);
  await expect(page).toHaveTitle(/kaveri\/tea-timer/);
  await expect(page.locator(".packages")).toContainText("Repaired in 4.17.21");
  await expect(page.locator("#bark")).toContainText("docs/recipes.md");

  await slice(page).focus();
  await page.keyboard.press("Home");
  await expect(slice(page)).toHaveAttribute("aria-valuenow", "1");
  await expect(slice(page)).toHaveAttribute("aria-valuetext", /Here it began.*commit/);

  const licence = page.locator(".trail > li", { hasText: "Add a licence" });
  if ((await licence.locator("details").getAttribute("open")) === null) await licence.getByRole("heading").click();
  const [file] = await Promise.all([page.waitForEvent("download"), licence.getByRole("button", { name: "Download it" }).click()]);
  expect((await bytesOf(file)).toString("utf8")).toContain("MIT License");

  const [report] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download the report" }).click()]);
  expect((await bytesOf(report)).toString("utf8")).toMatch(/# kaveri\/tea-timer[\s\S]*GHSA-test-test-test[\s\S]*/);
  const [picture] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download the picture" }).click()]);
  const image = await bytesOf(picture);
  expect(image.subarray(1, 4).toString("latin1")).toBe("PNG");
  expect(image.length).toBeGreaterThan(100_000);

  // A second visit in the same tab asks GitHub nothing.
  await page.reload();
  await expect(page.locator(".score-line strong")).toHaveText(/^\d+$/);
  expect(asked).toHaveLength(6);
});

test("says when the requests are used up, and the saved trees still open", async ({ page }) => {
  await playGitHub(page, { isUsedUp: true });
  await page.goto("/r/kaveri/tea-timer");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("GitHub needs a rest.");
  await expect(page.getByRole("alert").first()).toContainText(/used up for this hour\. It starts again at \d/);
  await expect(page.getByLabel("GitHub token")).toBeVisible();
  await page.getByRole("link", { name: "Open request" }).click();
  await expect(page.locator(".score-line strong")).toHaveText(/^\d+$/);
  await expect(page.locator("#heartwood-title")).toBeVisible();
});

test("the sun goes down, and the choice stays", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  const before = await html.getAttribute("data-theme");
  await page.locator(".day-night").click();
  await expect(html).not.toHaveAttribute("data-theme", before ?? "");
  const after = await html.getAttribute("data-theme");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", after ?? "");
});

test("no accessibility problems in both themes", async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await playGitHub(page);
  await playGemini(page);
  for (const theme of ["light", "dark"]) {
    const problems = async () => (await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => `${theme} ${page.url()} ${id}: ${nodes.slice(0, 2).map((node) => node.target.join(" ")).join(", ")}`);
    await page.goto("/");
    if ((await page.locator("html").getAttribute("data-theme")) !== theme) await page.locator(".day-night").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.locator(".core li")).not.toHaveCount(0);
    expect(await problems()).toEqual([]);
    await page.goto("/r/request/request");
    await expect(page.locator(".trail > li").first()).toBeVisible();
    // The key is gone after every new load, so the button is there again in the second round.
    await page.getByRole("button", { name: "Connect my AI key" }).click();
    expect(await problems()).toEqual([]);
    await page.getByLabel("API key").fill("a-made-up-key");
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await page.getByRole("button", { name: "Explain request to me" }).click();
    await expect(page.locator(".guide-text")).toContainText("Data that arrives in small pieces.");
    await expect(page.locator(".guide-text")).toContainText("It named 1 file that does not exist, and I took it out.");
    await expect(page.locator(".guide-text")).not.toContainText("made-up-by-the-model");
    expect(await problems()).toEqual([]);
    await page.goto("/privacy");
    expect(await problems()).toEqual([]);
  }
});

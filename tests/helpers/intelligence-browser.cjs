// Optional local end-to-end UI harness. Only the test's in-memory SQL adapter and authenticated fixture are used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
module.exports = async function check({ admin, scopes, pg }) {
  const { chromium } = require(process.env.INTELLIGENCE_TEST_PLAYWRIGHT);
  const browser = await chromium.launch({
    executablePath: process.env.INTELLIGENCE_TEST_CHROME,
    headless: true,
  });
  const errors = [];
  try {
    const build = require("esbuild").buildSync({
      stdin: {
        loader: "tsx",
        resolveDir: process.cwd(),
        contents: `
 import React from 'react';import {createRoot} from 'react-dom/client'
 import Studio from '@/components/intelligence/Studio';import {permissions} from '@/lib/intelligence/catalog'
 createRoot(document.getElementById('root')).render(<Studio roles={permissions}/>)`,
      },
      bundle: true,
      write: false,
      outfile: "view.js",
      jsx: "automatic",
      tsconfig: "tsconfig.json",
      define: { "process.env.NODE_ENV": '"production"' },
    });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(7000);
    page.on("pageerror", (e) => errors.push(e.message));
    const prev = [...scopes];
    scopes.push("surveys", "settings", "approve", "policy.workflow");
    process.env.INTELLIGENCE_APPROVED_SOURCES = "workflow";
    await page.route("**/*", async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      if (path === "/api/admin/intelligence") {
        const data = req.postDataJSON();
        const response = await admin.POST({ json: async () => data });
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!response.ok)
          errors.push([data.action, response.status, bytes.toString()]);
        return route.fulfill({
          body: bytes,
          status: response.status,
          headers: Object.fromEntries(response.headers),
        });
      }
      if (path === "/showwork-geography.json")
        return route.fulfill({
          contentType: "application/json",
          body: fs.readFileSync("public/showwork-geography.json"),
        });
      if (path === "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<body><div id="root"></div></body>',
        });
      return route.abort();
    });
    await page.goto("http://localhost/");
    await page.addStyleTag({
      content: build.outputFiles.find((x) => x.path.endsWith(".css")).text,
    });
    await page.addScriptTag({
      content: build.outputFiles.find((x) => x.path.endsWith(".js")).text,
    });
    const click = async (name) => {
      await page.getByRole("button", { name, exact: true }).first().click();
      await page.waitForTimeout(120);
      await page
        .locator("[role=status]")
        .filter({ hasText: "Processing" })
        .waitFor({ state: "hidden" });
    };
    const nav = async (i) => {
      await page.locator("nav button").nth(i).click();
      await page.waitForTimeout(120);
    };
    await page.waitForSelector("table");
    await page.keyboard.press("Control+k");
    const search = page.getByPlaceholder("Find sections, surveys and reports");
    await search.fill("Industry");
    assert.equal(
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Industry Intelligence" })
        .count(),
      1,
    );
    await page.keyboard.press("Escape");
    await click("Toggle navigation");
    assert.equal(
      await page.getByLabel("Toggle navigation").getAttribute("aria-expanded"),
      "false",
    );
    await click("Toggle navigation");
    assert.equal(await page.locator("nav button").count(), 13);
    await page.getByRole("heading", { name: "Historical trend" }).waitFor();
    await page
      .getByRole("heading", { name: "Geographical distribution" })
      .waitFor();
    assert.equal(await page.getByLabel("Add country").isVisible(), false);
    await click("Research filters");
    assert.equal(await page.getByLabel("Add country").isVisible(), true);
    await click("Research filters");
    await nav(1);
    await page.waitForSelector("table");
    const cohort = page.getByLabel("Filter statistical table").first();
    await cohort.fill("no-matching-cohort");
    await page.getByText("No matching cohorts").waitFor();
    await cohort.fill("");
    await page.getByRole("button", { name: "Value ↕" }).first().click();
    assert.equal(await page.locator('th[aria-sort="ascending"]').count(), 1);
    await click("Research filters");
    await page.getByLabel("Add country").selectOption("GH");
    await click("Run analysis");
    assert.equal(await page.locator("table").count(), 0);
    await click("Reset");
    await click("Run analysis");
    await click("Save filters");
    await nav(2);
    await page.waitForSelector("table");
    await click("Research filters");
    await page.getByLabel("Add industry").selectOption("62");
    await click("Run analysis");
    assert.match(await page.locator("tbody").first().innerText(), /31/);
    for (const type of [
      "line",
      "area",
      "scatter",
      "heatmap",
      "donut",
      "pie",
      "stacked",
      "bar",
    ]) {
      const selector = page.getByLabel("Chart type").first();
      await selector.selectOption(type);
      assert.equal(await selector.inputValue(), type);
    }
    await page.getByLabel("Compare by").selectOption("country");
    await click("Run analysis");
    await page.getByLabel("Chart type").first().selectOption("map");
    await page.waitForSelector("figure svg path", { state: "attached" });
    await nav(3);
    await page.getByText("Connected services and permissions").click();
    await click("Refresh recorded access");
    await page.getByText("Facebook Pages", { exact: true }).waitFor();
    await nav(4);
    await click("Research filters");
    await page.getByLabel("Pulse survey").selectOption({ index: 1 });
    await click("Run analysis");
    await page
      .getByText(/Active\?/, { exact: false })
      .first()
      .waitFor();
    await nav(5);
    await click("Run analysis");
    assert.match(await page.locator("tbody").first().innerText(), /2/);
    await nav(6);
    await click("Run analysis");
    await page
      .getByText(/Hypothesis/)
      .first()
      .waitFor();
    await nav(7);
    await page.fill("[name=title]", "Field study");
    await page.fill("[name=starts]", "2026-01-01");
    await page.fill("[name=ends]", "2027-01-01");
    await page.getByLabel("Question 1").fill("Ready?");
    await click("Preview survey");
    await page
      .getByRole("dialog")
      .getByText(/Ready[?]/)
      .first()
      .waitFor();
    await click("Return to editor");
    await click("Save survey");
    await click("Publish");
    const study = page
      .locator("div")
      .filter({ has: page.locator("b", { hasText: "Field study" }) })
      .last();
    await study.getByRole("button", { name: "Unpublish", exact: true }).click();
    await study.getByRole("button", { name: "Publish", exact: true }).click();
    await study.getByRole("button", { name: "Review responses" }).click();
    await click("Run analysis");
    assert.equal(await page.locator("table").count(), 0);
    await nav(8);
    await click("Reset");
    await page
      .locator("textarea")
      .first()
      .fill("Compare content and approvals by industry");
    await click("Analyse approved measures");
    assert.equal(await page.locator("table").count(), 2);
    await click("Draft report");
    await page.locator("textarea[aria-label=title]").fill("Investor research");
    await page
      .locator("textarea[aria-label=commentary]")
      .fill("Editorial note");
    await click("↑ Chart");
    await click("Remove Commentary");
    await click("Add Commentary");
    await click("Save draft");
    await click("Save template");
    await click("Reset");
    await page
      .locator("select")
      .filter({ hasText: "Saved configurations" })
      .selectOption({ index: 1 });
    await click("Run analysis");
    assert.equal(await page.locator("table").count(), 2);
    for (const format of ["PDF", "CSV", "XLSX", "PNG", "SVG"]) {
      await click("Export " + format);
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        click("Download"),
      ]);
      const bytes = fs.readFileSync(await download.path());
      assert.ok(bytes.length > 300);
      if (format === "PDF") assert.equal(bytes.slice(0, 4).toString(), "%PDF");
      if (format === "CSV") {
        assert.match(bytes.toString(), /Investor research/);
        assert.match(bytes.toString(), /approval/);
      }
      if (format === "XLSX")
        assert.equal(require("xlsx").read(bytes).SheetNames.length, 2);
      if (format === "PNG")
        assert.equal((await require("sharp")(bytes).metadata()).width, 2400);
      if (format === "SVG") assert.match(bytes.toString(), /n=31/);
      await nav(9);
      await click("Run analysis");
    }
    await nav(11);
    if (process.env.INTELLIGENCE_TEST_SCREENSHOTS) {
      await page.waitForTimeout(250);
      await page.screenshot({
        path: require("node:path").join(
          process.env.INTELLIGENCE_TEST_SCREENSHOTS,
          "view11.png",
        ),
      });
    }
    await click("Revoke verification");
    await click("Verify identity");
    const policy = page.locator("form").filter({ hasText: "workflow" });
    await policy.getByRole("button", { name: "Suspend" }).click();
    await policy.getByText(/workflow.*Off/).waitFor();
    await policy.locator("[name=evidence]").fill("Synthetic approval");
    await policy
      .locator("[name=expires]")
      .fill(new Date(Date.now() + 86400000 * 10).toISOString().slice(0, 10));
    await policy.getByRole("button", { name: "Enable" }).click();
    await policy.getByText(/workflow.*Active/).waitFor();
    await nav(12);
    for (const value of [
      "line",
      "bar",
      "donut",
      "heatmap",
      "scatter",
      "area",
    ]) {
      await page.getByLabel("Default visualisation").selectOption(value);
      await click("Save preference");
      assert.equal(
        await page.getByLabel("Default visualisation").inputValue(),
        value,
      );
    }
    await page.setViewportSize({ width: 390, height: 840 });
    await nav(0);
    await click("Run analysis");
    await page.route("**/api/admin/intelligence", async (route) => {
      await page.waitForTimeout(350);
      await route.fulfill({
        status: 403,
        json: { error: "Restricted test view" },
      });
    });
    await page
      .getByRole("button", { name: "Run analysis", exact: true })
      .first()
      .click();
    await page.getByText("Processing…").first().waitFor();
    await page.getByText("Restricted test view").waitFor();
    assert.equal(await page.locator("table").count(), 0);
    assert.deepEqual(errors, []);
    scopes.splice(0, scopes.length, ...prev);
    console.log(
      "Browser passed: 13 views, controls, report roundtrip, five downloads",
    );
  } catch (e) {
    console.log("Browser failures", errors);
    throw e;
  } finally {
    await browser.close();
  }
};

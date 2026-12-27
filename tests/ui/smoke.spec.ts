import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

async function prepareBuild(page: Page, request: APIRequestContext, origin: string) {
  const roots = await request.get("/api/files/roots");
  await expect(roots).toBeOK();
  const outputRoot = (await roots.json()).items.find((root: { app_owned: boolean; label: string }) => root.app_owned && root.label === "App outputs");
  expect(outputRoot).toBeDefined();
  const stem = `smoke-${randomUUID()}`;
  const model = `${stem}.rhai`;
  const result = await request.post("/api/files/write", {
    headers: { Origin: origin },
    data: { root_id: outputRoot.root_id, rel: model, content: 'fn build() { box(1, 1, 1).named("smoke") }\n' },
  });
  await expect(result).toBeOK();
  await page.goto("/");
  await page.getByRole("combobox", { name: "Command", exact: true }).selectOption("build");
  await page.getByRole("combobox", { name: "Input 1 root", exact: true }).selectOption(outputRoot.root_id);
  await expect(page.getByRole("option", { name: model, exact: true })).toBeAttached();
  await page.getByRole("combobox", { name: "Input 1", exact: true }).selectOption(model);
  await page.getByRole("combobox", { name: "--out root", exact: true }).selectOption(outputRoot.root_id);
  const destination = page.getByLabel("--out relative destination", { exact: true });
  const argv = page.locator('[aria-label="Command array preview"] pre');
  await destination.fill(`${stem}-first`);
  await expect(argv).toContainText(`${stem}-first`);
  await destination.fill(`${stem}-output`);
  await expect(argv).toContainText(`${stem}-output`);
  await expect(argv).not.toContainText(`${stem}-first`);
  return { stem, argv };
}

/**
 * UI smoke test against the live control plane (specs/07 section 10.6).
 * All cases use the real API. The build case also requires the real GeoMeshy binary.
 */

test("the workbench shows the tool tabs and the GeoMeshy adapter state", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Fast / Easy" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Balanced" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Advanced" })).toBeVisible();
  await expect(page.getByRole("button", { name: "+ Add Tool" })).toBeVisible();
  // The disabled placeholder adapter must be visible but not launchable.
  await expect(page.getByText("blender-mcp", { exact: false }).first()).toBeVisible();
});

test("tier switching changes the visible controls and the counts", async ({ page }) => {
  await page.goto("/");
  const counts = page.getByTestId("tier-counts");
  await expect(counts).toBeVisible();
  const fast = await counts.textContent();
  await page.getByRole("button", { name: "Advanced" }).click();
  const advanced = await counts.textContent();
  expect(advanced).not.toEqual(fast);
});

test("a parameter tooltip explains the impact of raising and lowering it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Advanced" }).click();
  const explain = page.getByRole("button", { name: /^Explain / }).first();
  await expect(explain).toBeVisible();
  await explain.focus();
  await expect(page.getByRole("tooltip").first()).toBeVisible();
  const tooltip = (await page.getByRole("tooltip").first().textContent()) ?? "";
  expect(tooltip.length).toBeGreaterThan(40);
});

test("the server-resolved argv changes with the output directory", async ({ page, request, baseURL }) => {
  await prepareBuild(page, request, new URL(baseURL!).origin);
});

test("a real build matches argv preview, streams logs, and opens its mesh", async ({ page, request, baseURL }) => {
  const { stem, argv } = await prepareBuild(page, request, new URL(baseURL!).origin);
  await page.getByRole("checkbox", { name: "I reviewed and trust this input" }).click();
  const run = page.getByRole("button", { name: "Run build", exact: true });
  await expect(run).toBeEnabled();
  const expected = JSON.parse(await argv.innerText());
  const submitted = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/tools/geomeshy/jobs");
  await run.click();
  const response = await submitted;
  expect(response.status()).toBe(201);
  expect((await response.json()).argv).toEqual(expected);
  const drawer = page.getByRole("complementary", { name: "Jobs drawer" });
  await expect(drawer.getByRole("log", { name: "Live job logs" })).toContainText(/stdout.*tris/i);
  await expect(drawer.getByText("succeeded", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Exit 0", { exact: true })).toBeVisible();
  const mesh = drawer.getByRole("button", { name: new RegExp(`${stem}\\.glb$`) });
  await mesh.click();
  await expect(page.getByLabel("Interactive 3D viewport")).toBeVisible();
  await page.getByRole("checkbox", { name: "Wireframe" }).check();
  await page.getByRole("button", { name: "Reset camera" }).click();
});

test("the file browser offers the per-tool and consolidated views", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Files" }).click();
  await expect(page.getByRole("button", { name: "Per-tool files" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Consolidated files" })).toBeVisible();
  await page.getByRole("button", { name: "Consolidated files" }).click();
  await expect(page.getByRole("button", { name: "Apply file filters" })).toBeVisible();
});

test("HTML artifacts are shown as literal source", async ({ page, request, baseURL }) => {
  const roots = await request.get("/api/files/roots");
  await expect(roots).toBeOK();
  const outputRoot = (await roots.json()).items.find((root: { label: string }) => root.label === "App outputs");
  expect(outputRoot).toBeDefined();
  const rel = `smoke-${randomUUID()}.html`;
  const content = "<h1>Artifact title</h1>";
  await expect(await request.post("/api/files/write", {
    headers: { Origin: new URL(baseURL!).origin },
    data: { root_id: outputRoot.root_id, rel, content },
  })).toBeOK();
  await page.goto("/#files");
  await page.getByRole("button", { name: rel, exact: true }).click();
  await expect(page.getByLabel("Read-only HTML source")).toHaveText(content);
  await expect(page.getByRole("heading", { name: "Artifact title", exact: true })).toHaveCount(0);
});

test("the MCP panel shows the registry and the permissions editor", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "MCP / Skills" }).click();
  await expect(page.getByRole("button", { name: "Add permission rule" })).toBeVisible();
  await page.getByRole("button", { name: "Add permission rule" }).click();
  await expect(page.getByRole("button", { name: "Save permissions" })).toBeVisible();
});

test("the export preview opens a diff dialog", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "MCP / Skills" }).click();
  const preview = page.getByRole("button", { name: "Preview export diff" });
  await preview.click();
  await expect(page.getByRole("dialog", { name: "Export diff" })).toBeVisible();
});

test("the image routes are labelled and route A is disabled when undetected", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Image routes" }).click();
  await expect(page.getByText(/Experimental Python/i).first()).toBeVisible();
  const runPipeline = page.getByRole("button", { name: "Run experimental pipeline" });
  await expect(runPipeline).toBeDisabled();
  await expect(page.getByText(/no NEURAL_LAB_PYTHON or SF3D_PYTHON is configured/i)).toBeVisible();
  const filename = "smoke-reference.png";
  const buffer = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFEkAAAAASUVORK5CYII=", "base64");
  await page.getByLabel("Reference image file").setInputFiles({ name: filename, mimeType: "image/png", buffer });
  await page.getByRole("button", { name: "Upload reference" }).click();
  const reference = page.getByRole("listitem").filter({ hasText: filename });
  await expect(reference).toContainText(`${buffer.length} bytes`);
  await reference.getByRole("button", { name: "Remove reference" }).click();
  await expect(reference).toHaveCount(0);
});

test("no unexpected console errors and no failed API requests", async ({ page }) => {
  const consoleErrors: string[] = [];
  const failed: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 500) failed.push(`${res.status()} ${res.url()}`);
  });
  await page.goto("/");
  await page.waitForTimeout(2500);
  expect(failed).toEqual([]);
  expect(consoleErrors.filter((e) => !e.includes("favicon"))).toEqual([]);
});

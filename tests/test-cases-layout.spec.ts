import { test, expect } from "@playwright/test";
import * as XLSX from "xlsx";
test("history label and long requirement names stay inside the card", async ({page}) => {
  await page.goto("/tests/test-cases-layout-harness.html");
  const card = page.locator(".test-card");
  const label = page.getByText("Show cases from earlier application maps", {exact:true});
  const checkbox = page.getByRole("checkbox", {name: "Show cases from earlier application maps"});
  await expect(checkbox).toBeVisible();
  const c = (await card.boundingBox())!;
  const l = (await label.boundingBox())!;
  const b = (await checkbox.boundingBox())!;
  expect(b.width).toBe(16);
  expect(Math.abs(b.y + b.height/2 - (l.y+l.height/2))).toBeLessThan(15);
  expect(l.x).toBeGreaterThan(c.x + 20);
  expect(l.x+l.width).toBeLessThanOrEqual(c.x+c.width-20);
  expect(await page.locator(".test-case-context").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.getByText("Review the generated drafts below")).toHaveCount(0);
  await expect(page.getByText("Coverage needs attention")).toBeVisible();
  await expect(page.locator(".test-generation-details")).not.toHaveAttribute("open", "");
  await checkbox.check();
  await expect(checkbox).toBeChecked();
});
test("Excel import opens the file picker and confirms against the chosen requirement", async ({page}) => {
  await page.route("**/test-cases/projects/p/import-preview", async route => {
    const body = route.request().postDataJSON();
    expect(body.requirement_id).toBe("r2");
    await route.fulfill({ json: { application_map_id: "map", pages: [{ state_code: "dashboard", page_name: "Dashboard" }], rows: [
      { row: body.rows[0], detected_state_code: "dashboard", confidence: 100 },
    ] } });
  });
  await page.route("**/test-cases/projects/p/import-confirm", async route => {
    const body = route.request().postDataJSON();
    expect(body.requirement_id).toBe("r2");
    expect(body.application_map_id).toBe("map");
    expect(body.rows[0].state_code).toBe("dashboard");
    await route.fulfill({ json: { results: [{ row_number: 2, status: "imported" }] } });
  });
  await page.goto("/tests/test-cases-layout-harness.html?multi");
  const button = page.getByRole("button", {name: "Import Excel", exact:true});
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Title", "Steps", "Expected result"],
    ["Open dashboard", "Click Dashboard", "Dashboard appears"],
  ]), "Test Cases");
  await (await chooser).setFiles({
    name: "cases.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
  });
  await page.getByLabel("Import into requirement").selectOption("r2");
  await page.getByRole("button", {name: "Preview import"}).click();
  await page.getByRole("button", {name: "Confirm import"}).click();
  await expect(page.getByText("1 Excel test case imported as drafts.")).toBeVisible();
});
test("no empty draft or generation notice is shown", async ({page}) => {
  await page.goto("/tests/test-cases-layout-harness.html?clean");
  await expect(page.locator(".test-card")).toBeVisible();
  await expect(page.locator(".test-generation-notes")).toHaveCount(0);
});
test("case filters combine and both export formats download", async ({page}) => {
  await page.goto("/tests/test-cases-layout-harness.html?filters");
  await page.getByLabel("Filter requirement").selectOption("r2");
  await page.getByLabel("Filter status").selectOption("REJECTED");
  await page.getByLabel("Filter category").selectOption("NEGATIVE");
  await page.getByLabel("Filter confidence").selectOption("low");
  await page.getByRole("button", {name: "Expand all"}).click();
  await expect(page.getByText("Reject invalid login", {exact: true})).toBeVisible();
  await expect(page.getByText("Open dashboard", {exact: true})).toHaveCount(0);
  await page.getByLabel("Search test cases").fill("no match");
  await expect(page.getByText("No tests match these filters")).toBeVisible();
  await page.getByLabel("Search test cases").clear();
  for (const format of ["JSON", "Excel"]) {
    const download = page.waitForEvent("download", { timeout: 10000 });
    await page.getByRole("button", {name: `Export ${format}`}).click();
    expect((await download).suggestedFilename()).toMatch(format === "JSON" ? /\.json$/ : /\.xlsx$/);
  }
});

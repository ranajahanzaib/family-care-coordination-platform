import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
test("local browser origin can open a private demo circle", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Family dashboard" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Care recipients", exact: true })
    .click();
  await expect(page.getByText("Mum", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Calendar", exact: true }),
  ).toBeVisible();
});
test("rejects cross-origin mutations", async ({ request }) => {
  const response = await request.post("/api/v1/auth/demo", {
    headers: { Origin: "https://evil.example" },
    data: {},
  });
  expect(response.status()).toBe(403);
});
test("dashboard accessibility and mobile navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Family dashboard" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("button", { name: "Responsibilities", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Responsibilities" }),
  ).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations.filter((v) =>
      ["critical", "serious"].includes(v.impact || ""),
    ),
  ).toEqual([]);
});
test("dialog supports keyboard dismissal", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add responsibility" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

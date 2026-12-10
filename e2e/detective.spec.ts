import { test, expect } from '@playwright/test';

test.describe('Lost & Found Detective End-to-End Lifecycle (No Login)', () => {
  test('resets demo data, opens private case link, verifies ownership, and completes recovery', async ({
    page
  }) => {
    // 1. Open landing page without logging in
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Find it\. Verify it\. Bring it home\./i })).toBeVisible();

    // 2. Navigate to Try Live Demo and reset to clean state
    await page.getByRole('link', { name: /Try Live Demo/i }).first().click();
    await expect(page.getByRole('heading', { name: /Try Lost & Found Detective/i })).toBeVisible();

    await page.getByRole('button', { name: /Reset Demo Data/i }).click();
    await expect(page.getByText(/Demo dataset reset cleanly/i)).toBeVisible();

    // 3. Open Lost Wallet private case link
    await page.getByRole('link', { name: /Open Private Case/i }).first().click();
    await expect(page.getByText(/Private Case Portal \(LFD-DEMO01\)/i)).toBeVisible();
    await expect(page.getByText(/Ranked Potential Matches/i)).toBeVisible();

    // 4. Inspect side-by-side match comparison
    await page.getByRole('link', { name: /Compare & Verify/i }).first().click();
    await expect(page.getByRole('heading', { name: /Side-by-Side Comparison/i })).toBeVisible();
    await expect(page.getByText(/Signal Breakdown/i)).toBeVisible();

    // 5. Initiate ownership verification
    await page.getByRole('button', { name: /Initiate Ownership Verification/i }).click();
    await expect(page.getByRole('button', { name: /Submit Ownership Answers/i })).toBeVisible();

    // 6. Answer private ownership questions
    const inputs = page.locator('form input[type="text"]');
    await inputs.nth(0).fill('A.M.');
    await inputs.nth(1).fill('Blue metro pass');
    await page.getByRole('button', { name: /Submit Ownership Answers/i }).click();

    await expect(page.getByText(/Ownership evidence verified successfully/i)).toBeVisible();

    // 7. Proceed to handover coordination & mark recovered
    await page.getByRole('link', { name: /Proceed to Handover Coordination/i }).click();
    await expect(page.getByRole('heading', { name: /Case Progress Timeline/i })).toBeVisible();

    await page.getByRole('button', { name: /College Main Reception Desk/i }).click();
    await page.getByRole('button', { name: /Save Handover Plan/i }).click();
    await page.getByRole('button', { name: /Mark Item Recovered/i }).click();

    await expect(page.getByText(/item recovered/i).first()).toBeVisible();
  });
});

import { expect, test } from '@playwright/test';

test('all three guest cases and recap work when both AI endpoints return 502', async ({ page }) => {
  const calls: string[] = [];
  await page.route('**/.netlify/functions/ai-*', route => {
    calls.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 502, json: { error: 'provider_unavailable' } });
  });

  await page.goto('/');
  const decline = page.getByRole('button', { name: 'Decline', exact: true });
  if (await decline.isVisible()) await decline.click();
  await expect(page.getByText('Try 3 cases · no account needed')).toBeVisible();
  await expect(page.getByRole('button', { name: /early access: give feedback/i })).toHaveCount(0);

  const answers = [/Immediate primary PCI/, /Refer on a suspected upper gastrointestinal cancer pathway/, /Start supplemental oxygen/];
  const question = page.locator('section[aria-label="Question"]');
  for (const [index, answer] of answers.entries()) {
    await expect(page.getByText(new RegExp('Case\\s+' + (index + 1) + '\\s+of\\s+3'))).toBeVisible();
    await question.getByRole('button', { name: answer }).click();
    await page.getByRole('button', { name: 'Unsure' }).click();
    await expect(page.getByText('Live tutor unavailable.', { exact: false })).toBeVisible();
    await expect(page.getByText(new RegExp('Case\\s+' + (index + 1) + '\\s+of\\s+3'))).toBeVisible();
    await page.getByRole('button', { name: index < 2 ? /Next question/ : /Finish session/ }).click();
  }

  await expect(page.getByRole('heading', { name: '3 of 3 correct' })).toBeVisible();
  const advice = page.getByRole('heading', { name: 'Your next step' });
  const feedback = page.getByRole('heading', { name: 'Was this session useful?' });
  await expect(advice).toBeVisible();
  await expect(feedback).toBeVisible();
  const adviceTop = (await advice.boundingBox())!.y;
  expect((await feedback.boundingBox())!.y).toBeGreaterThan(adviceTop);
  await expect(page.getByRole('button', { name: /Continue with/ })).toHaveCount(0);
  expect(calls.some(path => path.endsWith('/ai-tutor'))).toBe(true);
  expect(calls.some(path => path.endsWith('/ai-generate'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('a guest can return home mid-demo and resume without losing the first answer', async ({ page }) => {
  await page.route('**/.netlify/functions/ai-*', route => route.fulfill({ status: 502 }));
  await page.goto('/');
  const decline = page.getByRole('button', { name: 'Decline', exact: true });
  if (await decline.isVisible()) await decline.click();
  await page.getByRole('button', { name: /Immediate primary PCI/ }).click();
  await page.getByRole('button', { name: 'Unsure' }).click();
  await expect(page.getByText('1 assessed')).toBeVisible();
  await page.getByRole('button', { name: 'Go to Home' }).click();
  await page.getByRole('button', { name: /Resume session/ }).click();
  await expect(page.getByText('1 assessed')).toBeVisible();
  await page.getByRole('button', { name: /Next case/ }).click();
  await expect(page.getByText(/Case 2 of 3/i)).toBeVisible();
});

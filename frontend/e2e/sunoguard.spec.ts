import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', 'sunoguard-ml');

/**
 * Held-out test WAV clips verified in sunoguard-ml/data/splits/splits.json under fan/id_00:
 * - Normal:   data/raw/6_dB_fan/fan/id_00/normal/00000606.wav
 * - Abnormal: data/raw/6_dB_fan/fan/id_00/abnormal/00000000.wav
 */
const NORMAL_CLIP = path.join(REPO_ROOT, 'data', 'raw', '6_dB_fan', 'fan', 'id_00', 'normal', '00000606.wav');
const ABNORMAL_CLIP = path.join(REPO_ROOT, 'data', 'raw', '6_dB_fan', 'fan', 'id_00', 'abnormal', '00000000.wav');

test('full-stack E2E: register fan/id_00 machine, analyze held-out normal + abnormal clips, verify history & ack alert', async ({
  page,
  request,
}) => {
  test.skip(
    !fs.existsSync(NORMAL_CLIP) || !fs.existsSync(ABNORMAL_CLIP),
    `MIMII held-out WAVs not present on disk (${NORMAL_CLIP}).`
  );

  // Skip gracefully if the frontend/backend live stack is not reachable
  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173';
  try {
    const readyResp = await request.get(`${baseUrl}/api/v1/ready`, { timeout: 5000 });
    if (!readyResp.ok()) {
      test.skip(true, `Backend /api/v1/ready returned HTTP ${readyResp.status()}`);
    }
  } catch {
    test.skip(true, `Live stack is not running at ${baseUrl}`);
  }

  const machineName = `E2E Fan Unit ${Date.now()}`;

  // 1. Register a fan/id_00 machine
  await page.goto('/machines');
  await page.getByRole('button', { name: /Add Machine/i }).first().click();
  await page.getByPlaceholder(/Cooling Exhaust Fan/i).fill(machineName);
  const selects = page.locator('form select');
  await selects.nth(0).selectOption('fan');
  await selects.nth(1).selectOption('id_00');
  await page.getByRole('button', { name: /Register Machine/i }).click();

  await expect(page.getByRole('link', { name: machineName })).toBeVisible();

  // 2. Analyze held-out normal clip -> expect Healthy
  await page.goto('/analysis');
  const machineSelect = page.getByLabel('Target machine selector');
  await expect(machineSelect).toContainText(machineName);
  const machineOptionValue = await machineSelect
    .locator('option', { hasText: machineName })
    .getAttribute('value');
  await machineSelect.selectOption(machineOptionValue!);

  const uploadInput = page.locator('input[type="file"]').first();
  await uploadInput.setInputFiles(NORMAL_CLIP);
  await expect(page.getByText(/Ready to evaluate/i)).toBeVisible();
  await page.getByRole('button', { name: /Analyse Machine Sound/i }).click();

  await expect(page.getByText(/Backend AI Inference Result/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Healthy').first()).toBeVisible();

  // 3. Analyze held-out abnormal clip -> expect Critical & alert creation
  await uploadInput.setInputFiles(ABNORMAL_CLIP);
  await expect(page.getByText(/00000000\.wav/i).first()).toBeVisible();
  await page.getByRole('button', { name: /Analyse Machine Sound/i }).click();
  await expect(page.getByText('Critical').first()).toBeVisible({ timeout: 30_000 });

  // 4. Verify History displays both clips for the created machine
  await page.goto('/history');
  await expect(page.getByText('00000606.wav').first()).toBeVisible();
  await expect(page.getByText('00000000.wav').first()).toBeVisible();

  // 5. Verify Critical alert appears and acknowledge it
  await page.goto('/alerts');
  await expect(page.getByText(machineName).first()).toBeVisible();
  const ackButton = page.getByRole('button', { name: /^Acknowledge$/i }).first();
  await expect(ackButton).toBeVisible();
  await ackButton.click();
  await expect(page.getByText(/Handled by/i).first()).toBeVisible();
});

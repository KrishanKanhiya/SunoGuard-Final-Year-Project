import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', 'sunoguard-ml');

/**
 * Held-out test WAV clips verified in sunoguard-ml/data/splits/splits.json:
 * - fan/id_00 Normal:     data/raw/6_dB_fan/fan/id_00/normal/00000606.wav
 * - fan/id_00 Abnormal:   data/raw/6_dB_fan/fan/id_00/abnormal/00000000.wav
 * - slider/id_00 Normal:  data/raw/6_dB_slider/slider/id_00/normal/00000254.wav
 * - slider/id_00 Abnormal:data/raw/6_dB_slider/slider/id_00/abnormal/00000000.wav
 */
const FAN_NORMAL = path.join(REPO_ROOT, 'data', 'raw', '6_dB_fan', 'fan', 'id_00', 'normal', '00000606.wav');
const FAN_ABNORMAL = path.join(REPO_ROOT, 'data', 'raw', '6_dB_fan', 'fan', 'id_00', 'abnormal', '00000000.wav');
const SLIDER_NORMAL = path.join(REPO_ROOT, 'data', 'raw', '6_dB_slider', 'slider', 'id_00', 'normal', '00000254.wav');
const SLIDER_ABNORMAL = path.join(REPO_ROOT, 'data', 'raw', '6_dB_slider', 'slider', 'id_00', 'abnormal', '00000000.wav');

test('full-stack E2E: 4 held-out clips across fan/id_00 and slider/id_00, history & alert ack', async ({
  page,
  request,
}) => {
  test.skip(
    !fs.existsSync(FAN_NORMAL) ||
      !fs.existsSync(FAN_ABNORMAL) ||
      !fs.existsSync(SLIDER_NORMAL) ||
      !fs.existsSync(SLIDER_ABNORMAL),
    `MIMII held-out WAVs not present on disk (${FAN_NORMAL}).`
  );

  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173';
  try {
    const readyResp = await request.get(`${baseUrl}/api/v1/ready`, { timeout: 5000 });
    if (!readyResp.ok()) {
      test.skip(true, `Backend /api/v1/ready returned HTTP ${readyResp.status()}`);
    }
  } catch {
    test.skip(true, `Live stack is not running at ${baseUrl}`);
  }

  const stamp = Date.now();
  const fanName = `E2E Fan Unit ${stamp}`;
  const sliderName = `E2E Slider Unit ${stamp}`;

  // 1. Register fan/id_00 and slider/id_00 machines
  await page.goto('/machines');
  for (const [name, mType, mId] of [
    [fanName, 'fan', 'id_00'],
    [sliderName, 'slider', 'id_00'],
  ] as const) {
    await page.getByRole('button', { name: /Add Machine/i }).first().click();
    await page.getByPlaceholder(/Cooling Exhaust Fan/i).fill(name);
    const selects = page.locator('form select');
    await selects.nth(0).selectOption(mType);
    await selects.nth(1).selectOption(mId);
    await page.getByRole('button', { name: /Register Machine/i }).click();
    await expect(page.getByRole('link', { name })).toBeVisible();
  }

  // 2. Analyze fan/id_00 normal + abnormal
  await page.goto('/analysis');
  const machineSelect = page.getByLabel('Target machine selector');
  await expect(machineSelect).toContainText(fanName);
  const fanVal = await machineSelect.locator('option', { hasText: fanName }).getAttribute('value');
  await machineSelect.selectOption(fanVal!);

  const uploadInput = page.locator('input[type="file"]').first();
  await uploadInput.setInputFiles(FAN_NORMAL);
  await expect(page.getByText(/Ready to evaluate/i)).toBeVisible();
  await page.getByRole('button', { name: /Analyse Machine Sound/i }).click();
  await expect(page.getByText(/Backend AI Inference Result/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Healthy').first()).toBeVisible();

  await uploadInput.setInputFiles(FAN_ABNORMAL);
  await expect(page.getByText(/00000000\.wav/i).first()).toBeVisible();
  await page.getByRole('button', { name: /Analyse Machine Sound/i }).click();
  await expect(page.getByText('Critical').first()).toBeVisible({ timeout: 30_000 });

  // Submit 2nd consecutive abnormal clip to satisfy SUNOGUARD_ALERT_DEBOUNCE_COUNT=2
  await page.getByRole('button', { name: /Analyse Machine Sound/i }).click();
  await expect(page.getByText('Critical').first()).toBeVisible({ timeout: 30_000 });

  // 3. Analyze slider/id_00 normal + abnormal
  const sliderVal = await machineSelect.locator('option', { hasText: sliderName }).getAttribute('value');
  await machineSelect.selectOption(sliderVal!);

  await uploadInput.setInputFiles(SLIDER_NORMAL);
  await expect(page.getByText(/00000254\.wav/i).first()).toBeVisible();
  await page.getByRole('button', { name: /Analyse Machine Sound/i }).click();
  await expect(page.getByText('Healthy').first()).toBeVisible({ timeout: 30_000 });

  await uploadInput.setInputFiles(SLIDER_ABNORMAL);
  await expect(page.getByText(/00000000\.wav/i).first()).toBeVisible();
  await page.getByRole('button', { name: /Analyse Machine Sound/i }).click();
  await expect(page.getByText('Critical').first()).toBeVisible({ timeout: 30_000 });

  // 4. Verify History displays clips
  await page.goto('/history');
  await expect(page.getByText('00000606.wav').first()).toBeVisible();
  await expect(page.getByText('00000254.wav').first()).toBeVisible();

  // 5. Verify Critical alert appears and acknowledge it
  await page.goto('/alerts');
  await expect(page.getByText(fanName).first()).toBeVisible();
  const ackButton = page.getByRole('button', { name: /^Acknowledge$/i }).first();
  await expect(ackButton).toBeVisible();
  await ackButton.click();
  await expect(page.getByText(/Handled by/i).first()).toBeVisible();
});

test('responsive layout and axe accessibility smoke test on main routes', async ({ page, request }) => {
  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173';
  try {
    const readyResp = await request.get(`${baseUrl}/api/v1/ready`, { timeout: 5000 });
    if (!readyResp.ok()) {
      test.skip(true, `Backend /api/v1/ready returned HTTP ${readyResp.status()}`);
    }
  } catch {
    test.skip(true, `Live stack is not running at ${baseUrl}`);
  }

  const routes = ['/dashboard', '/machines', '/analysis', '/alerts', '/models'];

  for (const vp of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `${vp.name} horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of routes) {
    await page.goto(route);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForTimeout(350);
    const axe = await new AxeBuilder({ page }).analyze();
    const severe = axe.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(
      severe,
      `Severe axe violations on ${route}: ${JSON.stringify(severe.map((v) => v.id))}`
    ).toEqual([]);
  }
});

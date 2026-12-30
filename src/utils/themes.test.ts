import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOK_THEMES,
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  resolveEffectiveTheme,
  resolveReducedMotion,
  resolveThemePalettePick,
} from './themes';

test('BOOK_THEMES preserves ivory and midnight defaults alongside all 5 keepsake palettes', () => {
  assert.equal(DEFAULT_LIGHT_THEME_ID, 'ivory');
  assert.equal(DEFAULT_DARK_THEME_ID, 'midnight');
  assert.deepEqual(
    BOOK_THEMES.map((t) => t.id),
    ['ivory', 'celadon', 'midnight', 'slate', 'burgundy'],
  );
});

test('resolveEffectiveTheme defaults to ivory/midnight and respects chosen custom light/dark palettes', () => {
  const autoDay = resolveEffectiveTheme({
    themePreference: 'auto',
    lightThemeId: 'ivory',
    darkThemeId: 'midnight',
    systemIsDark: false,
  });
  assert.equal(autoDay.isDarkMode, false);
  assert.equal(autoDay.activeThemeId, 'ivory');

  const autoNight = resolveEffectiveTheme({
    themePreference: 'auto',
    lightThemeId: 'ivory',
    darkThemeId: 'midnight',
    systemIsDark: true,
  });
  assert.equal(autoNight.isDarkMode, true);
  assert.equal(autoNight.activeThemeId, 'midnight');

  const customLight = resolveEffectiveTheme({
    themePreference: 'light',
    lightThemeId: 'celadon',
    darkThemeId: 'burgundy',
    systemIsDark: true,
  });
  assert.equal(customLight.isDarkMode, false);
  assert.equal(customLight.activeThemeId, 'celadon');

  const customDark = resolveEffectiveTheme({
    themePreference: 'dark',
    lightThemeId: 'celadon',
    darkThemeId: 'burgundy',
    systemIsDark: false,
  });
  assert.equal(customDark.isDarkMode, true);
  assert.equal(customDark.activeThemeId, 'burgundy');
});

test('resolveThemePalettePick updates matching polarity palette and switches mode when polarity differs', () => {
  // In auto+day, picking celadon updates lightThemeId while keeping auto
  const keepAuto = resolveThemePalettePick({
    pickedThemeId: 'celadon',
    themePreference: 'auto',
    lightThemeId: 'ivory',
    darkThemeId: 'midnight',
    systemIsDark: false,
  });
  assert.deepEqual(keepAuto, {
    themePreference: 'auto',
    lightThemeId: 'celadon',
    darkThemeId: 'midnight',
  });

  // In auto+night, picking celadon switches mode to light for immediate feedback
  const flipToLight = resolveThemePalettePick({
    pickedThemeId: 'celadon',
    themePreference: 'auto',
    lightThemeId: 'ivory',
    darkThemeId: 'midnight',
    systemIsDark: true,
  });
  assert.deepEqual(flipToLight, {
    themePreference: 'light',
    lightThemeId: 'celadon',
    darkThemeId: 'midnight',
  });

  // In light, picking burgundy switches mode to dark and saves darkThemeId
  const flipToDark = resolveThemePalettePick({
    pickedThemeId: 'burgundy',
    themePreference: 'light',
    lightThemeId: 'celadon',
    darkThemeId: 'midnight',
    systemIsDark: false,
  });
  assert.deepEqual(flipToDark, {
    themePreference: 'dark',
    lightThemeId: 'celadon',
    darkThemeId: 'burgundy',
  });
});

test('resolveReducedMotion honors auto, forced reduce, and forced no-preference', () => {
  assert.equal(resolveReducedMotion('auto', false), false);
  assert.equal(resolveReducedMotion('auto', true), true);
  assert.equal(resolveReducedMotion('reduce', false), true);
  assert.equal(resolveReducedMotion('no-preference', true), false);
});

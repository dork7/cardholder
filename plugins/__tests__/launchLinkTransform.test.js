const { addLaunchLink } = require('../launchLinkTransform');
const { addRecentsScreenshotFlag } = require('../recentsScreenshotTransform');

const MAIN_ACTIVITY = `package com.hamza.cardholder

import android.os.Bundle
import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`;

test('keeps a new link as the activity intent before React Native handles it', () => {
  expect(addLaunchLink(MAIN_ACTIVITY)).toContain(
    'class MainActivity : ReactActivity() {\n' +
      '  override fun onNewIntent(intent: android.content.Intent) {\n' +
      '    setIntent(intent)\n' +
      '    super.onNewIntent(intent)\n' +
      '  }\n',
  );
});

test('is idempotent, and works with the other MainActivity change', () => {
  const once = addLaunchLink(addRecentsScreenshotFlag(MAIN_ACTIVITY));
  expect(addLaunchLink(once)).toBe(once);
  expect(once).toContain('setRecentsScreenshotEnabled(false)');
});

test('fails loudly when it cannot be added', () => {
  expect(() => addLaunchLink('class Other')).toThrow('MainActivity');
  expect(() => addLaunchLink(MAIN_ACTIVITY.replace('onCreate(savedInstanceState: Bundle?)', 'onNewIntent(i: Intent)'))).toThrow('onNewIntent');
});

test('the app config applies it', () => {
  expect(require('../../app.json').expo.plugins).toContain('./plugins/withLaunchLink');
});

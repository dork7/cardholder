const MARKER = 'setIntent(intent)';
const CLASS_BODY = /class MainActivity\s*:\s*ReactActivity\(\)\s*\{/;

// After Android ends the app to free memory, the next link reopens the activity with the intent it was
// first started with and hands over the link through onNewIntent, before JavaScript runs. React Native
// reads the starting link from the activity's intent, so without this the link is lost and Home opens.
function addLaunchLink(source) {
  if (source.includes(MARKER)) return source;
  if (source.includes('fun onNewIntent(')) {
    throw new Error('withLaunchLink: MainActivity already overrides onNewIntent; add setIntent(intent) to it');
  }
  if (!CLASS_BODY.test(source)) {
    throw new Error('withLaunchLink: could not find the MainActivity class');
  }
  return source.replace(
    CLASS_BODY,
    (opening) =>
      `${opening}\n  override fun onNewIntent(intent: android.content.Intent) {\n    ${MARKER}\n    super.onNewIntent(intent)\n  }\n`,
  );
}

module.exports = { addLaunchLink };

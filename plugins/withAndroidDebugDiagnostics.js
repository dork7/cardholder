const { withAppBuildGradle, withMainApplication } = require('expo/config-plugins');

const MARK = '// withAndroidDebugDiagnostics';
const ON_CREATE = 'override fun onCreate() {\n    super.onCreate()';

module.exports = function withAndroidDebugDiagnostics(config) {
  config = withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.contents.includes(MARK)) return cfg;
    cfg.modResults.contents += `
${MARK}
dependencies {
    debugImplementation 'com.squareup.leakcanary:leakcanary-android:2.14'
}
`;
    return cfg;
  });
  return withMainApplication(config, (cfg) => {
    const { contents, language } = cfg.modResults;
    if (contents.includes(MARK)) return cfg;
    if (language !== 'kt' || !contents.includes(ON_CREATE)) {
      throw new Error('Could not install debug diagnostics in MainApplication.onCreate');
    }
    cfg.modResults.contents = contents.replace(ON_CREATE, `${ON_CREATE}
    ${MARK}
    if (BuildConfig.DEBUG) {
      android.os.StrictMode.setThreadPolicy(
        android.os.StrictMode.ThreadPolicy.Builder().detectAll().penaltyLog().build()
      )
      android.os.StrictMode.setVmPolicy(
        android.os.StrictMode.VmPolicy.Builder().detectAll().penaltyLog().build()
      )
    }`);
    return cfg;
  });
};

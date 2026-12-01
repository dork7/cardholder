const { withMainApplication } = require('expo/config-plugins');

const MARK = '// withEmergencyProcess';

module.exports = function withEmergencyProcess(config) {
  return withMainApplication(config, (cfg) => {
    const { contents, language } = cfg.modResults;
    if (contents.includes(MARK)) return cfg;
    const onCreate = 'super.onCreate()';
    const configuration = 'super.onConfigurationChanged(newConfig)';
    if (language !== 'kt' || !contents.includes(onCreate) || !contents.includes(configuration)) {
      throw new Error('Could not isolate the Android emergency process');
    }
    // The direct-boot Activity and receiver never load React or credential-protected app data.
    const guard = 'if (android.app.Application.getProcessName().endsWith(":emergency")) return';
    cfg.modResults.contents = contents
      .replace(onCreate, `${onCreate}\n    ${MARK}\n    ${guard}`)
      .replace(configuration, `${configuration}\n    ${guard}`);
    return cfg;
  });
};

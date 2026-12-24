const { withMainActivity } = require('expo/config-plugins');
const { addLaunchLink } = require('./launchLinkTransform');

module.exports = function withLaunchLink(config) {
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') {
      throw new Error('withLaunchLink expects a Kotlin MainActivity');
    }
    cfg.modResults.contents = addLaunchLink(cfg.modResults.contents);
    return cfg;
  });
};

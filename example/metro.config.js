const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sdkRoot = path.resolve(projectRoot, '..');
const escape = (p) => p.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [sdkRoot];
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules')];
config.resolver.extraNodeModules = { '@feeddesk/react-native': sdkRoot };
config.resolver.blockList = [
  new RegExp(`^${escape(path.join(sdkRoot, 'node_modules'))}[/\\\\].*`),
  new RegExp(`^${escape(path.join(sdkRoot, 'lib'))}[/\\\\].*`),
];

module.exports = config;

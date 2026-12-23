module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // Zod 4 uses `export * as ns from`, which the React Native preset doesn't compile.
    '@babel/plugin-transform-export-namespace-from',
    // Must be last: compiles Reanimated worklets.
    'react-native-worklets/plugin',
  ],
};

/*
  Tests run the code as the app is built: jest-expo's own set-up plus the React Compiler, which app.json switches on for
  the app (experiments.reactCompiler). Without it a mistake that only shows in the compiled app passes every test: a store
  that wasn't named use... once kept HALO from opening.
*/
const preset = require("jest-expo/jest-preset");

const code = "\\.[jt]sx?$";
const [babelJest, options] = preset.transform[code];

module.exports = {
  preset: "jest-expo",
  transform: { [code]: [babelJest, { ...options, caller: { ...options.caller, supportsReactCompiler: true } }] },
  testPathIgnorePatterns: ["/node_modules/", "/e2e/"],
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|react-native-svg|lucide-react-native)",
  ],
  moduleNameMapper: { "^lucide-react-native$": "<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js" },
  resolver: "react-native-reanimated/jest/resolver",
  setupFiles: ["<rootDir>/jest.setup.js"],
};

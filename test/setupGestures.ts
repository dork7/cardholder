import 'react-native-gesture-handler/jestSetup';

// Replace the native RNGH v3 bridge methods missing from the package's Jest mocks.
jest.mock('react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings', () => ({
  installUIRuntimeBindings: () => {},
}));
jest.mock('react-native-gesture-handler/lib/module/RNGestureHandlerModule', () => ({
  __esModule: true,
  default: {
    ...require('react-native-gesture-handler/lib/module/mocks/module').default,
    setGestureHandlerConfig: jest.fn(),
    updateGestureHandlerConfig: jest.fn(),
    configureRelations: jest.fn(),
  },
}));

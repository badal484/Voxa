import { registerGlobals } from '@livekit/react-native';
import { AppRegistry } from 'react-native';
import App from './src/app/App';
import { name as appName } from './app.json';

// WebRTC globals for voice conversations; must run before any LiveKit code.
registerGlobals();

AppRegistry.registerComponent(appName, () => App);

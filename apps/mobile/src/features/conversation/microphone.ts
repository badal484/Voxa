import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Android needs a runtime prompt before the microphone opens. On iOS the system asks the first
 * time LiveKit publishes the microphone; a refusal arrives as a media-device failure.
 */
export async function ensureMicrophonePermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: 'Microphone',
    message: 'Voxa listens to you speak during practice conversations.',
    buttonPositive: 'Allow',
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

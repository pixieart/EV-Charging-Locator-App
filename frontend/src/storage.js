import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const isWeb = Platform.OS === 'web';

// Web storage persists both the session token and the station cache in
// localStorage, so a registered/logged-in user is still signed in after the
// tab or browser window is closed.
function webStorage(_key) {
  return localStorage;
}

// Read a saved value from the platform-appropriate storage layer.
// Never throws: offline mode depends on this read succeeding even when storage is unavailable.
export async function getItem(key) {
  try {
    if (isWeb) {
      return webStorage(key).getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

// Save a value for offline cache or session persistence.
export async function setItem(key, value) {
  if (isWeb) {
    webStorage(key).setItem(key, value);
    return;
  }

  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Ignore web/native storage failures.
  }
}

// Remove a saved value when the user logs out or cache needs clearing.
export async function deleteItem(key) {
  if (isWeb) {
    webStorage(key).removeItem(key);
    return;
  }

  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore web/native storage failures.
  }
}

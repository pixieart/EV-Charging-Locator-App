import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const isWeb = Platform.OS === 'web';

function webStorage(key) {
  if (key === 'ev_token') {
    return sessionStorage;
  }
  return localStorage;
}

export async function getItem(key) {
  if (isWeb) {
    return webStorage(key).getItem(key);
  }

  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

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

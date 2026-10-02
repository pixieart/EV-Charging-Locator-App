// Expo application configuration.
//
// Fields required by Google Play are set explicitly here:
//   android.package     — the permanent application id; cannot change after publish
//   version             — the user-facing version name
//   android.versionCode — monotonically increasing integer; Play rejects re-use
//
// Icon and splash assets live in frontend/assets (see that folder's README).

function resolveApiBaseUrl() {
  const apiBaseUrl = (process.env.EXPO_PUBLIC_API_BASE_URL || '').trim();
  const profile = process.env.EAS_BUILD_PROFILE;

  if (profile === 'preview' || profile === 'production') {
    if (!apiBaseUrl) {
      throw new Error(
        `EXPO_PUBLIC_API_BASE_URL is required for the ${profile} build. `
        + 'Set it in the matching EAS environment to your deployed API URL.'
      );
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(apiBaseUrl);
    } catch {
      throw new Error('EXPO_PUBLIC_API_BASE_URL must be a valid HTTPS URL for release builds.');
    }

    if (parsedUrl.protocol !== 'https:' || /(^|\.)(example|invalid|test|localhost)$/i.test(parsedUrl.hostname)) {
      throw new Error('EXPO_PUBLIC_API_BASE_URL must be a real HTTPS API URL for release builds.');
    }
  }

  return apiBaseUrl.replace(/\/+$/, '');
}

module.exports = ({ config } = {}) => ({
  ...config,
  expo: {
    name: 'VoltWay',
    slug: 'voltway-ev-charging',
    // Bumped for each store submission. versionCode must increase every upload.
    version: '1.0.0',
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    scheme: 'voltway',

    icon: './assets/icon.png',
    splash: {
      image: './assets/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#0e2a22'
    },

    assetBundlePatterns: ['**/*'],

    android: {
      // Permanent identifier. Changing it after publishing creates a new app.
      package: 'app.voltway.locator',
      versionCode: 1,
      permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
      config: {
        googleMaps: {
          apiKey: process.env.GOOGLE_MAPS_API_KEY
            || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
            || ''
        }
      },
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#0e2a22'
      }
    },

    ios: {
      bundleIdentifier: 'app.voltway.locator',
      buildNumber: '1',
      config: {
        googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY
          || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
          || ''
      },
      infoPlist: {
        NSLocationWhenInUseUsageDescription:
          'VoltWay uses your location to find charging stations near you.'
      }
    },

    web: {
      bundler: 'metro'
    },

    extra: {
      // Release profiles require this value from the matching EAS environment.
      apiBaseUrl: resolveApiBaseUrl(),
      verifiedStationsOnly: ['preview', 'production'].includes(process.env.EAS_BUILD_PROFILE),
      googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY
        || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
        || ''
    }
  }
});

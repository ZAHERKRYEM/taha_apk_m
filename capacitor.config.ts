import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.masjidtaha.taha_teacher_app',
  appName: 'طه',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#FAF7F2',
  },
  ios: {
    backgroundColor: '#FAF7F2',
  },
};

export default config;

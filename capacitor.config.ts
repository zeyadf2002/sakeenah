import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // معرّف التطبيق في المتاجر. يمكن تغييره قبل أول نشر فقط، ولا يتغير بعدها.
  appId: 'com.sakeenah.app',
  appName: 'سكينة',
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      // أيقونة صغيرة بيضاء في شريط الإشعارات على أندرويد (android/app/src/main/res/drawable)
      smallIcon: 'ic_stat_sakeenah',
      iconColor: '#34407A',
      // آيفون: يظهر التنبيه ويُسمع صوته حتى لو كان التطبيق مفتوحاً
      presentationOptions: ['sound', 'banner', 'list'],
    },
  },
};

export default config;

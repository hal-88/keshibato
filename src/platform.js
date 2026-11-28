// どこで 動いているか（Web ／ Android アプリ）
// Android アプリ（Capacitor）の 中では、アプリが window.Capacitor を 用意してくれる

/** Android アプリ（Capacitor）の 中で 動いているか */
export const isApp = () => !!(typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.());

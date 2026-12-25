/**
 * Enlaces oficiales a tiendas. DAYFLOW NO está publicada en App Store ni Google Play:
 * mientras estos valores sean null, la página /download no muestra insignias de tiendas.
 */
export const STORE_LINKS: { appStore: string | null; googlePlay: string | null } = {
  appStore: process.env.NEXT_PUBLIC_APP_STORE_URL || null,
  googlePlay: process.env.NEXT_PUBLIC_GOOGLE_PLAY_URL || null,
};

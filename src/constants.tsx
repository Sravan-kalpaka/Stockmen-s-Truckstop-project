// src/constants.tsx

// Truck pictures bundled with the app (src/asset/trucks), so they never depend on the network.
const truckModules = import.meta.glob('./asset/trucks/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const TRUCK_IMAGES: string[] = Object.keys(truckModules)
  .sort()
  .map(path => truckModules[path]);

export const FALLBACK_TRUCK_IMAGE: string = TRUCK_IMAGES[0] || '';

/**
 * Returns a stable truck image for a given slot index.
 * Images repeat in order, so the same index always gets the same picture.
 */
export const getTruckImage = (index: number): string => {
  if (TRUCK_IMAGES.length === 0) return '';
  return TRUCK_IMAGES[((index % TRUCK_IMAGES.length) + TRUCK_IMAGES.length) % TRUCK_IMAGES.length];
};

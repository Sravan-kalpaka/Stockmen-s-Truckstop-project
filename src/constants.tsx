// src/constants.ts

/**
 * Returns a stable, unique truck image URL for a given index.
 * We use 'lock=' to ensure Slot 1 always gets Image 1, Slot 2 gets Image 2, etc.
 * This prevents the images from changing randomly on refresh.
 */
export const getTruckImage = (index: number): string => {
  // Option A: Use a reliable placeholder service locked to the index
  // Keywords: truck, semi, freight, transport
  // Size: 600x400 (good balance for quality vs load speed)
  const baseUrl = "https://loremflickr.com/600/400/semi,truck,trailer";
  
  // We add 'lock' so the image doesn't change on every reload for that specific slot
  return `${baseUrl}?lock=${index + 100}`;
};

// If you have local images in the future, you can switch to this:
/*
export const getTruckImage = (index: number): string => {
  // Requires images named truck-1.jpg, truck-2.jpg in public/trucks/ folder
  const fileIndex = (index % 10) + 1; // Cycles 1-10
  return process.env.PUBLIC_URL + `/trucks/truck-${fileIndex}.jpg`;
};
*/
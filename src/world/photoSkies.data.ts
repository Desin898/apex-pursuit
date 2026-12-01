// 6A: Poly Haven skies (CC0): where each photo's sun (or moon) is, and its mean colour near the
// horizon and up high (linear), so the game can grade the photo to its own lighting presets.
// Made by tools/prep6a.py from the 2K HDRIs.
export const PHOTO_SKIES: Record<string, { sunU: number; hor: [number, number, number]; top: [number, number, number]; rows: number }> = {
 "dusk_alt": {
  "sunU": 0.606,
  "hor": [
   0.3387,
   0.288,
   0.2433
  ],
  "top": [
   0.1529,
   0.1668,
   0.2624
  ],
  "rows": 0.5625
 },
 "dusk_clear": {
  "sunU": 0.604,
  "hor": [
   0.3231,
   0.2193,
   0.2455
  ],
  "top": [
   0.1423,
   0.1628,
   0.2859
  ],
  "rows": 0.5625
 },
 "dusk_overcast": {
  "sunU": 0.5991,
  "hor": [
   0.164,
   0.1614,
   0.1791
  ],
  "top": [
   0.14,
   0.1755,
   0.2545
  ],
  "rows": 0.5625
 },
 "night_clear_alt": {
  "sunU": 0.5986,
  "hor": [
   0.4885,
   0.5738,
   0.6779
  ],
  "top": [
   0.1279,
   0.1716,
   0.2511
  ],
  "rows": 0.5625
 },
 "night_overcast": {
  "sunU": 0.5996,
  "hor": [
   0.1789,
   0.1825,
   0.1923
  ],
  "top": [
   0.1522,
   0.1813,
   0.2215
  ],
  "rows": 0.5625
 }
};

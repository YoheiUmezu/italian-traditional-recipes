import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { photoToWebp, SIZES } from '../media/convert.mjs';
export async function convertOne(input) {
  const out = path.join(os.tmpdir(), `conv-${Date.now()}.webp`);
  await photoToWebp(input, out, SIZES.recipe);
  return sharp(out).metadata();
}

import sharp from 'sharp';
import { averageColor, borderPixels, dominantColors, pixelsFromRaw } from './colors.js';

export const THUMBNAIL_WIDTH = 300;
const SAMPLE_SIZE = 64;
const CENTER_RATIO = 0.6;
const MAX_INPUT_PIXELS = 40_000_000;

export async function analyzeImage(buffer) {
  const oriented = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate().toBuffer({ resolveWithObject: true });
  const { width, height } = oriented.info;

  const thumbnail = await sharp(oriented.data)
    .resize({ width: THUMBNAIL_WIDTH, height: THUMBNAIL_WIDTH * 2, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  const whole = await sharp(oriented.data)
    .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const background = averageColor(borderPixels(whole.data, whole.info.width, whole.info.height, whole.info.channels));

  const cropWidth = Math.max(1, Math.round(width * CENTER_RATIO));
  const cropHeight = Math.max(1, Math.round(height * CENTER_RATIO));
  const center = await sharp(oriented.data)
    .extract({
      left: Math.floor((width - cropWidth) / 2),
      top: Math.floor((height - cropHeight) / 2),
      width: cropWidth,
      height: cropHeight,
    })
    .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const colors = dominantColors({
    centerPixels: pixelsFromRaw(center.data, center.info.channels),
    background,
  });

  return { thumbnail, width, height, colors };
}

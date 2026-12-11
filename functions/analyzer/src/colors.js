export function toHex([r, g, b]) {
  return `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
}

function distanceSquared(first, second) {
  const dr = first[0] - second[0];
  const dg = first[1] - second[1];
  const db = first[2] - second[2];
  return dr * dr + dg * dg + db * db;
}

export function pixelsFromRaw(data, channels) {
  const pixels = [];
  for (let offset = 0; offset < data.length; offset += channels) {
    if (channels === 4 && data[offset + 3] < 128) continue;
    pixels.push([data[offset], data[offset + 1], data[offset + 2]]);
  }
  return pixels;
}

function initialCentroids(pixels, k) {
  const sorted = [...pixels].sort((first, second) => first[0] + first[1] + first[2] - (second[0] + second[1] + second[2]));
  const centroids = [];
  for (let index = 0; index < k; index += 1) {
    const position = Math.min(sorted.length - 1, Math.floor(((index + 0.5) / k) * sorted.length));
    centroids.push([...sorted[position]]);
  }
  return centroids;
}

export function kMeans(pixels, k = 4, iterations = 12) {
  if (pixels.length === 0) return [];
  const clusterCount = Math.min(k, pixels.length);
  let centroids = initialCentroids(pixels, clusterCount);
  let assignments = new Array(pixels.length).fill(0);

  for (let round = 0; round < iterations; round += 1) {
    assignments = pixels.map((pixel) => {
      let best = 0;
      let bestDistance = Infinity;
      centroids.forEach((centroid, index) => {
        const distance = distanceSquared(pixel, centroid);
        if (distance < bestDistance) {
          best = index;
          bestDistance = distance;
        }
      });
      return best;
    });
    const sums = centroids.map(() => [0, 0, 0, 0]);
    pixels.forEach((pixel, index) => {
      const sum = sums[assignments[index]];
      sum[0] += pixel[0];
      sum[1] += pixel[1];
      sum[2] += pixel[2];
      sum[3] += 1;
    });
    centroids = sums.map((sum, index) => (sum[3] > 0 ? [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]] : centroids[index]));
  }

  const counts = centroids.map(() => 0);
  assignments.forEach((cluster) => {
    counts[cluster] += 1;
  });
  return centroids
    .map((centroid, index) => ({ rgb: centroid, share: counts[index] / pixels.length }))
    .filter((cluster) => cluster.share > 0)
    .sort((first, second) => second.share - first.share);
}

export function averageColor(pixels) {
  if (pixels.length === 0) return null;
  const sum = pixels.reduce((total, pixel) => [total[0] + pixel[0], total[1] + pixel[1], total[2] + pixel[2]], [0, 0, 0]);
  return sum.map((value) => value / pixels.length);
}

export function borderPixels(data, width, height, channels, thickness = 3) {
  const pixels = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const onBorder = x < thickness || y < thickness || x >= width - thickness || y >= height - thickness;
      if (!onBorder) continue;
      const offset = (y * width + x) * channels;
      pixels.push([data[offset], data[offset + 1], data[offset + 2]]);
    }
  }
  return pixels;
}

export function dominantColors({ centerPixels, background, count = 3, backgroundTolerance = 40, minimumShare = 0.05 }) {
  const clusters = kMeans(centerPixels, 5);
  const isBackground = (cluster) =>
    background && Math.sqrt(distanceSquared(cluster.rgb, background)) < backgroundTolerance;
  const foreground = clusters.filter((cluster) => !isBackground(cluster) && cluster.share >= minimumShare);
  const chosen = foreground.length > 0 ? foreground : clusters.slice(0, 1);
  const total = chosen.reduce((sum, cluster) => sum + cluster.share, 0);
  return chosen.slice(0, count).map((cluster) => ({
    hex: toHex(cluster.rgb),
    share: Math.round((cluster.share / total) * 100) / 100,
  }));
}

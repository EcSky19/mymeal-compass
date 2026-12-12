// Renders PWA icons from public/icons/icon.svg. Run: node scripts/build-icons.mjs
import sharp from "sharp";
const src = "public/icons/icon.svg";
for (const [name, size, pad] of [["icon-192.png", 192, 0], ["icon-512.png", 512, 0], ["maskable-512.png", 512, 64], ["apple-touch-icon.png", 180, 0]]) {
  const inner = size - pad * 2;
  const img = await sharp(src).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: pad ? "#5f7a32" : { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: img, left: pad, top: pad }]).png().toFile(`public/icons/${name}`);
}
console.log("icons written");

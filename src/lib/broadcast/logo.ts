import { MAX_LOGO_CHARS } from "@/store/broadcast-store";

/** Shrink an image file to a PNG at most `size` px on its longer side, as a data: URL. */
export async function logoFromFile(file: File, size = 256): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error("not-an-image");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/png");
  if (url.length > MAX_LOGO_CHARS) throw new Error("too-big");
  return url;
}

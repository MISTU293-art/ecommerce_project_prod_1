import ImageKit, { toFile } from "@imagekit/nodejs";

let imagekit;

async function uploadImage(buffer, fileName, folder) {
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!privateKey) {
    throw new Error("IMAGEKIT_PRIVATE_KEY is not configured.");
  }

  if (!imagekit) {
    imagekit = new ImageKit({ privateKey });
  }
  const file = await toFile(buffer, fileName);
  return imagekit.files.upload({
    file,
    fileName,
    folder,
  });
}

export { uploadImage };

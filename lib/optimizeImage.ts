const UNOPTIMIZED_IMAGE_TYPES = new Set([
  "image/apng",
  "image/gif",
  "image/svg+xml",
]);

export async function optimizeImage(
  file: File,
  maxDimension: number,
  quality: number,
): Promise<File> {
  if (
    !file.type.startsWith("image/") ||
    UNOPTIMIZED_IMAGE_TYPES.has(file.type.toLowerCase()) ||
    typeof createImageBitmap !== "function"
  ) {
    return file;
  }

  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      maxDimension / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const optimizedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/webp", quality);
    });
    if (!optimizedBlob || optimizedBlob.size >= file.size) return file;

    const originalName = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([optimizedBlob], `${originalName}.webp`, {
      type: "image/webp",
      lastModified: file.lastModified,
    });
  } catch (error) {
    console.warn(
      "Image optimization failed; uploading the original image.",
      error,
    );
    return file;
  } finally {
    bitmap?.close();
  }
}

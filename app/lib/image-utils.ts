const VALID_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export function isValidImageType(mimeType: string): boolean {
  return VALID_IMAGE_TYPES.includes(mimeType);
}

export function isValidFileSize(size: number): boolean {
  return size <= MAX_FILE_SIZE;
}

export function getImageTypeFromDataUrl(dataUrl: string): string | null {
  const match = dataUrl.match(/^data:(image\/[a-z]+);base64,/);
  return match ? match[1] : null;
}

export async function encodeFileToBase64(file: File): Promise<{
  data: string;
  mimeType: string;
  error?: string;
}> {
  if (!isValidImageType(file.type)) {
    return {
      data: "",
      mimeType: "",
      error: "Please upload a JPEG, PNG, WebP, or GIF image",
    };
  }

  if (!isValidFileSize(file.size)) {
    return {
      data: "",
      mimeType: "",
      error: "Image must be under 5MB. Try compressing it first",
    };
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      resolve({
        data: base64,
        mimeType: file.type,
      });
    };
    reader.onerror = () => {
      resolve({
        data: "",
        mimeType: "",
        error: "Failed to read the image file",
      });
    };
    reader.readAsDataURL(file);
  });
}

export async function fetchAndEncodeUrl(url: string): Promise<{
  data: string;
  mimeType: string;
  error?: string;
}> {
  try {
    const response = await fetch(url);

    if (!response.ok) {
      return {
        data: "",
        mimeType: "",
        error: "Could not fetch the image from this URL",
      };
    }

    const contentType = response.headers.get("content-type") || "";

    if (!isValidImageType(contentType.split(";")[0])) {
      return {
        data: "",
        mimeType: "",
        error: "This URL doesn't point to a valid image file (JPEG, PNG, WebP, or GIF)",
      };
    }

    const blob = await response.blob();

    if (!isValidFileSize(blob.size)) {
      return {
        data: "",
        mimeType: "",
        error: "Image from URL is too large (must be under 5MB)",
      };
    }

    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = reader.result as string;
        resolve({
          data: base64,
          mimeType: contentType.split(";")[0],
        });
      };
      reader.onerror = () => {
        resolve({
          data: "",
          mimeType: "",
          error: "Failed to process the image from this URL",
        });
      };
      reader.readAsDataURL(blob);
    });
  } catch {
    return {
      data: "",
      mimeType: "",
      error: "Could not fetch the image. Please check the URL and try again",
    };
  }
}

export async function validateImageUrl(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: "HEAD" });
    if (!response.ok) return false;

    const contentType = response.headers.get("content-type") || "";
    return isValidImageType(contentType.split(";")[0]);
  } catch {
    return false;
  }
}

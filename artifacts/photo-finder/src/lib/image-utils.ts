export async function processImageFile(file: File): Promise<{ dataUrl: string; thumbnailDataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        // Create standard downscaled image
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Failed to get canvas context"));
          return;
        }

        const MAX_SIZE = 1024;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_SIZE) {
            height *= MAX_SIZE / width;
            width = MAX_SIZE;
          }
        } else {
          if (height > MAX_SIZE) {
            width *= MAX_SIZE / height;
            height = MAX_SIZE;
          }
        }

        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.7);

        // Create smaller thumbnail
        const thumbCanvas = document.createElement("canvas");
        const thumbCtx = thumbCanvas.getContext("2d");
        if (!thumbCtx) {
          reject(new Error("Failed to get thumbnail canvas context"));
          return;
        }

        const THUMB_SIZE = 300;
        let tWidth = img.width;
        let tHeight = img.height;

        if (tWidth > tHeight) {
          if (tWidth > THUMB_SIZE) {
            tHeight *= THUMB_SIZE / tWidth;
            tWidth = THUMB_SIZE;
          }
        } else {
          if (tHeight > THUMB_SIZE) {
            tWidth *= THUMB_SIZE / tHeight;
            tHeight = THUMB_SIZE;
          }
        }
        
        thumbCanvas.width = tWidth;
        thumbCanvas.height = tHeight;
        thumbCtx.drawImage(img, 0, 0, tWidth, tHeight);
        const thumbnailDataUrl = thumbCanvas.toDataURL("image/jpeg", 0.7);

        resolve({ dataUrl, thumbnailDataUrl });
      };
      img.onerror = () => reject(new Error("Failed to load image"));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

/**
 * JAYEONE OS - PERFORMANCE LAYER
 * Client-side image optimization to reduce AI Arbiter latency and save farmer bandwidth.
 */

export interface CompressionResult {
    dataUrl: string;
    originalSize: number;
    compressedSize: number;
    ratio: number;
}

/**
 * Compresses a base64 image using HTML5 Canvas.
 * Targets ~800px width which is optimal for Gemini/Claude vision analysis.
 */
export async function compressImage(
    base64: string, 
    maxWidth = 800, 
    quality = 0.7
): Promise<CompressionResult> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.src = base64;
        
        img.onload = () => {
            const canvas = document.createElement('canvas');
            let width = img.width;
            let height = img.height;

            // Calculate new dimensions maintaining aspect ratio
            if (width > maxWidth) {
                height = (maxWidth / width) * height;
                width = maxWidth;
            }

            canvas.width = width;
            canvas.height = height;

            const ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error("Failed to get canvas context"));
                return;
            }

            // Draw and compress
            ctx.drawImage(img, 0, 0, width, height);
            
            // Export as JPEG (better compatibility for vision APIs than WebP in some environments)
            const compressedBase64 = canvas.toDataURL('image/jpeg', quality);
            
            const originalSize = Math.round((base64.length * 3) / 4);
            const compressedSize = Math.round((compressedBase64.length * 3) / 4);

            resolve({
                dataUrl: compressedBase64,
                originalSize,
                compressedSize,
                ratio: Math.round((1 - compressedSize / originalSize) * 100)
            });
        };

        img.onerror = (err) => reject(err);
    });
}

/**
 * Bulk compress an array of images.
 */
export async function compressImages(
    images: string[],
    maxWidth = 800
): Promise<string[]> {
    const results = await Promise.all(images.map(img => compressImage(img, maxWidth)));
    return results.map(r => r.dataUrl);
}

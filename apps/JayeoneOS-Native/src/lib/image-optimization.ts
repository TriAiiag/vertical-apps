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
 *
 * 🔧 FIX: Handle raw base64 (no data URI prefix) from Capacitor Camera plugin.
 * Capacitor's CameraResultType.Base64 returns raw base64 without the
 * "data:image/jpeg;base64," prefix. new Image() needs the full data URI.
 */
export async function compressImage(
    base64: string,
    maxWidth = 800,
    quality = 0.7
): Promise<CompressionResult> {
    return new Promise((resolve, reject) => {
        const img = new Image();

        // 🔧 FIX: Ensure base64 has data URI prefix
        const dataUri = base64.startsWith('data:')
            ? base64
            : `data:image/jpeg;base64,${base64}`;

        img.src = dataUri;

        // 🔧 FIX: Add timeout to prevent hanging forever
        const timeout = setTimeout(() => {
            reject(new Error('Image load timeout'));
        }, 10000);

        img.onload = () => {
            clearTimeout(timeout);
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

            // Export as JPEG
            const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);

            const originalSize = Math.round((dataUri.length * 3) / 4);
            const compressedSize = Math.round((compressedDataUrl.length * 3) / 4);

            resolve({
                dataUrl: compressedDataUrl,
                originalSize,
                compressedSize,
                ratio: Math.round((1 - compressedSize / originalSize) * 100)
            });
        };

        img.onerror = (err) => {
            clearTimeout(timeout);
            reject(err);
        };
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

import { uploadScoutingImage, getScoutingPublicUrl } from '@/lib/supabase';

export class ImageService {
    /**
     * Uploads multiple base64 images to Supabase storage and returns their public URLs.
     */
    static async stageScoutingImages(decisionId: string, images: string[]): Promise<string[]> {
        const stagedImagePaths: string[] = [];
        
        try {
            for (let i = 0; i < images.length; i++) {
                const filename = `${decisionId}/frame_${i}.jpg`;
                const { data, error } = await uploadScoutingImage(images[i], filename);
                
                if (error) {
                    console.error(`[ImageService][${decisionId}] Upload failed for frame ${i}:`, error.message);
                } else if (data) {
                    const publicUrl = getScoutingPublicUrl(data.path);
                    stagedImagePaths.push(publicUrl);
                }
            }
        } catch (uploadErr) {
            console.error(`[ImageService][${decisionId}] Image staging logic failed — returning partial results:`, uploadErr);
        }
        
        return stagedImagePaths;
    }
}

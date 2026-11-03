import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

/**
 * PHASE 5.0: INTELLIGENCE VAULT (E2E PRIVACY)
 * Handles encryption/decryption of vitality goals.
 */

const ALGORITHM = 'aes-256-gcm';
// NOTE: Upgrading to aes-256-gcm breaks backward compatibility with Phase 1 CBC-encrypted data.

export class IntelligenceVault {
    /**
     * Encrypts sensitive health goals using a user-derived key.
     * In production, the 'secret' would be a hash of the user's password or a local device key.
     */
    public static encrypt(data: string, userSecret: string): string {
        const iv = randomBytes(16);
        const salt = randomBytes(16);
        const key = scryptSync(userSecret, salt, 32);
        // r221 gate-integrity: pin GCM auth tag to 128 bits on both sides.
        // Unpinned setAuthTag() accepts variable-length tags (Node DEP0182)
        // and weakens forgery resistance; 16-byte tags are what encrypt()
        // always emitted, so existing vault data decrypts unchanged.
        const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: 16 });

        let encrypted = cipher.update(data, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        const authTag = cipher.getAuthTag().toString('hex');

        return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag}:${encrypted}`;
    }

    /**
     * Decrypts health goals.
     */
    public static decrypt(encryptedData: string, userSecret: string): string {
        const parts = encryptedData.split(':');
        if (parts.length !== 4) {
            throw new Error("Invalid encrypted data format or unsupported Phase 1 CBC data");
        }
        const [saltHex, ivHex, authTagHex, dataHex] = parts;
        
        const salt = Buffer.from(saltHex, 'hex');
        const iv = Buffer.from(ivHex, 'hex');
        const authTag = Buffer.from(authTagHex, 'hex');
        
        const key = scryptSync(userSecret, salt, 32);
        const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: 16 });
        decipher.setAuthTag(authTag);

        let decrypted = decipher.update(dataHex, 'hex', 'utf8');
        decrypted += decipher.final('utf8');

        return decrypted;
    }

    /**
     * Strict Partition Check: Ensures health data keywords don't leak into public logs.
     */
    public static isPubliclySafe(text: string): boolean {
        const sensitiveKeywords = [
            'diabetes', 'hypertension', 'anemia', 'blood sugar',
            'blood pressure', 'heart', 'kidney', 'cancer'
        ];
        const lowerText = text.toLowerCase();
        return !sensitiveKeywords.some(keyword => lowerText.includes(keyword));
    }
}

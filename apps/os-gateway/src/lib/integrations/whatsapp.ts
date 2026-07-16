/**
 * JAYEONE OS — WHATSAPP CLOUD API INTEGRATION
 * Automates outreach to farmers and customers via Meta's official Business API.
 */

const WHATSAPP_TOKEN = process.env.WHATSAPP_CLOUD_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const VERSION = 'v21.0';

export interface WhatsAppMessage {
    to: string;
    text?: string;
    template?: {
        name: string;
        language: { code: string };
        components?: any[];
    };
}

/**
 * Normalizes phone numbers to include country code (defaulting to 91 for India)
 */
function normalizePhone(phone: string): string {
    let clean = phone.replace(/\D/g, '');
    if (clean.startsWith('0') && clean.length === 11) clean = clean.substring(1);
    if (clean.length === 10) return `91${clean}`;
    return clean;
}

/**
 * Sends an automated WhatsApp message.
 * Returns true if sent successfully, false otherwise.
 */
export async function sendWhatsAppMessage(payload: WhatsAppMessage): Promise<boolean> {
    if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
        console.warn("[WhatsApp] API keys missing. Logged message instead:");
        console.warn(`[WhatsApp] TO: ${payload.to} | MSG: ${payload.text || payload.template?.name}`);
        return false;
    }

    try {
        const url = `https://graph.facebook.com/${VERSION}/${PHONE_NUMBER_ID}/messages`;
        
        const body: any = {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: normalizePhone(payload.to),
        };

        if (payload.template) {
            body.type = "template";
            body.template = payload.template;
        } else {
            body.type = "text";
            body.text = { body: payload.text };
        }

        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${WHATSAPP_TOKEN}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        });

        const data = await response.json();

        if (!response.ok) {
            console.error("[WhatsApp] API Error:", data);
            return false;
        }

        console.warn(`[WhatsApp] Message sent successfully to ${payload.to}`);
        return true;
    } catch (error) {
        console.error("[WhatsApp] Network Error:", error);
        return false;
    }
}

/**
 * Higher-level helper for the Sunday Blast (Customer Outreach)
 */
export async function sendSundayBlast(phone: string, customerName: string, lastOrderSummary: string | null) {
    const messageText = lastOrderSummary
        ? `🌿 జయవన్ OS — వారపు ఆర్డర్\n\nనమస్కారం ${customerName} గారూ,\n\nమీ మునుపటి ఆర్డర్: ${lastOrderSummary}\n\nఈ వారం కావాలా? మీకు కావలసినవి చెప్పండి.\n\n✅ అవును — అదే కావాలి\n✏️ మార్పు చేయాలి — details చెప్పండి`
        : `🌿 జయవన్ OS — వారపు ఆర్డర్\n\nనమస్కారం ${customerName} గారూ,\n\nఈ వారం రైతు farm నుండి fresh vegetables కావాలా?\n\nమీకు కావలసినవి చెప్పండి — మంగళవారం delivery చేస్తాం.`;

    return sendWhatsAppMessage({ to: phone, text: messageText });
}

/**
 * Higher-level helper for Farmer Treatment Followup
 */
export async function sendFarmerFollowup(phone: string, farmerName: string, cropName: string, language: string = 'te') {
    let messageText = '';
    
    if (language === 'te') {
        messageText = `${farmerName} గారూ — ${cropName} చికిత్స తర్వాత మొక్క ఎలా ఉంది?\n1️⃣ మెరుగుపడింది 2️⃣ అదే ఉంది 3️⃣ తీవ్రమైంది`;
    } else if (language === 'hi') {
        messageText = `${farmerName} जी — ${cropName} के इलाज के बाद पौधा कैसा है?\n1️⃣ सुधार हुआ 2️⃣ वैसा ही है 3️⃣ और खराब हुआ`;
    } else {
        messageText = `${farmerName} — How is the ${cropName} plant after the treatment?\n1️⃣ Improved 2️⃣ Same 3️⃣ Worsened`;
    }

    return sendWhatsAppMessage({ to: phone, text: messageText });
}

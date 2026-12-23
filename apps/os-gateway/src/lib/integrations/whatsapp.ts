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
    sensitive?: boolean;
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
        if (payload.sensitive) console.warn("[WhatsApp] Confirmation skipped because delivery is unconfigured");
        else {
            console.warn("[WhatsApp] API keys missing. Logged message instead:");
            console.warn(`[WhatsApp] TO: ${payload.to} | MSG: ${payload.text || payload.template?.name}`);
        }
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
            body.text = { body: payload.text, ...(payload.sensitive ? { preview_url: false } : {}) };
        }

        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${WHATSAPP_TOKEN}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            // A1 (issue #55) hardening: without a deadline a hung Meta call
            // stalls a per-farmer cron loop past its lock TTL — after which
            // a takeover runner can double-send. 15s > any sane Cloud API
            // p99; applies to every WhatsApp caller (bedrock included).
            signal: AbortSignal.timeout(15_000),
        });

        // Provider errors can include recipient and message fields.
        if (payload.sensitive) {
            if (!response.ok) console.error("[WhatsApp] Private confirmation rejected", response.status);
            return response.ok;
        }

        const data = await response.json();

        if (!response.ok) {
            console.error("[WhatsApp] API Error:", data);
            return false;
        }

        console.warn(`[WhatsApp] Message sent successfully to ${payload.to}`);
        return true;
    } catch (error) {
        if (payload.sensitive) console.error("[WhatsApp] Private confirmation failed");
        else console.error("[WhatsApp] Network Error:", error);
        return false;
    }
}

/**
 * Higher-level helper for the Sunday Blast (Customer Outreach)
 */
export async function sendSundayBlast(phone: string, customerName: string, lastOrderSummary: string | null) {
    // Meta requires pre-approved templates for outbound messages outside the 24h session window.
    // Template: jayeon_sunday_order — register in Meta Business Manager before enabling.
    // Variables: {{1}} = customer name, {{2}} = last order or 'fresh vegetables'
    const orderText = lastOrderSummary || 'fresh vegetables';
    return sendWhatsAppMessage({
        to: phone,
        template: {
            name: 'jayeon_sunday_order',
            language: { code: 'te' },
            components: [{
                type: 'body',
                parameters: [
                    { type: 'text', text: customerName },
                    { type: 'text', text: orderText },
                ]
            }]
        }
    });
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

/**
 * Higher-level helper for Security Alerts
 */
export async function sendWhatsAppAlert(phone: string, text: string) {
    return sendWhatsAppMessage({ to: phone, text });
}

import Link from 'next/link';

export default function TrackOrderPage() {
    return (
        <main className="min-h-screen bg-neutral-950 px-5 py-12 text-white">
            <section className="mx-auto max-w-lg space-y-5">
                <Link href="/store" className="text-sm text-emerald-400">
                    దుకాణానికి వెళ్లండి / Back to the store
                </Link>
                <h1 className="text-3xl font-bold">ఆర్డర్ ట్రాకింగ్ / Order tracking</h1>
                <p className="text-neutral-300">
                    గెస్ట్ ఆర్డర్ కోసం నిర్ధారణ సందేశంలోని ట్రాకింగ్ లింక్‌ను తెరవండి. /
                    For a guest order, open the tracking link in your confirmation message.
                </p>
                <p className="text-neutral-300">
                    గెస్ట్ OTP పునరుద్ధరణ ఇంకా అందుబాటులో లేదు. / Guest OTP recovery is unavailable.
                </p>
                <div className="flex flex-wrap gap-4 text-sm font-semibold text-emerald-400">
                    <Link href="/account">నా ఆర్డర్లు / My account orders</Link>
                    <Link href="/login?redirectTo=/account">OTPతో సైన్ ఇన్ చేయండి / Sign in with OTP</Link>
                    <a href="mailto:hello@triaiiag.com">సహాయం / Contact support</a>
                </div>
            </section>
        </main>
    );
}
